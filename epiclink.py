"""Signs in to Epic and asks Rocket League's servers for the player's own match history.

The player signs in on Epic's website with a short code; the password never comes here. The sign-in is kept on this PC, locked to
the Windows account. Nothing here runs while the game is open, because a second session can disconnect the first.
This isn't an official way in: Epic and Rocket League don't support it, and a game update can break it.

How to talk to the servers comes from https://github.com/dank/rlapi (MIT). The game's version numbers are in
epic_codes.json and change with every game update; newer ones are read from that project when the old ones are refused.
"""
import base64
import ctypes
import hashlib
import hmac
import http.client
import json
import os
import re
import socket
import ssl
import struct
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

CODES = Path(__file__).with_name("epic_codes.json")
NEWER = "https://raw.githubusercontent.com/dank/rlapi/HEAD/psynet.go"
EPIC = "https://api.epicgames.dev/epic/oauth/v2"
GAME = "https://api.rlpp.psynet.gg/rpc"
BIGGEST = 32 * 1024 * 1024
LOOKS = {"version": r"\d{6}\.\d{1,6}\.\d{1,7}", "features": r"\w{5,80}", "secret": r"[\w+/=-]{8,120}"}


class Refused(Exception):
    """A reason to show the user."""


class SignedOut(Refused):
    pass


class OldVersion(Exception):
    pass


def trusted(url, *ends, scheme="https"):
    """Only ever talk to Epic and Rocket League, whatever an answer says."""
    u = urllib.parse.urlsplit(url)
    return u.scheme == scheme and any(u.hostname == e or (u.hostname or "").endswith("." + e) for e in ends)


def game_open():
    """Is Rocket League running? Yes when it can't be told."""
    class Entry(ctypes.Structure):
        _fields_ = [("size", ctypes.c_uint32), ("a", ctypes.c_uint32), ("pid", ctypes.c_uint32), ("b", ctypes.c_size_t), ("c", ctypes.c_uint32),
                    ("d", ctypes.c_uint32), ("e", ctypes.c_uint32), ("f", ctypes.c_long), ("g", ctypes.c_uint32), ("name", ctypes.c_wchar * 260)]
    try:
        k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.CreateToolhelp32Snapshot.restype = ctypes.c_void_p
        for f in (k.Process32FirstW, k.Process32NextW):
            f.argtypes = [ctypes.c_void_p, ctypes.POINTER(Entry)]
        k.CloseHandle.argtypes = [ctypes.c_void_p]
        snap, e = k.CreateToolhelp32Snapshot(2, 0), Entry(size=ctypes.sizeof(Entry))
        if snap in (None, ctypes.c_void_p(-1).value):
            return True
        try:
            more = seen = k.Process32FirstW(snap, ctypes.byref(e))
            while more:
                if e.name.lower() == "rocketleague.exe":
                    return True
                more = k.Process32NextW(snap, ctypes.byref(e))
            return not seen
        finally:
            k.CloseHandle(snap)
    except (OSError, AttributeError):
        return True


class _Blob(ctypes.Structure):
    _fields_ = [("size", ctypes.c_uint32), ("data", ctypes.POINTER(ctypes.c_char))]


def _windows(name, body):
    """Lock or unlock bytes with this Windows account, so a copied file is useless elsewhere."""
    given, out = _Blob(len(body), ctypes.cast(ctypes.create_string_buffer(body, len(body)), ctypes.POINTER(ctypes.c_char))), _Blob()
    if not getattr(ctypes.windll.crypt32, name)(ctypes.byref(given), None, None, None, None, 1, ctypes.byref(out)):
        raise OSError("Windows couldn't protect the sign-in")
    try:
        return ctypes.string_at(out.data, out.size)
    finally:
        ctypes.windll.kernel32.LocalFree(out.data)


class _Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        return None


def _web(url, body=None, headers=None, biggest=BIGGEST, method=None):
    """(status, bytes). Never follows a redirect, so a key can't end up somewhere else."""
    ask = urllib.request.Request(url, body, headers or {}, method=method)
    try:
        with urllib.request.build_opener(_Stay).open(ask, timeout=30) as r:
            data = r.read(biggest + 1)
            if len(data) > biggest:
                raise Refused("The answer was far bigger than it should be.")
            return r.status, data
    except urllib.error.HTTPError as e:
        try:
            return e.code, e.read(100_000)
        except OSError:
            return e.code, b""


def _json(data):
    try:
        out = json.loads(data)
        return out if isinstance(out, dict) else {}
    except ValueError:
        return {}


def build_id(version):
    """The game's own checksum of its version text."""
    crc = 0xFFFFFFFF
    for b in version.encode("utf-16-le"):
        crc ^= b << 24
        for _ in range(8):
            crc = (crc << 1 ^ 0x04C11DB7 if crc & 0x80000000 else crc << 1) & 0xFFFFFFFF
    crc ^= 0xFFFFFFFF
    return str(crc - (1 << 32) if crc & 0x80000000 else crc)


class Socket:
    """Just enough of a WebSocket to ask one question."""

    def __init__(self, url, headers):
        u = urllib.parse.urlsplit(url)
        safe = u.scheme == "wss"
        self.sock = socket.create_connection((u.hostname, u.port or (443 if safe else 80)), 20)
        try:
            if safe:
                self.sock = ssl.create_default_context().wrap_socket(self.sock, server_hostname=u.hostname)
            self.read = self.sock.makefile("rb")
            key = base64.b64encode(os.urandom(16)).decode()
            lines = [f"GET {u.path or '/'}{'?' + u.query if u.query else ''} HTTP/1.1", f"Host: {u.netloc}", "Upgrade: websocket", "Connection: Upgrade",
                     f"Sec-WebSocket-Key: {key}", "Sec-WebSocket-Version: 13", *(f"{k}: {v}" for k, v in headers.items())]
            if any("\r" in x or "\n" in x for x in lines):
                raise Refused("Rocket League's servers sent an answer this app doesn't understand.")
            self.sock.sendall(("\r\n".join(lines) + "\r\n\r\n").encode())
            first, told = self.read.readline(4096), http.client.parse_headers(self.read)
            want = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
            if b" 101 " not in first or told.get("Sec-WebSocket-Accept") != want:
                raise Refused("Rocket League's servers didn't accept the connection. Try again later.")
        except BaseException:
            self.sock.close()
            raise

    def send(self, text, kind=1):
        body, mask = text if isinstance(text, bytes) else text.encode(), os.urandom(4)
        n = len(body)
        size = bytes([128 | n]) if n < 126 else b"\xfe" + struct.pack(">H", n) if n < 65536 else b"\xff" + struct.pack(">Q", n)
        self.sock.sendall(bytes([128 | kind]) + size + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(body)))

    def _exactly(self, n):
        out = self.read.read(n)
        if len(out) != n:
            raise OSError("The connection closed early")
        return out

    def get(self):
        whole = b""
        while True:
            a, b = self._exactly(2)
            n = b & 127
            n = struct.unpack(">H", self._exactly(2))[0] if n == 126 else struct.unpack(">Q", self._exactly(8))[0] if n == 127 else n
            if n + len(whole) > BIGGEST:
                raise OSError("The answer was far bigger than it should be")
            body, kind = self._exactly(n), a & 15
            if kind == 8:
                raise OSError("The connection closed early")
            if kind == 9:
                self.send(body, 10)
            elif kind != 10:
                whole += body
                if a & 128:
                    return whole.decode("utf-8", "replace")

    def close(self):
        try:
            self.send(struct.pack(">H", 1000), 8)
        except OSError:
            pass
        self.read.close()
        self.sock.close()


class Line:
    """An open connection to Rocket League's servers: one question at a time."""
    def __init__(self, ws, sign):
        self.ws, self.sign, self.n = ws, sign, 0

    def ask(self, service, body, what):
        self.n += 1
        mark, body = f"PsyNetMessage_X_{self.n}", json.dumps(body, separators=(",", ":"))
        self.ws.send(f"PsyService: {service}\r\nPsyRequestID: {mark}\r\nPsySig: {self.sign(body.encode())}\r\n\r\n{body}")
        end = time.time() + 25
        while time.time() < end:
            head, _, rest = self.ws.get().partition("\r\n\r\n")
            if re.search(rf"^PsyResponseID:\s*{mark}\s*$", head, re.M):
                got = _json(rest)
                if got.get("Error") or "Result" not in got:
                    break
                return got["Result"] or {}
        raise Refused(f"Rocket League didn't send {what}. Trying again later.")

    def close(self):
        self.ws.close()


class Link:
    """One Epic sign-in, kept in two files: STEM.key (the sign-in, locked) and STEM.json (nothing secret)."""
    WARNED = "Rocket League sent a warning about your account, so this has been turned off. Open the game and read any message there before you use it again."

    def __init__(self, home, stem="epic", **more):
        self.key, self.file = home / f"{stem}.key", home / f"{stem}.json"
        self.lock, self.turn = threading.RLock(), threading.Lock()
        self.access, self.fresh, self.code, self.run_id = "", 0, None, 0
        self.busy, self.say, self.bad = False, "", ""
        self.data = {"until": 0, "life": 0, **more}
        try:
            self.data.update(json.loads(self.file.read_text(encoding="utf-8")))
        except (OSError, ValueError, TypeError):
            pass
        self.codes = json.loads(CODES.read_text(encoding="utf-8"))

    # Keeping the sign-in

    def _save(self):
        half = self.file.with_suffix(".part")
        half.write_text(json.dumps(self.data), encoding="utf-8")
        half.replace(self.file)

    def _secret(self):
        try:
            return json.loads(_windows("CryptUnprotectData", self.key.read_bytes()))
        except (OSError, ValueError):
            return None

    def _keep(self, t):
        with self.lock:
            half = self.key.with_suffix(".half")
            half.write_bytes(_windows("CryptProtectData", json.dumps({"refresh": t["refresh_token"], "account": t["account_id"]}).encode()))
            half.replace(self.key)
            self.access, self.fresh = t["access_token"], time.time() + max(0, int(t.get("expires_in") or 0) - 120)
            life = int(t.get("refresh_expires_in") or 0)
            self.data.update(life=life, until=int(time.time()) + life if life else 0)
            self._save()

    def _token(self, **ask):
        body = urllib.parse.urlencode({**ask, "deployment_id": self.codes["deployment"], "scope": "basic_profile"}).encode()
        who = base64.b64encode(f"{self.codes['client']}:{self.codes['client_secret']}".encode()).decode()
        code, data = _web(f"{EPIC}/token", body, {"Content-Type": "application/x-www-form-urlencoded", "Authorization": f"Basic {who}"}, 1_000_000)
        return code, _json(data)

    def connect(self):
        """Ask Epic for a short code. The player types or confirms it on Epic's own page."""
        code, data = _web(f"{EPIC}/deviceAuthorization", urllib.parse.urlencode({"client_id": self.codes["client"]}).encode(), {"Content-Type": "application/x-www-form-urlencoded"}, 100_000)
        d = _json(data)
        page = str(d.get("verification_uri_complete") or d.get("verification_uri") or "")
        if code != 200 or not d.get("device_code") or not trusted(page, "epicgames.com"):
            raise Refused(f"Epic didn't start the sign-in (code {code}). Try again in a minute.")
        with self.lock:
            self.run_id += 1
            self.code, self.bad, self.say = {"code": str(d.get("user_code", ""))[:20], "page": page}, "", ""
            args = (self.run_id, d["device_code"], max(1, int(d.get("interval") or 5)), time.time() + int(d.get("expires_in") or 600))
        threading.Thread(target=self._wait, args=args, daemon=True).start()

    def _wait(self, run, device, gap, end):
        wrong = "The code ran out. Press Connect to get a new one."
        while time.time() < end:
            time.sleep(gap)
            if run != self.run_id:
                return
            try:
                code, t = self._token(grant_type="device_code", device_code=device)
            except (OSError, Refused):
                continue
            with self.lock:
                if run != self.run_id:
                    return
                if code == 200 and (no := self._not_this(t)):
                    wrong = no
                    break
                if code == 200 and t.get("refresh_token") and t.get("account_id"):
                    self._keep(t)
                    self.code, self.say = None, "Signed in."
                    return
            said = f"{t.get('errorCode', '')} {t.get('error', '')}"
            if "slow_down" in said:
                gap += 5
            elif "pending" not in said and code < 500 and code != 429:
                wrong = "Epic turned the sign-in down. Press Connect to try again."
                break
        with self.lock:
            if run == self.run_id:
                self.code, self.bad = None, wrong

    def cancel(self):
        with self.lock:
            self.run_id += 1
            self.code = None

    def _not_this(self, t):
        """Why this account can't be used, or nothing."""
        return ""

    def _warned(self):
        """Rocket League's servers sent a warning about the account."""
        self.disconnect()

    def _forget(self):
        """Forget the sign-in here. Returns what it was."""
        self.cancel()
        with self.lock:
            s, old, self.access = self._secret() or {}, self.access, ""
            self.key.unlink(missing_ok=True)
            self.data.update(until=0)
            self.bad, self.say = "", ""
            self._save()
        return s, old

    def disconnect(self):
        """Forget the sign-in here, and tell Epic it's finished too."""
        _, old = self._forget()
        if old:
            self._revoke(old)

    def _revoke(self, old):
        try:
            _web(f"{EPIC}/revoke", urllib.parse.urlencode({"token": old}).encode(), {"Content-Type": "application/x-www-form-urlencoded"}, 100_000)
        except (OSError, Refused):
            pass

    def _renew(self, s):
        return self._token(grant_type="refresh_token", refresh_token=s["refresh"])

    def _renewed(self, s, t):
        self._keep(t)

    def _login(self):
        """(access key, account), renewed when it's about to run out."""
        s = self._secret()
        if not s:
            raise SignedOut("Connect your Epic account first.")
        if not self.access or time.time() > self.fresh:
            code, t = self._renew(s)
            if code in (400, 401, 403):
                with self.lock:
                    self.key.unlink(missing_ok=True)
                    self.access = ""
                raise SignedOut("Epic has signed you out. Press Connect to sign in again.")
            if code != 200 or not t.get("refresh_token"):
                raise Refused("Epic isn't answering right now. Trying again later.")
            with self.lock:
                if not self.key.exists():  # disconnected meanwhile
                    raise SignedOut("Connect your Epic account first.")
                self._renewed(s, t)
        return self.access, s["account"]

    # Asking Rocket League

    def _sign(self, body):
        return base64.b64encode(hmac.new(self.codes["sign"].encode(), b"-" + body, hashlib.sha256).digest()).decode()

    def _enter(self, access, account):
        """Signs in to Rocket League's servers. Returns the open connection."""
        c, me = self.codes, f"Epic|{account}|0"
        body = json.dumps({"Platform": "Epic", "PlayerName": "", "PlayerID": account, "Language": "INT", "AuthTicket": access, "BuildRegion": "", "FeatureSet": c["features"],
                           "Device": "PC", "LocalFirstPlayerID": me, "bSkipAuth": False, "bSetAsPrimaryAccount": True, "EpicAuthTicket": access, "EpicAccountID": account}, separators=(",", ":")).encode()
        both = {"PsyBuildID": build_id(c["version"]), "PsyEnvironment": "Prod"}
        code, data = _web(f"{GAME}/Auth/AuthPlayer/v2", body, {**both, "Content-Type": "application/x-www-form-urlencoded", "PsyRequestID": "PsyNetMessage_X_0", "PsySig": self._sign(body),
                          "PsyBuildSecret": c["secret"], "User-Agent": f"RL Win/{c['version']} gzip (x86_64-pc-win32) curl-7.67.0 Schannel"}, 1_000_000)
        said = _json(data)
        wrong, r = said.get("Error") or {}, said.get("Result") or {}
        if "version" in str(wrong).lower():
            raise OldVersion()
        if code != 200 or wrong or not r.get("PerConURLv2"):
            raise Refused(f"Rocket League's servers didn't accept the sign-in ({str(wrong.get('Type') or f'code {code}')[:60]}).")
        if r.get("IsLastChanceAuthBan"):
            self._warned()
            raise Refused(self.WARNED)
        if not trusted(r["PerConURLv2"], "psynet.gg", scheme="wss"):
            raise Refused("Rocket League's servers sent an answer this app doesn't understand.")
        ws = Socket(r["PerConURLv2"], {**both, "User-Agent": f"RL Win/{c['version']} gzip", "PsyToken": r["PsyToken"], "PsySessionID": r["SessionID"]})
        return Line(ws, self._sign)

    def _history(self, line, account):
        return line.ask("Matches/GetMatchHistory v1", {"PlayerID": f"Epic|{account}|0"}, "your match history").get("Matches") or []

    def _newer(self):
        """After a game update: read the new version numbers. Only values of the right shape are taken."""
        try:
            code, data = _web(NEWER, None, {"User-Agent": "replay-copilot"}, 200_000)
        except (OSError, Refused):
            return False
        text, new = data.decode("utf-8", "replace"), {}
        for ours, theirs in (("version", "gameVersion"), ("features", "featureSet"), ("secret", "buildSecret")):
            m = re.search(rf'^\s*{theirs}\s*=\s*"({LOOKS[ours]})"', text, re.M)
            if code != 200 or not m:
                return False
            new[ours] = m[1]
        if all(self.codes[k] == v for k, v in new.items()):
            return False
        self.codes.update(new)
        half = CODES.with_suffix(".part")
        half.write_text(json.dumps(self.codes, indent=1), encoding="utf-8")
        half.replace(CODES)
        return True

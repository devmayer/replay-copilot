"""Replay Copilot: a small app that runs next to Rocket League and analyses your playstyle live, on screen and out loud.

It listens to the game's official Stats API on this PC. Live numbers never leave the PC. If the player connects it,
sender.py also sends new replays on: private and ranked matches to 6mans.com, and every match to ballchasing.com with their own key.
picker.py is an extra the player has to turn on: it signs in to Epic to list recent matches they can pick from.
"""
import json
import mimetypes
import os
import re
import shutil
import sys
import winreg
import time
import subprocess
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

HERE = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(HERE))
import live  # noqa: E402  (found through the line above when it isn't packed)
import voice  # noqa: E402
from epiclink import Refused, game_open  # noqa: E402
from helper import errors  # noqa: E402
from helper.picker import Picker  # noqa: E402
from helper.sender import Sender  # noqa: E402
from helper.waiting import Waiting  # noqa: E402

VERSION = "1.0.0"  # Coach.cs says the same, and build.py checks it
PORT = 8713
STATIC = HERE / "static"
LOCAL = Path(os.environ.get("LOCALAPPDATA", Path.home()))
HOME = Path(os.environ.get("COACH_HOME") or LOCAL / "Replay Copilot")  # everything the app keeps is in here
SETTINGS, LOGS, MATCHES = HOME / "Settings", HOME / "Logs", HOME / "Matches"
OLD = Path(os.environ["COACH_OLD"]) if "COACH_OLD" in os.environ else None if "COACH_HOME" in os.environ else LOCAL / "6Mans Coach"  # where versions before 2027-01-02 kept it


def bring_over():
    """Settings from an older version move into the new folder, once. Whatever can't be moved stays where it was."""
    for d in (SETTINGS, LOGS, MATCHES):
        d.mkdir(parents=True, exist_ok=True)
    if not OLD or not OLD.is_dir():
        return
    for name, to in (("replays.json", SETTINGS), ("epic.json", SETTINGS), ("epic.key", SETTINGS), ("welcomed", SETTINGS), ("voice", SETTINGS), ("live", HOME)):
        old, new = OLD / name, MATCHES if name == "live" else to / name
        try:
            if old.is_dir():
                new.mkdir(exist_ok=True)
                for f in old.iterdir():
                    if f.is_file() and not (new / f.name).exists():
                        shutil.move(f, new / f.name)
                old.rmdir()
            elif old.exists() and not new.exists():
                shutil.move(old, new)
        except OSError as e:
            errors.note("App", f"Couldn't move {name} to the new folder: {e}")


CLIPS = [SETTINGS / "voice", HERE / "voice"]  # your recordings, then any that came with the app
RATE = 30
LINE = re.compile(r"(?im)^(\s*PacketSendRate\s*=\s*)([\d.]*)[^\r\n]*")


def documents():
    """The real Documents folder, which OneDrive may have moved."""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders") as k:
            return Path(os.path.expandvars(winreg.QueryValueEx(k, "Personal")[0]))
    except (ImportError, OSError):
        return Path.home() / "Documents"


def settings_file():
    if os.environ.get("COACH_INI"):
        return Path(os.environ["COACH_INI"])
    spots = [d / "My Games" / "Rocket League" / "TAGame" / "Config" for d in (documents(), Path.home() / "Documents", Path.home() / "OneDrive" / "Documents")]
    return next((d for d in spots if d.is_dir()), spots[0]) / "TAStatsAPI.ini"


def read(f):
    raw = f.read_bytes()
    code = "utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig" if raw[:3] == b"\xef\xbb\xbf" else "utf-8"
    return raw.decode(code), code


def setup():
    """'on', 'off' (the game doesn't send anything yet) or 'missing' (the game hasn't run on this PC)."""
    f = settings_file()
    try:
        found = LINE.search(read(f)[0])
    except FileNotFoundError:
        return "off" if f.parent.is_dir() else "missing"
    except (OSError, UnicodeError):
        return "missing"
    return "on" if found and float(found[2] or 0) > 0 else "off"


def turn_on():
    """Sets PacketSendRate and changes nothing else. The old file is kept next to it."""
    f = settings_file()
    if not f.parent.is_dir():
        return "Start Rocket League once on this PC, then try again."
    try:
        if not f.exists():
            f.write_text(f"[TAGame.MatchStatsExporter_TA]\r\nPort={live.PORT}\r\nPacketSendRate={RATE}\r\n", encoding="utf-8", newline="")
            return None
        text, code = read(f)
        if LINE.search(text):
            new = LINE.sub(lambda m: f"{m[1]}{RATE}", text, count=1)
        else:
            head = re.search(r"(?im)^\[TAGame\.MatchStatsExporter_TA\][^\r\n]*(\r?\n|$)", text)
            new = text[:head.end()] + f"PacketSendRate={RATE}\r\n" + text[head.end():] if head else text.rstrip() + f"\r\n\r\n[TAGame.MatchStatsExporter_TA]\r\nPort={live.PORT}\r\nPacketSendRate={RATE}\r\n"
        if not f.with_suffix(".ini.before-coach").exists():
            shutil.copy2(f, f.with_suffix(".ini.before-coach"))
        f.write_bytes(new.encode(code))
    except (OSError, UnicodeError) as e:
        return f"Windows didn't let the app change that file: {e}"
    return None


GAME = {"at": 0, "open": False, "since": 0, "said": False}  # whether Rocket League runs, looked up at most every 4 seconds
SLOW = 60  # seconds the game may take to start before silence counts as an error


def stats_api(now=None):
    """Whether live stats work: ok, wait (nothing is wrong, the game just isn't there yet), off or error. With what to say and do about it."""
    now, on = now or time.time(), setup()
    if live.link["sock"]:
        GAME["since"] = now
        if not GAME["said"]:
            errors.note("Stats API", "Working: the game is sending data", fine=True)
        GAME["said"] = True
        return {"state": "ok", "say": "Working", "fix": ""}
    GAME["said"] = False
    if on == "missing":
        return {"state": "wait", "say": "Waiting for the game", "fix": "Rocket League hasn't run on this PC yet. Start it once, then come back here."}
    if now - GAME["at"] > 4:
        was = GAME["open"]
        GAME.update(at=now, open=game_open())
        if GAME["open"] and not was:
            GAME["since"] = now
    if on == "off":
        return {"state": "off", "say": "Turned off", "fix": ""}
    if not GAME["open"]:
        return {"state": "wait", "say": "Waiting for the game", "fix": ""}
    if now - GAME["since"] < SLOW:
        return {"state": "wait", "say": "Game is starting", "fix": ""}
    fix = f"Rocket League is open, but it isn't sending anything on port {live.PORT}. Restart the game: it reads that setting only when it starts."
    errors.note("Stats API", fix)
    return {"state": "error", "say": "Error", "fix": fix}


def own_window(url):
    """Show the page in a window of its own, from a browser tab. Coach.cs does the same from the icon by the clock."""
    if time.time() - SHOWN["at"] < 6:
        return "open"
    try:
        edge = winreg.QueryValue(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe")
        subprocess.Popen([edge, f"--app={url}/?window"])
        return "opened"
    except OSError:
        return "none"


def welcomed():
    """Whether the first-time setup is behind them. People who connected something before it existed don't get it."""
    return (SETTINGS / "welcomed").exists() or any(sender.data[w]["key"] for w in ("site", "ball"))


SHOWN = {"at": 0}  # when the app's own window last asked for something
errors.start(LOGS, lambda: [sender.data[w]["key"] for w in ("site", "ball")] if "sender" in globals() else [])
bring_over()
sender = Sender(SETTINGS, lambda: settings_file().parent.parent / "Demos")
picker = Picker(SETTINGS, sender)
waiting = Waiting(sender)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def reply(self, body, kind="application/json", code=200):
        if not isinstance(body, bytes):
            body = json.dumps(body, separators=(",", ":")).encode()
        self.send_response(code)
        for k, v in (("Content-Type", kind), ("Content-Length", str(len(body))), ("X-Size", str(len(body))), ("Cache-Control", "no-cache"), ("X-Content-Type-Options", "nosniff"),
                     ("X-Frame-Options", "DENY"), ("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:")):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def allowed(self):
        # Refuse requests that reach us through another hostname, so no website can read this.
        if (self.headers.get("Host") or "").rsplit(":", 1)[0] in ("127.0.0.1", "localhost"):
            return True
        self.close_connection = True
        self.reply({"error": "forbidden"}, code=403)
        return False

    def do_GET(self):
        if not self.allowed():
            return
        path = unquote(urlparse(self.path).path)
        if path == "/api/status":
            if urlparse(self.path).query == "window":
                SHOWN["at"] = time.time()
            # Its first name. Not shown anywhere: older versions of the app look for it to see if one is already running.
            return self.reply({"app": "6Mans Coach", "on": bool(live.link["sock"]), "setup": setup(), "file": str(settings_file()), "welcomed": welcomed(), "api": stats_api(), "errors": errors.unread})
        if path == "/api/log":
            errors.unread = 0
            return self.reply({"lines": errors.read(), "folder": str(HOME), "version": VERSION})
        if path in ("/api/live", "/api/live/demo"):
            return self.reply({"on": bool(live.link["sock"]), "playing": live.in_match(), "board": live.link["demo" if path.endswith("demo") else "board"]})
        if path == "/api/replays":
            return self.reply(sender.view())
        if path == "/api/picker":
            return self.reply(picker.view())
        if path == "/api/waiting":
            return self.reply(waiting.view())
        if path.startswith("/api/voice"):
            found = voice.find(CLIPS, path[len("/api/voice"):].strip("/"))
            return self.reply({"error": "Not found"}, code=404) if found is None else self.reply(found, "application/octet-stream" if isinstance(found, bytes) else "application/json")
        f = (STATIC / ("helper.html" if path == "/" else path.lstrip("/"))).resolve()
        if f.is_relative_to(STATIC.resolve()) and f.is_file():
            return self.reply(f.read_bytes(), "text/javascript" if f.suffix == ".js" else mimetypes.guess_type(f.name)[0] or "application/octet-stream")
        self.reply({"error": "Not found"}, code=404)

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        # Other websites can't send this header without asking first, and this app never says yes.
        if not self.allowed():
            return
        if self.headers.get("X-App") != "1" or length > voice.LIMIT:
            self.close_connection = True
            return self.reply({"error": "Request refused"}, code=403)
        body, path = self.rfile.read(length), urlparse(self.path).path
        if path == "/api/log/clear":
            errors.clear()
            return self.reply({"ok": True})
        if path == "/api/folder":
            try:
                os.startfile(HOME)
            except OSError as e:
                return self.reply({"error": f"Windows couldn't open it: {e}"}, code=409)
            return self.reply({"ok": True})
        if path == "/api/oops":  # something broke on the page itself
            errors.note("Page", body[:600].decode("utf-8", "replace"))
            return self.reply({"ok": True})
        if path == "/api/setup":
            wrong = turn_on()
            errors.note("Stats API", wrong)
            return self.reply({"error": wrong}, code=409) if wrong else self.reply({"ok": True})
        if path in ("/api/whose", "/api/connect", "/api/ball", "/api/ball/who", "/api/site/who"):
            try:
                said = json.loads(body)
                key, who = str(said.get("key", "")), str(said.get("who", ""))
            except (ValueError, AttributeError):
                return self.reply({"error": "Request refused"}, code=400)
            name = wrong = None
            if path == "/api/whose":
                name, wrong = sender.whose(key)
            elif path == "/api/connect":
                wrong = sender.connect("site", key)
            elif path == "/api/site/who":
                wrong = sender.site_who(who)
            else:
                wrong = sender.connect("ball", key, who) if path == "/api/ball" else sender.show_to(who)
            return self.reply({"error": wrong}, code=409) if wrong else self.reply({"ok": True, "name": name})
        if path == "/api/picker":
            try:
                said = json.loads(body)
                do = said.get("do")
                if do == "connect" and said.get("accepted") is not True:
                    raise Refused("Read the notes and tick the box first.")
                if do == "all":
                    picker.send(None, {str(w) for w in said["to"]})
                elif do == "send":
                    picker.send({str(i) for i in said["ids"]}, {str(w) for w in said["to"]})
                else:
                    {"connect": picker.agree, "cancel": picker.cancel, "off": picker.disconnect, "look": picker.look}[do]()
            except Refused as e:
                errors.note("Epic", str(e))
                return self.reply({"error": str(e)}, code=409)
            except (ValueError, AttributeError, KeyError, TypeError):
                return self.reply({"error": "Request refused"}, code=400)
            return self.reply(picker.view())
        if path == "/api/welcome":
            (SETTINGS / "welcomed").touch()
            return self.reply({"ok": True})
        if path == "/api/window":
            return self.reply({"window": own_window(f"http://127.0.0.1:{self.server.server_port}")})
        if path in ("/api/ranked", "/api/ranked/off"):
            sender.send_ranked(path == "/api/ranked")
            return self.reply({"ok": True})
        if path in ("/api/disconnect", "/api/ball/off"):
            sender.disconnect("ball" if "ball" in path else "site")
            return self.reply({"ok": True})
        if path == "/api/playback":
            return self.reply({"ok": True}) if live.play_back(MATCHES) else self.reply({"error": "No recorded match to play back yet."}, code=409)
        if path.startswith("/api/voice/"):
            answer, code = voice.save(CLIPS[0], path.rsplit("/", 1)[1], body)
            return self.reply(answer, code=code)
        if path == "/api/quit":
            self.reply({"ok": True})
            return threading.Timer(.3, os._exit, (0,)).start()
        self.reply({"error": "Not found"}, code=404)


def main():
    quiet = "--no-browser" in sys.argv
    port = int(os.environ.get("COACH_PORT", PORT))
    url = f"http://127.0.0.1:{port}"
    try:
        server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    except OSError:  # it's already running, so just show it
        return None if quiet else webbrowser.open(url)
    live.report = lambda text: errors.note("Stats API", text)
    server.handle_error = lambda *_: None if isinstance(sys.exc_info()[1], ConnectionError) else errors.crash("App", sys.exc_info()[1])
    threading.Thread(target=live.listen, args=(lambda _: None, MATCHES), daemon=True).start()
    threading.Thread(target=sender.run, daemon=True).start()
    waiting.start()
    if not quiet:
        webbrowser.open(url)
    server.serve_forever()


if __name__ == "__main__":
    main()

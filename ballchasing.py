"""Optional upload of one replay to ballchasing.com. Runs only when the user presses the button.

The user's API key lives in data/ballchasing-key.txt. It is read here, sent only to ballchasing.com, and never shown or logged.
"""
import json
import os
import re
import secrets
import time
import urllib.error
import urllib.request
from pathlib import Path

URL = os.environ.get("BALLCHASING_URL", "https://ballchasing.com/api")
KEY = Path(__file__).resolve().parent / "data" / "ballchasing-key.txt"
WHO = ("private", "unlisted", "public")
CREDIT = "uploaded by https://6mans.com automation"  # ballchasing has no field for notes, so this ends the title


class Refused(Exception):
    """A reason to show the user. code: what ballchasing answered, if it did."""
    def __init__(self, text, code=0):
        super().__init__(text)
        self.code = code


class _Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):  # never carry the key to another address
        return None


def key():
    for f in (KEY, KEY.with_name("balchasing-key.txt"), KEY.with_name(KEY.name + ".txt")):  # easy slips when saving it by hand
        try:
            found = f.read_text(encoding="utf-8-sig").strip()
        except (OSError, UnicodeError):
            continue
        if found:
            return found
    return ""


def whose(token):
    """The ballchasing name a key belongs to."""
    if not token or not token.isascii() or any(c.isspace() for c in token):
        raise Refused("That doesn't look like a ballchasing key. Copy it again, without spaces.")
    try:
        with urllib.request.build_opener(_Stay).open(urllib.request.Request(f"{URL}/", headers={"Authorization": token, "User-Agent": "replay-uploader"}), timeout=20) as r:
            return str(json.loads(r.read()).get("name") or "your account")
    except urllib.error.HTTPError as e:
        raise Refused("ballchasing didn't accept that key. Check it and try again." if e.code == 401 else f"ballchasing didn't answer as expected (code {e.code}). Try again later.")
    except (OSError, ValueError, AttributeError):
        raise Refused("Couldn't reach ballchasing. Check your connection and try again.")


def title(path, player, mode=""):
    """2026-12-31.20.46 PlayerName Ranked Doubles | uploaded by ... The time is the one in the replay, on the player's own clock."""
    with open(path, "rb") as f:
        head = f.read(200_000)
    day = re.search(rb"Date\0.{4}StrProperty\0.{12}(\d{4}-\d\d-\d\d)[ .](\d\d)[-.:](\d\d)", head, re.S)
    when = "{}.{}.{}".format(*(x.decode() for x in day.groups())) if day else time.strftime("%Y-%m-%d.%H.%M", time.localtime(os.path.getmtime(path)))
    if not mode:
        at = head.find(b"MatchType\0")
        kind = re.search(rb"\0(Private|Tournament|Online)\0", head[at:at + 70]) if at >= 0 else None
        size = re.search(rb"TeamSize\0.{4}IntProperty\0.{8}(.)", head, re.S)
        mode = " ".join(x for x in (kind[1].decode() if kind else "", f"{size[1][0]}v{size[1][0]}" if size else "") if x)
    return " ".join(x for x in (when, " ".join(player.split())[:40], mode) if x) + f" | {CREDIT}"


def rename(found, text, token):
    """Set a new upload's title. True if ballchasing took it."""
    if not re.fullmatch(r"[\w-]{1,80}", str(found)):
        return False
    for wait in (0, 2, 5):
        time.sleep(wait)
        ask = urllib.request.Request(f"{URL}/replays/{found}", json.dumps({"title": text}).encode(), method="PATCH", headers={
            "Authorization": token, "Content-Type": "application/json", "User-Agent": "replay-uploader"})
        try:
            with urllib.request.build_opener(_Stay).open(ask, timeout=20):
                return True
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500:
                return False
        except OSError:
            pass
    return False


def upload(path, name, visibility, token=None, text=""):
    """Send one file, and title it with text. Returns (ballchasing id, whether it was already there, whether the title was set).
    A replay that was already there keeps the title it has."""
    token = token or key()
    if not token:
        raise Refused("Add your ballchasing API key first.")
    if visibility not in WHO:
        raise Refused("Choose who can see it.")
    if not token.isascii() or any(c.isspace() for c in token):
        raise Refused("The key file should hold only the key, on one line.")
    line = secrets.token_hex(16)
    body = (f'--{line}\r\nContent-Disposition: form-data; name="file"; filename="{name}.replay"\r\n'
            "Content-Type: application/octet-stream\r\n\r\n").encode() + Path(path).read_bytes() + f"\r\n--{line}--\r\n".encode()
    ask = urllib.request.Request(f"{URL}/v2/upload?visibility={visibility}", body, method="POST", headers={
        "Authorization": token, "Content-Type": f"multipart/form-data; boundary={line}", "User-Agent": "replay-uploader"})
    try:
        with urllib.request.build_opener(_Stay).open(ask, timeout=60) as r:
            found = json.loads(r.read())["id"]
        return found, False, bool(text) and rename(found, text, token)
    except urllib.error.HTTPError as e:
        if e.code == 409:
            try:
                found = json.loads(e.read()).get("id")
            except ValueError:
                found = None
            if found:
                return found, True, False
            raise Refused("ballchasing already has this replay.")
        raise Refused({401: "ballchasing didn't accept the key. Check it and try again.", 403: "ballchasing says this account can't upload.",
                       429: "You've hit ballchasing's upload limit. Try again later."}.get(e.code, f"ballchasing refused the upload (code {e.code})."), e.code)
    except (OSError, ValueError, KeyError):
        raise Refused("Couldn't reach ballchasing. Check your connection and try again.")

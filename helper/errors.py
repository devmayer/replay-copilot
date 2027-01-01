"""The app's own log: what went wrong and when, and what was connected or sent, one line each, in Logs\\replay-copilot.log. Keys and sign-ins are taken out before anything is written."""
import re
import sys
import threading
import time
import traceback
from pathlib import Path

BIGGEST = 500_000
SECRET = re.compile(r"(?i)\b(bearer|token|key|code|secret|password)(\"?\s*[=:]?\s*\"?)(?=\S*\d)[^\s\"&,]{6,}|[\w\-.]{40,}")
file, secrets, lock, told, unread = None, lambda: [], threading.Lock(), {}, 0


def start(folder, known):
    """known() gives the keys in use, so they can never end up in the log."""
    global file, secrets
    folder.mkdir(parents=True, exist_ok=True)
    file, secrets = folder / "replay-copilot.log", known
    sys.excepthook = lambda kind, e, tb: crash("App", e)
    threading.excepthook = lambda a: crash("App", a.exc_value)


def clean(text):
    text = " ".join(str(text).split())
    for s in secrets():
        if s:
            text = text.replace(s, "[hidden]")
    text = SECRET.sub(lambda m: f"{m[1]}{m[2]}[hidden]" if m[1] else "[hidden]", text)
    return text.replace(str(Path.home()), "~")[:600]


def note(kind, text, fine=False):
    """Add a line. The same trouble again within ten minutes isn't repeated. fine: nothing is wrong, it's just good to know."""
    global unread
    if not file or not text:
        return
    try:
        with lock:
            text, now = clean(text), time.time()
            if not fine:
                if now - told.get((kind, text), 0) < 600:
                    return
                if len(told) > 200:
                    told.clear()
                told[kind, text] = now
            if file.exists() and file.stat().st_size > BIGGEST:
                file.replace(file.with_name("replay-copilot.old.log"))
            with file.open("a", encoding="utf-8") as f:
                f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} | {kind} | {text}\n")
            unread += not fine
    except OSError:  # a full disk must not stop the app
        pass


def crash(kind, e):
    at = traceback.extract_tb(e.__traceback__)[-1:] if e else []
    note(kind, f"{type(e).__name__}: {e}" + (f" ({Path(at[0].filename).name}, line {at[0].lineno})" if at else ""))


def read(most=100):
    """The newest lines first, as [when, what part, what happened]."""
    try:
        lines = file.read_text(encoding="utf-8", errors="replace").splitlines()[-most:]
    except (OSError, AttributeError):
        return []
    return [x.split(" | ", 2) for x in reversed(lines) if x.count(" | ") >= 2]


def clear():
    global unread
    with lock:
        unread = 0
        told.clear()
        for f in (file, file.with_name("replay-copilot.old.log")):
            f.unlink(missing_ok=True)


PLACES = {"site": "6mans.com", "ball": "ballchasing", "epic": "Epic"}


class Problems(dict):
    """The sentence shown for each place a replay goes. A new one is logged too."""

    def __setitem__(self, where, text):
        if text and text != self.get(where):
            note(PLACES[where], text)
        super().__setitem__(where, text)

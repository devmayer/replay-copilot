"""Sends new replays from Rocket League's replay folder on, once the player has switched it on for each place.

6mans.com gets private and ranked matches. ballchasing.com gets every match, with the player's own key.
A replay file doesn't say whether an online match was ranked. Live stats do, under the same match id, so the app notes each match's playlist.
Only files saved after connecting are looked at. The files themselves are never changed.
"""
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from helper import errors
from helper.errors import Problems

import ballchasing
import live

SITE = os.environ.get("COACH_SITE", "https://6mans.com").rstrip("/")
BIGGEST = 8_000_000  # the site's own limit
WAIT = 5  # seconds between looks at the folder
RETRY = 60  # seconds before trying again when the site can't be reached
KEEP = 300  # file names remembered
KEY = re.compile(r"[\w-]{43}")


class _Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):  # never carry the key to another address
        return None


def is_private(head):
    at = head.find(b"MatchType\0")
    return at >= 0 and b"\0Private\0" in head[at:at + 70]


def match_id(head):
    at = head.find(b"MatchGUID\0")
    found = at >= 0 and re.search(rb"\0([0-9A-Fa-f]{32})\0", head[at:at + 90])
    return found[1].decode().upper() if found else ""


def is_online(head):
    at = head.find(b"MatchType\0")
    return at >= 0 and b"\0Online\0" in head[at:at + 70]


class Sender:
    """Two places a replay can go, each switched on by the player: "site" (6mans.com, private matches, and ranked ones if they want) and "ball" (ballchasing, every match)."""

    def __init__(self, home, folder):
        self.file, self.folder, self.lock = home / "replays.json", folder, threading.Lock()
        self.seen = "me"
        self.sizes, self.later, self.problem = {}, {"site": 0, "ball": 0}, Problems(site="", ball="")
        self.data = {"site": {"key": "", "name": "", "since": 0, "ranked": False, "how": "me"}, "ball": {"key": "", "name": "", "since": 0, "who": "private"}, "sent": {}, "lists": {}}
        try:
            old = json.loads(self.file.read_text(encoding="utf-8"))
            self.data = {"site": {**self.data["site"], **old["site"]}, "ball": {**self.data["ball"], **old["ball"]}, "sent": dict(old["sent"]), "lists": dict(old.get("lists") or {})}
        except (OSError, ValueError, KeyError, TypeError):
            pass

    def _save(self):
        self.file.parent.mkdir(parents=True, exist_ok=True)
        half = self.file.with_suffix(".part")
        half.write_text(json.dumps(self.data), encoding="utf-8")
        half.replace(self.file)

    def _ask(self, path, key, body=None, me="", kind="application/octet-stream"):
        """(status, answer). Status 0 means the site couldn't be reached."""
        ask = urllib.request.Request(SITE + path, body, method="GET" if body is None else "POST", headers={
            "Authorization": f"Bearer {key}", "X-Portal": "1", "Content-Type": kind, "User-Agent": "replay-copilot",
            **({"X-Me": urllib.parse.quote(me)} if me else {})})
        try:
            with urllib.request.build_opener(_Stay).open(ask, timeout=60) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            try:
                return e.code, json.loads(e.read())
            except (OSError, ValueError):
                return e.code, {}
        except (OSError, ValueError):
            return 0, {}

    def whose(self, key):
        """The 6mans name behind a key, so the player can check it before saying yes."""
        if not KEY.fullmatch(key):
            return None, "That link isn't complete. Get a new one on 6mans.com."
        code, answer = self._ask("/api/lab/app/me", key)
        if code == 200:
            self.seen = answer.get("how", "me")
            return answer["name"], None
        return None, answer.get("error") or "Couldn't reach 6mans.com. Try again in a moment."

    def connect(self, where, key, who="private"):
        """Returns what went wrong, if anything. Either way it goes in the log, without the key."""
        wrong = self._connect(where, key, who)
        errors.note(errors.PLACES[where], f"Connecting didn't work: {wrong}" if wrong else f"Connected as {self.data[where]['name']}", fine=not wrong)
        return wrong

    def _connect(self, where, key, who):
        key = key.strip()
        if where == "ball":
            if who not in ballchasing.WHO:
                return "Choose who can see your replays."
            try:
                name = ballchasing.whose(key)
            except ballchasing.Refused as e:
                return str(e)
        else:
            name, wrong = self.whose(key)
            if wrong:
                return wrong
        with self.lock:
            self.data[where].update(key=key, name=name, since=time.time())
            if where == "ball":
                self.data[where]["who"] = who
            else:
                self.data[where].update(ranked=True, how=self.seen)
            self.later[where], self.problem[where] = 0, ""
            self._save()

    def show_to(self, who):
        if who not in ballchasing.WHO:
            return "Choose who can see your replays."
        with self.lock:
            self.data["ball"]["who"] = who
            self._save()

    def site_who(self, how):
        """Who can see the ranked matches sent from now on. 6mans.com keeps the choice, so it's the same there."""
        if how not in ("me", "unlisted", "public"):
            return "Choose who can see your games."
        code, answer = self._ask("/api/lab/app/seen", self.data["site"]["key"], json.dumps({"how": how}).encode(), kind="application/json")
        if code != 200:
            return "Couldn't reach 6mans.com. Try again in a moment." if not isinstance(answer.get("error"), str) else answer["error"]
        self._keep_how(answer["how"])

    def _keep_how(self, how):
        if how != self.data["site"]["how"]:
            with self.lock:
                self.data["site"]["how"] = how
                self._save()

    def send_ranked(self, on):
        """Only for matches saved from now on: what was passed over stays passed over."""
        with self.lock:
            self.data["site"]["ranked"] = on
            self._save()

    def note_list(self):
        """Remember which playlist the match being played is in, and which player is you. Few replays say who saved them."""
        m = live.link["match"]
        guid = re.sub(r"\W", "", str(m.guid)).upper() if m else ""
        if not guid or not m.playlist:
            return
        seen = [m.playlist, (m.players.get(m.me()) or {}).get("name", "")]
        if self.data["lists"].get(guid) != seen:
            with self.lock:
                self.data["lists"][guid] = seen
                for old in list(self.data["lists"])[:-KEEP]:
                    del self.data["lists"][old]
                self._save()

    def disconnect(self, where):
        errors.note(errors.PLACES[where], "Disconnected", fine=True)
        with self.lock:
            self.data[where].update(key="", name="")
            self.problem[where] = ""
            self._save()

    def view(self):
        """For the app's own page. The keys stay out of it."""
        place = lambda w: {"name": self.data[w]["name"] if self.data[w]["key"] else "", "problem": self.problem[w],
                           "sent": [{"at": x["at"], **x[w]} for x in list(self.data["sent"].values()) if w in x and x[w]["state"] != "skipped"][-4:][::-1]}
        return {"url": SITE, "folder": str(self.folder()), "site": {**place("site"), "ranked": self.data["site"]["ranked"], "how": self.data["site"]["how"]}, "ball": {**place("ball"), "who": self.data["ball"]["who"]}}

    def look(self):
        """Send whatever is new and finished saving."""
        on = [w for w in ("site", "ball") if self.data[w]["key"]]
        if not on:
            return
        try:
            files = [(f, f.stat()) for f in self.folder().glob("*.replay")]
        except OSError:
            return
        for f, s in sorted(files, key=lambda x: x[1].st_mtime):
            todo = [w for w in on if s.st_mtime >= self.data[w]["since"] and w not in self.data["sent"].get(f.name, {}) and time.time() >= self.later[w]]
            if not todo:
                continue
            if self.sizes.get(f.name) != s.st_size or not s.st_size:  # the game may still be writing it
                self.sizes[f.name] = s.st_size
                continue
            for w in todo:
                key = self.data[w]["key"]
                try:
                    done = key and (self._to_site if w == "site" else self._to_ball)(f, s.st_size, key)
                except OSError:  # the file was busy or moved
                    continue
                if key and key == self.data[w]["key"]:  # not disconnected meanwhile
                    if done:
                        with open(f, "rb") as x:
                            guid = match_id(x.read(200_000))
                        self._note(f.name, w, *done, guid)
                        self.problem[w] = ""
                    else:
                        self.later[w] = time.time() + RETRY

    def _to_site(self, f, size, key):
        """(state, text), or None to try again later."""
        body = f.read_bytes() if size <= BIGGEST else b""
        head = body[:200_000]
        kind, me = self.data["lists"].get(match_id(head)) or (None, "")
        if not is_private(head):
            if not self.data["site"]["ranked"] or not is_online(head):
                return "skipped", ""
            if kind is None:
                return "unsure", "Not sent: I didn't see this match live, so I can't tell if it was ranked"
            if not live.PLAYLISTS.get(kind, "").startswith("Ranked"):
                return "skipped", ""
        return self._give_site(body, me, key)

    def _give_site(self, body, me, key):
        code, answer = self._ask("/api/lab/app/me", key)  # first, so a file is never sent with a key that stopped working
        if code == 200:
            self._keep_how(answer.get("how", "me"))
            code, answer = self._ask("/api/lab/app/replay", key, body, me)
        wrong = answer.get("error") or ""
        if code == 200:
            return "sent", f"Added to {answer['match']}"
        if "already counted" in wrong:  # a teammate's app was first
            return "sent", "Already added, maybe by a teammate"
        if code in (401, 403, 404, 405):
            self.problem["site"] = wrong or "6mans.com didn't accept the app. Connect it again."
        elif 400 <= code < 500 and code != 429:
            return "refused", wrong or "6mans.com didn't take this one."
        else:
            self.problem["site"] = wrong if code == 429 and wrong else "Can't reach 6mans.com. Trying again soon."

    def _to_ball(self, f, size, key):
        try:
            with open(f, "rb") as x:
                kind, me = self.data["lists"].get(match_id(x.read(200_000))) or (None, "")
            return self._give_ball(f, f.stem, kind, me, key)
        except ballchasing.Refused as e:
            self.problem["ball"] = str(e)

    def _give_ball(self, f, name, kind, me, key):
        try:
            me = me or next((n for _, n in reversed(list(self.data["lists"].values())) if n), "") or self.data["ball"]["name"]
            _, there, named = ballchasing.upload(f, name, self.data["ball"]["who"], key, ballchasing.title(f, me, live.PLAYLISTS.get(kind, "")))
            return "sent", "Already on ballchasing" if there else "Uploaded to ballchasing" + ("" if named else ", but it didn't take the title")
        except ballchasing.Refused as e:
            if "already has" in str(e):
                return "sent", "Already on ballchasing"
            if 400 <= e.code < 500 and e.code not in (401, 403, 408, 429):
                return "refused", str(e)
            self.problem["ball"] = str(e)

    def picked(self, guid):
        """What happened to this match so far, by place, however it was sent."""
        out = {}
        for x in list(self.data["sent"].values()):
            if x.get("match") == guid:
                out.update({w: x[w] for w in ("site", "ball") if w in x and x[w]["state"] != "skipped" and out.get(w, {}).get("state") != "sent"})
        return out

    def hand_in(self, guid, body, kind, me, places):
        """Send one match the player picked. They chose it, so ranked or casual doesn't matter. Returns what went wrong, if anything."""
        f, wrong = self.file.with_name("picked.replay"), ""
        for w in places:
            key = self.data[w]["key"]
            if not key:
                wrong = "That place isn't connected any more."
                continue
            if w == "site":
                done = ("refused", "That replay is too big for 6mans.com.") if len(body) > BIGGEST else self._give_site(body, me, key)
            else:
                try:
                    f.write_bytes(body)
                    done = self._give_ball(f, guid, kind, me, key)
                finally:
                    f.unlink(missing_ok=True)
            if done:
                self._note(f"{guid}.replay", w, *done, guid)
                self.problem[w] = ""
                wrong = wrong if done[0] == "sent" else done[1]
            else:
                wrong = self.problem[w]
                if "Trying again" in wrong:  # nothing tries a picked match again by itself
                    self.problem[w] = ""
                    wrong = "Couldn't reach 6mans.com. Try again in a moment."
        return wrong

    def _note(self, name, where, state, text, guid=""):
        if state == "sent":
            errors.note(errors.PLACES[where], f"{name}: {text}", fine=True)
        if state == "refused":
            errors.note(errors.PLACES[where], f"Not taken: {name}: {text}")
        with self.lock:
            self.data["sent"].setdefault(name, {})[where] = {"state": state, "text": text}
            self.data["sent"][name]["at"] = int(time.time())
            if guid:
                self.data["sent"][name]["match"] = guid
            for old in list(self.data["sent"])[:-KEEP]:
                del self.data["sent"][old]
            self._save()

    def run(self):
        check = 0
        while True:
            try:
                if self.data["site"]["key"] and time.time() > check:  # it may have been changed on 6mans.com
                    check = time.time() + 300
                    code, answer = self._ask("/api/lab/app/me", self.data["site"]["key"])
                    if code == 200:
                        self._keep_how(answer.get("how", "me"))
                self.note_list()
                self.look()
            except Exception as e:  # a bad file must not stop the next one
                errors.crash("Replays", e)
            time.sleep(WAIT)

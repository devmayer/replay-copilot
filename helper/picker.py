"""Pick from your recent matches: after an Epic sign-in, lists the last matches Rocket League remembers, and sends the ones the player ticks.

It's off until the player has read the risk and said yes, because Epic and Rocket League don't support this way in.
It asks only for the player's own match history, only when they press the button, and never while the game is open.
6mans.com can turn it off for everyone, in case it starts causing trouble for players' accounts.
"""
import http.client
import json
import re
import threading
import time
import urllib.error
import urllib.request
from collections import Counter

import live
import names
from helper import errors
from epiclink import Link, OldVersion, Refused, SignedOut, _web, game_open, trusted

GAP = 20  # seconds between questions to Rocket League
FRESH = 600  # the download links in a list stop working after a while
GUID = re.compile(r"[0-9A-F]{32}")
TROUBLE = (OSError, http.client.HTTPException, KeyError, TypeError, ValueError, AttributeError)


def matches(found):
    """What the page shows for each match, newest first. Which player is you: the one who is in every match."""
    people = [{str(p.get("PlayerID")): p for p in (x.get("Match") or {}).get("Players") or [] if isinstance(p, dict)} for x in found]
    seen = Counter(who for p in people for who in p).most_common(2)
    me = seen[0][0] if seen and len(people) > 1 and seen[0][1] == len(people) and (len(seen) < 2 or seen[1][1] < len(people)) else ""
    out = {}
    for x, p in zip(found, people):
        m = x.get("Match") or {}
        guid = re.sub(r"\W", "", str(m.get("MatchGUID", ""))).upper()
        if not GUID.fullmatch(guid):
            continue
        kind, url, mine = int(m.get("Playlist") or 0), str(x.get("ReplayUrl") or ""), p.get(me) or {}
        score, team = [int(m.get("Team0Score") or 0), int(m.get("Team1Score") or 0)], mine.get("LastTeam")
        row = {"id": guid, "at": int(m.get("RecordStartTimestamp") or 0), "mode": live.PLAYLISTS.get(kind, "Other"), "map": names.map_name(str(m.get("MapName") or "")), "score": score, "won": None, "line": ""}
        if team in (0, 1):
            row["score"], won = [score[team], score[1 - team]], m.get("WinningTeam")
            row["won"] = won == team if won in (0, 1) else None
            row["line"] = ", ".join(f"{n} {w if n == 1 else w + 's'}" for k, w in (("Goals", "goal"), ("Assists", "assist"), ("Saves", "save")) if (n := int(mine.get(k) or 0)))
        out[guid] = {**row, "ready": trusted(url, "psynet.gg", "psyonix.com"), "url": url, "kind": kind, "me": str(mine.get("PlayerName") or "")}
    return dict(sorted(out.items(), key=lambda i: -i[1]["at"]))


class Picker(Link):
    def __init__(self, home, sender):
        super().__init__(home, "epic", agreed=0, warned=False)
        self.sender, self.home, self.found, self.at, self.asked = sender, home, {}, 0, 0

    def agree(self):
        """The player read the risk and said yes. Without this there is no sign-in."""
        errors.note("Epic", "Connecting", fine=True)
        self._allowed()
        with self.lock:
            self.data.update(agreed=int(time.time()), warned=False)
            self._save()
        self.connect()

    def _allowed(self):
        """Ask 6mans.com whether this is still on. When it can't be asked, the answer is no."""
        code, answer = self.sender._ask("/api/lab/app/epic", "")
        if code != 200 or "on" not in answer:
            raise Refused("Couldn't check with 6mans.com that this is still safe to use. Try again in a moment.")
        if not answer["on"]:
            raise Refused(str(answer.get("say") or "This is turned off for now. Saving replays in the game still works.")[:300])

    def _warned(self):
        self.disconnect()
        with self.lock:
            self.data.update(warned=True)
            self._save()

    def disconnect(self):
        if self.key.exists():
            errors.note("Epic", "Disconnected", fine=True)
        super().disconnect()
        with self.lock:
            self.found, self.at = {}, 0
            self.data["agreed"] = 0
            self._save()

    def _start(self, work, say):
        if not self.turn.acquire(blocking=False):
            raise Refused("Still busy with the last one.")
        self.busy, self.bad, self.say = True, "", say

        def run():
            try:
                work()
            except Refused as e:
                self.say, self.bad = "", str(e)
            except TROUBLE:
                self.say, self.bad = "", "Something went wrong there. Check your connection and try again."
            finally:
                errors.note("Epic", self.bad or self.say, fine=not self.bad)
                self.busy = False
                self.turn.release()
        threading.Thread(target=run, daemon=True).start()

    def _list(self):
        if game_open():
            raise Refused("Close Rocket League first. Asking while it's open could kick you out of a match.")
        if not self.data["agreed"]:
            raise Refused("Connect your Epic account first.")
        if time.time() - self.asked < GAP:
            raise Refused("You just did that. Wait a few seconds.")
        self._allowed()
        access, account = self._login()
        self.asked = time.time()
        try:
            found = self._ask_matches(access, account)
        except OldVersion:
            old = "Rocket League was updated, and this can't connect until the new version numbers are out. Saving replays in the game still works."
            if not self._newer():
                raise Refused(old)
            try:
                found = self._ask_matches(access, account)
            except OldVersion:
                raise Refused(old)
        found = matches(found)
        with self.lock:
            self.found, self.at = found, time.time()

    def _ask_matches(self, access, account):
        line = self._enter(access, account)
        try:
            return self._history(line, account)
        finally:
            line.close()

    def look(self):
        def work():
            self._list()
            self.say = "" if self.found else "Rocket League lists no recent matches for this Epic account. Check it's the one linked to the account you play on."
        self._start(work, "Asking Rocket League for your matches")

    def send(self, ids, places):
        """Send the ticked matches, oldest first, to each ticked place. ids None: fetch the list, then everything not sent yet."""
        places = [w for w in ("site", "ball") if w in places]
        if not places or any(not self.sender.data[w]["key"] for w in places):
            raise Refused("Connect 6mans.com or ballchasing first, then pick where to send them.")
        picked = [i for i in reversed(self.found) if ids and i in ids and self.found[i]["ready"]]
        if ids is not None and not picked:
            raise Refused("Tick at least one match.")

        def work():
            nonlocal picked
            if ids is None and time.time() - self.asked >= GAP or time.time() - self.at > FRESH:
                self.asked = 0
                self._list()
            if ids is None:
                picked = [i for i in reversed(self.found) if self.found[i]["ready"] and any(self.sender.picked(i).get(w, {}).get("state") != "sent" for w in places)]
                if not picked:
                    self.say = "Nothing new to import. Every match with a replay is already sent." if self.found else "Rocket League lists no recent matches for this Epic account. Check it's the one linked to the account you play on."
                    return
            fine, trouble = 0, ""
            for n, guid in enumerate(picked, 1):
                m = self.found.get(guid)
                todo = [w for w in places if self.sender.picked(guid).get(w, {}).get("state") != "sent"]
                if not m or not todo:
                    fine += bool(m)
                    continue
                self.say = f"Sending match {n} of {len(picked)}"
                code, body = _web(m["url"], None, {"User-Agent": "replay-copilot"}, 32 * 1024 * 1024) if trusted(m["url"], "psynet.gg", "psyonix.com") else (0, b"")
                if code != 200 or b"TAGame.Replay_" not in body[:4096]:
                    trouble = "Rocket League didn't hand over one of the replays. Press Refresh and try it again."
                    continue
                said = self.sender.hand_in(guid, body, m["kind"], m["me"], todo)
                fine += not said
                trouble = said or trouble
            self.say, self.bad = f"Sent {fine} of {len(picked)}." if trouble else "Sent." if fine == 1 else f"Sent all {fine}.", trouble
        self._start(work, "Getting the replays")

    def view(self):
        """For the page. Nothing secret is in it."""
        on = self.key.exists() and bool(self.data["agreed"])
        rows = [{k: m[k] for k in ("id", "at", "mode", "map", "score", "won", "line", "ready")} | {"sent": self.sender.picked(i)} for i, m in self.found.items()]
        return {"on": on, "code": self.code, "busy": self.busy, "say": self.say, "bad": self.bad, "playing": game_open(), "warned": self.data["warned"], "listed": bool(self.at),
                "places": [w for w in ("site", "ball") if self.sender.data[w]["key"]], "matches": rows}

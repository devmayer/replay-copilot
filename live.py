"""Records matches as they are played, from Rocket League's official local Stats API (TCP port 49123).

The feed's quirks and the rules for reading it (duplicate goals, early ends, leavers, mislabelled teardowns)
come from Grindlog's notes: https://github.com/riddheshMarkandeya/Grindlog (MIT, static/vendor/grindlog.LICENSE).
This file only listens. ingame.py sends the game commands, and only when the user presses a button.
"""
import codecs
import gzip
import json
import os
import queue
import socket
import threading
import time
from collections import Counter, deque

import names

PORT = int(os.environ.get("RL_STATS_PORT", 49123))
WARMUP = {22, 34}  # tournaments: a clock runs in the lobby before the match
OFFLINE = {0, 7, 8, 9, 19, 20, 21, 24, 73}  # menus, training, bots, LAN
PLAYLISTS = {**names.PLAYLISTS, 4: "Casual Quads", 15: "Casual Snow Day", 17: "Casual Hoops", 18: "Casual Rumble",
             22: "Custom Tournament", 23: "Casual Dropshot", 26: "Private", 53: "Honor Duel", 61: "Ranked Quads", 63: "Ranked Heatseeker"}
MODES = {15: "Snow Day", 30: "Snow Day", 17: "Hoops", 27: "Hoops", 18: "Rumble", 28: "Rumble", 23: "Dropshot", 29: "Dropshot", 63: "Heatseeker"}
PLATFORMS = {"xboxone": "xbox", "ps4": "playstation", "ps5": "playstation"}
STARTS = {"MatchInitialized", "CountdownBegin", "RoundStarted"}
COUNTERS = {"score": "Score", "goals": "Goals", "assists": "Assists", "saves": "Saves", "shots": "Shots", "touches": "Touches", "demos": "Demos"}
SPECIAL = {"EpicSave": "o_epic_saves", "FlipReset": "o_flip_resets", "BicycleHit": "o_bicycle_hits", "CrossbarHit": "o_crossbar_hits"}
ON_BALL = 3  # the same as in library.py
IDLE = 600  # seconds without data before an unfinished match is closed

status = {"live": None}
# What ingame.py needs: the open connection, the replay being watched in the game, and when one was last opened.
link = {"sock": None, "replay": None, "created": 0, "file": None, "match": None,
        "board": None, "demo": None}  # what the live screen shows, and the same for a played-back match
SLOW = 50.4  # km/h, the same limit the replay stats use (1400 units a second)
WINDOW = 60  # seconds of play the live warnings look back on


def in_match():
    """Whether the player is in a match now. A match that went quiet for 15 seconds is over or lost."""
    m = link["match"]
    return bool(m and time.time() - m.seen < 15)


def player_id(p):
    """The same id the replay files give this player."""
    platform, uid, *_ = f"{p.get('PrimaryId') or 'Unknown|0|0'}||".split("|")
    platform = platform.lower()
    if platform == "unknown" or uid in ("", "0"):
        return f"local:{p.get('Name') or 'Bot'}"
    return f"{PLATFORMS.get(platform, platform)}:{uid}"


class Match:
    def __init__(self, guid, now):
        self.guid, self.begun, self.start, self.seen = guid, False, now, now
        self.players, self.names = {}, {}
        self.score = self.clock = self.winner = None
        self.steps, self.goals, self.statfeed = [], [], []
        self.playlist, self.arena, self.size = 0, "", 1
        self.play, self.targets = 0, Counter()
        self.live_time = 0.0  # seconds of play so far, by our own clock
        self.overtime = self.ended = self.in_play = False
        self.lobby = False  # players are still joining a tournament match
        self.end_clock = None
        self.recent, self.trace, self.hits, self.log, self.against, self.shots, self.hit_at, self.fast = {}, [], [], [], [], [], {}, {}
        self.extra = {}  # special plays per player
        self.own, self.lastly = {}, None  # seconds on the ball per player, and who touched it last
        self.held, self.touched, self.slides, self.sliding, self.moved = [0.0, 0.0], {}, {}, set(), {}

    def begin(self, now):
        """Drop whatever arrived before the match really started: it can belong to the previous game."""
        keep = self.guid, self.playlist
        self.__init__(keep[0], now)
        self.begun, self.playlist = True, keep[1]

    def ref(self, target):
        """Events name players only by name and slot; find who that is."""
        if not isinstance(target, dict) or not target.get("Name"):
            return None
        return self.names.get((target["Name"], target.get("Shortcut"))) or next(
            (i for (n, _), i in self.names.items() if n == target["Name"]), None)

    def state(self, d, now, gap):
        g, listed = d.get("Game") or {}, d.get("Players") or []
        self.playlist = g.get("PlaylistId") or self.playlist
        if not isinstance(listed, list):
            return
        self.arena = g.get("Arena") or self.arena
        replay = bool(g.get("bReplay"))
        if self.in_play and not replay:
            self.live_time += gap
        sides = Counter()
        for p in listed:
            if p.get("TeamNum") not in (0, 1):  # not on a team yet
                continue
            pid = player_id(p)
            self.names[p.get("Name"), p.get("Shortcut")] = pid
            sides[p["TeamNum"]] += 1
            r = self.players.setdefault(pid, {"name": p.get("Name") or "", "team": p["TeamNum"], "deaths": 0, "mvp": False, "on": 0.0,
                                              "boost": [0.0, 0.0, 0.0, 0.0, 0.0], **{k: 0 for k in COUNTERS}})
            if not self.ended:
                r["team"] = p["TeamNum"]
            for k, field in COUNTERS.items():
                r[k] = max(r[k], int(p.get(field) or 0))
            if self.in_play and not replay:
                r["on"] += gap
            # Car data comes only for your own team. The game leaves out values that are zero or false.
            if self.in_play and not replay and p.get("bHasCar") and gap:
                b, amount = r["boost"], p.get("Boost") or 0
                b[0] += gap
                b[1] += gap * amount
                b[2] += gap * (amount == 0)
                b[3] += gap * (amount >= 100)
                b[4] += gap * bool(p.get("bSupersonic"))
                self.watch(pid, p, amount, now, gap)
        if not self.ended:
            self.size = max(self.size, *sides.values(), 1)
        side = (g.get("Ball") or {}).get("TeamNum")
        if self.in_play and not replay and side in (0, 1):
            self.held[side] += gap
        if self.in_play and not replay and gap:
            if self.lastly and self.live_time - self.touched.get(self.lastly, -99) <= ON_BALL:
                self.own[self.lastly] = self.own.get(self.lastly, 0) + gap
            self.second()[2] = [round(x, 1) for x in self.held]
        target = g.get("Target")
        if g.get("bHasTarget") and not replay and self.in_play and self.ref(target):
            self.targets[self.ref(target)] += 1
        teams = {t.get("TeamNum"): t.get("Score") or 0 for t in g.get("Teams") or [] if isinstance(t, dict)}
        if 0 in teams and 1 in teams and not self.ended:
            score = [int(teams[0]), int(teams[1])]
            for t in (0, 1):
                if self.score and score[t] > self.score[t]:
                    self.steps += [(t, self.clock)] * (score[t] - self.score[t])
            self.score = score

    def watch(self, pid, p, boost, now, gap):
        """Driving in the last minute of play, for the live screen."""
        speed = p.get("Speed") or 0
        # Boost burned at top speed, where it can't make the car faster. Only what boosting can use in this time counts: a respawn also changes the tank.
        quick, f = bool(p.get("bSupersonic")), self.fast.setdefault(pid, [0.0, 0.0, boost, False, now, 0, 0])
        f[0] += gap * quick
        if 0 < f[2] - boost <= 40 * gap + 2:  # Half counts when only one end was at top speed: recordings keep one reading a second, and this matches saved replays.
            f[1] += (f[2] - boost) * (quick + f[3]) / 2
        # The game doesn't name the pads you pick up, so they're counted from the tank going up. A new car also fills it, but that comes after a pause.
        up = boost - f[2]
        if up >= 4 and now - f[4] < max(.5, 2.5 * gap):
            big = up > 36 or (boost >= 100 and f[2] < 88)
            f[6 if big else 5] += 1 if big else max(1, round(up / 12))
        f[2:5] = boost, quick, now
        w = self.recent.setdefault(pid, deque())
        w.append((gap, boost, speed))
        m = self.moved.setdefault(pid, [0.0, 0.0, 0.0, 0.0])
        m[0] += gap
        m[1] += gap * speed
        m[2] += gap * (speed < SLOW)
        m[3] += gap  # length of the window
        while m[3] > WINDOW and len(w) > 1:
            m[3] -= w.popleft()[0]
        if p.get("bPowersliding"):
            if pid not in self.sliding:
                self.slides.setdefault(pid, []).append(m[0])
            self.sliding.add(pid)
        else:
            self.sliding.discard(pid)
        self.second()[1][pid] = [boost, round(speed)]

    def second(self):
        """This second's row: [second of play, {player: [boost, speed]}, [seconds blue has held the ball, and orange]]."""
        if not self.trace or self.trace[-1][0] < int(self.play):
            self.trace.append([int(self.play), {}, [round(x, 1) for x in self.held]])
        return self.trace[-1]

    def hit(self, d, now):
        ball = d.get("Ball") or {}
        at = ball.get("Location") or {}
        for p in d.get("Players") or []:
            who = self.ref(p)
            if self.in_play and who in self.players:
                self.touched[who], self.lastly = self.live_time, who
                self.hits.append([who, self.players[who]["team"], round(at.get("X") or 0), round(at.get("Y") or 0), round(at.get("Z") or 0),
                                  round(ball.get("PostHitSpeed") or 0), self.clock])
                self.hit_at[who] = now, self.hits[-1]

    def shot(self, who, now):
        """A shot starts where that player last hit the ball. The game says it was a shot just after, and a goal is both."""
        at, hit = self.hit_at.get(who) or (0, None)
        if hit and now - at < 5 and hit not in self.shots:
            self.shots.append(hit)

    def note(self, kind, label, who, other=None):
        self.log.append({"k": kind, "label": label, "p": who, "v": other, "clock": self.clock, "t": int(self.play)})

    def board(self, now, over=False):
        """Everything the live screen shows."""
        me, driving = self.me(), {}
        for pid, w in self.recent.items():
            total, m = sum(x[0] for x in w), self.moved[pid]
            share = lambda test: round(100 * sum(x[0] for x in w if test(x)) / total) if total else 0
            driving[pid] = {"boost": w[-1][1], "speed": round(w[-1][2]), "seen": round(total), "empty": share(lambda x: x[1] == 0), "full": share(lambda x: x[1] >= 100),
                            "slow": share(lambda x: x[2] < SLOW), "slides": sum(1 for t in self.slides.get(pid, []) if t > m[0] - WINDOW),
                            "fast": round(self.fast[pid][0], 1), "fast_share": round(100 * self.fast[pid][0] / m[0]) if m[0] else 0, "fast_boost": round(self.fast[pid][1]), "small": self.fast[pid][5], "big": self.fast[pid][6],
                            "all": {"slow": round(100 * m[2] / m[0]) if m[0] else 0, "speed": round(m[1] / m[0]) if m[0] else 0,
                                    "empty": round(100 * self.players[pid]["boost"][2] / max(self.players[pid]["boost"][0], .1)), "boost": round(self.players[pid]["boost"][1] / max(self.players[pid]["boost"][0], .1)), "slides": len(self.slides.get(pid, []))}}
        held = sum(self.held)
        return {"id": f"live-{self.guid}", "over": over or self.ended, "playing": self.in_play, "me": me, "score": self.score or [0, 0], "clock": self.clock or [300, 0], "played": round(self.play),
                "playlist": PLAYLISTS.get(self.playlist, "Match"), "map": names.map_name(self.arena) if self.arena else "", "hoops": MODES.get(self.playlist) == "Hoops",
                "players": [{"id": i, "name": p["name"], "team": p["team"], "deaths": p["deaths"], "ball": round(self.own.get(i, 0), 1), **{k: p[k] for k in COUNTERS}, "last": round(self.live_time - self.touched[i]) if i in self.touched else None}
                            for i, p in self.players.items() if p["on"] or not self.play],
                "driving": driving, "trace": self.trace, "shots": self.shots, "log": self.log[-40:], "against": self.against, "held": round(100 * self.held[0] / held) if held else None}

    def tick(self, d):
        sec, ot = d.get("TimeSeconds"), bool(d.get("bOvertime"))
        if not isinstance(sec, (int, float)) or self.ended or (self.lobby and not self.begun and self.playlist in WARMUP):
            return
        self.overtime |= ot
        if not self.clock and not ot and 297 <= sec < 300:
            self.play += 300 - sec
        if self.clock and self.clock[1] == int(ot) and 0 < abs(sec - self.clock[0]) <= 3:
            self.play += abs(sec - self.clock[0])
        # A forfeit jumps the clock to 0 at the end, so remember where it really stopped.
        self.end_clock = self.clock
        self.in_play = self.in_play or self.play > 0  # joined halfway: a running clock means play
        self.begun = self.begun or self.play >= 3
        self.clock = [int(sec), int(ot)]

    def goal(self, d, elapsed):
        scorer = d.get("Scorer") or {}
        if self.ended or not scorer.get("Name"):  # the goal replay sends every goal again without a scorer
            return
        self.in_play, self.lastly = False, None
        who = self.ref(scorer)
        self.note("goal", "Goal", who)
        at = d.get("ImpactLocation") or {}
        self.against.append({"team": scorer.get("TeamNum"), "p": who, "clock": self.clock, "you": {
            i: {"boost": w[-1][1], "speed": round(w[-1][2]), "touch": round(self.live_time - self.touched[i]) if i in self.touched else None} for i, w in self.recent.items() if w}})
        self.goals.append({"p": self.ref(scorer), "team": scorer.get("TeamNum"), "assist": self.ref(d.get("Assister")),
                           "speed": d.get("GoalSpeed") or 0, "clock": self.clock or [300, 0], "rt": elapsed,
                           "at": [round(at.get(k) or 0) for k in "XYZ"] if at else None, "you": self.against[-1]["you"]})

    def feed(self, d, elapsed):
        kind, who, other = d.get("EventName"), self.ref(d.get("MainTarget")), self.ref(d.get("SecondaryTarget"))
        if kind == "MVP" and who in self.players:
            self.players[who]["mvp"] = True
        if self.ended or not who:
            return
        self.count(who, SPECIAL.get(kind))
        k = {"Shot": "shot", "Save": "save", "EpicSave": "save", "Assist": "assist", "Demolish": "demo"}.get(kind)
        if k:
            self.statfeed.append({"k": k, "p": who, "v": other, "team": self.players[who]["team"], "clock": self.clock or [300, 0], "rt": elapsed})
        if kind in ("Shot", "Goal"):
            self.shot(who, self.start + elapsed)
        if kind not in ("Goal", "MVP", "Win"):
            self.note(k or "extra", d.get("Type") or kind, who, other)
        if k == "demo" and other in self.players:
            self.players[other]["deaths"] += 1

    def count(self, who, field):
        if who and field:
            self.extra.setdefault(who, Counter())[field] += 1

    def me(self):
        return self.targets.most_common(1)[0][0] if self.targets else None

    def summary(self):
        """The same shape a replay gives, with None for everything the feed does not hold."""
        if not self.begun or not self.players or not self.score or self.playlist in OFFLINE:
            return None
        winner, left, guess = self.winner, False, False
        if winner is None:
            a, b = self.score
            if a != b and (self.overtime or (self.clock and self.clock[0] == 0)):
                winner = int(b > a)
            elif a != b and self.me() and not self.stale:
                winner, guess = int(b > a), True  # a forfeit can end the feed with no result: the side behind gave up
            elif self.me() and not self.stale:
                winner, left = 1 - self.players[self.me()]["team"], True  # leaving counts as a loss
        early = bool(self.ended and not self.overtime and self.end_clock and self.end_clock[0] > 1)
        paired = len(self.steps) == len(self.goals)  # the scoreboard is right about own goals
        events, run = [], [0, 0]
        for i, g in enumerate(self.goals):
            team = self.steps[i][0] if paired else g["team"]
            if team not in (0, 1):
                continue
            run[team] += 1
            events.append({"k": "goal", "rt": g["rt"], "team": team, "p": g["p"], "clock": g["clock"], "score": list(run),
                           "speed": round(g["speed"] / 0.036), "tags": [], "at": g["at"], "you": g["you"]})
        events = sorted(events + self.statfeed, key=lambda e: e["rt"])
        length, players = max(self.play, 1), []
        longest = max(p["on"] for p in self.players.values())
        for pid, p in self.players.items():
            if longest and not p["on"]:  # joined after the last play, such as a bot filling a leaver's place
                continue
            time_on = round(length * p["on"] / longest, 1) if longest else length
            t, amount, empty, full, fast = p["boost"]
            s = {k: p[k] for k in COUNTERS}
            s.update(deaths=p["deaths"], time=time_on, shooting_pct=round(100 * p["goals"] / p["shots"], 1) if p["shots"] else 0)
            if t > 20:
                s.update(avg_boost=round(amount / t, 2), pct_zero_boost=round(100 * empty / t, 2),
                         pct_full_boost=round(100 * full / t, 2), pct_supersonic=round(100 * fast / t, 2))
            m = self.moved.get(pid)
            if m and m[0] > 20:
                s.update(avg_speed=round(m[1] / m[0] / 0.036, 1), pct_slow=round(100 * m[2] / m[0], 2), powerslides=len(self.slides.get(pid, [])))
            if sum(self.held) > 20:
                s.update(held=round(100 * self.held[p["team"]] / sum(self.held), 1), on_ball=round(self.own.get(pid, 0), 1))
            s.update({f: self.extra.get(pid, {}).get(f, 0) for f in SPECIAL.values()})
            players.append({"id": pid, "name": p["name"], "team": p["team"], "platform": pid.split(":")[0], "mvp": p["mvp"], "s": s})
        return {"id": f"live-{self.guid}", "guid": self.guid, "live": True, "left": left, "guess": guess, "title": "", "epoch": int(self.start),
                "playlist": PLAYLISTS.get(self.playlist, f"Playlist {self.playlist}"), "mode": MODES.get(self.playlist, "Soccar"),
                "size": self.size, "map": names.map_name(self.arena), "season": None, "duration": round(length, 1),
                "overtime": self.overtime, "forfeit": early or guess, "score": self.score, "winner": winner, "players": players, "events": events,
                "hits": self.hits, "log": [x for x in self.log if x["k"] in ("extra", "bar")]}

    stale = False


class Recorder:
    """Turns feed messages into finished matches. `save` gets each summary; it can be called twice for one match."""

    def __init__(self, save, raw_dir=None, slot="board"):
        self.slot, self.shown = slot, 0
        self.save, self.raw_dir = save, raw_dir
        self.match, self.last, self.done, self.raw, self.raw_state, self.flushed = None, None, set(), None, 0, 0

    def handle(self, msg, now):
        name, d = msg.get("Event"), msg.get("Data")
        if isinstance(d, str):
            d = json.loads(d)
        guid = d.get("MatchGuid") if isinstance(d, dict) else None
        if not name or (isinstance(d, dict) and self.saved_replay(name, d, guid, now)):
            return
        if not guid:  # training and menus have no match id
            return
        m = self.match
        if guid in self.done and not (m and m.guid == guid):
            return  # a finished match again: its teardown, or its saved replay being watched
        if not m or m.guid != guid:
            if m:
                self.close()
            m = self.match = Match(guid, now)
            self.last = None
        m.seen = now
        self.keep_raw(m, name, d, now)
        if name == "PlayerJoined" and not m.begun and not m.clock:
            m.lobby = True  # we were here as it filled up, so a clock before the first countdown is the lobby's
        if name in STARTS and not m.begun or name == "MatchInitialized" and not m.goals and not m.ended:  # started late, in the middle of a lobby
            m.begin(now)
        elapsed = round(now - m.start, 1)
        if name == "UpdateState":
            gap = min(now - self.last, 1) if self.last else 0
            self.last = now
            m.state(d, now, gap)
        elif name == "MatchDestroyed":
            # After a private game the old lobby's teardown can carry the next match's id.
            if m.begun:
                self.close()
            else:
                self.match = None
        elif name == "ClockUpdatedSeconds":
            m.tick(d)
        elif name == "GoalScored" and d.get("Scorer"):
            m.begun = True
            m.goal(d, elapsed)
        elif not m.begun:
            pass
        elif name == "BallHit":
            m.hit(d, now)
        elif name == "CrossbarHit":
            if m.in_play:
                who = m.ref((d.get("BallLastTouch") or {}).get("Player"))
                m.note("bar", "Hit the crossbar", who)
                m.count(who, "o_crossbar_hits")
        elif name == "RoundStarted":
            m.in_play = not m.ended
        elif name == "StatfeedEvent":
            m.feed(d, elapsed)
        elif name in ("MatchPaused", "GoalReplayStart"):
            m.in_play = False
        elif name == "MatchUnpaused":
            m.in_play = True
        elif name == "MatchEnded" and not m.ended:
            m.ended, m.in_play = True, False
            m.winner = d.get("WinnerTeamNum") if d.get("WinnerTeamNum") in (0, 1) else None
            self.store(m)
        self.show()

    def saved_replay(self, name, d, guid, now):
        """A replay opened in the game sends the same events as a match, and must not be recorded as one."""
        game = d.get("Game") if name == "UpdateState" else None
        frame = game.get("Frame") if isinstance(game, dict) else None
        if name == "ReplayCreated":
            link.update(created=now, replay=None, file=None)
        elif frame is None:
            return False
        else:
            link["replay"] = {"at": now, "frame": frame, "slots": {player_id(p): p.get("Shortcut") for p in d.get("Players") or []}}
        if guid:
            self.done.add(guid)
            if self.match and self.match.guid == guid:
                self.match = None
                if self.raw:
                    self.raw.close()
                    self.raw = None
                    self.raw_path.unlink(missing_ok=True)
                self.show()
        return True

    def store(self, m):
        s = m.summary()
        if s:
            self.save(s)

    def close(self, stale=False):
        m, self.match = self.match, None
        if m:
            m.stale = stale
            if m.begun:
                self.done.add(m.guid)
                self.store(m)
                if m.playlist not in OFFLINE and m.score:
                    link[self.slot] = m.board(m.seen, over=True)
        if self.raw:
            self.raw.close()
            self.raw = None
        self.show()

    def idle(self, now):
        if self.match and now - self.match.seen > IDLE:
            self.close(stale=True)

    def refresh(self, now):
        """Update the live screen up to ten times a second."""
        m = self.match
        if m and m.begun and m.playlist not in OFFLINE and abs(now - self.shown) >= 0.1:
            self.shown = now
            link[self.slot] = m.board(now)

    def show(self):
        if self.slot != "board":
            return
        m = self.match
        status["live"] = {"score": m.score, "ended": m.ended} if m and m.begun and m.score and m.playlist not in OFFLINE else status["live"] and {"score": None}

    def keep_raw(self, m, name, d, now):
        """Keep the last five matches' messages (states thinned to one a second) to trace a wrong result."""
        if not self.raw_dir or (name == "UpdateState" and now - self.raw_state < 1):
            return
        if name == "UpdateState":
            self.raw_state = now
        if not self.raw:
            self.raw_dir.mkdir(parents=True, exist_ok=True)
            for old in sorted(self.raw_dir.glob("*.ndjson.gz"), key=lambda p: p.stat().st_mtime)[:-4]:
                old.unlink()
            safe = "".join(c for c in m.guid if c.isalnum())[:40]
            self.raw_path = self.raw_dir / f"{int(now)}-{safe}.ndjson.gz"
            self.raw = gzip.open(self.raw_path, "at", encoding="utf-8")
        self.raw.write(json.dumps({"t": round(now, 2), "Event": name, "Data": d}) + "\n")
        if now - self.flushed > 10:  # so closing the app loses seconds, not the match
            self.flushed = now
            self.raw.flush()


class Splitter:
    """The feed is JSON objects with nothing between them."""

    def __init__(self):
        self.text, self.decode, self.json = "", codecs.getincrementaldecoder("utf-8")("replace"), json.JSONDecoder()

    def add(self, data):
        self.text += self.decode.decode(data)
        at, out = 0, []
        while True:
            at = self.text.find("{", at)
            if at < 0:
                self.text = ""
                return out
            try:
                obj, at = self.json.raw_decode(self.text, at)
            except json.JSONDecodeError:
                nxt = self.text.find('{"Event"', at + 1)
                if nxt > 0:  # another message follows, so this one is damaged rather than unfinished
                    at = nxt
                    continue
                self.text = self.text[at:]
                return out
            out.append(obj)


def _reader(sock, q):
    """Only empties the socket: a listener that falls behind can stall the game."""
    try:
        while data := sock.recv(1 << 18):
            try:
                q.put_nowait((time.time(), data))
            except queue.Full:
                pass
    except OSError:
        pass
    while True:
        try:
            return q.put(None, timeout=5)
        except queue.Full:
            continue


report = print  # where a surprise in the game's messages is written down


def listen(save, raw_dir):
    """Stay connected to the game for as long as the app runs."""
    rec = Recorder(save, raw_dir)
    while True:
        try:
            sock = socket.create_connection(("127.0.0.1", PORT), 3)
        except OSError:
            status["live"] = None
            rec.idle(time.time())
            time.sleep(5)
            continue
        sock.settimeout(None)
        q, split, warned = queue.Queue(4000), Splitter(), False
        status["live"] = {"score": None}
        link["sock"] = sock
        threading.Thread(target=_reader, args=(sock, q), daemon=True).start()
        while True:
            try:
                item = q.get(timeout=30)
            except queue.Empty:
                rec.idle(time.time())
                continue
            if item is None:
                break
            rec.idle(item[0])
            for msg in split.add(item[1]):
                try:
                    rec.handle(msg, item[0])
                except Exception as e:  # a surprise in one message must not end the recording
                    if not warned:
                        report(f"Live recording skipped a message: {type(e).__name__}: {e}")
                    warned = True
                link["match"] = rec.match
            rec.refresh(item[0])
        link.update(sock=None, replay=None, file=None, match=None)
        sock.close()
        status["live"] = None  # an open match stays open: the game may reconnect to it
        time.sleep(2)


_demo = Counter()


def pace(speed):
    """How fast the playback runs. Can change while it's running."""
    _demo["speed"] = speed if speed in (1, 2, 4) else 4


def play_back(raw_dir, speed=4):
    """Run the newest recorded match through the live screen again. Nothing is saved and nothing is sent to the game.
    Returns the match's id, or None when nothing is recorded."""
    files = sorted(raw_dir.glob("*.ndjson.gz"), key=lambda p: p.stat().st_mtime, reverse=True)
    files = [f for f in files if not (link["match"] and link["match"].guid in f.name)]
    if not files:
        return None
    pace(speed)
    _demo["run"] += 1
    run = _demo["run"]

    def work():
        rec, last = Recorder(lambda _: None, slot="demo"), None
        link["demo"] = None
        try:
            with gzip.open(files[0], "rt", encoding="utf-8") as f:
                for line in f:
                    msg = json.loads(line)
                    if last is not None:
                        time.sleep(max(0, min(msg["t"] - last, 3 if link["demo"] else .01)) / _demo["speed"])  # no waiting through the lobby
                    if _demo["run"] != run:
                        return
                    last = msg["t"]
                    rec.handle(msg, last)
                    rec.refresh(last)
        except (OSError, EOFError, ValueError, KeyError):  # a recording cut off by a crash still plays up to there
            pass
        if _demo["run"] == run:
            rec.close()
    threading.Thread(target=work, daemon=True).start()
    return files[0].name.split(".")[0].rsplit("-", 1)[-1]

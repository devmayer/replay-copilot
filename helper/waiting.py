"""Listens to 6mans.com for queues filling up and for the player's own match, while the app is connected there.

It holds one quiet question open at a time. The site answers the moment something changes, or after a while if nothing does.
"""
import threading
import time

from helper import errors


class Waiting:
    def __init__(self, sender):
        self.sender, self.answer, self.got, self.lost = sender, None, 0, False

    def view(self):
        """For the app's own page. `now` is the site's clock, so countdowns match the website."""
        key = self.sender.data["site"]["key"]
        if not key or not self.answer or self.lost:
            return {"url": self.sender.view()["url"], "on": False, "now": time.time(), "queues": [], "match": None}
        return {**self.answer, "url": self.sender.view()["url"], "on": True, "now": self.answer["now"] + time.time() - self.got}

    def look(self, key):
        """Ask once. Returns how long to wait before asking again."""
        code, answer = self.sender._ask(f"/api/lab/app/waiting?seen={self.answer['tag'] if self.answer else ''}", key)
        if key != self.sender.data["site"]["key"]:  # disconnected, or somebody else's, while it was asking
            self.answer = None
            return 0
        if code == 200 and isinstance(answer.get("queues"), list):
            self.answer, self.got, self.lost = answer, time.time(), False
            return 1
        if not self.lost:
            errors.note("6mans.com", answer.get("error") or "Can't reach 6mans.com to listen for queues.")
        self.lost = True  # better nothing than an old "Match found!"
        return 600 if code in (401, 403, 404) else 30

    def run(self):
        while True:
            key, rest = self.sender.data["site"]["key"], 3
            if key:
                try:
                    rest = self.look(key)
                except Exception as e:  # an extra, so it never takes the app down
                    errors.crash("6mans.com", e)
                    self.lost, rest = True, 60
            else:
                self.answer = None
            until = time.time() + rest
            while time.time() < until and self.sender.data["site"]["key"] == key:
                time.sleep(1)

    def start(self):
        threading.Thread(target=self.run, daemon=True).start()

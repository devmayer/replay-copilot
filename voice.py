"""The voice coach's recorded lines: one sound file per line, kept on this PC."""
import re

NAME = re.compile(r"[a-z]{2,20}-[0-9]{1,2}")
LIMIT = 2_000_000


def find(folders, name):
    """With no name, the lines that have a recording. Earlier folders win."""
    if not name:
        return {"clips": sorted({f.stem for d in folders if d.is_dir() for f in d.glob("*.clip") if NAME.fullmatch(f.stem)})}
    if NAME.fullmatch(name):
        for d in folders:
            if (d / f"{name}.clip").is_file():
                return (d / f"{name}.clip").read_bytes()
    return None


def save(folder, name, body):
    """An empty body removes the recording."""
    if not NAME.fullmatch(name) or len(body) > LIMIT:
        return {"error": "That recording can't be saved."}, 400
    folder.mkdir(parents=True, exist_ok=True)
    f = folder / f"{name}.clip"
    f.write_bytes(body) if body else f.unlink(missing_ok=True)
    return {"ok": True}, 200

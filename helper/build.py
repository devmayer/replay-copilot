"""Builds Replay Copilot.exe: one file with the app, its pages, and the parts of Python it needs inside.

Run with: python helper\\build.py (Python 3.14 on Windows, nothing else to install).
"""
import hashlib
import py_compile
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = Path(sys.base_prefix)
OUT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "Replay Copilot.exe"
VER = f"python{sys.version_info.major}{sys.version_info.minor}"
SKIP = {"test", "idlelib", "tkinter", "turtledemo", "ensurepip", "site-packages", "__pycache__", "pydoc_data", "venv", "lib2to3", "turtle.py", "asyncio", "multiprocessing", "sqlite3", "unittest", "curses", "dbm", "wsgiref", "xmlrpc", "_pyrepl", "xml", "concurrent", "zoneinfo"}
DLLS = ["_socket.pyd", "select.pyd", "_queue.pyd", "unicodedata.pyd", "zlib1.dll", "_bz2.pyd", "_lzma.pyd", "_ssl.pyd", "libssl-3.dll", "libcrypto-3.dll", "_ctypes.pyd", "libffi-8.dll"]  # ssl and crypto are for https; the last two ask Windows things
CSC = Path(r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe")  # comes with Windows


def needs(name, seen):
    """The pages the coach loads. The 3D viewer is loaded on demand elsewhere, so it stays out."""
    if name not in seen:
        seen.add(name)
        text = (ROOT / "static" / name).read_text(encoding="utf-8")
        for other in re.findall(r"""(?:from |URL\()'\./([\w./]+\.js)'""", text):
            needs(other, seen)
    return seen


def main():
    version = re.search(r'VERSION = "([\d.]+)"', (ROOT / "helper" / "coach.py").read_text(encoding="utf-8"))[1]
    assert f'AssemblyVersion("{version}.0")' in (ROOT / "helper" / "Coach.cs").read_text(encoding="utf-8"), "Coach.cs has another version"
    with tempfile.TemporaryDirectory() as t:
        app = Path(t) / "app.zip"
        with zipfile.ZipFile(app, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            lib = Path(t) / "lib.zip"
            with zipfile.ZipFile(lib, "w", zipfile.ZIP_DEFLATED) as l:
                for f in sorted((BASE / "Lib").rglob("*.py")):
                    rel = f.relative_to(BASE / "Lib")
                    if not SKIP & set(rel.parts):
                        py_compile.compile(str(f), str(Path(t) / "x.pyc"), dfile=str(rel), doraise=True, invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH)
                        l.write(Path(t) / "x.pyc", rel.with_suffix(".pyc").as_posix())
            z.write(lib, f"{VER}.zip")
            for name in ("pythonw.exe", f"{VER}.dll", "vcruntime140.dll", "vcruntime140_1.dll", "LICENSE.txt"):
                z.write(BASE / name, f"{'PYTHON-LICENSE.txt' if name == 'LICENSE.txt' else name}")
            for name in DLLS:
                z.write(BASE / "DLLs" / name, f"{name}")
            z.writestr(f"{VER}._pth", f"{VER}.zip\n.\n")
            for name in ("coach.py", "sender.py", "picker.py", "waiting.py", "errors.py"):
                z.write(ROOT / "helper" / name, f"helper/{name}")
            for name in ("live.py", "names.py", "voice.py", "ballchasing.py", "epiclink.py", "epic_codes.json"):
                z.write(ROOT / name, f"{name}")
            for name in sorted(needs("helper.js", set())) + ["ticker.js", "helper.html", "style.css", "site.css", "icon.svg", "lab.svg", "background.js"]:
                if f"static/{name}" not in z.namelist():
                    z.write(ROOT / "static" / name, f"static/{name}")
            for f in sorted((ROOT / "helper" / "voice").glob("*.clip")):
                z.write(f, f"voice/{f.name}")
        mark = Path(t) / "version"
        mark.write_text(hashlib.sha256(app.read_bytes()).hexdigest()[:12])
        refs = [f"/r:{r}.dll" for r in ("System.Windows.Forms", "System.Drawing", "System.IO.Compression", "System.IO.Compression.FileSystem")]
        subprocess.run([CSC, "/nologo", "/target:winexe", "/platform:x64", "/optimize", f"/out:{OUT}", f"/win32icon:{ROOT / 'helper' / 'icon.ico'}",
                        f"/resource:{app},app.zip", f"/resource:{mark},version", *refs, ROOT / "helper" / "Coach.cs"], check=True)
    print(f"{OUT.name}: {OUT.stat().st_size / 1e6:.1f} MB")


main()

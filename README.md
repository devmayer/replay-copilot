# Replay Copilot

A small Windows app that runs next to Rocket League. It shows live stats while you play, and can send the replays you save to [6mans.com](https://6mans.com/lab). This is the app's full source, so you can see exactly what it does. The website's code isn't here.

How to set it up, with pictures: **[devmayer.github.io/replay-copilot](https://devmayer.github.io/replay-copilot/)**

## What it does

- **Live stats.** It reads the official Rocket League Stats API on your own PC: score, boost, speed, touches and events. Those numbers stay on your PC.
- **Sends replays, only if you connect it.** When you press Save Replay, it sends private and ranked matches to your 6mans account. You choose who can see the ranked ones.
- **Uploads to ballchasing.com, only if you turn it on,** with your own key.
- **Gets your recent replays directly from Epic, only if you turn it on.** You sign in on Epic's website, the app asks Rocket League's servers for your last 20 matches, and you pick what uploads to 6mans.com and ballchasing. This is unofficial and not supported by Epic or Rocket League. The app says so first. Everything else works without it.

## What it changes on your PC

- It turns on the Stats API in Rocket League's own settings file (`TAStatsAPI.ini`), and keeps a copy of the file as it was.
- It unpacks itself and keeps its settings in `%LOCALAPPDATA%\Replay Copilot`, with its log next to them.
- It opens a page at `http://127.0.0.1:8713` that only your PC can reach.

It doesn't touch the game's memory or files other than that setting, never sees your Epic or Steam password, and doesn't start with Windows. If you connect Epic, the sign-in is kept on your PC, locked to your Windows account. After a game update, it reads the game's new version numbers from [dank/rlapi](https://github.com/dank/rlapi) on GitHub.

## Build it yourself

You need Windows and Python 3.14. Nothing else is installed or downloaded.

```
python helper\build.py
```

This makes `Replay Copilot.exe`. Your file won't be byte for byte the same as the one on the website, which also has recorded voice lines in it.

## Where things are

| File | What it does |
| --- | --- |
| `helper/Coach.cs` | Starts the app, and the icon by the clock |
| `helper/coach.py` | The app's own page and settings |
| `helper/sender.py` | Finds saved replays and sends them |
| `helper/picker.py` | Lists recent matches and sends the ones you tick |
| `helper/waiting.py` | Asks 6mans.com if a queue or match is on |
| `helper/errors.py` | The app's log |
| `epiclink.py` | The Epic sign-in, and the questions to Rocket League's servers |
| `epic_codes.json` | The game's version numbers and public client values, from dank/rlapi |
| `live.py` | Reads the game's live data |
| `ballchasing.py` | Uploads to ballchasing.com |
| `static/` | What you see on screen |

## Versions

Version numbers follow [Semantic Versioning](https://semver.org). What changed is in [CHANGELOG.md](CHANGELOG.md), and each version has a tag and a release.

## License

[MIT](LICENSE). How to talk to Rocket League's servers comes from [dank/rlapi](https://github.com/dank/rlapi), also MIT: see [THIRD-PARTY.md](THIRD-PARTY.md).

Not made by or connected to Psyonix, Epic Games or Microsoft.

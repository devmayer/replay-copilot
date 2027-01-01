# Rules for working on this code

For AI agents, and useful to people too. Each rule has its reason, so you can tell when it applies.

## Never

- **Never commit or print a key, a token or a saved sign-in.** This repository is public, and history keeps what was deleted.
- **Never send anything anywhere the player didn't connect.** 6mans.com, ballchasing and Epic are each off until they turn them on.
- **Never ask Epic or Rocket League's servers for anything while the game is open.** It could kick the player out of their match. Only ask when
  they press a button, and never in quick succession.
- **Never touch the game's memory or files,** except the one Stats API setting, and keep a copy of that file.
- **Don't change the app just to get past a virus scanner.** If one complains, send the file to them and fix what's real.
- **Never tell anyone to turn off their virus protection.**
- **Never fake a number.** If the game doesn't tell us something, leave it out or say so.

## Every change

- Add it to `CHANGELOG.md` and update the guide in `docs`. Each release links to the guide.
- Version numbers follow Semantic Versioning. `VERSION` in `helper/coach.py` and `AssemblyVersion` in `helper/Coach.cs` must match; the build checks.
- Build it with `python helper\build.py` and try the real `.exe`. Some things only break once it's packed.
- No new dependencies. It's Python's standard library and plain JavaScript, so the file stays small and easy to check.

## Good to know

- Closing the window closes the app, unless the player chose to keep it running. Uploads under way finish first.
- Starting with Windows is off until they tick it.
- During a match the app shares a PC with the game. Keep it light, and do less when its window is hidden.
- The page is only reachable from the player's own PC, and refuses requests from other websites. Keep both.
- Plain, short sentences.

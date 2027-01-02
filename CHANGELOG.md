# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com), and version numbers follow [Semantic Versioning](https://semver.org).

This file covers the Windows app and [6mans.com](https://6mans.com). App versions have a number. Website updates have a date.

## Website - 2027-01-01

### Added

- 6mans.com: no more account codes where a player's name should be.
- App guide: new pictures, more than twice as sharp, showing version 1.5.2.
- Match pages: the stats beside the 3D view can be dragged wider or narrower.
- Match pages on 6mans.com: everyone's rank before and after a ranked match, sent by the app when Epic is connected.
- App: one big button that gets your recent matches from Epic and uploads them.
- 3D viewer: a row of buttons along the top that opens every window in one click.
- 3D viewer: boost meters for all players, open from the start together with the camera settings.
- 3D viewer: trails behind supersonic cars.
- 3D viewer: click the picture to play or pause.
- GitHub: pictures of the features in both repositories, in sections that open with a click.
- 3D viewer: a menu with windows you can drag (camera, scoreboard, playback, event list, shot chart, boost pickups, kickoffs, player and team stats).
- 3D viewer: timeline markers with counts, and timeline views for threat, possession, half control, third control and boost lead.
- 3D viewer: a slider for the size of the menus, touch rings and field thirds.
- Contact support: people who aren't signed in tick a Cloudflare box first, to keep spam out.
- Contact support: a form at the bottom of every page. The bot sends it to mayor on Discord.
- Icons on buttons, on the website and under the bot's Discord messages.
- Rank pictures, MMR and what each ranked match changed, in Recap, sessions and game lists.
- Links to the same match on 6mans and on ballchasing.
- Ranked ranks next to the 6mans ones, each with a graph and the newest results.
- My games: separate stats for 6mans, ranked and everything else.
- My stats: a wins minus losses graph, and the stats where opponents have the edge.
- Kickoffs: a map from above and from the side, with ball speed, height and time to the ball.
- Boost routes: a clearer map with a table.
- Mechanics on match pages: clears, centers, aerial hits, kickoff first touches and epic saves.
- Shot map with direction and height, and a table beside it.
- Ranked Leaders, and comparing any two players.

### Changed

- 3D viewer: the ball keeps its size next to the cars from far away, with a slider to change it. The menus are 115% by default.
- Players page: smaller cards, highlights and sorting, and one Leaders tab for 6mans and ranked.
- 3D viewer: Highlights, Copy link and Stats are in the top row, which uses the full width.
- 3D viewer: new windows open in free space and in front. When there's no room, the one used longest ago closes.
- 3D viewer: new, softer sounds for hits, goals, demos and boost.
- 3D viewer: near-black background, better lighting, sharper shadows and a sharper picture. Name tags and players are pills that show boost.
- 3D player: a bigger boost gauge at the bottom right, and everything on screen grows with the window.
- Wins against losses shows two bars per stat.
- What to work on has a new order, and no longer counts balls you won as mistakes.
- The voice coach talks less by default.
- The leaderboard shows one Discord join and one sign in when you aren't signed in.

### Fixed

- 3D viewer: cars no longer surge back and forth, and demoed cars disappear until they're back.
- Brown boxes around stats.
- App: closing the window quits at once. Before, its icon stayed by the clock for several seconds.
- Session pages: the goals map collapsed on wide screens.
- Staff log: changes made by Claude said "Unknown".
- The ball spun far too fast in the 3D player.

## App, unreleased

Being tested, not available yet.

### Added

- **Upload this match**: one button above the final score. A saved replay goes right away. Any other comes from Epic by itself once Rocket League is closed, and signing in to Epic is part of the same step. Several matches can wait at once.
- Live match: up to 7 columns, and an Everything layout that shows every card.
- Help: opens the support form with the app's version filled in.
- Pick from your last 20 matches and send them, with a link to each place they went.
- Choices for starting with Windows, and for whether closing the window quits the app.
- A Windows notification when replays are sent or something goes wrong.
- More panels you can place on the live match page.
- Icons on the buttons and headings.

### Changed

- New layout: one centered column with the live match at the top. Sending replays and the Epic list come after it.
- One Settings panel in place of Log, Options, Setup and the folded settings under each place.
- The moving background stops during a match, and the app asks for less while its window is hidden.

### Fixed

- Live match: cards use the full width of the window and line up, and their text shrinks instead of being cut off.
- Playing back your last match.
- Some replays from Epic weren't sent.

## [1.0.0] - 2027-01-01

First public version.

### Added

- Live stats while you play, from Rocket League's own Stats API.
- Sending saved private and ranked matches to 6mans.com, and every saved match to ballchasing.com. Each is off until you connect it.
- An optional Epic sign-in that lists your recent matches, so you can pick which ones to upload.
- A first-time setup where every step can be skipped. What you skip stays off the main page.
- A log, and a light that shows if the Stats API is working.

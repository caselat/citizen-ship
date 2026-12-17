<p align="center"><img src="assets/banner.png" alt="Citizen-Ship. Rights: none. Valid until: 30k. Citizenship pending since 2012." width="720"></p>

# Citizen Ship

A Star Citizen companion for hauling, trading and loadouts.

- **Deliveries**: plan hauling contracts. Which ones to take together, the stop order, and which ship. The desktop app can also read contracts off the game screen and add the ones you accept.
- **Trade**: the best commodity runs from current prices, sized to your ship and budget. Plan a run, log what you actually bought, and fill leftover space at each stop.
- **Loadout**: each ship's weapons as sold, damage figures, and where to buy parts.

## Getting started

1. **Add your ships.** Open Settings and tick the ships you own under Fleet.
2. **Add your custom parts.** If you've swapped parts on a ship, set them in Loadout to keep track of what's on it.
3. **Accept a job (desktop app).** You'll hear beeps when the app sees the contract. Stay on the contract screen until they finish, so everything gets captured.

## Tips

- **It all runs on your PC.** Nothing phones home and no outside services are used, except to pull game data: ships and places from the [Star Citizen Wiki](https://api.star-citizen.wiki), prices from [UEX](https://uexcorp.space).
- **Got a touch screen?** Turn on **Keep game focused** in Settings and you can tap the app on a second monitor without alt-tabbing out of Star Citizen. I use a Corsair Xeneon Edge and it works perfectly there.
- **Locked out of the window?** While Keep game focused is on, the app can't be clicked into from the desktop. Right-click its tray icon by the clock to turn it off.
- **Trade, first run.** Set your ship and "I can spend" before anything else. Every number depends on them.
- **Trust the kiosk over the app.** Stock numbers online are unreliable, so type what the terminal really has into "For sale here".
- **Tidy the Trade tab.** Right-click a column heading to hide it. Click a section heading to fold it.
- **Back up.** Use Export in Settings, especially on the web version, where your data lives in the browser.
- **Game installed somewhere else?** Point the app at your Game.log in Settings.

## About this project

A vibecoded fan project, built for fun with a lot of help from AI. It's a hobby, not what I do for a living, so there's no support: please don't @ or message me for help. Use it as it is.

Unofficial. Not affiliated with Cloud Imperium Games. Ship data from [api.star-citizen.wiki](https://api.star-citizen.wiki), prices from [UEX](https://uexcorp.space).

## Privacy and the game

- **It never touches the game.** It doesn't inject into StarCitizen.exe, read game memory, or send keys or clicks to the game.
- **Game.log is only read**, never changed, to see which contracts you accept and where you are.
- **Screen capture uses Windows' own capture**, the same kind OBS uses, and only when you press Capture or have auto capture or Live view on.
- **Text is read on your PC.** Screenshots are deleted after reading, unless you turn on Debug mode, which keeps the last few.
- **It only connects to** the Star Citizen wiki (ships, places) and UEX (prices). No analytics, no accounts, nothing sent about you.

The web version does none of the reading above: it only fetches the same wiki and price data.

## Use it in your browser

**[caselat.github.io/citizen-ship](https://caselat.github.io/citizen-ship/)**: nothing to install. Trading, planning and loadouts all work. Prices refresh every hour. Your data stays in your browser (use Export in Settings to keep a copy). Reading contracts off the screen and following Game.log need the desktop app.

## Download (Windows)

- **[Citizen-Ship.exe](https://github.com/caselat/citizen-ship/releases/latest/download/Citizen-Ship.exe)**: one file, nothing to install. Double-click to run. It takes a few seconds to open.
- **[Citizen-Ship-Setup.exe](https://github.com/caselat/citizen-ship/releases/latest/download/Citizen-Ship-Setup.exe)**: installs with desktop and Start menu shortcuts, and opens faster.

Both are the same app and share your saved data. Older versions are under [releases](https://github.com/caselat/citizen-ship/releases).

The files aren't signed, so Windows may warn about an unknown publisher: choose **More info**, then **Run anyway**.

# Run from source

Plain HTML, CSS and JavaScript inside Electron. No framework, no build step for the app itself.

    npm install      once, while online
    npm start        run the app
    npm test         run the logic tests (no window, no internet)

After editing a file in `src/`, press Ctrl+R in the app window to reload. After editing `main.js`, `preload.js`, `sync.js` or `ocr/`, quit and start again.

## Where things are

| File | What it does |
|---|---|
| `src/app.js` | The interface: tabs, tables, dialogs. |
| `src/index.html`, `src/styles.css` | Page shell and styling. |
| `src/web-api.js` | Stands in for the desktop app when the page runs in a browser. |
| `src/core/planner.js`, `scoring.js` | Deliveries: which offers to take together, the stop order and the ship. |
| `src/core/parser.js` | Turns text read from a contract screenshot into contract fields. |
| `src/core/gamelog.js` | Reads Game.log: accepted contracts and where you are. |
| `src/core/locations.js` | Matches place names and measures quantum distance. |
| `src/core/trade.js` | Trade: runs, chains and filling the hold from prices. |
| `src/core/routemap.js` | The route maps. |
| `src/core/loadout.js` | Ship loadouts and the gun recommendations. |
| `src/core/cargogrids.js`, `holdview.js` | Cargo grids and the drawing of the hold. |
| `src/core/catalogue.js`, `missions.js`, `glyphs.js` | Ship records, contract reputation, cargo colours. |
| `main.js` | Window, tray icon, saved data, screen capture, text reading. |
| `sync.js` | Fetches ships, places, prices and loadouts. |
| `preload.js` | The list of things the window may ask `main.js` to do. |
| `ocr/` | Text readers: Windows built-in, with Tesseract as the fallback. |
| `scripts/build-web.js` | Builds the browser version. GitHub runs it on every change and every hour for prices. |
| `test/run-tests.js` | Tests for the core files. Add a test with every logic change. |

Saved data lives in the app's user-data folder as `state.json` (Windows: `%APPDATA%\citizen-ship`).

## Rules for editing this project

- Ship and place data come from https://api.star-citizen.wiki, prices from UEX. Do not invent endpoints or field names.
- Never fabricate game values. Unknown stays blank.
- No CDN links and no new dependencies without a reason.
- Keep `src/core/` free of anything that needs a window or Electron, so `npm test` keeps working.
- Credit: the wiki's terms ask for credit and do not permit commercial use.

## How time is estimated

Quantum travel is route distance divided by the ship's quantum speed, from starmap positions. Trade adds fixed allowances on top: a few minutes per flight and per stop, a jump between systems, and seconds per box loaded (yours to set). If a place has no known position, the time is left out.

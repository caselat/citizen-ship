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

Plain HTML, CSS and JavaScript inside Electron. No framework, no build step. Runs on Mac and Windows.

## Set up once, while you have internet

1. Install Node.js (the LTS version) from https://nodejs.org if `node -v` prints nothing.
2. In a terminal, in this folder:

       npm install
       npm run check-offline
       npm start

   `npm install` downloads everything, including the app runtime, and on a Mac
   builds the Apple Vision text reader (needs Xcode).
   `check-offline` must end with "Ready to work offline."
3. In the app, open Settings and let the sync finish. Tick your ships under Fleet.

After that, nothing needs a connection except the Sync Ships button.

## Everyday use

    npm start        run the app
    npm test         run the logic tests (no window, no internet)

After editing a file in `src/`, press Cmd+R (Ctrl+R on Windows) in the app
window to reload. After editing `main.js`, `preload.js` or `ocr/`, quit and
run `npm start` again.

## Where things are

| File | What it does |
|---|---|
| `src/core/scoring.js` | The recommendation algorithm. Pure logic, covered by tests. |
| `src/core/parser.js` | Turns text read from a contract screenshot into contract fields. |
| `src/core/catalogue.js` | Maps wiki API ship records to the app's ship records. |
| `src/core/planner.js` | Picks which offers to accept together, the stop order and the ship. |
| `src/core/locations.js` | Matches screenshot text to real location names, and measures quantum distance. |
| `src/core/missions.js` | Looks up reputation for a contract by its title and rank. |
| `src/core/glyphs.js` | The visual code: cargo colours and the hold drawn as bars. |
| `src/core/loadout.js` | Ship weapon loadouts: maps wiki vehicle and item records to what the Loadout tab shows. |
| `src/app.js` | The interface: tabs, tables, the contract dialog. |
| `src/index.html`, `src/styles.css` | Page shell and styling. |
| `main.js` | Window, saved data, ship sync, clipboard, text recognition. |
| `preload.js` | The list of things the window may ask `main.js` to do. |
| `ocr/` | Text readers: Apple Vision (Mac), Windows built-in, Tesseract fallback. |
| `test/run-tests.js` | Tests for the core files. Add a test with every logic change. |
| `checks/` | A separate checker that feeds fake contracts through the app. See `checks/README.md`. |
| `scripts/make-launcher.sh` | Mac only: builds a double-click `Citizen Ship.app` launcher for this folder. |

Saved data lives in the app's user-data folder as `state.json`
(Mac: `~/Library/Application Support/citizen-ship/`).
Data from the old name is copied across automatically on first launch.

## Rules for anyone (or any model) editing this project

- Ship data comes from https://api.star-citizen.wiki/api/vehicles. Field names
  in `catalogue.js` and `main.js` were checked against live responses. Do not
  invent endpoints or field names. If a field is not confirmed, leave it null.
- Never fabricate game values. Unknown stays blank and gets a visible note.
- No CDN links and no new dependencies without a reason: the app must run offline.
- Keep `src/core/` free of anything that needs a window or Electron, so
  `npm test` keeps working.
- Credit: ship data from api.star-citizen.wiki. Their terms ask for credit and
  do not permit commercial use.

## Offline reference data

    npm run fetch-reference     (run while online)

`reference/` is not stored in the repository, so run this once after cloning.
The checker in `checks/` needs it. `npm test` and the app itself do not.

Saves the full API specification and sample records into `reference/`.
`reference/MANIFEST.md` lists what downloaded and what failed. When working
offline, use those files as the only source of truth for API routes and
field names.

## Loadouts

The Loadout tab shows a ship's weapon positions, what is fitted as sold, the
damage figures and where to buy each part. A loadout is fetched for one ship
at a time (`GET /api/vehicles/{uuid}`, then `GET /api/items/{uuid}` for each
distinct weapon and missile) and saved, so it works offline afterwards.

All damage figures are the wiki's own. `loadout.js` only cross-checks them:
burst is damage per shot times shots a minute divided by 60, and the positions
add up to the ship totals. `test/fixtures/loadouts.js` holds two real loadouts
(M80 and Avenger Stalker), and the tests compare them with the figures shown
by erkul.games on the same day.

"Fit it for a goal" recommends guns. The gun list is one request
(`GET /api/items?filter[classification]=Ship.Weapon.Gun`). Fit is judged on the
gun's own slot from the ship's port records, never on the mount: the slot must
be editable and untagged, the gun untagged, and the size inside the slot's
range. Each goal is one rule on one field (see `GOALS` in `loadout.js`).
Mounts, turrets and missiles are left as fitted, and power draw is not checked.

## How time is calculated

Time is quantum travel only: route distance divided by the ship's quantum
speed. Distance comes from starmap positions (`/api/locations/positions`).
Loading, unloading and docking are deliberately not estimated, because they
depend on the player. If a location cannot be matched or has no position, the
time is shown as unknown. Never substitute a made-up number.

## Known gaps

- Windows text reader (`ocr/win-ocr.ps1`) has not been run on a real PC yet.
- The Tesseract fallback misreads glowing game text badly. It is a last resort.
- Quantum time uses each ship's stock quantum drive speed from the API. Fitted
  drives are not modelled yet.
- Across systems, the jump tunnel itself adds no time or distance yet.
- Position units are assumed to be metres. Check one route against the in-game
  starmap before trusting the numbers.
- Operating cost is quantum fuel quantity, not aUEC.
- No parts matrix or live screen capture yet.

# Checks

A checker for Citizen Ship. Separate from `npm test` and never loaded by the app.

    node checks/run-checks.js

- `fake-contracts.js`: sixteen made-up contracts. Place and cargo names are real (from `reference/`). Rewards, amounts and wording are invented to probe the reader.
- `run-checks.js`: lays each one out like the in-game screen, runs it through the app's own reader, matcher, planner and scorer, and compares the result with what the contract says.
- `last-report.txt`: the latest result.

A line marked PROBLEM is a finding to look at, not a broken checker. Nothing here has been fixed in the app.

Limits: it does not open the window, read real screenshots, or run the save step in `src/app.js`. The place list is a partial stand-in too: it is the 1,200 names saved in `reference/` (6 of 11 pages), not the list the app syncs, so a place may match differently in the real app. Starmap positions, the jump link and ships named "TEST" are test-only, because `reference/` has no positions. Planning checks prove the rules are kept (hold never overfull, load before unload, credits add up). They do not prove a route is the shortest or a time is right. It reads only this folder and never touches saved data.

## Also here

- `screenshots/`: 28 fake contract pictures and `EXPECTED.md`, the right answer for each.
- `reads/`: while this folder exists, the app saves what it read from every screenshot here (reader, seconds, each line with its position). Delete the folder to switch that off.
- The slow timed planning checks run only with `CHECK_TIMED=1 node checks/run-checks.js`.
- `.time28.js` is an empty file left by mistake. It is safe to delete.

The files as they were before the fixes of 24 Nov are in `_before_checker_fixes_2026-11-24/` at the top of the project.

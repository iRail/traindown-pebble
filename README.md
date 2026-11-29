# Traindown for Pebble

![Traindown: train countdowns in Belgium, the Netherlands, France and Finland](docs/store/banner-international-720x320.png)

A train countdown app inspired by [iRail Traindown](https://github.com/iRail/fitbit-traindown) and NextTrain. One installable bundle supports **Flint (Pebble 2 Duo, 144 × 168 monochrome)**, **Emery (Pebble Time 2, 200 × 228 color)** and **Chalk (Pebble Time Round, 180 × 180 round color)** and **Gabbro (Pebble Round 2, 260 × 260 round color)**. The Time 2 uses a larger countdown and color indicators alongside the text labels for delays, cancellations and cached data. The line from your departure station to the destination, with a ring for each change, runs down the left of every screen; on the round watches it follows the curve of the screen and every row of text is fitted to the circle, with the route sharing the arrival line and the journey number and update time in the narrow bottom.

**Journey planning runs on your phone inside the Pebble app. No hosted backend or separate phone app is required.** The companion includes `@irail/planner` 0.3.0, downloads timetables and real-time updates from the selected system's public feeds, computes journeys locally, and sends compact results to the native C watch interface.

## Features

- Choose **Belgium (SNCB/NMBS), the Netherlands (NS and regional rail), France (SNCF TGV, Intercités and TER), or Finland (passenger rail)** in the Pebble app's settings. Each system remembers its own route.
- On first use, the system is guessed from the phone/watch locale: for example `nl-BE` or `be-nl` selects Belgium, and `fi-FI` selects Finland. Explicit country regions take priority over language guesses; an unknown locale falls back to Belgium. No location permission is needed. Existing saved routes remain Belgian. You can change the system in settings at any time.
- Default routes are Gent-Sint-Pieters → Brussel-Zuid, Amsterdam Centraal → Utrecht Centraal, Paris Gare de Lyon Hall 1 - 2 → Lyon Part Dieu, and Helsinki → Tampere. Change stations on the watch (see below) or in the Pebble phone app.
- The departure station is shown at the top and the destination at the bottom, joined by a metro-style line on the right with a ring for each station you change at.
- Browse the next six journeys, including canceled journeys.
- Live countdown to departure as `5h 13m 30s`, expected departure and arrival, first platform, delay and the layover stations.
- Refresh on opening and every minute while the watch app is running, and again when the countdown of the selected train ends (so a late delay shows up immediately). A refresh keeps the journey you are following selected instead of jumping back to the first one.
- The departure time shown is the *planned* one (the train you are taking). A delayed train is labelled **DELAYED 4 MIN** (or **DELAYED 1H 05M** from an hour up), the countdown runs to the expected, delayed departure, and the line below gives that time ("Leaves at 15:44").
- The watch buzzes when the selected journey changes: a long vibration when it is canceled, two short pulses when its platform changes and a single short one when its delay changes. A changed platform is also highlighted in a box (orange; black on the Pebble 2 Duo) for as long as the journey is on the board.
- The footer shows the journey number, the time now and how far the data can be trusted, as a symbol and (where there is room) a word: a green dot **Live**, a ring with a dot running around it **Updating**, a grey square **Cached 5m** (age of the data; after a failed refresh or two minutes without fresh data) and a red cross **Offline** (no phone connection). The symbols also differ in shape, for the black and white Pebble 2 Duo. On the Time Round only the symbol fits.
- Persistent last-successful results, marked **Cached** after a failed refresh or two minutes without fresh real-time data, and **Offline** while disconnected.
- Atomic Bluetooth updates: an incomplete transfer leaves the previous board intact.

Times on the watch follow the watch's timezone. Set it to Belgium's timezone for Belgian local train times. Delays are included once in expected times; the extra `+N min` label describes that same delay. A platform shown as `?` is unknown. Cached results do not receive further delay or cancellation updates without a connection.

## In action

Recorded in the Pebble Time 2, Pebble 2 Duo, Pebble Time Round and Pebble Round 2 emulators (`scripts/record-gifs.sh <platform>`; the corners outside the round screen are filled dark). The phone is simulated: the same messages the phone companion sends are fed to the watch, so the train data is sample data. Times are the clock of the machine that recorded them.

<table>
  <tr>
    <th></th>
    <th>Pebble Time 2 (Emery)</th>
    <th>Pebble 2 Duo (Flint)</th>
    <th>Pebble Time Round (Chalk)</th>
    <th>Pebble Round 2 (Gabbro)</th>
  </tr>
  <tr>
    <td><b>A train that is delayed by 4 minutes, moved to another platform, then canceled.</b> The countdown includes the delay, the changed platform is highlighted, and the line and text turn red.</td>
    <td><img src="docs/emery-delayed-canceled.gif" width="180" alt="Pebble Time 2: a train on time, then delayed by 4 minutes, then moved to platform 6, then canceled"></td>
    <td><img src="docs/flint-delayed-canceled.gif" width="130" alt="Pebble 2 Duo: a train on time, then delayed by 4 minutes, then moved to platform 6, then canceled"></td>
    <td><img src="docs/chalk-delayed-canceled.gif" width="160" alt="Pebble Time Round: a train on time, then delayed by 4 minutes, then moved to platform 6, then canceled"></td>
    <td><img src="docs/gabbro-delayed-canceled.gif" width="180" alt="Pebble Round 2: a train on time, then delayed by 4 minutes, then moved to platform 6, then canceled"></td>
  </tr>
  <tr>
    <td><b>Changing the destination.</b> Hold Down (on the Time 2 you can also tap the bottom), then zoom in: B, Br, Bru, Brugge.</td>
    <td><img src="docs/emery-choose-station.gif" width="180" alt="Pebble Time 2: choosing Brugge as destination in the station picker"></td>
    <td><img src="docs/flint-choose-station.gif" width="130" alt="Pebble 2 Duo: choosing Brugge as destination in the station picker"></td>
    <td><img src="docs/chalk-choose-station.gif" width="160" alt="Pebble Time Round: choosing Brugge as destination in the station picker"></td>
    <td><img src="docs/gabbro-choose-station.gif" width="180" alt="Pebble Round 2: choosing Brugge as destination in the station picker"></td>
  </tr>
  <tr>
    <td><b>A trip with a change.</b> Select opens every train, the stops in between and the time to change; here a delay leaves only 2 minutes.</td>
    <td><img src="docs/emery-transfer.gif" width="180" alt="Pebble Time 2: the trip overview of a journey with a change at Brussel-Noord"></td>
    <td><img src="docs/flint-transfer.gif" width="130" alt="Pebble 2 Duo: the trip overview of a journey with a change at Brussel-Noord"></td>
    <td><img src="docs/chalk-transfer.gif" width="160" alt="Pebble Time Round: the trip overview of a journey with a change at Brussel-Noord"></td>
    <td><img src="docs/gabbro-transfer.gif" width="180" alt="Pebble Round 2: the trip overview of a journey with a change at Brussel-Noord"></td>
  </tr>
</table>

## Phone requirements

### Android

Use the official Pebble app and an up-to-date Android System WebView. The companion targets Chromium 100+ and keeps the runtime's native web APIs where available.

### iPhone

Use Pebble Core from the App Store. Live departures, settings changes and station selection on the watch have been tested on **iOS 26.5.1 with a Pebble 2 Duo running PebbleOS 4.44.4**, including while Pebble Core was in the background or the phone was locked.

**Leave Pebble Core running in the background.** You can use other apps or lock the phone. In the tested setup, force-quitting Pebble Core (swiping its card away in the app switcher) disconnects the companion and the watch reports **Phone disconnected**. Reopen Pebble Core to restore the connection; Traindown requests fresh data when the connection returns. Traindown depends on Pebble Core to run its phone companion, so this connection behavior must be handled by Pebble Core and iOS.

### Loading and offline use

Both platforms need a connected phone companion and internet access for fresh departures. The watch keeps the last successful board when disconnected, but it receives no new delay or cancellation updates until the connection returns.

The phone initializes the planner with `realtime: false`, so the first journey board only waits for the timetable. If a real-time refresh is due, it sends that initial board to the watch with **Updating** in the footer, then calls `refreshRealtime({ background: true })` to download delays, cancellations and platforms outside the planner's search queue. After the complete snapshot is applied, it replans and replaces the board, including any changed routes or cancellations. Subsequent previews use cached timetable pages and the last applied real-time snapshot. You can browse journeys and open their details while this happens. If the refresh fails, the initial board stays available as **Cached**. Its age comes from the real-time feed's timestamp; calculating a new route does not make old data fresh. An advertised feed that has not been loaded cannot mark a board live. Without a known feed timestamp, the footer shows **Cached** without an age after the update finishes.

The phone keeps an initialized planner while the companion is running, with a **16 MiB connection-page cache** (not a limit on total process memory). It checks for real-time updates on demand when at least 30 seconds have passed since the last successful check, and reloads timetable metadata after six hours. A route may still need timetable pages that have not been downloaded yet. Terminating the phone companion discards its in-memory cache; restarting it may require fresh downloads. Initial loading uses more data and time than subsequent refreshes. Timetable loading and planning have a 45-second deadline, and the subsequent real-time refresh and replan get a separate 45 seconds. A failed or timed-out real-time refresh keeps the timetable cache for the next request.

Older desktop PebbleKit JS simulators remain unsupported by this companion build.

## Build and install

Install Node.js **22.12+**, npm, Python 3, and the Pebble SDK with Flint, Emery, Chalk and Gabbro support, then:

```sh
npm ci
pebble build
pebble install --phone PHONE_IP build/pebble.pbw
```

Enable the phone app's Developer Connection for local installation. Alternatively, sideload the generated `.pbw` through the Pebble mobile app. The bundle includes all four watch platforms; installation selects the matching binary. The watches share one native C codebase.

The `wscript` bundles the phone code with esbuild, including the compiled Clay settings component and SDK-generated numeric message keys. `enableMultiJS` is intentionally false because the SDK's older webpack cannot parse the planner's modern ESM dependencies. The custom build includes those keys explicitly.

Stations can be changed on the watch itself. The settings page in the mobile app (bundled using `@rebble/clay`) still works too; saved routes continue working and any old service URL is ignored.

The settings page offers a preferred language: Dutch, French, English or German. By default it follows the **watch's language**, with Dutch as the fallback for other watch locales. The settings page translates immediately when you choose a language. **Save configuration** applies it to the watch interface, station picker, trip details, status messages and station names wherever translations are available. Language changes keep the same saved stations, and times continue to use the watch's timezone.

Interface translations live in `src/pkjs/translations.json`. `node scripts/build-translations.mjs` generates the watch's text-key header and four `resources/ui-*.bin` catalogs; `pebble build` runs this step automatically. The watch loads only the selected catalog (about 2 KiB) and restores its language from the cached board. The phone sends an explicit loading flag with translated status messages, so watch behavior does not depend on English text. Tests check completeness, formatting placeholders, generated resources and native catalog loading.

After building, `node scripts/smoke-watch-ui.mjs flint` runs an opt-in emulator check through all four languages, repeated board redraws, status updates and trip details. It fails if the watch stops acknowledging messages and saves screenshots under `build/ui-*`. Replace `flint` with another supported platform to inspect its layout.

Dutch platform codes are present in the original GTFS but are currently omitted from the converter's published stop table; planner 0.3.0 also lacks a generic platform-code lookup. This affects scheduled platforms and platform assignments from numeric Dutch real-time stop IDs. See the [investigation and required upstream changes](docs/dutch-platforms.md). The watch displays the platform strings supplied by the planner without deriving numbers from opaque stop IDs.

## Watch controls

| Button | Action |
| --- | --- |
| Up / Down | Previous / next journey |
| Select | Trip overview of the journey on screen (see below). Refreshes instead when there is no board yet |
| Hold Select | Reverse and save the route, then refresh |
| Hold Up | Change the departure station (the top of the screen) |
| Hold Down | Change the destination station (the bottom of the screen) |
| Tap the top / bottom | Same, on the Pebble Time 2 touchscreen |
| Back | Exit |

### Trip overview

Select opens every train of the journey on the same metro-style rail: where you board with the platform and train, each stop in between with its expected time, and for every change the arrival time and platform, how many minutes you have to change (red below 5, or "Missed connection"), and the next train with its departure time and platform. Delays are included in the times and shown in red on the boarding station. Up/Down scroll and Back returns.

The watch only keeps the headline numbers of the six journeys, so it asks the phone for the one you open (Command 4); the phone keeps the trains and stops of its last three boards for this and answers with Kind 4-7 messages (Kind 8 when the board has expired). Up to 6 trains and 40 stops per train are shown. The board refreshes itself every minute, so there is no manual refresh while a board is showing; Select still retries when there is none, and for a cached board from an earlier session (the phone has no details for it).

### Choosing a station

The bundled stations are stored on the watch, so the picker works instantly and offline. It shows the selected system's stations and keeps a separate recent list for each system. There are currently 4,286 bundled names: 749 Belgian, 555 Dutch, 2,785 French and 197 Finnish. It narrows the list one level at a time instead of asking you to type: the first screen lists your recent stations and then the letters (`B…  85`), and choosing a group zooms in (`Br…`, `Bru…`) until at most 12 stations remain, which are listed in full. Prefixes that every station of a group shares are skipped. Back zooms out, and closes the picker from the top level. Choosing the station at the other end of the route swaps the two. Groups and recent stations use the selected language, with groups sorted by their localized names.

Run `node scripts/build-stations.mjs` (needs internet) to generate the four systems' CSVs and binary watch indexes under `resources/stations*`, plus `src/pkjs/station-names.json` and `src/pkjs/network-stations.json` for the phone. The first CSV column is the default name (the existing Dutch route key for Belgium); `nl`, `fr`, `en` and `de` contain only names that differ. Empty overrides fall back to the default. Translations are joined by station ID. The `.bin` resources contain an offset index sorted for each language and the station strings; the watch reads one record at a time, with reads capped at 220 bytes, so the French list does not need to fit in RAM. Recent stations and route reversal retain stable names. Names that do not fit the watch buffers or fonts fall back to the default; stations without a usable default are left out. `npm test` checks CSVs and indexes against the phone lookup and runs the native reader for every system and language. Regenerate these files and rebuild the app to include new stations or translations.

Traindown refreshes only while the watch app is open. This version does not include background alerts or automatic nearest-station selection.

## Railway datasets

A [daily GitHub Action](.github/workflows/publish-datasets.yml) converts public Dutch, French and Finnish railway GTFS feeds to LC2 using `gtfs2lc` 2.5.0 and publishes the next 48 hours of departures through GitHub Pages. Belgium continues to use the existing iRail-cdn manifest. See [dataset setup, feed sources and local build instructions](datasets/README.md). Selecting a system in settings switches the phone's manifest and the watch's offline station list. French TER real-time coverage varies. Timetable previews remain usable when a live refresh fails.

## Validate

```sh
npm test
pebble build
```

Tests cover delay conversion, cancellation propagation, timetable-first planning, real-time freshness and failure recovery, route changes during refreshes, atomic phone message ordering, route reversal, UTF-8 buffer limits, and the iOS fetch fallback's JSON decoding, HTTP status and cancellation behavior.

The timezone checks compile the same clock/countdown helpers used by the watch (a C compiler such as `cc` is required). They send Finnish departures through the phone's message transport and check UTC, Brussels, Helsinki and New York clock labels, midnight, both daylight-saving transitions, delays and intermediate-stop times. Messages always contain UTC epoch seconds with delays applied once. Board and overview clocks use the watch's timezone; the countdown is the difference between UTC instants, independent of the phone or railway timezone.

On Android, PebbleKit JS runs in a Chromium WebView. On iPhone, it runs in JavaScriptCore; the companion supplies missing web APIs and uses Pebble Core's XMLHttpRequest bridge when native `fetch` is unavailable. The bundle targets Chromium 100+ and Safari 15+, uses Apache Arrow's browser build, and runs without Web Workers or Node.js APIs.

To exercise the actual bundled companion in Chromium against the live iRail CDN, install a Playwright Chromium browser (`npx playwright-core install chromium`) or set `CHROMIUM_PATH` to an existing Chromium executable, then run:

```sh
npm run test:browser
```

This test simulates the Pebble bridge, computes real journeys inside the browser, and holds the real-time response until the first board and its trip details arrive. It also checks settings changes, an explicit real-time refresh, and retaining the preview when a refresh fails. It reports initial and repeat preview timing and download volume in `build/browser-smoke.json`. Network errors logged during the deliberately failed refresh are expected.

To check Belgium and the published Dutch, French and Finnish datasets with the phone planner and watch message transport:

```sh
npm run test:countries
```

This opt-in live check bundles the production phone runtime, planner adapter and transport, loads the published manifests, and verifies timetable previews, realtime matches, journeys, trip details and unchanged UTC timestamps in Chromium and the simulated iOS XHR bridge. It repeats Finland with the browser in New York's timezone. Results and failures are written to `build/country-smoke.json`. A feed outage or rate limit fails the check. Use `-- --network fi-rail`, `-- --browser-only` or `-- --ios-only` to narrow a run. The browser smoke test also exercises the settings system picker and switches the production companion from Belgium to Finland.

OVapi's Dutch realtime endpoint does not send CORS headers, so its live refresh fails in a standalone desktop browser even though the timetable preview works. The user has confirmed that Dutch realtime works on the actual Android Pebble app with the existing networking code. The strict desktop-browser check is not a complete simulation of Android's WebView permissions; do not infer a device failure or add a relay from that result alone. The iPhone native XHR bridge can also read the feed; `npm run test:countries -- --ios-only` checks all four countries through that bridge.

To check bundle startup and settings generation without browser globals, run the simulated iOS bridge after building:

```sh
node --stack-size=256 scripts/smoke-ios.mjs
node --stack-size=256 scripts/smoke-ios.mjs --live
```

The `--live` check requests a timetable preview followed by a refreshed journey board. The reduced stack size also exercises UTF-8 decoding of large station metadata under conditions similar to the original iPhone stack overflow.

The Chromium and simulated iOS checks exercise the companion's JavaScript and networking. They do not verify Bluetooth or phone background behavior. On physical Android and iPhone devices, check:

- First launch and any network permission prompt, followed by fresh departures on the watch.
- Opening settings and saving a different route, then changing stations on the watch.
- A refresh while the phone app is in the background and while the phone is locked.
- Disconnecting and reconnecting the phone, then receiving a fresh board. On iPhone, also force-quit and reopen Pebble Core to verify recovery.

The first-use iPhone network permission prompt remains unverified. Android compatibility has been checked in Chromium; physical Android testing of the iOS support change remains unverified.

Watch layouts and the station picker can be checked in the Flint and Emery emulators; the picker runs entirely on the watch, so `pebble emu-button` works (use `push`, wait, `release` for a long press). The emulator's phone runtime cannot run the planner, so send sample AppMessages to see journeys (the `Via` key carries the layover names; for the trip overview, press Select and then send Kind 4 to 7 messages with the board's Token and Index). Touch input is only available on the Time 2 and has not been tried in the emulator.

# Brno Cycle Explorer

Web app for finding, viewing, analysing and planning bike routes in Brno. It uses the city's
**official cycling infrastructure data** (ArcGIS FeatureServer) and **OpenStreetMap**. The UI is in **Czech and English**.

![Desktop](docs/screenshots/desktop-overview.png)

## Features

- **Urban Freeride** in the map menu filters Brno pump tracks, skateparks and a dirt park by surface. Select a spot for a temporary pin, GPS, a photo/source link and the existing route planner. Approximate locations are labelled and have no routing button. Use Nearby stairs to sort the existing stairs view by distance from the spot without changing stair filters. Dry difficulty is an editorial estimate (1–5), not a live condition report. Bystrc positions © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [Mapcarta](https://mapcarta.com/cs/W1028934105) and [Dirtpark](https://mapcarta.com/cs/W73493063).
- **Urban Freeride 1.3 · timed loops from home**. Set Home in My places, then open Map → Urban Freeride.
  Pick one to four precisely located spots from the list or numbered map pins. Surface filters
  apply to the destinations only. The selection survives filter changes in the current session.
  Build a preview and check any omitted stops before opening it in the planner.
  The planner starts and ends at the saved Home, uses the current bike profile and routing preferences,
  and sends coordinates to the usual routing service only when calculating. For each subset it tries
  one order with the shortest straight-line tour, largest sets first. It stops at the first fitting
  routed option. This heuristic can miss a faster order on one-way streets. Riding time rounds up
  the slower of the engine estimate and 16 km/h over the routed distance. Five minutes are reserved
  for delays. Each stop gets at least five minutes and any remaining time is split across the stops.
  Choose 30, 60, 90 or 120 minutes. No home coordinates are bundled with the app.
- **Surprise me** draws a fresh set from the current catalogue filters and starts a routed preview.
  Larger time windows allow more stops. Favourites receive extra weight. Explicitly visited spots
  and the last plan opened receive less weight. A difficulty cap checks the upper end of each rating
  and excludes unknown ratings. The Brno forecast covers the ride starting now. Rain excludes wood
  and dirt from automatic suggestions. Freezing temperatures, snow, storms and strong wind pause
  suggestions. Incomplete forecasts display a warning. Forecasts cannot determine actual grip.
- **Paved transfers only** uses a custom BRouter profile, preserves the base access restrictions
  and rejects every way without an explicit hard surface tag (including concrete, paving stones, cobbles, wood and metal). Both API and browser check complete,
  contiguous surface intervals. The browser also verifies an ordered route within 30 m of each stop
  and its return to Home. A pin can be inside an unpaved park, so walk the remaining metres.
  If a verified transfer cannot be found, the planner can offer fewer stops or no route. It never
  substitutes a mixed-surface loop. Editing a plan discards the original time allocation.
  The restriction applies to Urban Freeride planning and in-ride rerouting, not external GPX readers.
- **Personal spots** use the device GPS or map centre. The name, surface, difficulty, optional
  JPEG thumbnail, favourites, visited marks and latest opened stop names live in browser localStorage
  under `bce-urban-local-v1`. No photo uploads or device sync. Storage failures show a warning.

- **Real vector map**: MapLibre GL JS with OpenFreeMap (`styles/liberty`, `dark`). It
  does not need an API key and never uses `tile.openstreetmap.org`. If a basemap provider is
  blocked, times out or sends an invalid style, the app shows an error with a **Zkusit znovu**
  (retry) button. It also warns when tiles fail to load. The basemap list can be changed via
  `BASEMAP_STYLES` (MapTiler, self-hosted tiles and so on).
- **Cyklo and Topo basemaps, day and night**: both are OpenFreeMap restyled in the browser. *Cyklo*
  (default) is a quiet map drawn for bikes: only the cycling layers carry strong colours, field and
  forest ways are visible (solid when paved, dashed when not), busy roads differ from quiet streets
  and green areas have faint contours. From afar only paths, lanes and car-free roads are drawn; one-way
  exceptions and minor measures appear closer. With any OpenStreetMap cycling layer on, field
  and forest ways are drawn from zoom 12.3, otherwise from 14, where the basemap has them. *Topo* is
  a hiking map with green woods, relief and contour lines, computed in the browser from the same
  elevation tiles as the relief shading (off by default). Both have their labels in Sofia Sans, the font of
  the interface: the letters are built with `apps/web/scripts/map-fonts.mjs`, committed and served by the
  app; those it does not have (such as Cyrillic) come from OpenFreeMap. The interface starts in the night colours; "Den / Noc" in the
  settings switches the whole interface and the map, and the choice is remembered.
- **Two main screens, no tabs**: *Kam* (where to) and *Trasa* (route). Everything else is behind one
  "Mapa" (Map) button on the map.
  - **Kam**: search "Kam jedeš?", my places (home, work and a fold of favourites, 30 places at most), the last
    saved route and "Naplánovat výlet" (plan a trip). A click on a place plans the route from the
    device location, or from home when location is not available, and opens Trasa. Places are stored
    only in the browser. Distances before the click are a local estimate (straight line × 1.3); times
    are always an estimate at 16 km/h.
  - **Trasa**: up to three variants (more on request) named by what they are clearly best in (shortest,
    quietest, least climbing) or by their character, with length, climbing and time, and a small
    profile. "Upravit" (edit) shows the points and options; "Podrobnosti trasy" (details) shows the
    match with the city records, noise, OSM classes and the score. Taps on the map add points only
    while planning, so a stray tap never changes a finished route.
  - The first screen also answers **Dnes na kolo?** (a ride today?) from the hourly forecast for Brno: yes,
    from when, or better not, and why (rain from 0.3 mm/h, wind from 9 m/s, frost from −3 °C, snow,
    storms; `apps/web/src/services/rideDay.ts`), with the time of sunset; from 20:00 it speaks about
    tomorrow. Under it are loops from my location, one of my places or the map centre for 30, 60 and 90 minutes or any length set by a slider that shows both time and kilometres and the saved routes.
  - **Installation**: the app has a web manifest; "Přidat na plochu" in the settings adds it to the home
    screen (Android, desktop Chrome; on iPhones it explains the way through the share menu). It still
    needs a connection.
  - **Mapa a nástroje** (map and tools): switches of the four main layers, *Cyklotrasy* (marked routes),
    *Cykloopatření* (city infrastructure), *Povrch* (surface) and *Zastávky* (stops), with a legend of just
    what is on; other layers, types of the city lines, transparency and the data status folded under "Další
    vrstvy"; GPX analysis, stairs, settings and data sources. The app starts with the marked cycle routes
    only, every other layer is off.
  - **Nastavení** (settings): day or night, basemap, language, full screen, installation and backup.
  - **More room for the map**: on a computer the handle on the left edge of the map hides the side panel;
    opening something in it brings it back. The *Legenda* button shows the legend right on the map. Both
    are remembered in the browser.
    The magnifier next to it appears when a layer that is on needs a closer look; it says which and zooms in.
  - **Aerial basemap** (*Letecká*, the default): orthophotos by ČÚZK (Czech Republic only) under the names of the map; routes
    and layers stay on top. The photos load straight from ČÚZK and are not kept for offline use.
  - **CyclOSM** basemap: the detailed OpenStreetMap style for cyclists, as image tiles from OpenStreetMap France.
    It has no night version, its names do not turn with the map and it is not kept for offline use.
- **Route screen** (*Zastávky a profil*, *Zobrazit trasu*): length, climbing and riding time, numbers of the
  marked routes it follows, surface, stops by kilometre (water, food, bike service from OSM within 60 m),
  the hardest 500 m (*klíčové místo*) and an elevation profile linked to the map. With a route on the map
  everything under it steps back; on this screen climbs of 6 % and more are yellow on the line and in the
  profile, and the hardest place carries its gradient. Works for planned,
  saved and GPX routes. The time is one estimate at 16 km/h everywhere in the app, because each
  router counts it differently. Stops and marked routes come from the cycling overlay tiles.
- **Ride** (*Vyrazit*, phones and tablets): the map turns with the direction of travel and the route keeps
  the colours of the plan. On a phone the panel is one row (the next turn, kilometres and time left), the
  arrow opens it with the climbing left and the place on the elevation profile.
  Loops and there-and-back routes keep the right pass, off
  the route the numbers stay at the last place on it. The display stays on (where the browser allows
  it) and a ride interrupted by the phone closing the page continues after it is opened again in the
  same tab. The position stays on the device, except when the route is recalculated: then it goes
  to the API as the start of the new route. The page must stay open and visible: browsers
  give no position in the background.
- **Navigation during the ride**: the next turn with its distance and the street it leads to, announced
  aloud (Web Speech, the speaker button switches it off) and by vibration (two pulses = left, one long
  = right; not on iPhones, which have no web vibration). Turns come from BRouter, street names from
  the basemap tiles; a way without a name is called by its OSM kind. After 8 seconds off the
  route a new way through the rest of the plan is found automatically (at most every 30 seconds, and not
  while standing or before the route is reached for the first time); *Přepočítat odsud* does it at once.
  The plan returns when the ride ends. GPX files,
  sketches, Valhalla routes and routes saved earlier have no turns and show only what is left.
- **My rides** (*Moje jízdy* on the first screen): a ride records the real way, not the plan. When it ends, a
  summary shows the kilometres, time without stops, average speed, climbing (from the terrain model) and the
  way on the map; the diary keeps all rides, with a name to change and an export to GPX with times. A ride can
  have a cover photo: it is made smaller (1,600 px) and drawn again, so the place and time in the original
  file are gone. Above the list are the totals of this week, month and year and the longest ride. While the
  diary is open, the map shows the ways of all rides over each other (often ridden ones are stronger); a click
  on one opens the ride. A ride and the whole diary are split by the colours of the plan (car-free, lane, quiet
  street, road): the kind of the way comes from the routes followed, the rest stays unverified. Rides are
  only in this browser (IndexedDB, `apps/web/src/services/rideLog.ts`), not in the backup file. A recording
  is stored every 10 seconds, so a closed page loses hardly anything. Parts ridden with the display off are
  missing and are not guessed; rides under 200 m are not kept.
- **Battery saver screen** (the battery button of a ride): between turns the screen goes black and shows
  only the next turn and what is left; the map rests. It lights up 200 m before a turn, on a lasting
  problem and after a touch. While it is on, the lit map saves too: no relief or 3D, fewer pixels and one
  redraw for a position instead of a smooth move. The black screen saves on OLED displays; the display itself stays on, because a phone
  stops the location of a web page when it goes off.
- **Full screen** (settings → "Celá obrazovka", phones and tablets): hides the bars of the phone. A browser allows it
  only after a touch, so after a start the first touch turns it on. Not offered on iPhones, which do
  not support it for web pages.
- **Without a signal**: a service worker (`apps/web/src/offline/`) stores the app, the city data and the
  parts of the map seen before (up to 3,000 tiles), so the app starts and a ride goes on offline.
  New routes, search, weather, traffic and the OSM cycling overlay need a connection. Positions,
  routes and searches are never stored by it. The page always comes from the network first, so a
  reload shows the current version. It runs only in the built app, not in `npm run dev`.
- **Updates without closing the app** (`apps/web/src/services/update.ts`): the web and the app on the home
  screen look for a new version on every return to them (at most once a minute), when the signal comes
  back and every hour, and download it in the background. Someone who has just returned, has not touched
  anything and has nothing in progress gets it at once by a reload. Otherwise a message offers
  *Aktualizovat*; a planned route is carried over as a shared link. Nothing happens during a ride.
  Settings show the version (hash of the entry file) and check by hand.
- **Official Brno data**: the backend downloads all records. It reads the layer metadata, then
  every ObjectId, then the features as GeoJSON in WGS84 (`outSR=4326`). Downloads go in ID
  batches no bigger than `maxRecordCount`. A batch that is truncated or partial is split and
  fetched again. The data is cached to disk, refreshed every 24 h and can be refreshed by hand.
  With `DATA_IMPORT=true` a GeoJSON file can be imported by hand as a fallback. It replaces the data for
  everybody without any sign-in, so leave it off on a public server. The app never makes up substitute data.
- **Classification**: a written normalization table maps every `typ_opatreni` value seen in the
  live service ([docs/NORMALIZATION.md](docs/NORMALIZATION.md)). Pictograms and lanes are **never**
  counted as separated paths.
- **Map layers**: each category can be turned on or off. You can set opacity; a planned route always stays solid. Hovering highlights a
  line and clicking shows its **original attributes**. The layer list has line samples (colour +
  dash pattern). The colour says the same as on a planned route: blue = away from
  cars, light blue = a cycle lane, ochre = in the street; width, dashes and (in charts) texture tell
  the types of one colour apart. The palette was checked for colour-blind safety. While a route is
  shown, the city network steps back.
- **Traffic noise**: the city's strategic noise map 2022 (Lden, roads + rail + trams) as a map
  layer (served by our API as vector tiles, loaded only for the visible area). A route can be
  coloured by noise band, and every planned variant shows its quiet (< 55 dB) and loud (≥ 65 dB)
  share; a clearly quieter variant is called "Nejtišší".
- **Cycling layer from OpenStreetMap**: five separate switches (bike spots and trails under "Další vrstvy"), only
  the first one on by default: **Cyklotrasy** (marked cycle routes with all their numbers; MTB circuits thin and dashed, with names), **Povrch**
  (surface of every way open to bikes: paved / gravel / rough / unknown) and **Zastávky** (drinking
  water, restaurants, cafés, pubs, bike shops, self-service repair, bike parking, train stations;
  with a filter, from zoom 13), **Bike spoty** (pump tracks, dirt and BMX parks, skateparks) and **Traily**
  (coloured by difficulty: S0–S1, S2, S3 and more). A bike spot has a button that plans the route to it from your
  location (or Home), and **Odjinud** (From elsewhere) to type a different starting address. A click shows the detail. Businesses have a plain link to a Google
  Maps search; nothing is loaded from Google. A missing surface shows as "není v OSM" (not in OSM),
  never guessed. See [Cycling layer](#cycling-layer-openstreetmap).
- **Live traffic**: jams, accidents, road closures and on-road hazards from the city's Waze
  feeds, as a switchable layer refreshed every 2 minutes. Implausible reports (short delays on
  quiet streets, parking lots, repeated reports of the same spot) are filtered out on the server;
  no requests are made while the layer is off or the tab is hidden.
- **Weather for the days ahead**: the panel of the weather chip switches between the next 24 hours and
  about 9 days: temperatures, strongest wind and rain between 6:00 and 21:00. The nearest
  days (about two and a half, as far as the forecast goes by hours) open to show their hours.
- **Weather and wind**: a chip on the map with the temperature, wind and rain from MET Norway,
  the next 24 hours on click, and how many km of the active route go into, across or with the wind.
- **GPX analysis**: drag-and-drop or a file picker. Handles tracks and routes with several
  segments and skips corrupted points. Distance is geodesic (haversine). Climb and descent use
  hysteresis, and a reliability flag is shown. Every route section is coloured by its category and
  can be inspected to see why it got that class.
- **Route matching algorithm** (`packages/geo/src/matching.ts`):
  1. Cut the route into pieces of at most 5 m.
  2. Look up nearby infrastructure in a Flatbush spatial index (local metric projection).
  3. For each candidate *feature*, compute the side distance of the piece's start, middle and
     end. Also compute the feature's direction where the piece projects onto it, and the
     **overlap ratio** (length projected onto the feature ÷ piece length).
  4. Reject candidates that are too far away (default 8 m), point a different way (>30°) or
     overlap too little. A crossing street therefore does not count.
  5. Assign each piece to **at most one** feature, the best geometric fit. Overlapping municipal
     lines are never counted twice.
  6. Throw out stretches shorter than 15 m as noise. Bridge gaps of 10 m or less between two runs
     of the same class (breaks at junctions); bridged parts are labelled with medium confidence.
  7. Compute length-weighted statistics, plus a **reconciliation check** (sum of categories =
     total length within 0.5 m) and a quality report.

  Parts with no matching record are labelled **"Neověřeno / bez odpovídajícího záznamu"**
  ("Not verified / no matching record"), never "road".
- **Route planner**: click to add start, destination and stops. Points can be dragged, reordered
  and deleted. Supports round trips, ride type (Pohodová / Městská / E-bike / Sportovní) and route
  preference (Maximum cyklostezek / Minimum silnic / Minimum převýšení / Nejkratší). Two routing
  engines, both over the real OSM network, selectable in the plan options ("Směrovač"):
  - **BRouter** (default): custom variants of BRouter's trekking profile, changing only its
    documented parameters (`avoid_unsafe`, `consider_traffic`, `consider_noise`, `consider_river`,
    `uphillcost`, rider power for the time estimate), uploaded to the server (`safety` is one of
    them: the official image does not have it), plus built-in profiles (`trekking`, `fastbike`,
    `shortest`) and alternatives. BRouter also returns
    the **OSM tags of every way** on the route: sections with no municipal record are described
    as e.g. "Neověřeno · OSM: klidná ulice, asfalt", and the planner shows the unverified length
    by OSM way class. These are labelled as OSM data, never as official records.
  - **Choosing a variant**: every variant has a bar of how much of it is away from cars, in a cycle lane, on
    a quiet street, on a road or not verified (`packages/geo/src/exposure.ts`: city records first,
    OSM tags for the rest, never a guess); the chosen one adds the numbers, the others how they differ. The map draws the
    chosen route in the same colours (the palette button switches to infrastructure, one colour,
    slope or noise) and the other variants in grey with their times; a tap chooses one.
  - **Valhalla** (bicycle costing, several `use_roads`/`use_hills` variants and alternatives).

  **Loops of a chosen length:** with "Okruh" (round trip) on and only a start point, a slider sets
  the length (5–100 km). The server places helper points on a ring around the start for four
  directions, routes them with the engine's pleasant variant, and resizes the ring if a loop
  misses the target by more than 10 %, or turns it a little if a helper point cannot be reached; up to
  four requests per direction on our own server, three on a public one (`packages/geo/src/loops.ts`, `apps/api/src/adapters/routing/loops.ts`).
  Our own BRouter calculates the four directions side by side, a public server one by one.
  Loops appear one by one as they are ready: with `Accept: application/x-ndjson`, `POST /api/route`
  sends each loop as a line of JSON and a closing `done` line; otherwise it answers with one JSON at the
  end. A proxy in front must not buffer the response (nginx obeys the `X-Accel-Buffering` header).
  The app scores every candidate by matched infrastructure, distance and climb, and lets you
  compare them. Manual drawing is clearly labelled "nenavigovaná trasa" (not a navigable route).
  You can import a GPX as a starting point, export GPX, and save routes in the browser.

  **Through pump tracks and other spots:** "Vést přes…" in the plan lists the spots of Urban Freeride
  (pump tracks, dirt, skateparks and the user's own) by the estimated detour, or by the distance from the
  start when there is nothing else in the plan; the same spots are pins on the map. Stairs, stops and
  spots from OpenStreetMap are added from their detail (*Přidat do trasy*). A place goes where it adds
  the least; up to 10 of them. A loop with a start and such places only keeps its chosen length (`via` in
  `POST /api/route`): the ring is made smaller by what the places take. When they alone fill the length,
  there is one loop just through them, and the app says when it is longer than wanted.
- **Share a route link:** "Sdílet odkaz" (Share link) puts the plan into the URL: the points
  (5 decimals ≈ 1 m), their names, ride type, preference, engine, and round trip with its loop
  length, places on the way (`via`, their indices), and the chosen variant (`v`), e.g. `?wp=16.6,49.195;16.612,49.2&n=Start|Cíl&ride=ebike`. It sends the plan, not the
  geometry: whoever opens the link gets the route recalculated on the current network. Phones open
  the system share sheet; desktops copy the link. Invalid links are ignored, and the parameters are
  removed from the address bar after loading (`packages/shared/src/share-link.ts`).
- **Send to phone** (*Poslat do telefonu*, computers): shows the same link as a QR code, drawn in the
  browser. Not offered for GPX files and hand-drawn lines, which a link cannot carry.
- **Start from my location:** the location button next to the planner search makes the device
  position the start (high accuracy, 15 s timeout). Pressing it again replaces that start instead of
  adding a point, and the point is named after the nearest street. Blocked access, no signal and
  timeouts each show their own message. Needs HTTPS; production allows it via
  `Permissions-Policy: geolocation=(self)`.
- **Example route**: Maloměřice → Náplavka → Riviéra → Anthropos → Maloměřice. The waypoints
  were geocoded with Nominatim (`packages/shared/src/example-route.ts`); the connected route is
  calculated at runtime.
- **Stairs for downhill practice** ("Schody" in the menu): outdoor staircases from OpenStreetMap
  (`highway=steps`). The API downloads every staircase in the Brno area from Overpass, tries the
  endpoints in `OVERPASS_URLS` in order, caches the result and refreshes it every
  `STAIRS_REFRESH_DAYS`. Flights that meet end to end are joined into one staircase, and their
  step counts are added up. Filters: minimum number of steps; outdoor and public only (no tunnels,
  underpasses, indoor or private stairs); hide `bicycle=no`. Sort by size or by distance from your
  location. Details: step count, estimated drop (steps × 16 cm, labelled as an estimate), length,
  surface, width, handrail, lighting, ramp, and the upper end when OSM has `incline`. Missing values
  show as "not in OSM", never guessed. **"Naplánovat sem"** (Plan route here) makes the upper end
  the destination and your location the start; **Odjinud** (From elsewhere) takes a typed address
  instead. If Overpass is unreachable, the panel falls back to the
  stairs in the basemap tiles currently on screen, and says so (no step counts there)
  (`packages/geo/src/stairs.ts`, `apps/api/src/services/stairs-service.ts`).
- **Search**: Nominatim through the backend proxy. Debounced to 600 ms, needs at least 3
  characters, sends at most 1 request per second, and results are cached.
- **Data provenance**: official records, OSM data, calculated routes, user GPX and inferred
  classifications are labelled separately (see the "Zdroje dat" dialog).

## Languages and coverage

- **Czech and English UI.** The language follows the browser (Czech/Slovak → Czech, anything else → English) and can be switched in Settings ("Mapa" → "Nastavení"); the choice is remembered. Texts live in `apps/web/src/i18n/cs.ts` and `en.ts` (the English file is type-checked against the Czech keys).
- Logic and the server stay language-neutral: route-matching explanations, quality notes, GPX and data warnings, score explanations and API errors are **codes**, turned into text by the UI (`apps/web/src/i18n/format.ts`). API errors carry `code` + upstream `detail` next to the Czech `error` message.
- **Worldwide use:** the map, routing (BRouter, Valhalla), GPX import/analysis/export, OSM road descriptions and search work anywhere. Search is worldwide and prefers places in the visible map area. The official infrastructure layers, the path/lane classification, the statistics and the example route cover **Brno only**; elsewhere route sections show as "not verified" (with OSM descriptions for calculated routes).

## Quick start (development)

Requires **Node.js 20+** (tested with 22.21) and npm 10.

```bash
cp .env.example .env        # optional – defaults work without it
npm install
npm run dev                 # API on :3001 + Vite on :5173
```

Open **http://localhost:5173**. On first start the API downloads the official dataset (about 2 s)
into `apps/api/data-cache/`.

Windows 11: works in PowerShell and in WSL2. Paths are never hardcoded; the cache folder is
configurable (`CACHE_DIR`). macOS and Linux work the same way.

Claude Code cloud sessions need a proxy flag and an allowlisted environment. See
[docs/CLOUD_SESSIONS.md](docs/CLOUD_SESSIONS.md).

## Production (Docker Compose)

```bash
docker compose up -d --build
```

- App: **http://localhost:8080** (change the port with `WEB_PUBLIC_PORT`).
- nginx serves the built SPA and proxies `/api` to the API container, so there are no CORS
  problems.
- API health: `http://localhost:8080/api/health` (also the container `HEALTHCHECK`).
- The dataset cache is kept in the `bce-cache` volume.

Without Docker: `npm run build && npm start` runs the API on :3001. Serve `apps/web/dist` with any
static server that proxies `/api` to it (see `apps/web/nginx.conf`).

Works with Docker Desktop + WSL2 on Windows, Docker Desktop on macOS and Docker Engine on Linux.

## Live deployment (cyklo.nettio.eu)

Production runs at **https://cyklo.nettio.eu** on the nettio.eu VPS:

- Every push to `main` runs `.github/workflows/deploy.yml`: the test suite (`tests.yml`), then builds and
  pushes the public images `ghcr.io/marekmelichar/brno-cycle-explorer/{api,web}:<sha>`, then deploys.
- The deploy uses a restricted SSH key (secret `CYKLO_DEPLOY_KEY`). The server only accepts
  `deploy <sha>` for the current head of `main`, fetches `docker-compose.prod.yml` from GitHub itself and
  runs it as compose project `cyklo` with `IMAGE_TAG=<sha>`.
- `cyklo-web` joins the shared `edge` network. The platform's edge-nginx (separate repo) terminates TLS
  for `cyklo.nettio.eu` and proxies to it. The app sends its own Content-Security-Policy (see
  `apps/web/nginx.conf`).
- Pull requests run the typecheck, unit tests and build (`tests.yml`). The Playwright browser tests
  run locally on demand (`npm run test:e2e`); in CI only when started by hand
  (Actions → Tests → Run workflow).
- `live-check.yml` asks the live site every hour: the page, the age of the data and one real route. A
  failed run is the alarm; GitHub mails it according to your notification settings (Settings →
  Notifications → Actions). GitHub turns schedules off after 60 days without a commit in the repository.

## Configuration

All settings are environment variables. See [.env.example](.env.example). Main ones:

| Variable | Default | Purpose |
|---|---|---|
| `OVERPASS_URLS` | `https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter,https://overpass.private.coffee/api/interpreter` | Overpass endpoints for the stairs finder, tried in order (empty = off) |
| `STAIRS_BBOX` | `16.45,49.12,16.75,49.3` | Area searched for stairs: minLon,minLat,maxLon,maxLat |
| `STAIRS_REFRESH_DAYS` | `7` | Stairs data refresh interval |
| `ARCGIS_LAYER_URL` | Brno FeatureServer layer 0 | Official data source |
| `CACHE_DIR` | `./data-cache` | Dataset cache |
| `DATA_REFRESH_INTERVAL_HOURS` | 24 | Automatic refresh |
| `DATA_IMPORT` | `false` | `true` lets anyone who reaches the API replace the city data with a GeoJSON file |
| `ROUTE_LIMIT_PER_MINUTE` / `GEOCODE_LIMIT_PER_MINUTE` | 30 / 60 | Requests from one address; 0 = no limit. Refreshing data by hand: 5 per 10 minutes |
| `ROUTING_ENGINES` | `brouter,valhalla` | Enabled engines, first = default (`ROUTING_PROVIDER=none` turns routing off) |
| `BROUTER_URL` | `https://brouter.de` | BRouter server; any other address is taken as your own one (requests run side by side) |
| `BROUTER_FALLBACK_URL` | – | Backup for your own BRouter when it is down or has no data for the place |
| `VALHALLA_URL` | `https://valhalla1.openstreetmap.de` | Valhalla server |
| `GEOCODER_URL` / `GEOCODER_USER_AGENT` | Nominatim | Search |
| `BASEMAP_STYLES` | Aerial (default), Cyklo, Topo, CyclOSM, Dark | JSON list of MapLibre styles; `"variant":"cycling"` applies the cycling restyle |
| `TERRAIN_TILES_URL` | AWS Terrain Tiles (terrarium) | Elevation tiles for relief shading and 3D; `none` = off. Add a new host to the CSP in `apps/web/nginx.conf` |
| `NOISE_LAYER_URL` / `NOISE_REFRESH_DAYS` | Brno noise map 2022 / 30 | ArcGIS FeatureServer layer of the noise map; `none` = off |
| `CYCLE_TILES_URL` / `CYCLE_TILES_REFRESH_HOURS` | `cycle.json` of the release `cycle-tiles` / 1 | OSM cycling layer; `none` = off |
| `TRAFFIC_JAMS_URL` / `TRAFFIC_ALERTS_URL` / `TRAFFIC_REFRESH_SECONDS` | City of Brno Waze feeds / 120 | Live traffic layer; `none` = off |
| `WEATHER_URL` / `WEATHER_USER_AGENT` | MET Norway locationforecast / `GEOCODER_USER_AGENT` | Hourly weather; `none` = off. MET requires an identifying User-Agent |

No API keys are needed for the basemap, the official data, routing or search.

### External routing dependency

BRouter uses the **public brouter.de server** by default (no SLA, limited capacity; the app sends
at most one request per ~1.1 s and caches uploaded profiles for 30 min). A route takes 4–6 requests,
which was 11–30 s and more when measured in December 2026.

Production runs **its own BRouter** (`docker-compose.prod.yml`): the official image, plus a small
container that downloads the map data `E15_N45.rd5` (15–20° E, 45–50° N, ~130 MB) and renews it weekly.
The same variants take under a second in the city; the first route of each ride type and preference
after a restart takes about 3 s (profile upload). When it is down or a route leaves that area, the API
asks `BROUTER_FALLBACK_URL` (brouter.de). Upgrading the image: check that `CUSTOMPROFILESPATH` still
works, and that the version of `lookups.dat` matches the data. Valhalla stays available as the second
engine.


By default, automatic routing uses the **public FOSSGIS Valhalla instance**
(`valhalla1.openstreetmap.de`). It has a fair-use policy and **no SLA**. If it is unreachable,
the planner shows the error and no route is drawn: the app never falls back to straight lines.
For heavier use, run your own Valhalla with a Czech OSM extract
(e.g. the `ghcr.io/gis-ops/docker-valhalla/valhalla` image with
`tile_urls=https://download.geofabrik.de/europe/czech-republic-latest.osm.pbf`) and set
`VALHALLA_URL`. Set `ROUTING_PROVIDER=none` to turn routing off. Map, GPX analysis, manual
drawing and statistics keep working either way. Other engines (e.g. GraphHopper) can be added by
implementing `RoutingProvider` in `apps/api/src/adapters/routing/`.

### Basemap providers

OpenFreeMap's public instance has no SLA. To use another provider, set `BASEMAP_STYLES`, for
example:
`[{"id":"maptiler","label":"MapTiler","url":"https://api.maptiler.com/maps/streets-v2/style.json?key=KEY","dark":false}]`.

A custom OpenMapTiles style can use our looks: `"variant":"topo"` or `"variant":"cycling"`. An entry
with `"nightOf":"<id>"` replaces that basemap in night mode and is not listed on its own.

## Cycling layer (OpenStreetMap)

```
Geofabrik extract → tiles/CycleProfile.java (Planetiler) → GitHub release "cycle-tiles" → API (CACHE_DIR) → browser (HTTP ranges)
```

**Build.** `.github/workflows/cycle-tiles.yml` runs every Monday and by hand (Actions → Cycle tiles →
Run workflow). It uploads `cycle-<hash>.pmtiles` and then `cycle.json` (date of the OSM data, bbox,
size, SHA-256) to the release with the fixed tag `cycle-tiles`. Pull requests that touch the build
only build it and keep the result as a workflow artifact. Neither tiles nor OSM extracts are committed.
**The first release needs one manual run after the workflow is on `main`**; until then the app says
that the data is not available. GitHub pauses scheduled workflows in a public repository after 60 days
without activity; the layer then keeps its last data, and the legend in the menu shows their date.

**Area.** `bbox` in `tiles/config.json` (now 16.0,48.75,17.2,49.6) is the only place to change. The
extract already covers the whole country. Every build prints what it holds at `samplePlaces` and fails
if one of them is empty. The API and the web take the area from `cycle.json`.

**Local build** (Java 25+, Node 20+, about 1 GB download):

```bash
tiles/build.sh
```

Serve `tiles/build` with any web server and set `CYCLE_TILES_URL=http://localhost:<port>/cycle.json`.
`OSM_PBF=/path/file.osm.pbf` uses a file you already have.

**Tile layers.**

| Layer | Content | Attributes |
|---|---|---|
| `cycle_routes` (z7–14) | ways in `route=bicycle` / `route=mtb` relations (not `state=proposed`) | `ref`, `name`, `network` (all routes of the way, joined with `;`), `routes` (JSON, one entry per route) |
| `cycle_ways` (z11–14) | ways usable by bike; without motorways, private roads, `bicycle=no`, footways without a bicycle tag, driveways and parking aisles | `highway`, `surface`, `smoothness`, `tracktype`, `bicycle`, `class` |
| `cycle_poi` (z11–14) | stops for cyclists | `type`, `name`, `opening_hours`, `repair`, `osm` (e.g. `node/123`) |
| `cycle_spots` (z9–14) | pump tracks, dirt/BMX/bike parks, skateparks and other grounds for bikes; shapes of one place within 100 m are merged | `type` (`pumptrack`, `dirt`, `skatepark`, `bike_area`), `name`, `surface`, `opening_hours`, `osm` |
| `cycle_trails` (z10–14) | ways open to bikes with `mtb:scale`: paths from S0 (these from z13), forest tracks from S1 | `level` (`easy`, `medium`, `hard`), `scale`, `name`, `surface`, `oneway` |

**Surface class.** The rules are in `packages/geo/src/surface-rules.json`, read by both the tile build
and `classifySurface()` in `packages/geo`; both are checked against the same cases. Without a `surface`
tag, or with a value the rules do not know, the class is always `unknown`. `tracktype` and
`smoothness` only refine a surface that is there (broken asphalt is rough).

**API.** The archive is streamed to disk, checked against its size and SHA-256 and only then swapped
in; any failure keeps the last valid one. `/api/cycle/tiles.pmtiles` supports ranges (206, 416, ETag).
`/api/config` has the availability, attribution and data date, `/api/health` the state (`cycleTiles`).

**Licence.** The tiles are a database derived from OpenStreetMap, © OpenStreetMap contributors, under
the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Whoever reuses the
published archive has to credit OpenStreetMap and share adapted databases under the same licence.

## Architecture

```
apps/
  api/        Fastify REST API (Node + TS)
    src/adapters/brno-gis/    ArcGIS client (metadata, ID batching, split on truncation, retries, timeouts)
    src/adapters/routing/     RoutingProvider interface, Valhalla, None
    src/adapters/geocoding/   Nominatim (rate-limited queue + cache)
    src/services/             InfrastructureService (refresh, cache, import, last error)
    src/cache/                atomic JSON file cache
    src/routes/               /api/health, /api/config, /api/infrastructure[/meta|/refresh|/import], /api/route, /api/geocode, /api/cycle
  web/        React + TS + Vite + MUI + MapLibre + TanStack Query + Zustand + Recharts
    src/features/map|infrastructure|gpx|routing|analytics
tiles/        build of the OSM cycling overlay (Planetiler profile, area, metadata)
packages/
  shared/     types, category definitions + normalization table, example route
  geo/        geospatial core with no React: distance, GPX parse/export, normalization, matching, statistics, scoring
tests/
  e2e/        Playwright (desktop + mobile)
  fixtures/   real ArcGIS sample + layer metadata, real Brno GPX route
```

GPX files are processed **in the browser only**; they are never uploaded. Settings and saved
routes are kept in `localStorage`. **Settings → Backup** saves my places, saved routes and settings to a
JSON file and loads it in another browser (`apps/web/src/services/backup.ts`). The file is made and read
in the browser; it contains the home address.

## Tests

```bash
npm test             # Vitest: unit + integration tests
npm run test:e2e     # Playwright: starts dev servers if they are not running
E2E_BASE_URL=http://localhost:8080 npm run test:e2e   # against the Docker build
```

- Unit tests: geodesic distance (checked against Turf.js), polyline decoding, GPX parsing (several
  segments, corrupted points, missing elevation, invalid files, round trip), elevation hysteresis,
  normalization (real ArcGIS fixture, Web Mercator, null geometries), segment matching (parallel,
  tolerance, perpendicular crossing, short contacts, overlaps and ambiguity, mixed routes,
  pictograms, excluded records, invalid vertices, outside coverage, gap bridging), dataset
  de-duplication, and route scoring.
- Integration tests: an ArcGIS emulator with **4 500 records over a 2 000-record limit**,
  `exceededTransferLimit` splitting, partial and incomplete responses, HTTP and JSON errors,
  timeouts, cache persistence and warm start, keeping the last good data after a failure, no
  invented data, single-flight refresh, GeoJSON import, and the REST routes (Fastify inject,
  Valhalla adapter mocked).
- Browser tests: the map container has a real size; MapLibre loads the OpenFreeMap style;
  vector features are **actually rendered** (streets, water, labels); vector tiles return HTTP
  200; no `tile.openstreetmap.org` requests and no "Access blocked" text; **pixel analysis** of a
  map screenshot (number of distinct colours, share of the dominant colour); the official overlay
  is rendered; clicking a feature shows its attributes; toggling a category hides or shows it
  without moving the map; switching basemap keeps the overlays and the view; a blocked basemap
  shows the error and retry works; GPX import → statistics → section explanation; GPX export is
  checked as XML (namespace, version, coordinates); the example route is calculated through
  Valhalla and exported; no console errors; desktop and mobile screenshots go to
  `tests/screenshots/`.

Linux without root: Playwright's Chromium needs `libnss3`, `libnspr4` and `libasound2`. Normally
run `npx playwright install --with-deps chromium`. Without sudo, you can extract the packages
with `apt-get download libnss3 libnspr4 libasound2t64` + `dpkg-deb -x` and point
`LD_LIBRARY_PATH` at them.

## Data sources and licences

- Cycling measures: © Statutární město Brno, open data (data.brno.cz).
- Basemap: OpenFreeMap, © OpenMapTiles, data © OpenStreetMap contributors (ODbL).
- CyclOSM: tiles by OpenStreetMap France, reusable under the
  [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/); data © OpenStreetMap contributors (ODbL).
- Cycling layer: © OpenStreetMap contributors, ODbL 1.0; extract by Geofabrik, tiles built with Planetiler. Not official city data.
- Routing: Valhalla (FOSSGIS), data © OpenStreetMap contributors.
- Search: Nominatim, data © OpenStreetMap contributors.
- Traffic noise: strategic noise map 2022, © Statutární město Brno, open data (CC BY).
- Weather: MET Norway locationforecast (CC BY 4.0).
- Aerial photos: Ortofoto ČR, ČÚZK, 2024–2025 ([terms](https://cuzk.gov.cz/Predpisy/Podminky-poskytovani-prostor-dat-a-sitovych-sluzeb/Podminky-poskytovani-prostorovych-dat-CUZK.aspx), CC BY 4.0). The terms ask for the
  year of the data: update it in `apps/api/src/config.ts` when ČÚZK publishes new photos (every spring).
- Live traffic: © Statutární město Brno, Waze data (CC BY 4.0, data.brno.cz).
- Elevation: AWS Open Data Terrain Tiles (Mapzen; SRTM and other public sources).

## Known limitations

- The municipal dataset covers only Brno's recorded measures. Paths through forests and fields,
  quiet streets and the surrounding towns are often missing, so a high "Neověřeno" share does not
  mean a route is bad.
- The classification is inferred from geometry. Parallel infrastructure within 8 m of a road
  (e.g. a path beside a main road) can be ambiguous; this is flagged in the quality report.
- Route scoring does not model traffic volume or safety; the app has no such data.
- Public Valhalla, Nominatim and OpenFreeMap instances have no SLA.
- Valhalla returns alternative routes only for 2-point requests. For more points, the variants
  come from different engine parameters.

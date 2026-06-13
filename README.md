# ✈ SkyTrace — Live Flight Tracker

A real-time, FlightRadar-style radar map that shows aircraft flying across the sky **right now** —
their position, altitude, speed, heading, type and country. Built as a single static web app with
**zero cost, no API keys, and no backend server**.

> **Live demo:** _enable GitHub Pages to get your link → `https://<your-username>.github.io/skytrace/`_

<!-- Tip: drop a screenshot at docs/screenshot.png and uncomment the line below -->
<!-- ![SkyTrace screenshot](docs/screenshot.png) -->

> Dark radar map • hundreds of live aircraft • colour-coded by altitude • click any plane for full details.

## Features

- 🛰 **Live aircraft** pulled every 8 seconds from open ADS-B data
- 🎯 **Smooth motion** — planes glide between updates using great-circle dead-reckoning (not teleporting)
- 🌈 **Altitude colouring** — warm = low, cool = high, with a legend
- 🧭 **Heading-accurate** rotating aircraft glyphs with optional flight trails
- 🔎 **Click any plane** for full details: callsign, registration, type, altitude, vertical rate,
  ground speed, heading, squawk, and **country derived from the ICAO 24-bit address**
- 📊 **Live stats** — count, airborne vs. on-ground, highest, fastest
- ⌨ **Search** by callsign / registration, and **quick-jump** to busy hubs worldwide
- 📍 **My location** button (uses browser geolocation)
- 🎛 Toggles for trails, callsign labels, and a minimum-altitude filter

## How it works

| Piece | Choice | Why |
|------|--------|-----|
| **Flight data** | [airplanes.live](https://airplanes.live) `v2/point` API | Free, no key, and the only major feed that sends `Access-Control-Allow-Origin: *`, so the browser can call it directly — no proxy needed. |
| **Map** | [Leaflet](https://leafletjs.com) + [CARTO](https://carto.com) dark basemap | Free tiles, no key. |
| **Rendering** | Custom `<canvas>` overlay | Draws hundreds of rotating, glowing aircraft at ~30 fps. |
| **Hosting** | GitHub Pages | A pure static site needs no server, so free static hosting just works. |

Because everything runs in the browser, there is **nothing to pay for and nothing to keep running**.

## Run locally

No build step. Just serve the folder (a server is only needed so the browser allows `fetch`):

```bash
# Python 3
python -m http.server 8000
# then open http://localhost:8000
```

Or with Node: `npx serve` — or simply open `index.html` in a browser.

## Deploy to GitHub Pages

```bash
git add -A
git commit -m "SkyTrace live flight tracker"
git push -u origin main
# In the repo: Settings → Pages → Build from branch → main / root
```

## Notes & attribution

- Aircraft data © [airplanes.live](https://airplanes.live) — please respect their
  [usage guidelines](https://airplanes.live/rest-api-adsb-data-field-descriptions/). SkyTrace makes one
  modest request per refresh.
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, tiles © [CARTO](https://carto.com/attributions).
- Coverage is community/crowdsourced ADS-B: excellent over land, sparser over open ocean. Each query
  covers up to a 250 nm radius around the map centre. Data is **not for navigation**.
- Country is inferred from the ICAO 24-bit address block (major allocations); rare blocks show as *Unknown*.

## License

[MIT](LICENSE)

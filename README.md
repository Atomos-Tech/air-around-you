# Air Around You

Air Around You helps families, schools, and community groups make everyday decisions during winter smog and urban air pollution.

[Open the live app](https://air-around-you.vercel.app/)

## Chosen vertical

**GenAI for urban air quality and sustainable daily routines.** This is our entry for PromptWars Virtual Main Challenge 06. The app helps people use local air-quality information to decide when to go outside, how to improve indoor air, and how to make lower-emission trips. Each action explains how it can reduce exposure or emissions.

## Approach and logic

The app checks available official feeds for each location. It chooses a recent reading for each metric independently, so an official AQI can appear alongside a modeled PM₂.₅ value when a nearby monitor lacks that measurement. It retains fresh official readings during brief outages and uses labeled model estimates for gaps. Where both sources lack a current value, the app shows it as unavailable. Each result carries its own source and timestamp.

**Today’s plan** filters a reviewed catalog of actions by the available US AQI and the user’s choices about audience, travel, timing, and indoor filtration. The quick plan picks the first eligible action in each category. On request, an AI model running in the browser selects one eligible action per category. The app validates those selections before displaying them with their published guidance and expected impact. The quick plan stays available if the AI model cannot run.

### Where the readings come from

| Reading           | Primary source                                                                                                                                                                                                                          | Fallback                                                                                        |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Air-quality index | [EPA AirNow](https://gispub.epa.gov/airnow/index.html?tab=current) monitor-based US NowCast AQI or [Singapore NEA](https://www.nea.gov.sg/our-services/pollution-control/air-and-coastal-water-quality-monitoring) regional 24-hour PSI | [Copernicus CAMS via Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) modeled US AQI |
| PM₂.₅             | Recent EPA AirNow station measurements or Singapore NEA regional measurements                                                                                                                                                           | Labeled CAMS area estimate                                                                      |
| Wind              | [U.S. National Weather Service](https://www.weather.gov/documentation/services-web-api) or [Singapore NEA](https://data.gov.sg/collections/1459/view) station observations                                                              | [Open-Meteo](https://open-meteo.com/en/docs) modeled wind and weather                           |

For India, the app links to the official CPCB monitoring portal and labels in-app CAMS readings as estimates. [CPCB monitoring portal](https://airquality.cpcb.gov.in/AQI_India/)

## How the solution works

1. Search for a city, drop a pin on the globe, or use **Find me** with browser permission.
2. Read the local air-quality index and PM₂.₅. Open the air details panel to check each source, timestamp, and available weather data. The app checks for updates about every five minutes while a location is open.
3. Save a place as **Home** to compare its PM₂.₅ with a place you’re visiting. The comparison shows the source and timestamp for both locations.
4. Open **Today’s plan** and choose who you’re planning for, how you’ll travel, whether outdoor timing is flexible, and whether an indoor air cleaner is available. Use the quick plan immediately or generate an AI-selected plan. The first AI request downloads the model to the browser.

## Assumptions made

- A recent monitor within 20 km can provide nearby context. Its reading represents that station. Regional readings represent the named region.
- CAMS estimates describe a wider area. The global grid is about 45 km and the European grid is about 11 km. Conditions on a specific street can differ from both a nearby station and the model.
- US AQI and Singapore’s PSI use different scales. The app uses US AQI for its activity rules and offers general guidance with an official advisory link where that scale is unavailable or where Singapore PSI is shown.
- The readings describe outdoor conditions. The planner uses the user’s answers to suggest practical indoor actions and describes their expected effects qualitatively.
- Precise device coordinates stay in the browser for location selection. Environmental providers that require coordinates receive a rounded location.

## Run locally

Use Node.js 22.12 or later and pnpm 11.13.1. The supported public data feeds require no API key.

```sh
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1 --port 5173
```

Open [the local app](http://127.0.0.1:5173/).

```sh
pnpm lint
pnpm typecheck
pnpm test
NITRO_PRESET=vercel pnpm build
```

The Vercel build writes its deployment output to `.vercel/output`. The app uses React, TanStack Start, MapLibre, and Three.js.

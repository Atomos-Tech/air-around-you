# Air Around You

Air Around You helps families, schools, and community groups explore outdoor air quality and plan their day. Search for a place, drop a pin on the globe, or use **Find me**. Save a location as **Home** to compare PM₂.₅ readings across two places.

[Open the live app](https://air-around-you.vercel.app/)

## Where the readings come from

| Reading           | Primary source                                                                                                                                                                                                                          | Fallback                                                                                        |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Air-quality index | [EPA AirNow](https://gispub.epa.gov/airnow/index.html?tab=current) monitor-based US NowCast AQI or [Singapore NEA](https://www.nea.gov.sg/our-services/pollution-control/air-and-coastal-water-quality-monitoring) regional 24-hour PSI | [Copernicus CAMS via Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) modeled US AQI |
| PM₂.₅             | Recent EPA AirNow station measurements or Singapore NEA regional measurements                                                                                                                                                           | Labeled CAMS area estimate                                                                      |
| Wind              | [U.S. National Weather Service](https://www.weather.gov/documentation/services-web-api) or [Singapore NEA](https://data.gov.sg/collections/1459/view) station observations                                                              | [Open-Meteo](https://open-meteo.com/en/docs) modeled wind and weather                           |

The app checks for updates about every five minutes while a location is open. Each displayed value carries its own source and timestamp. A fresh official reading takes precedence when available. For India, the app links to the [official CPCB monitoring portal](https://airquality.cpcb.gov.in/AQI_India/) and labels in-app CAMS readings as estimates. The global CAMS grid is about 45 km and the European grid is about 11 km.

## Daily plans and privacy

**Today’s plan** uses a reviewed catalog of outdoor activity, indoor air, and lower-emission travel actions. The optional AI planner runs on the device and selects from that catalog. It downloads its model on first use. Air-quality values come from the data feeds above.

The app keeps precise device coordinates in the browser for location selection. Where a data provider needs coordinates for an environmental query, the app sends rounded coordinates.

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

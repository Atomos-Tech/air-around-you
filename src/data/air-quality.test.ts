import { afterEach, expect, it, vi } from "vitest";
import {
  airCategory,
  currentEnvironment,
  EMPTY_ENVIRONMENT,
  fetchEnvironment,
} from "@/data/air-quality";
import { coarseCoordinate, searchPlaces } from "@/data/places";

const signal = new AbortController().signal;

afterEach(() => vi.unstubAllGlobals());

it("keeps precise device coordinates local and wraps the date line", () => {
  expect(coarseCoordinate({ latitude: 40.7128, longitude: -74.006 })).toEqual({
    latitude: 40.7,
    longitude: -74,
  });
  expect(coarseCoordinate({ latitude: 0, longitude: 179.98 }).longitude).toBe(-180);
});

it("uses clearly sourced model fallbacks where no official provider covers the point", async () => {
  const timestamp = new Date().toISOString().slice(0, 16);
  const request = vi.fn(async (input: string | URL) => {
    const url = new URL(input);
    expect(url.searchParams.get("latitude")).toBe("28.6");
    expect(url.searchParams.get("longitude")).toBe("77.2");
    if (url.hostname === "air-quality-api.open-meteo.com") {
      return Response.json({ current: { time: timestamp, us_aqi: 85, pm2_5: 23 } });
    }
    expect(url.hostname).toBe("api.open-meteo.com");
    return Response.json({ current: { time: timestamp, wind_speed_10m: 9 } });
  });
  vi.stubGlobal("fetch", request);
  const result = await fetchEnvironment({ latitude: 28.6139, longitude: 77.209 }, signal);
  expect(result.air).toMatchObject({ source: "cams_global", value: 85 });
  expect(result.pm25).toMatchObject({ source: "cams_global", value: 23 });
  expect(result.weather).toMatchObject({ source: "open-meteo", windSpeed: 9 });
  expect(request).toHaveBeenCalledTimes(2);
});

it("uses AirNow's published station AQI and separately validates measured PM₂.₅", async () => {
  const now = Date.now();
  const base = {
    SiteName: "New York monitor",
    Latitude: 40.713,
    Longitude: -74.006,
    ValidTime: now,
  };
  const request = vi.fn(async (input: string | URL) => {
    const url = new URL(input);
    if (url.hostname === "api.weather.gov") throw new Error("Weather unavailable");
    if (url.hostname !== "services.arcgis.com") throw new Error("Fallback unavailable");
    expect(url.hostname).toBe("services.arcgis.com");
    expect(url.searchParams.get("outFields")).toContain("OZONEPM_AQI");
    const box = url.searchParams.get("geometry")?.split(",").map(Number);
    expect(box).toHaveLength(4);
    if (!box) throw new Error("Bounding box missing");
    expect((box[0]! + box[2]!) / 2).toBeCloseTo(-74);
    expect((box[1]! + box[3]!) / 2).toBeCloseTo(40.7);
    return Response.json({
      features: [
        { attributes: { ...base, OZONEPM_AQI: 499, ValidTime: now - 3 * 3_600_000 } },
        { attributes: { ...base, OZONEPM_AQI: 0, PM25: 0, PM25_Measured: 1, PM25_Unit: "UG/M3" } },
        { attributes: { ...base, Latitude: 41.5, OZONEPM_AQI: 490 } },
      ],
    });
  });
  vi.stubGlobal("fetch", request);
  const result = await fetchEnvironment({ latitude: 40.7128, longitude: -74.006 }, signal);
  expect(result.air).toEqual({
    source: "airnow",
    area: "New York monitor",
    value: 0,
    timestamp: now,
  });
  expect(result.pm25?.value).toBe(0);
  expect(result.weather).toBeNull();
});

it("preserves an official index while filling only a missing measured concentration", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const host = new URL(input).hostname;
      if (host === "air-quality-api.open-meteo.com") {
        return Response.json({
          current: { time: new Date().toISOString().slice(0, 16), us_aqi: 75, pm2_5: 12 },
        });
      }
      if (host !== "services.arcgis.com") throw new Error("Weather unavailable");
      return Response.json({
        features: [
          {
            attributes: {
              SiteName: "New York monitor",
              Latitude: 40.71,
              Longitude: -74.01,
              ValidTime: Date.now(),
              OZONEPM_AQI: 39,
              PM25: 7,
              PM25_Measured: 0,
              PM25_Unit: "UG/M3",
            },
          },
        ],
      });
    }),
  );
  const value = await fetchEnvironment({ latitude: 40.713, longitude: -74.006 }, signal);
  expect(value.air).toMatchObject({ source: "airnow", value: 39 });
  expect(value.pm25).toMatchObject({ source: "cams_global", value: 12 });
});

it("keeps the NEA regional PSI and PM₂.₅ timestamps separate and converts official wind units", async () => {
  const now = Date.now();
  const near = { latitude: 1.34, longitude: 103.84 };
  const regions = [{ name: "central", labelLocation: near }];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = new URL(input);
      expect(url.hostname).toBe("api-open.data.gov.sg");
      expect(url.search).toBe("");
      const metric = url.pathname.split("/").at(-1);
      if (metric === "psi" || metric === "pm25") {
        const timestamp = new Date(metric === "psi" ? now - 3_600_000 : now).toISOString();
        const readings =
          metric === "psi"
            ? { psi_twenty_four_hourly: { central: 120 } }
            : { pm25_one_hourly: { central: 16 } };
        return Response.json({
          data: { items: [{ timestamp, readings }], regionMetadata: regions },
        });
      }
      const direction = metric === "wind-direction";
      return Response.json({
        data: {
          stations: [{ id: "S1", name: "Central station", location: near }],
          readings: [
            {
              timestamp: new Date(now).toISOString(),
              data: [{ stationId: "S1", value: direction ? 180 : 10 }],
            },
          ],
          readingUnit: direction ? "degrees" : "knots",
        },
      });
    }),
  );
  const readings = await fetchEnvironment({ latitude: 1.343, longitude: 103.842 }, signal);
  expect(readings.air).toMatchObject({ value: 120, timestamp: now - 3_600_000, source: "nea" });
  expect(readings.pm25).toMatchObject({ value: 16, timestamp: now, source: "nea" });
  if (!readings.air) throw new Error("Missing regional PSI");
  expect(airCategory(readings.air).label).toBe("Unhealthy");
  expect(airCategory({ ...readings.air, source: "airnow" }).label).toBe(
    "Unhealthy for sensitive groups",
  );
  expect(readings.weather).toMatchObject({
    area: "Central station",
    windSpeed: 18.52,
    windFrom: 180,
    source: "nea",
  });
});

it("keeps nearby NWS weather available when the station air feed fails", async () => {
  const now = Date.now();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = new URL(input);
      if (url.hostname !== "api.weather.gov") throw new Error("Air unavailable");
      if (url.pathname.startsWith("/points/")) {
        expect(url.pathname).toBe("/points/40.7,-74.0");
        return Response.json({
          properties: {
            observationStations: "https://api.weather.gov/gridpoints/OKX/34,38/stations",
          },
        });
      }
      if (url.pathname.startsWith("/gridpoints/")) {
        return Response.json({
          features: [
            {
              geometry: { coordinates: [-74, 40.7] },
              properties: { stationIdentifier: "KNYC", name: "Central Park" },
            },
          ],
        });
      }
      expect(url.pathname).toBe("/stations/KNYC/observations/latest");
      return Response.json({
        properties: {
          timestamp: new Date(now).toISOString(),
          windSpeed: { value: 0, unitCode: "wmoUnit:km_h-1" },
          windDirection: { value: 0, unitCode: "wmoUnit:degree_(angle)" },
        },
      });
    }),
  );
  expect(await fetchEnvironment({ latitude: 40.7128, longitude: -74.006 }, signal)).toEqual({
    air: null,
    pm25: null,
    weather: { source: "nws", area: "Central Park", timestamp: now, windSpeed: 0, windFrom: 0 },
  });
});

it("drops expired readings rather than treating them as current", () => {
  const now = Date.now();
  const stale = {
    source: "airnow",
    area: "New York monitor",
    value: 55,
    timestamp: now - 3 * 3_600_000,
  } as const;
  expect(currentEnvironment({ ...EMPTY_ENVIRONMENT, air: stale, pm25: stale }, now)).toEqual(
    EMPTY_ENVIRONMENT,
  );
});

it("retains usable worldwide search results when the geocoder returns malformed rows", async () => {
  const city = {
    id: 123,
    name: "Example city",
    latitude: 0,
    longitude: 180,
    country_code: "GB",
    country: "United Kingdom",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        results: [
          null,
          { ...city, latitude: 91 },
          { ...city, id: undefined },
          { ...city, name: {} },
          city,
        ],
      }),
    ),
  );
  expect(await searchPlaces("Example", new AbortController().signal)).toEqual([
    {
      id: "123",
      name: "Example city",
      latitude: 0,
      longitude: 180,
      countryCode: "GB",
      region: "United Kingdom",
    },
  ]);
});

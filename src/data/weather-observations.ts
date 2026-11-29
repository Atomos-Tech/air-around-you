import {
  distanceKm,
  NEA_API,
  observationSourceFor,
  readFeed,
  recentObservation,
} from "./air-observations";
import type { MapPoint } from "./places";
import { isRecord, nonnegative } from "./validation";

export const WEATHER_SOURCES = {
  nws: {
    name: "U.S. National Weather Service",
    url: "https://www.weather.gov/documentation/services-web-api",
  },
  "open-meteo": { name: "Open-Meteo model", url: "https://open-meteo.com/en/docs" },
  nea: { name: "Singapore NEA weather", url: "https://data.gov.sg/collections/1459/view" },
} as const;

export type WeatherReading = {
  source: keyof typeof WEATHER_SOURCES;
  area: string;
  timestamp: number;
  windSpeed: number;
  windFrom: number | null;
  cloudCover?: number | null;
  visibility?: number | null;
  fog?: boolean;
};

async function readNws(
  point: MapPoint,
  coarse: MapPoint,
  signal: AbortSignal,
): Promise<WeatherReading | null> {
  const base = "https://api.weather.gov";
  const { properties } = await readFeed(
    `${base}/points/${coarse.latitude.toFixed(1)},${coarse.longitude.toFixed(1)}`,
    signal,
  );
  const stationsUrl = isRecord(properties) ? properties["observationStations"] : null;
  if (
    typeof stationsUrl !== "string" ||
    !/^https:\/\/api\.weather\.gov\/gridpoints\/[A-Z]{3}\/\d+,\d+\/stations$/.test(stationsUrl)
  )
    return null;
  const { features } = await readFeed(stationsUrl, signal);
  if (!Array.isArray(features)) return null;
  const stations = features
    .flatMap((feature: unknown) => nwsStation(point, feature) ?? [])
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 3);
  for (const station of stations) {
    const reading = await nwsWind(station, signal).catch(() => null);
    if (reading || signal.aborted) return reading;
  }
  return null;
}

function nwsStation(point: MapPoint, station: unknown) {
  if (!isRecord(station) || !isRecord(station["geometry"]) || !isRecord(station["properties"]))
    return null;
  const { coordinates } = station["geometry"];
  if (!Array.isArray(coordinates)) return null;
  const [longitude, latitude] = coordinates;
  const distance = distanceKm(point, latitude, longitude);
  const { stationIdentifier, name } = station["properties"];
  if (
    distance >= 20 ||
    typeof stationIdentifier !== "string" ||
    !/^[A-Z0-9]{3,6}$/.test(stationIdentifier) ||
    typeof name !== "string"
  )
    return null;
  return { stationIdentifier, name, distance };
}

async function nwsWind(
  station: { stationIdentifier: string; name: string },
  signal: AbortSignal,
): Promise<WeatherReading | null> {
  const { properties } = await readFeed(
    `https://api.weather.gov/stations/${station.stationIdentifier}/observations/latest?require_qc=true`,
    signal,
  );
  if (!isRecord(properties) || typeof properties["timestamp"] !== "string") return null;
  const timestamp = Date.parse(properties["timestamp"]);
  const windSpeed = weatherValue(properties["windSpeed"], "wmoUnit:km_h-1");
  if (!recentObservation(timestamp) || windSpeed === null) return null;
  const windFrom = weatherValue(properties["windDirection"], "wmoUnit:degree_(angle)", 360);
  return { source: "nws", area: station.name, timestamp, windSpeed, windFrom };
}

function weatherValue(input: unknown, unit: string, max?: number) {
  return isRecord(input) && input["unitCode"] === unit ? nonnegative(input["value"], max) : null;
}

async function neaWind(metric: "wind-speed" | "wind-direction", signal: AbortSignal) {
  const { data } = await readFeed(`${NEA_API}/${metric}`, signal);
  if (!isRecord(data) || !Array.isArray(data["readings"]) || !Array.isArray(data["stations"]))
    return null;
  const item: unknown = data["readings"][0];
  if (!isRecord(item) || typeof item["timestamp"] !== "string" || !Array.isArray(item["data"]))
    return null;
  const timestamp = Date.parse(item["timestamp"]);
  if (!recentObservation(timestamp)) return null;
  const values = new Map<string, number>();
  for (const row of item["data"] as unknown[]) {
    if (!isRecord(row) || typeof row["stationId"] !== "string") continue;
    const value = nonnegative(row["value"], metric === "wind-direction" ? 360 : undefined);
    if (value !== null) values.set(row["stationId"], value);
  }
  return { timestamp, stations: data["stations"] as unknown[], values, unit: data["readingUnit"] };
}

async function readNeaWeather(
  point: MapPoint,
  signal: AbortSignal,
): Promise<WeatherReading | null> {
  const [speeds, directions] = await Promise.all([
    neaWind("wind-speed", signal),
    neaWind("wind-direction", signal).catch(() => null),
  ]);
  if (speeds?.unit !== "knots") return null;
  let best: WeatherReading | null = null;
  let closest = 20;
  for (const row of speeds.stations) {
    if (
      !isRecord(row) ||
      typeof row["id"] !== "string" ||
      typeof row["name"] !== "string" ||
      !isRecord(row["location"])
    )
      continue;
    const speed = speeds.values.get(row["id"]);
    const distance = distanceKm(point, row["location"]["latitude"], row["location"]["longitude"]);
    if (speed === undefined || distance >= closest) continue;
    const windFrom =
      directions?.unit === "degrees" && directions.timestamp === speeds.timestamp
        ? (directions.values.get(row["id"]) ?? null)
        : null;
    closest = distance;
    best = {
      source: "nea",
      area: row["name"],
      timestamp: speeds.timestamp,
      windSpeed: speed * 1.852,
      windFrom,
    };
  }
  return best;
}

export function fetchWeatherObservation(point: MapPoint, coarse: MapPoint, signal: AbortSignal) {
  const source = observationSourceFor(point);
  if (source === "nea") return readNeaWeather(point, signal);
  if (source === "airnow") return readNws(point, coarse, signal);
  return Promise.resolve(null);
}

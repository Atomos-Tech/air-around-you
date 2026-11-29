import type { MapPoint } from "./places";
import { isLatitude, isLongitude, isRecord, nonnegative } from "./validation";

export const AIR_OBSERVATION_SOURCES = {
  airnow: {
    name: "EPA AirNow",
    index: "US NowCast AQI",
    url: "https://gispub.epa.gov/airnow/index.html?tab=current",
    detail: "Preliminary station readings",
  },
  nea: {
    name: "Singapore NEA",
    index: "24-hour PSI",
    url: "https://www.nea.gov.sg/our-services/pollution-control/air-and-coastal-water-quality-monitoring",
    detail: "Regional index and one-hour PM₂.₅ measurements",
  },
} as const;

export type AirSource = keyof typeof AIR_OBSERVATION_SOURCES;
export type AirObservation = { source: AirSource; value: number; timestamp: number; area: string };
export const EMPTY_AIR = { air: null, observation: null };

export function recentObservation(timestamp: number, now = Date.now()) {
  const age = now - timestamp;
  return age >= -15 * 60_000 && age <= 2 * 60 * 60_000;
}

export function distanceKm(point: MapPoint, latitude: unknown, longitude: unknown) {
  if (!isLatitude(latitude) || !isLongitude(longitude)) return Infinity;
  const radians = Math.PI / 180;
  const halfLatitude = ((latitude - point.latitude) * radians) / 2;
  const halfLongitude = ((longitude - point.longitude) * radians) / 2;
  const sineSquared =
    Math.sin(halfLatitude) ** 2 +
    Math.cos(point.latitude * radians) *
      Math.cos(latitude * radians) *
      Math.sin(halfLongitude) ** 2;
  return 12_742 * Math.asin(Math.sqrt(Math.min(1, sineSquared)));
}

export async function readFeed(url: URL | string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Observation feed unavailable");
  const payload: unknown = await response.json();
  if (!isRecord(payload)) throw new Error("Invalid observation feed");
  return payload;
}

type StationRecord = {
  value: unknown;
  timestamp: number;
  name: unknown;
  latitude: unknown;
  longitude: unknown;
};

function chooseNearest(source: AirSource, point: MapPoint, stations: Iterable<StationRecord>) {
  let nearest: AirObservation | null = null;
  let closestKm = 20;
  for (const station of stations) {
    const value = nonnegative(station.value);
    if (value === null || typeof station["name"] !== "string" || !station["name"].trim()) continue;
    if (!recentObservation(station["timestamp"])) continue;
    const distance = distanceKm(point, station["latitude"], station["longitude"]);
    if (distance >= closestKm) continue;
    closestKm = distance;
    nearest = { source, value, timestamp: station["timestamp"], area: station["name"] };
  }
  return nearest;
}

async function readAirNow(point: MapPoint, requestPoint: MapPoint, signal: AbortSignal) {
  const url = new URL(
    "https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/Air%20Now%20Current%20Monitor%20Data%20Public/FeatureServer/0/query",
  );
  const { latitude, longitude } = requestPoint;
  const width = 0.3 / Math.cos((latitude * Math.PI) / 180);
  url.search = new URLSearchParams({
    f: "json",
    where: "OZONEPM_AQI >= 0 OR (PM25 >= 0 AND PM25_Measured = 1)",
    geometry: [longitude - width, latitude - 0.3, longitude + width, latitude + 0.3]
      .map((edge) => edge.toFixed(3))
      .join(","),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    returnGeometry: "false",
    outFields: "SiteName,Latitude,Longitude,OZONEPM_AQI,PM25,PM25_Unit,PM25_Measured,ValidTime",
  }).toString();
  const feed = await readFeed(url, signal);
  if (!Array.isArray(feed["features"])) throw new Error("Invalid AirNow station feed");
  const stations = feed["features"].flatMap((row: unknown) => {
    const entry = isRecord(row) ? row["attributes"] : null;
    if (!isRecord(entry) || typeof entry["ValidTime"] !== "number") return [];
    const station = {
      timestamp: entry["ValidTime"],
      name: entry["SiteName"],
      latitude: entry["Latitude"],
      longitude: entry["Longitude"],
    };
    return [
      {
        ...station,
        aqi: nonnegative(entry["OZONEPM_AQI"], 500),
        pm25: entry["PM25_Measured"] === 1 && entry["PM25_Unit"] === "UG/M3" ? entry["PM25"] : null,
      },
    ];
  });
  return {
    air: chooseNearest(
      "airnow",
      point,
      stations.map((station) => ({ ...station, value: station.aqi })),
    ),
    observation: chooseNearest(
      "airnow",
      point,
      stations.map((station) => ({ ...station, value: station.pm25 })),
    ),
  };
}

export const NEA_API = "https://api-open.data.gov.sg/v2/real-time/api";

async function readSingapore(point: MapPoint, metric: "psi" | "pm25", signal: AbortSignal) {
  const { data } = await readFeed(`${NEA_API}/${metric}`, signal);
  if (!isRecord(data) || !Array.isArray(data["items"]) || !Array.isArray(data["regionMetadata"]))
    throw new Error("Invalid NEA regional feed");
  const item: unknown = data["items"][0];
  if (!isRecord(item) || typeof item["timestamp"] !== "string" || !isRecord(item["readings"]))
    return null;
  const values = item["readings"][metric === "psi" ? "psi_twenty_four_hourly" : "pm25_one_hourly"];
  if (!isRecord(values)) return null;
  const timestamp = Date.parse(item["timestamp"]);
  const regions = data["regionMetadata"].flatMap((row: unknown) => {
    if (!isRecord(row) || typeof row["name"] !== "string" || !isRecord(row["labelLocation"]))
      return [];
    return [
      {
        latitude: row["labelLocation"]["latitude"],
        longitude: row["labelLocation"]["longitude"],
        name: `Singapore · ${row["name"]} region`,
        value: values[row["name"]],
        timestamp,
      },
    ];
  });
  return chooseNearest("nea", point, regions);
}

export function observationSourceFor({ latitude, longitude }: MapPoint): AirSource | null {
  if (latitude >= 1.2 && latitude <= 1.5 && longitude >= 103.6 && longitude <= 104.0) return "nea";
  if (latitude >= 17 && latitude <= 72 && longitude >= -170 && longitude <= -51) return "airnow";
  return null;
}

export async function fetchAirObservations(
  point: MapPoint,
  requestPoint: MapPoint,
  signal: AbortSignal,
) {
  const source = observationSourceFor(point);
  if (source === "airnow") return readAirNow(point, requestPoint, signal);
  if (source !== "nea") return EMPTY_AIR;

  const [psi, pm25] = await Promise.allSettled([
    readSingapore(point, "psi", signal),
    readSingapore(point, "pm25", signal),
  ]);
  return {
    air: psi.status === "fulfilled" ? psi.value : null,
    observation: pm25.status === "fulfilled" ? pm25.value : null,
  };
}

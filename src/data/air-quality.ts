import {
  AIR_OBSERVATION_SOURCES,
  EMPTY_AIR,
  fetchAirObservations,
  recentObservation,
  type AirObservation,
} from "./air-observations";
import { fetchModeledAir, fetchModeledWeather, type ModeledAir } from "./modeled-conditions";
import { coarseCoordinate, type MapPoint } from "./places";
import { fetchWeatherObservation, type WeatherReading } from "./weather-observations";

const MODEL_SOURCES = {
  cams_global: {
    name: "Copernicus CAMS global via Open-Meteo",
    index: "modeled US AQI",
    url: "https://open-meteo.com/en/docs/air-quality-api",
    detail: "Area estimate · ~45 km grid",
  },
  cams_europe: {
    name: "Copernicus CAMS Europe via Open-Meteo",
    index: "modeled US AQI",
    url: "https://open-meteo.com/en/docs/air-quality-api",
    detail: "Area estimate · ~11 km grid",
  },
} as const;

export const AIR_SOURCES = { ...AIR_OBSERVATION_SOURCES, ...MODEL_SOURCES };

export type AirReading =
  AirObservation | (Omit<AirObservation, "source"> & { source: ModeledAir["model"] });
export type { WeatherReading };
export type Environment = {
  air: AirReading | null;
  pm25: AirReading | null;
  weather: WeatherReading | null;
  modelDetails?: ModeledAir | null;
};

export const EMPTY_ENVIRONMENT: Environment = { air: null, pm25: null, weather: null };

export function isModeled(source: AirReading["source"] | WeatherReading["source"]) {
  return source === "cams_global" || source === "cams_europe" || source === "open-meteo";
}

function modelReading(model: ModeledAir | null, value: number | null): AirReading | null {
  if (!model || value === null || !recentObservation(model.timestamp)) return null;
  return {
    source: model.model,
    value,
    timestamp: model.timestamp,
    area: MODEL_SOURCES[model.model].detail,
  };
}

async function airWithFallback(point: MapPoint, coarse: MapPoint, signal: AbortSignal) {
  const officialSignal = AbortSignal.any([signal, AbortSignal.timeout(4_000)]);
  const { air, observation } = await fetchAirObservations(point, coarse, officialSignal).catch(
    () => EMPTY_AIR,
  );
  if (air && observation) return { air, pm25: observation };
  signal.throwIfAborted();
  const model = await fetchModeledAir(coarse, signal).catch(() => null);
  return {
    air: air ?? modelReading(model, model?.usAqi ?? null),
    pm25: observation ?? modelReading(model, model?.pm25 ?? null),
    ...(model && recentObservation(model.timestamp) && { modelDetails: model }),
  };
}

async function weatherWithFallback(point: MapPoint, coarse: MapPoint, signal: AbortSignal) {
  const officialSignal = AbortSignal.any([signal, AbortSignal.timeout(5_000)]);
  const official = await fetchWeatherObservation(point, coarse, officialSignal).catch(() => null);
  if (official) return official;
  signal.throwIfAborted();
  return fetchModeledWeather(coarse, signal);
}

export async function fetchEnvironment(point: MapPoint, signal: AbortSignal): Promise<Environment> {
  const coarse = coarseCoordinate(point);
  const [air, weather] = await Promise.allSettled([
    airWithFallback(point, coarse, signal),
    weatherWithFallback(point, coarse, signal),
  ]);
  return {
    ...(air.status === "fulfilled" ? air.value : { air: null, pm25: null }),
    weather: weather.status === "fulfilled" ? weather.value : null,
  };
}

export function currentEnvironment(
  { air, pm25, weather, modelDetails }: Environment,
  now = Date.now(),
) {
  return {
    air: air && recentObservation(air.timestamp, now) ? air : null,
    pm25: pm25 && recentObservation(pm25.timestamp, now) ? pm25 : null,
    weather: weather && recentObservation(weather.timestamp, now) ? weather : null,
    ...(modelDetails && recentObservation(modelDetails.timestamp, now) && { modelDetails }),
  };
}

export function indexLabel(air: AirReading) {
  return `${air.value} ${AIR_SOURCES[air.source].index}`;
}

export function airCategory({ source, value }: AirReading) {
  if (value <= 50) return { label: "Good", severity: "good" };
  if (value <= 100) return { label: "Moderate", severity: "moderate" };
  if (source === "nea") {
    if (value <= 200) return { label: "Unhealthy", severity: "high" };
    if (value <= 300) return { label: "Very unhealthy", severity: "very-high" };
    return { label: "Hazardous", severity: "hazardous" };
  }
  if (value <= 150) return { label: "Unhealthy for sensitive groups", severity: "sensitive" };
  if (value <= 200) return { label: "Unhealthy", severity: "high" };
  if (value <= 300) return { label: "Very unhealthy", severity: "very-high" };
  return { label: "Hazardous", severity: "hazardous" };
}

export function formatTime(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(timestamp);
}

export function compassDirection(degrees: number) {
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(degrees / 45) % 8];
}

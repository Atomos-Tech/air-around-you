import { recentObservation } from "./air-observations";
import type { MapPoint } from "./places";
import { isRecord, nonnegative } from "./validation";
import type { WeatherReading } from "./weather-observations";

export type ModeledAir = {
  timestamp: number;
  model: "cams_europe" | "cams_global";
  pm25: number | null;
  pm10: number | null;
  nitrogenDioxide: number | null;
  ozone: number | null;
  carbonMonoxide: number | null;
  sulphurDioxide: number | null;
  usAqi: number | null;
  dust: number | null;
};

async function requestCurrent(
  base: string,
  point: MapPoint,
  fields: string,
  signal: AbortSignal,
  options?: Record<string, string>,
) {
  const url = new URL(base);
  url.search = new URLSearchParams({
    latitude: point.latitude.toFixed(1),
    longitude: point.longitude.toFixed(1),
    current: fields,
    timezone: "GMT",
    cell_selection: "nearest",
    ...options,
  }).toString();

  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Conditions request failed (${response.status})`);
  const payload: unknown = await response.json();
  const current = isRecord(payload) ? payload["current"] : null;
  if (!isRecord(current)) throw new Error("Provider reading missing");
  const time = current["time"];
  if (typeof time !== "string") throw new Error("Provider time missing");
  const timestamp = Date.parse(time.endsWith("Z") ? time : `${time}Z`);
  if (!Number.isFinite(timestamp)) throw new Error("Provider time invalid");
  return { current, timestamp };
}

export async function fetchModeledAir(point: MapPoint, signal: AbortSignal): Promise<ModeledAir> {
  async function read(model: ModeledAir["model"]) {
    const { timestamp, current } = await requestCurrent(
      "https://air-quality-api.open-meteo.com/v1/air-quality",
      point,
      "pm2_5,pm10,nitrogen_dioxide,ozone,carbon_monoxide,sulphur_dioxide,us_aqi,dust",
      signal,
      { domains: model },
    );
    return {
      timestamp,
      model,
      pm25: nonnegative(current["pm2_5"]),
      pm10: nonnegative(current["pm10"]),
      nitrogenDioxide: nonnegative(current["nitrogen_dioxide"]),
      ozone: nonnegative(current["ozone"]),
      carbonMonoxide: nonnegative(current["carbon_monoxide"]),
      sulphurDioxide: nonnegative(current["sulphur_dioxide"]),
      usAqi: nonnegative(current["us_aqi"]),
      dust: nonnegative(current["dust"]),
    };
  }

  const { latitude, longitude } = point;
  // Copernicus publishes a higher-resolution air-quality grid for this domain.
  if (latitude < 30 || latitude > 72 || longitude < -25 || longitude > 45) {
    return read("cams_global");
  }
  const regional = await read("cams_europe").catch((error: unknown) => {
    if (signal.aborted) throw error;
    return null;
  });
  if (regional?.pm25 != null && regional.usAqi !== null && recentObservation(regional.timestamp))
    return regional;
  return read("cams_global").catch((error: unknown) => {
    if (!signal.aborted && regional) return regional;
    throw error;
  });
}

export async function fetchModeledWeather(
  point: MapPoint,
  signal: AbortSignal,
): Promise<WeatherReading | null> {
  const { timestamp, current } = await requestCurrent(
    "https://api.open-meteo.com/v1/forecast",
    point,
    "wind_speed_10m,wind_direction_10m,cloud_cover,visibility,weather_code",
    signal,
    { models: "best_match" },
  );
  const windSpeed = nonnegative(current["wind_speed_10m"]);
  if (windSpeed === null) return null;
  return {
    source: "open-meteo",
    area: "Area model estimate",
    timestamp,
    windSpeed,
    windFrom: nonnegative(current["wind_direction_10m"], 360),
    cloudCover: nonnegative(current["cloud_cover"], 100),
    visibility: nonnegative(current["visibility"]),
    fog: current["weather_code"] === 45 || current["weather_code"] === 48,
  };
}

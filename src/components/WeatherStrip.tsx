import { Cloud, Wind } from "lucide-react";
import { compassDirection, formatTime, type WeatherReading } from "@/data/air-quality";
import { WEATHER_SOURCES } from "@/data/weather-observations";

export default function WeatherStrip({ weather }: { weather: WeatherReading | null }) {
  if (!weather) return <p className="reading-meta">Weather reading unavailable.</p>;
  const source = WEATHER_SOURCES[weather.source];
  return (
    <div className="weather-strip">
      <div>
        <span>
          <Wind aria-hidden="true" /> {Number(weather.windSpeed.toFixed(1))} km/h
          {weather.windSpeed > 0 &&
            weather.windFrom !== null &&
            ` from ${compassDirection(weather.windFrom)}`}
        </span>
        {weather.cloudCover != null && (
          <span>
            <Cloud aria-hidden="true" /> {weather.cloudCover}% cloud
          </span>
        )}
        {weather.fog && <span>Modeled fog</span>}
      </div>
      <p className="reading-meta">
        <a href={source.url} target="_blank" rel="noreferrer">
          {source.name}
        </a>
        {" · "}
        {weather.area} · {formatTime(weather.timestamp)}
      </p>
    </div>
  );
}

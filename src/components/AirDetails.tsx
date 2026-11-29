import { ArrowUpRight } from "lucide-react";

import {
  AIR_SOURCES,
  airCategory,
  formatTime,
  indexLabel,
  isModeled,
  type Environment,
} from "@/data/air-quality";
import type { ModeledAir } from "@/data/modeled-conditions";
import { localAdvisory } from "@/data/air-sources";
import ObservationCredit from "./ObservationCredit";
import WeatherStrip from "./WeatherStrip";

export default function AirDetails({
  conditions,
  loading,
  countryCode,
}: {
  conditions: Environment;
  loading: boolean;
  countryCode: string | undefined;
}) {
  const { air, weather, pm25, modelDetails } = conditions;
  const official = localAdvisory(countryCode);
  return (
    <>
      {air && (
        <section className="observed-air" aria-label="Air-quality index">
          <h3>
            {indexLabel(air)} · {airCategory(air).label}
          </h3>
          <ObservationCredit reading={air} />
          {!isModeled(air.source) && <p>{AIR_SOURCES[air.source].detail}</p>}
        </section>
      )}
      {pm25 && (
        <section className="observed-air" aria-label="PM₂.₅">
          <h3>
            {pm25.value} µg/m³ {isModeled(pm25.source) ? "modeled" : "measured"} PM₂.₅
          </h3>
          <ObservationCredit reading={pm25} />
        </section>
      )}
      {!air && !pm25 && (
        <p className="reading-meta">
          {loading ? "Getting air readings…" : "No recent air reading is available here."}
        </p>
      )}
      {modelDetails && <OtherPollutants reading={modelDetails} />}
      <WeatherStrip weather={weather} />
      {weather?.visibility != null && (
        <p className="reading-meta">
          Modeled visibility {(weather.visibility / 1000).toFixed(1)} km
        </p>
      )}
      {official && (
        <a className="guidance-link" href={official.url} target="_blank" rel="noreferrer">
          {official.name} <ArrowUpRight aria-hidden="true" />
        </a>
      )}
    </>
  );
}

const OTHER_POLLUTANTS = [
  ["pm10", "Inhalable particles (PM₁₀)"],
  ["nitrogenDioxide", "Nitrogen dioxide (NO₂)"],
  ["ozone", "Ozone (O₃)"],
  ["carbonMonoxide", "Carbon monoxide (CO)"],
  ["sulphurDioxide", "Sulphur dioxide (SO₂)"],
  ["dust", "Dust"],
] as const;

function OtherPollutants({ reading }: { reading: ModeledAir }) {
  const source = AIR_SOURCES[reading.model];
  return (
    <section className="modeled-pollutants" aria-labelledby="modeled-pollutants-title">
      <header className="modeled-pollutants-header">
        <h3 id="modeled-pollutants-title">Other modeled pollutants</h3>
        <div className="reading-meta modeled-pollutants-source">
          <a href={source.url} target="_blank" rel="noreferrer">
            {source.name}
          </a>
          <div className="modeled-pollutants-meta">
            <span>{source.detail}</span>
            <time dateTime={new Date(reading.timestamp).toISOString()}>
              {formatTime(reading.timestamp)}
            </time>
          </div>
        </div>
      </header>
      <dl className="pollutant-list">
        {OTHER_POLLUTANTS.map(([field, label]) => (
          <div key={field}>
            <dt>{label}</dt>
            <dd>{reading[field] === null ? "Unavailable" : `${reading[field]} µg/m³`}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

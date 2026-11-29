import { ArrowDownRight, ArrowLeftRight, House, Info } from "lucide-react";

import { airCategory, indexLabel, isModeled, type Environment } from "@/data/air-quality";
import type { PlaceSelection } from "@/data/places";
import ObservationCredit from "./ObservationCredit";
import WeatherStrip from "./WeatherStrip";

type Props = {
  place: PlaceSelection;
  home: PlaceSelection | null;
  conditions: Environment;
  loading: boolean;
  onOpen: (sheet: "air" | "compare" | "plan") => void;
  onVisit: (place: PlaceSelection) => void;
  onChooseHome: (place: PlaceSelection) => void;
};

export default function ConditionsCard({
  place,
  home,
  conditions,
  loading,
  onOpen,
  onVisit,
  onChooseHome,
}: Props) {
  const isHome = place.id === home?.id;
  return (
    <aside className="surface conditions-card" aria-label="Air around the selected location">
      <div className="place-heading">
        <div>
          <span className="place-role">{isHome ? "Home" : "Visiting"}</span>
          <h1>{place.name}</h1>
          <p>{place.region}</p>
        </div>
        <button
          type="button"
          className="data-label"
          aria-label="Air data details"
          onClick={() => onOpen("air")}
        >
          Air data
          <Info aria-hidden="true" />
        </button>
      </div>

      <AirSummary conditions={conditions} loading={loading} accuracyMeters={place.accuracyMeters} />
      <WeatherStrip weather={conditions.weather} />

      <div className="card-actions">
        <button
          type="button"
          className="map-button map-button-primary"
          onClick={() => onOpen("plan")}
        >
          Today’s plan <ArrowDownRight aria-hidden="true" />
        </button>
        {!isHome && home && (
          <button
            type="button"
            className="map-button"
            onClick={() => onOpen("compare")}
            aria-label="Compare with Home"
          >
            <ArrowLeftRight aria-hidden="true" /> Compare
          </button>
        )}
      </div>
      {!isHome && (
        <div className="home-tools">
          {home && (
            <button type="button" onClick={() => onVisit(home)}>
              <House aria-hidden="true" /> Return home
            </button>
          )}
          <button type="button" onClick={() => onChooseHome(place)}>
            Set as home
          </button>
        </div>
      )}
    </aside>
  );
}

function AirSummary({
  conditions,
  loading,
  accuracyMeters,
}: {
  conditions: Environment;
  loading: boolean;
  accuracyMeters: number | undefined;
}) {
  const { air, pm25 } = conditions;
  const category = air ? airCategory(air) : null;
  return (
    <div className="air-summary" aria-live="polite">
      {loading ? (
        <p className="status-copy">Getting official air readings…</p>
      ) : (
        <>
          <div className="aqi-summary">
            {air && category ? (
              <>
                <p className="aqi-reading" data-severity={category.severity}>
                  <span className="aqi-dot" aria-hidden="true" />
                  <span>
                    <strong>{indexLabel(air)}</strong> · {category.label}
                  </span>
                </p>
                <ObservationCredit reading={air} />
              </>
            ) : (
              <p className="reading-meta">Air-quality index unavailable.</p>
            )}
          </div>
          {pm25 ? (
            <>
              <div className="pm-value">
                {pm25.value}{" "}
                <span>µg/m³ {isModeled(pm25.source) ? "modeled" : "measured"} PM₂.₅</span>
              </div>
              <ObservationCredit reading={pm25} />
            </>
          ) : (
            <p className="status-copy">PM₂.₅ unavailable.</p>
          )}
        </>
      )}
      {accuracyMeters !== undefined && (
        <p className="reading-meta">Device accuracy ±{Math.round(accuracyMeters)} m</p>
      )}
    </div>
  );
}

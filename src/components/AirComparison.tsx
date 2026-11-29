import { CircleHelp } from "lucide-react";

import { isModeled, type AirReading } from "@/data/air-quality";
import type { PlaceSelection } from "@/data/places";
import { useEnvironment } from "@/hooks/useEnvironment";
import ObservationCredit from "./ObservationCredit";

type Props = {
  home: PlaceSelection;
  place: PlaceSelection;
  pm25: AirReading | null;
  loading: boolean;
};

export default function AirComparison({ home, place, pm25, loading }: Props) {
  const { value: homeConditions, loading: homeLoading } = useEnvironment(home);
  return (
    <div className="comparison">
      <CompareReading label="Home" place={home} pm25={homeConditions.pm25} loading={homeLoading} />
      <CompareReading label="Visiting" place={place} pm25={pm25} loading={loading} />
    </div>
  );
}

function CompareReading({
  place,
  label,
  pm25,
  loading,
}: {
  place: PlaceSelection;
  label: string;
  pm25: AirReading | null;
  loading: boolean;
}) {
  return (
    <section className="comparison-place">
      <span className="place-role">{label}</span>
      <h3>{place.name}</h3>
      {pm25 ? (
        <>
          <p className="comparison-value">
            {pm25.value} <small>µg/m³</small>
          </p>
          <small>{isModeled(pm25.source) ? "Modeled PM₂.₅" : "Measured PM₂.₅"}</small>
          <ObservationCredit reading={pm25} />
        </>
      ) : (
        <small>
          <CircleHelp aria-hidden="true" /> {loading ? "Getting readings…" : "PM₂.₅ unavailable"}
        </small>
      )}
    </section>
  );
}

import { AIR_SOURCES, formatTime, type AirReading } from "@/data/air-quality";

export default function ObservationCredit({ reading }: { reading: AirReading }) {
  const source = AIR_SOURCES[reading.source];
  return (
    <p className="reading-meta">
      <a href={source.url} target="_blank" rel="noreferrer">
        {source.name}
      </a>
      {" · "}
      {reading.area} ·{" "}
      <time dateTime={new Date(reading.timestamp).toISOString()}>
        {formatTime(reading.timestamp)}
      </time>
    </p>
  );
}

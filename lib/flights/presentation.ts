import type { Aircraft } from "./types";

export type AircraftTrackPoint = {
  latitude: number;
  longitude: number;
  timestamp: string;
};

export function displayValue(value: string | number | null | undefined, suffix = ""): string {
  if (value == null || value === "") {
    return "暂无数据";
  }

  return `${value}${suffix}`;
}

export function aircraftPosition(aircraft: Aircraft): [number, number] {
  return [aircraft.latitude, aircraft.longitude];
}

export function markerRotation(heading: number | null): number {
  if (heading == null || !Number.isFinite(heading)) {
    return 0;
  }

  return ((heading % 360) + 360) % 360;
}

export function appendTrackPoint(
  tracks: Record<string, AircraftTrackPoint[]>,
  aircraft: Aircraft,
  maxPoints = 24
): Record<string, AircraftTrackPoint[]> {
  const existing = tracks[aircraft.id] ?? [];
  const last = existing.at(-1);

  if (
    last &&
    Math.abs(last.latitude - aircraft.latitude) < 0.00001 &&
    Math.abs(last.longitude - aircraft.longitude) < 0.00001
  ) {
    return tracks;
  }

  return {
    ...tracks,
    [aircraft.id]: [
      ...existing,
      {
        latitude: aircraft.latitude,
        longitude: aircraft.longitude,
        timestamp: aircraft.lastUpdated,
      },
    ].slice(-maxPoints),
  };
}

export function pruneTracks(
  tracks: Record<string, AircraftTrackPoint[]>,
  aircraftIds: Set<string>
): Record<string, AircraftTrackPoint[]> {
  return Object.fromEntries(Object.entries(tracks).filter(([id]) => aircraftIds.has(id)));
}


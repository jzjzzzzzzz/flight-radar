"use client";

import { Fragment, useEffect, useMemo } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import type { Aircraft, AirspaceBounds } from "@/lib/flights/types";
import type { AircraftTrackPoint } from "@/lib/flights/presentation";
import { aircraftPosition, displayValue, markerRotation } from "@/lib/flights/presentation";

type FlightRadarMapProps = {
  bounds: AirspaceBounds;
  aircraft: Aircraft[];
  selectedId: string | null;
  tracks: Record<string, AircraftTrackPoint[]>;
  onSelectAircraft: (aircraft: Aircraft) => void;
};

function FitBounds({ bounds }: { bounds: AirspaceBounds }) {
  const map = useMap();

  useEffect(() => {
    map.fitBounds(
      [
        [bounds.south, bounds.west],
        [bounds.north, bounds.east],
      ],
      { padding: [24, 24], maxZoom: 10 }
    );
  }, [bounds, map]);

  return null;
}

function createAircraftIcon(heading: number | null, selected: boolean) {
  const rotation = markerRotation(heading);

  return L.divIcon({
    className: "aircraft-marker-wrapper",
    html: `<span class="aircraft-marker ${selected ? "aircraft-marker-selected" : ""}" style="transform: rotate(${rotation}deg)">✈</span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
  });
}

export default function FlightRadarMap({
  bounds,
  aircraft,
  selectedId,
  tracks,
  onSelectAircraft,
}: FlightRadarMapProps) {
  const center = useMemo<[number, number]>(
    () => [(bounds.north + bounds.south) / 2, (bounds.east + bounds.west) / 2],
    [bounds]
  );

  return (
    <MapContainer center={center} zoom={9} className="flight-radar-map" scrollWheelZoom>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds bounds={bounds} />

      <Polyline
        positions={[
          [bounds.south, bounds.west],
          [bounds.south, bounds.east],
          [bounds.north, bounds.east],
          [bounds.north, bounds.west],
          [bounds.south, bounds.west],
        ]}
        pathOptions={{ color: "#f5a623", weight: 2, dashArray: "6 6" }}
      />

      {aircraft.map((plane) => {
        const track = tracks[plane.id] ?? [];
        const trackPositions = track.map((point) => [point.latitude, point.longitude] as [number, number]);
        const selected = selectedId === plane.id;

        return (
          <Fragment key={plane.id}>
            {selected && trackPositions.length > 1 && (
              <Polyline positions={trackPositions} pathOptions={{ color: "#45a3ff", weight: 3, opacity: 0.75 }} />
            )}
            <Marker
              position={aircraftPosition(plane)}
              icon={createAircraftIcon(plane.heading, selected)}
              eventHandlers={{ click: () => onSelectAircraft(plane) }}
              title={plane.callsign ?? plane.id}
            >
              <Popup>
                <strong>{displayValue(plane.callsign ?? plane.flightNumber)}</strong>
                <br />
                高度 {displayValue(plane.altitude, " ft")}
                <br />
                速度 {displayValue(plane.speed, " kt")}
              </Popup>
            </Marker>
          </Fragment>
        );
      })}
    </MapContainer>
  );
}

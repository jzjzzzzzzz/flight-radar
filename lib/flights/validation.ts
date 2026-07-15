import type { AirspaceBounds } from "./types";

export const DEFAULT_FLIGHT_BOUNDS: AirspaceBounds = {
  north: 1.55,
  south: 1.15,
  east: 104.15,
  west: 103.55,
};

export const FLIGHT_REFRESH_INTERVAL_MS = 15_000;
export const FLIGHT_REQUEST_TIMEOUT_MS = 8_000;

const MAX_BOUNDS_SPAN_DEGREES = 20;

export type BoundsValidationResult =
  | { ok: true; bounds: AirspaceBounds }
  | { ok: false; message: string };

function parseFiniteNumber(value: string | null, label: string): number | string {
  if (value == null || value.trim() === "") {
    return `${label} 不能为空`;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return `${label} 必须是有效数字`;
  }

  return parsed;
}

export function validateBounds(input: {
  north: string | null;
  south: string | null;
  east: string | null;
  west: string | null;
}): BoundsValidationResult {
  const north = parseFiniteNumber(input.north, "north");
  if (typeof north === "string") return { ok: false, message: north };

  const south = parseFiniteNumber(input.south, "south");
  if (typeof south === "string") return { ok: false, message: south };

  const east = parseFiniteNumber(input.east, "east");
  if (typeof east === "string") return { ok: false, message: east };

  const west = parseFiniteNumber(input.west, "west");
  if (typeof west === "string") return { ok: false, message: west };

  if (north < -90 || north > 90 || south < -90 || south > 90) {
    return { ok: false, message: "纬度必须在 -90 到 90 之间" };
  }

  if (east < -180 || east > 180 || west < -180 || west > 180) {
    return { ok: false, message: "经度必须在 -180 到 180 之间" };
  }

  if (north <= south) {
    return { ok: false, message: "north 必须大于 south" };
  }

  if (east <= west) {
    return { ok: false, message: "east 必须大于 west，且组成有效查询范围" };
  }

  if (north - south > MAX_BOUNDS_SPAN_DEGREES || east - west > MAX_BOUNDS_SPAN_DEGREES) {
    return { ok: false, message: `查询范围过大，单次跨度不能超过 ${MAX_BOUNDS_SPAN_DEGREES} 度` };
  }

  return { ok: true, bounds: { north, south, east, west } };
}

export function boundsToSearchParams(bounds: AirspaceBounds): URLSearchParams {
  const params = new URLSearchParams();
  params.set("north", String(bounds.north));
  params.set("south", String(bounds.south));
  params.set("east", String(bounds.east));
  params.set("west", String(bounds.west));
  return params;
}


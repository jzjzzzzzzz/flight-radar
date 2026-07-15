import type { Aircraft, AirspaceBounds, FlightsErrorCode, FlightsSuccessResponse } from "./types";
import { FLIGHT_REQUEST_TIMEOUT_MS } from "./validation";

const OPEN_SKY_BASE_URL = "https://opensky-network.org/api";

export type OpenSkyStateVector = [
  string,
  string | null,
  string | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  boolean,
  number | null,
  number | null,
  number | null,
  number[] | null,
  number | null,
  string | null,
  boolean
];

export type OpenSkyStatesResponse = {
  time?: number;
  states?: OpenSkyStateVector[] | null;
};

export class FlightDataError extends Error {
  code: FlightsErrorCode;
  status: number;

  constructor(code: FlightsErrorCode, message: string, status = 502) {
    super(message);
    this.name = "FlightDataError";
    this.code = code;
    this.status = status;
  }
}

function toNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function metersToFeet(value: number | null): number | null {
  return value == null ? null : Math.round(value * 3.28084);
}

function metersPerSecondToKnots(value: number | null): number | null {
  return value == null ? null : Math.round(value * 1.94384);
}

function unixSecondsToIso(value: number | null, fallbackSeconds: number): string {
  const seconds = value ?? fallbackSeconds;
  return new Date(seconds * 1000).toISOString();
}

export function normalizeOpenSkyStates(data: OpenSkyStatesResponse, fallbackTimeSeconds?: number): Aircraft[] {
  const states = Array.isArray(data.states) ? data.states : [];
  const responseTime = typeof data.time === "number" ? data.time : Math.floor(Date.now() / 1000);
  const fallbackTime = fallbackTimeSeconds ?? responseTime;

  return states
    .map((state): Aircraft | null => {
      const id = state[0]?.trim();
      const longitude = toNullableNumber(state[5]);
      const latitude = toNullableNumber(state[6]);

      if (!id || latitude == null || longitude == null) {
        return null;
      }

      const callsign = state[1]?.trim() || null;
      const baroAltitude = toNullableNumber(state[7]);
      const geoAltitude = toNullableNumber(state[13]);
      const velocity = toNullableNumber(state[9]);
      const heading = toNullableNumber(state[10]);
      const lastContact = toNullableNumber(state[4]);

      return {
        id,
        callsign,
        flightNumber: callsign,
        latitude,
        longitude,
        altitude: metersToFeet(geoAltitude ?? baroAltitude),
        speed: metersPerSecondToKnots(velocity),
        heading,
        aircraftType: null,
        origin: null,
        destination: null,
        onGround: Boolean(state[8]),
        lastUpdated: unixSecondsToIso(lastContact, fallbackTime),
      };
    })
    .filter((aircraft): aircraft is Aircraft => aircraft != null);
}

function buildOpenSkyUrl(bounds: AirspaceBounds): string {
  const url = new URL(`${OPEN_SKY_BASE_URL}/states/all`);
  url.searchParams.set("lamin", String(bounds.south));
  url.searchParams.set("lomin", String(bounds.west));
  url.searchParams.set("lamax", String(bounds.north));
  url.searchParams.set("lomax", String(bounds.east));
  return url.toString();
}

export async function fetchOpenSkyFlights(bounds: AirspaceBounds): Promise<FlightsSuccessResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FLIGHT_REQUEST_TIMEOUT_MS);
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  const username = process.env.OPENSKY_USERNAME;
  const password = process.env.OPENSKY_PASSWORD;
  if (username && password) {
    headers.Authorization = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
  }

  try {
    const response = await fetch(buildOpenSkyUrl(bounds), {
      headers,
      signal: controller.signal,
      cache: "no-store",
    });

    if (response.status === 429) {
      throw new FlightDataError("UPSTREAM_RATE_LIMITED", "公开航班数据接口已限流，请稍后再试", 429);
    }

    if (!response.ok) {
      throw new FlightDataError("UPSTREAM_UNAVAILABLE", `公开航班数据接口返回 ${response.status}`, 502);
    }

    const data = (await response.json()) as OpenSkyStatesResponse;
    const updatedAt = new Date().toISOString();
    const aircraft = normalizeOpenSkyStates(data);

    return {
      success: true,
      updatedAt,
      bounds,
      count: aircraft.length,
      aircraft,
    };
  } catch (error) {
    if (error instanceof FlightDataError) {
      throw error;
    }

    if (error instanceof Error && error.name === "AbortError") {
      throw new FlightDataError("UPSTREAM_TIMEOUT", "公开航班数据接口请求超时", 504);
    }

    throw new FlightDataError("FLIGHTS_UNAVAILABLE", "无法获取航班数据，请稍后重试", 502);
  } finally {
    clearTimeout(timeout);
  }
}


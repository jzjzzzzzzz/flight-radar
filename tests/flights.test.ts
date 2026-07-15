import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/flights/route";
import { FlightDataError, fetchOpenSkyFlights, normalizeOpenSkyStates } from "@/lib/flights/opensky";
import { appendTrackPoint, displayValue, markerRotation, pruneTracks } from "@/lib/flights/presentation";
import { validateBounds } from "@/lib/flights/validation";

describe("flight bounds validation", () => {
  it("accepts valid bounding box parameters", () => {
    const result = validateBounds({ north: "2", south: "1", east: "104", west: "103" });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bounds).toEqual({ north: 2, south: 1, east: 104, west: 103 });
    }
  });

  it("rejects invalid latitude, longitude, and inverted bounds", () => {
    expect(validateBounds({ north: "91", south: "1", east: "104", west: "103" }).ok).toBe(false);
    expect(validateBounds({ north: "2", south: "1", east: "181", west: "103" }).ok).toBe(false);
    expect(validateBounds({ north: "1", south: "2", east: "104", west: "103" }).ok).toBe(false);
    expect(validateBounds({ north: "2", south: "1", east: "103", west: "104" }).ok).toBe(false);
  });
});

describe("OpenSky normalization", () => {
  it("converts external state vectors to the Aircraft structure", () => {
    const aircraft = normalizeOpenSkyStates({
      time: 1_720_000_000,
      states: [
        [
          "abc123",
          "SIA123 ",
          "Singapore",
          1_719_999_990,
          1_719_999_995,
          103.812,
          1.352,
          10_000,
          false,
          230,
          84,
          0,
          null,
          10_150,
          "7000",
          false,
        ],
      ],
    });

    expect(aircraft).toEqual([
      {
        id: "abc123",
        callsign: "SIA123",
        flightNumber: "SIA123",
        latitude: 1.352,
        longitude: 103.812,
        altitude: 33301,
        speed: 447,
        heading: 84,
        aircraftType: null,
        origin: null,
        destination: null,
        onGround: false,
        lastUpdated: "2024-07-03T09:46:35.000Z",
      },
    ]);
  });

  it("handles missing fields without leaking undefined", () => {
    const aircraft = normalizeOpenSkyStates({
      time: 1_720_000_000,
      states: [["def456", null, null, null, null, 104, 2, null, true, null, null, null, null, null, null, false]],
    });

    expect(aircraft[0]).toMatchObject({
      callsign: null,
      flightNumber: null,
      altitude: null,
      speed: null,
      heading: null,
      aircraftType: null,
      origin: null,
      destination: null,
    });
    expect(JSON.stringify(aircraft[0])).not.toContain("undefined");
  });

  it("returns an empty array when there are no aircraft", () => {
    expect(normalizeOpenSkyStates({ time: 1_720_000_000, states: null })).toEqual([]);
  });
});

describe("OpenSky fetch error handling", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("maps upstream request failures to a unified error", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("network down"));

    await expect(fetchOpenSkyFlights({ north: 2, south: 1, east: 104, west: 103 })).rejects.toMatchObject({
      code: "FLIGHTS_UNAVAILABLE",
    });
  });

  it("maps rate limits to UPSTREAM_RATE_LIMITED", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 429 });

    await expect(fetchOpenSkyFlights({ north: 2, south: 1, east: 104, west: 103 })).rejects.toMatchObject({
      code: "UPSTREAM_RATE_LIMITED",
      status: 429,
    });
  });
});

describe("/api/flights route", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ time: 1_720_000_000, states: [] }),
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns a normalized empty-aircraft response", async () => {
    const request = new NextRequest("http://localhost/api/flights?north=2&south=1&east=104&west=103");
    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      bounds: { north: 2, south: 1, east: 104, west: 103 },
      count: 0,
      aircraft: [],
    });
  });

  it("returns INVALID_BOUNDS for bad parameters", async () => {
    const request = new NextRequest("http://localhost/api/flights?north=0&south=1&east=104&west=103");
    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      success: false,
      error: {
        code: "INVALID_BOUNDS",
        message: "north 必须大于 south",
      },
    });
  });
});

describe("flight presentation helpers", () => {
  const aircraft = {
    id: "abc123",
    callsign: "SIA123",
    flightNumber: "SIA123",
    latitude: 1.35,
    longitude: 103.81,
    altitude: 32000,
    speed: 420,
    heading: 370,
    aircraftType: null,
    origin: null,
    destination: null,
    onGround: false,
    lastUpdated: "2024-07-03T09:46:35.000Z",
  };

  it("formats missing values as 暂无数据", () => {
    expect(displayValue(null)).toBe("暂无数据");
    expect(displayValue(undefined)).toBe("暂无数据");
    expect(displayValue("")).toBe("暂无数据");
  });

  it("normalizes marker rotation for aircraft headings", () => {
    expect(markerRotation(370)).toBe(10);
    expect(markerRotation(-10)).toBe(350);
    expect(markerRotation(null)).toBe(0);
  });

  it("adds, avoids duplicate, and prunes selected aircraft tracks", () => {
    const withPoint = appendTrackPoint({}, aircraft);
    const duplicate = appendTrackPoint(withPoint, aircraft);
    const pruned = pruneTracks(duplicate, new Set(["abc123"]));

    expect(withPoint.abc123).toHaveLength(1);
    expect(duplicate.abc123).toHaveLength(1);
    expect(pruned.abc123[0]).toEqual({
      latitude: 1.35,
      longitude: 103.81,
      timestamp: "2024-07-03T09:46:35.000Z",
    });
  });
});

describe("flight data errors", () => {
  it("carries stable API error codes", () => {
    const error = new FlightDataError("UPSTREAM_TIMEOUT", "timeout", 504);
    expect(error.code).toBe("UPSTREAM_TIMEOUT");
    expect(error.status).toBe(504);
  });
});

import { NextRequest, NextResponse } from "next/server";
import { FlightDataError, fetchOpenSkyFlights } from "@/lib/flights/opensky";
import { validateBounds } from "@/lib/flights/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const validation = validateBounds({
    north: request.nextUrl.searchParams.get("north"),
    south: request.nextUrl.searchParams.get("south"),
    east: request.nextUrl.searchParams.get("east"),
    west: request.nextUrl.searchParams.get("west"),
  });

  const headers = {
    "Cache-Control": "no-store",
  };

  if (!validation.ok) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "INVALID_BOUNDS",
          message: validation.message,
        },
      },
      { status: 400, headers }
    );
  }

  try {
    const result = await fetchOpenSkyFlights(validation.bounds);
    return NextResponse.json(result, { headers });
  } catch (error) {
    const flightError =
      error instanceof FlightDataError
        ? error
        : new FlightDataError("FLIGHTS_UNAVAILABLE", "无法获取航班数据，请稍后重试");

    return NextResponse.json(
      {
        success: false,
        error: {
          code: flightError.code,
          message: flightError.message,
        },
      },
      { status: flightError.status, headers }
    );
  }
}


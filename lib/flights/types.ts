export type AirspaceBounds = {
  north: number;
  south: number;
  east: number;
  west: number;
};

export type Aircraft = {
  id: string;
  callsign: string | null;
  flightNumber: string | null;
  latitude: number;
  longitude: number;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  aircraftType: string | null;
  origin: string | null;
  destination: string | null;
  onGround: boolean;
  lastUpdated: string;
};

export type FlightsSuccessResponse = {
  success: true;
  updatedAt: string;
  bounds: AirspaceBounds;
  count: number;
  aircraft: Aircraft[];
};

export type FlightsErrorCode =
  | "INVALID_BOUNDS"
  | "UPSTREAM_TIMEOUT"
  | "UPSTREAM_RATE_LIMITED"
  | "UPSTREAM_UNAVAILABLE"
  | "FLIGHTS_UNAVAILABLE";

export type FlightsErrorResponse = {
  success: false;
  error: {
    code: FlightsErrorCode;
    message: string;
  };
};

export type FlightApiResponse = FlightsSuccessResponse | FlightsErrorResponse;


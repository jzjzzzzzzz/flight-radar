import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const clientSource = readFileSync(join(root, "components/flights/FlightRadarClient.tsx"), "utf8");
const mapSource = readFileSync(join(root, "components/flights/FlightRadarMap.tsx"), "utf8");

describe("FlightRadar client source constraints", () => {
  it("renders aircraft markers and opens details through marker selection", () => {
    expect(mapSource).toContain("<Marker");
    expect(mapSource).toContain("eventHandlers={{ click: () => onSelectAircraft(plane) }}");
    expect(clientSource).toContain("setSelectedId(plane.id)");
    expect(clientSource).toContain("航班详情");
  });

  it("uses one polling interval and cleans it up on unmount", () => {
    expect(clientSource.match(/setInterval/g)).toHaveLength(1);
    expect(clientSource).toContain("window.clearInterval(tick)");
    expect(clientSource).toContain("abortRef.current?.abort()");
  });

  it("does not expose OpenSky credentials in frontend source", () => {
    expect(clientSource).not.toContain("OPENSKY");
    expect(mapSource).not.toContain("OPENSKY");
    expect(clientSource).not.toContain("Authorization");
    expect(mapSource).not.toContain("Authorization");
  });
});


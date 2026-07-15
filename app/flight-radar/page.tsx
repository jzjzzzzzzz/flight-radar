import type { Metadata } from "next";
import FlightRadarClient from "@/components/flights/FlightRadarClient";

export const metadata: Metadata = {
  title: "航班雷达",
  description: "实时查询指定空域内正在飞行的飞机。",
};

export default function FlightRadarPage() {
  return <FlightRadarClient />;
}


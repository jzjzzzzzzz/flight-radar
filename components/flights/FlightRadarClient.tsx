"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Loader2, LocateFixed, Plane, RefreshCw, Search, X } from "lucide-react";
import type { Aircraft, AirspaceBounds, FlightApiResponse } from "@/lib/flights/types";
import {
  DEFAULT_FLIGHT_BOUNDS,
  FLIGHT_REFRESH_INTERVAL_MS,
  boundsToSearchParams,
  validateBounds,
} from "@/lib/flights/validation";
import {
  appendTrackPoint,
  displayValue,
  pruneTracks,
  type AircraftTrackPoint,
} from "@/lib/flights/presentation";

const FlightRadarMap = dynamic(() => import("./FlightRadarMap"), {
  ssr: false,
  loading: () => <div className="flight-map-loading">地图加载中...</div>,
});

type LoadState = "idle" | "loading" | "refreshing" | "error";

function formatDateTime(value: string | null): string {
  if (!value) return "暂无数据";
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

function boundsLabel(bounds: AirspaceBounds): string {
  return `N ${bounds.north}, S ${bounds.south}, E ${bounds.east}, W ${bounds.west}`;
}

export default function FlightRadarClient() {
  const [bounds, setBounds] = useState<AirspaceBounds>(DEFAULT_FLIGHT_BOUNDS);
  const [draftBounds, setDraftBounds] = useState({
    north: String(DEFAULT_FLIGHT_BOUNDS.north),
    south: String(DEFAULT_FLIGHT_BOUNDS.south),
    east: String(DEFAULT_FLIGHT_BOUNDS.east),
    west: String(DEFAULT_FLIGHT_BOUNDS.west),
  });
  const [aircraft, setAircraft] = useState<Aircraft[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tracks, setTracks] = useState<Record<string, AircraftTrackPoint[]>>({});
  const [loadState, setLoadState] = useState<LoadState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [rateLimited, setRateLimited] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [secondsUntilRefresh, setSecondsUntilRefresh] = useState(FLIGHT_REFRESH_INTERVAL_MS / 1000);

  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const boundsRef = useRef(bounds);

  useEffect(() => {
    boundsRef.current = bounds;
  }, [bounds]);

  const selectedAircraft = useMemo(
    () => aircraft.find((plane) => plane.id === selectedId) ?? null,
    [aircraft, selectedId]
  );

  const loadFlights = useCallback(async (mode: "initial" | "manual" | "auto" = "manual") => {
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadState(mode === "initial" ? "loading" : "refreshing");
    setError(null);
    setRateLimited(false);

    try {
      const response = await fetch(`/api/flights?${boundsToSearchParams(boundsRef.current).toString()}`, {
        signal: controller.signal,
      });
      const data = (await response.json()) as FlightApiResponse;

      if (!data.success) {
        setRateLimited(data.error.code === "UPSTREAM_RATE_LIMITED");
        throw new Error(data.error.message);
      }

      setAircraft(data.aircraft);
      setLastUpdated(data.updatedAt);
      setTracks((current) => {
        const activeIds = new Set(data.aircraft.map((plane) => plane.id));
        const pruned = pruneTracks(current, activeIds);
        return data.aircraft.reduce((next, plane) => appendTrackPoint(next, plane), pruned);
      });
      setSelectedId((current) => {
        if (!current) return null;
        return data.aircraft.some((plane) => plane.id === current) ? current : null;
      });
      setSecondsUntilRefresh(FLIGHT_REFRESH_INTERVAL_MS / 1000);
      setLoadState("idle");
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      setError(err instanceof Error ? err.message : "航班数据请求失败");
      setLoadState("error");
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    loadFlights("initial");

    return () => {
      abortRef.current?.abort();
    };
  }, [loadFlights]);

  useEffect(() => {
    const tick = window.setInterval(() => {
      if (document.visibilityState !== "visible") {
        return;
      }

      setSecondsUntilRefresh((current) => {
        if (current <= 1) {
          void loadFlights("auto");
          return FLIGHT_REFRESH_INTERVAL_MS / 1000;
        }
        return current - 1;
      });
    }, 1000);

    return () => window.clearInterval(tick);
  }, [loadFlights]);

  const handleBoundsSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateBounds(draftBounds);

    if (!validation.ok) {
      setError(validation.message);
      setLoadState("error");
      return;
    }

    setBounds(validation.bounds);
    boundsRef.current = validation.bounds;
    setSelectedId(null);
    setTracks({});
    void loadFlights("manual");
  };

  const headerStatus =
    loadState === "loading"
      ? "加载中"
      : loadState === "refreshing"
        ? "刷新中"
        : rateLimited
          ? "接口限流"
          : "自动刷新";

  return (
    <main className="flight-radar-page">
      <header className="flight-topbar">
        <div className="flight-title">
          <Plane size={22} aria-hidden />
          <div>
            <h1>航班雷达</h1>
            <p>OpenSky Network 实时空域状态</p>
          </div>
        </div>

        <div className="flight-stats">
          <span>飞机数量 <strong>{aircraft.length}</strong></span>
          <span>当前空域 <strong>{boundsLabel(bounds)}</strong></span>
          <span>最后更新 <strong>{formatDateTime(lastUpdated)}</strong></span>
          <span>{headerStatus} <strong>{secondsUntilRefresh}s</strong></span>
        </div>

        <button className="flight-icon-button" type="button" onClick={() => void loadFlights("manual")} disabled={loadState === "loading" || loadState === "refreshing"} aria-label="手动刷新">
          {loadState === "loading" || loadState === "refreshing" ? <Loader2 size={18} className="spin" /> : <RefreshCw size={18} />}
        </button>
      </header>

      <section className="flight-control-panel" aria-label="空域设置">
        <form onSubmit={handleBoundsSubmit}>
          {(["north", "south", "east", "west"] as const).map((key) => (
            <label key={key}>
              <span>{key}</span>
              <input
                value={draftBounds[key]}
                onChange={(event) => setDraftBounds((current) => ({ ...current, [key]: event.target.value }))}
                inputMode="decimal"
              />
            </label>
          ))}
          <button type="submit">
            <Search size={16} />
            查询空域
          </button>
        </form>
        {error && <p className={rateLimited ? "flight-warning" : "flight-error"}>{error}</p>}
      </section>

      <section className="flight-map-shell" aria-label="航班地图">
        <FlightRadarMap
          bounds={bounds}
          aircraft={aircraft}
          selectedId={selectedId}
          tracks={tracks}
          onSelectAircraft={(plane) => setSelectedId(plane.id)}
        />

        {loadState === "loading" && (
          <div className="flight-status-overlay">
            <Loader2 size={20} className="spin" />
            加载航班数据中...
          </div>
        )}

        {loadState !== "loading" && aircraft.length === 0 && !error && (
          <div className="flight-status-overlay">
            <LocateFixed size={20} />
            当前空域暂无飞机
          </div>
        )}
      </section>

      <aside className={`flight-detail-panel ${selectedAircraft ? "open" : ""}`} aria-label="航班详情">
        <div className="flight-detail-header">
          <div>
            <p>当前选中</p>
            <h2>{displayValue(selectedAircraft?.callsign ?? selectedAircraft?.flightNumber)}</h2>
          </div>
          <button type="button" onClick={() => setSelectedId(null)} aria-label="关闭详情">
            <X size={18} />
          </button>
        </div>

        {selectedAircraft ? (
          <>
            <dl className="flight-detail-grid">
              <div><dt>航班号或呼号</dt><dd>{displayValue(selectedAircraft.callsign ?? selectedAircraft.flightNumber)}</dd></div>
              <div><dt>飞机型号</dt><dd>{displayValue(selectedAircraft.aircraftType)}</dd></div>
              <div><dt>出发地</dt><dd>{displayValue(selectedAircraft.origin)}</dd></div>
              <div><dt>目的地</dt><dd>{displayValue(selectedAircraft.destination)}</dd></div>
              <div><dt>当前经纬度</dt><dd>{selectedAircraft.latitude.toFixed(5)}, {selectedAircraft.longitude.toFixed(5)}</dd></div>
              <div><dt>当前高度</dt><dd>{displayValue(selectedAircraft.altitude, " ft")}</dd></div>
              <div><dt>当前速度</dt><dd>{displayValue(selectedAircraft.speed, " kt")}</dd></div>
              <div><dt>当前航向</dt><dd>{displayValue(selectedAircraft.heading == null ? null : Math.round(selectedAircraft.heading), "°")}</dd></div>
              <div><dt>地面状态</dt><dd>{selectedAircraft.onGround ? "地面" : "飞行中"}</dd></div>
              <div><dt>最后更新时间</dt><dd>{formatDateTime(selectedAircraft.lastUpdated)}</dd></div>
            </dl>
            <div className="flight-track-note">
              当前航线/飞行轨迹：OpenSky 公共状态接口不提供完整航线；蓝色线条为本页面会话内观测到的最近位置。
            </div>
          </>
        ) : (
          <p className="flight-empty-detail">点击地图上的飞机查看详情。</p>
        )}
      </aside>
    </main>
  );
}

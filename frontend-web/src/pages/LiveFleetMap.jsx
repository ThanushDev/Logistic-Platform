import { useState, useEffect, useRef, useCallback } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Tooltip,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import { Radar, Search, X, AlertCircle, RefreshCw } from "lucide-react";
import api, { getApiErrorMessage } from "../services/api";
import { getSocket } from "../services/websocket";

const SRI_LANKA_CENTER = [7.8731, 80.7718];

function vehicleIcon(tripStatus) {
  const color =
    tripStatus === "in_progress" || tripStatus === "active" ? "#22c55e" : "#3b82f6";
  return L.divIcon({
    html: `<div style="background:${color};color:#fff;width:36px;height:36px;border-radius:50% 50% 50% 4px;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;font-size:16px;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);"><span style="transform:rotate(45deg);">🚛</span></div>`,
    className: "",
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });
}

// Smoothly interpolates marker movement between position updates
function AnimatedMarker({ position, children, ...props }) {
  const markerRef = useRef(null);
  const fromRef = useRef(position);

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker || !fromRef.current) return;
    const [fromLat, fromLng] = fromRef.current;
    const [toLat, toLng] = position;
    if (fromLat === toLat && fromLng === toLng) return;

    const duration = 1200;
    const start = performance.now();
    let raf;

    const step = (now) => {
      const k = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      marker.setLatLng([
        fromLat + (toLat - fromLat) * eased,
        fromLng + (toLng - fromLng) * eased,
      ]);
      if (k < 1) {
        raf = requestAnimationFrame(step);
      } else {
        fromRef.current = position;
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [position]);

  return (
    <Marker ref={markerRef} position={position} {...props}>
      {children}
    </Marker>
  );
}

function MapFlyer({ target }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target, 14, { duration: 1.2 });
  }, [map, target]);
  return null;
}

export default function LiveFleetMap() {
  const [fleet, setFleet] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [flyTarget, setFlyTarget] = useState(null);
  const socketRef = useRef(null);
  const abortControllerRef = useRef(null);

  const fetchFleet = useCallback(async (signal) => {
    try {
      const { data } = await api.get("/tracking/live-fleet", { signal });
      setFleet(Array.isArray(data?.fleet) ? data.fleet : []);
      setError(null);
    } catch (err) {
      if (err.name === "CanceledError" || err.code === "ERR_CANCELED") return;
      setError(getApiErrorMessage(err, "Failed to load fleet data"));
      setFleet([]);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    fetchFleet(controller.signal).finally(() => {
      setLoading(false);
    });

    return () => {
      controller.abort();
      abortControllerRef.current = null;
    };
  }, [fetchFleet]);

  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;
    const handler = (entry) => {
      if (!entry?.tripId) return;
      setFleet((prev) => {
        const idx = prev.findIndex((f) => f.tripId === entry.tripId);
        if (idx === -1) return prev;
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          latitude: entry.latitude,
          longitude: entry.longitude,
          speed: entry.speed,
          heading: entry.heading,
          lastUpdated: entry.updatedAt,
          source: "live",
        };
        return next;
      });
    };
    socket.on("fleet_location_update", handler);
    return () => socket.off("fleet_location_update", handler);
  }, []);

  const handleRetry = () => {
    setError(null);
    setLoading(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    fetchFleet(controller.signal).finally(() => setLoading(false));
  };

  const filtered = search.trim()
    ? fleet.filter((f) =>
        [f.driverName, f.containerNo, f.registrationNumber, f.tripId]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(search.trim().toLowerCase()))
      )
    : fleet;

  const handleFocus = useCallback((f) => {
    if (f.latitude != null && f.longitude != null) {
      setFlyTarget([f.latitude, f.longitude]);
    }
  }, []);

  return (
    <div className="relative h-full w-full">
      {error && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-50/95 p-6 backdrop-blur-sm text-center">
          <AlertCircle className="mx-auto h-12 w-12 text-red-600 mb-4" />
          <h2 className="text-lg font-bold text-slate-900 mb-2">
            Failed to load fleet data
          </h2>
          <p className="text-sm text-slate-600 mb-4">
            {error}
          </p>
          <button
            onClick={handleRetry}
            className="bg-slate-900 text-white px-4 py-2 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Retry
          </button>
        </div>
      )}

      <MapContainer
        center={SRI_LANKA_CENTER}
        zoom={8}
        className="absolute inset-0 h-full w-full"
        scrollWheelZoom
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapFlyer target={flyTarget} />

        {fleet
          .filter((f) => f.latitude != null && f.longitude != null)
          .map((f) => (
            <AnimatedMarker
              key={f.tripId}
              position={[f.latitude, f.longitude]}
              icon={vehicleIcon(f.tripStatus)}
            >
              <Tooltip
                permanent={false}
                direction="top"
                sticky={true}
                offset={[0, -18]}
                className="fleet-tooltip"
              >
                <div className="text-xs font-semibold text-slate-800 leading-none">
                  <div className="flex items-center gap-1">
                    <span className="font-bold text-blue-600">Reg:</span>
                    {f.registrationNumber || "—"}
                  </div>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span className="font-bold text-blue-600">Driver:</span>
                    {f.driverName || "Unknown Driver"}
                  </div>
                </div>
              </Tooltip>
              <Popup>
                <div className="min-w-[200px] text-sm">
                  <p className="font-semibold text-slate-900">
                    {f.driverName || "Unknown Driver"}
                  </p>
                  <p className="mt-1 font-mono text-xs font-bold tracking-wide text-slate-700">
                    {f.containerNo || "No container assigned"}
                  </p>
                  <table className="mt-2 w-full text-xs text-slate-500">
                    <tbody>
                      <tr>
                        <td className="pr-3 py-0.5">Speed</td>
                        <td className="text-right font-medium text-slate-700">
                          {f.speed != null
                            ? `${(f.speed * 3.6).toFixed(0)} km/h`
                            : "—"}
                        </td>
                      </tr>
                      <tr>
                        <td className="pr-3 py-0.5">Trip Status</td>
                        <td className="text-right font-medium text-slate-700 capitalize">
                          {(f.tripStatus || "").replace("_", " ")}
                        </td>
                      </tr>
                      <tr>
                        <td className="pr-3 py-0.5">Truck</td>
                        <td className="text-right font-medium text-slate-700">
                          {f.registrationNumber}
                        </td>
                      </tr>
                      <tr>
                        <td className="pr-3 py-0.5">Last Update</td>
                        <td className="text-right font-medium text-slate-700">
                          {f.lastUpdated
                            ? new Date(f.lastUpdated).toLocaleTimeString()
                            : "—"}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </Popup>
            </AnimatedMarker>
          ))}
      </MapContainer>

      {/* Sidebar overlay */}
      <aside className="absolute left-4 top-4 z-[600] flex max-h-[calc(100%-2rem)] w-80 flex-col overflow-hidden rounded-2xl border border-slate-200/60 bg-white/95 shadow-lg backdrop-blur">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Radar size={16} className="text-emerald-500" /> Live Fleet
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
              {fleet.filter((f) => f.source === "live").length} live
            </span>
          </h2>
          <span className="text-xs text-slate-400">{filtered.length} shown</span>
        </div>

        <div className="border-b border-slate-100 p-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search driver, container, truck…"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-8 text-xs outline-none transition-colors focus:border-slate-400 focus:ring-4 focus:ring-slate-950/5"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-600"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
          {loading ? (
            <p className="py-10 text-center text-xs text-slate-400">Loading fleet…</p>
          ) : filtered.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              No active trips on the road.
            </p>
          ) : (
            filtered.map((f) => (
              <button
                key={f.tripId}
                onClick={() => handleFocus(f)}
                className="flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50"
              >
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    f.tripStatus === "in_progress" || f.tripStatus === "active"
                      ? "bg-emerald-500 animate-pulse"
                      : "bg-blue-400"
                  }`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-slate-800">
                    {f.driverName || "Unknown Driver"} ·{" "}
                    <span className="font-mono">{f.registrationNumber}</span>
                  </span>
                  <span className="block truncate text-[11px] text-slate-400">
                    {f.containerNo ? `Container ${f.containerNo}` : "No container"} ·{" "}
                    {f.speed != null ? `${(f.speed * 3.6).toFixed(0)} km/h` : "idle"}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
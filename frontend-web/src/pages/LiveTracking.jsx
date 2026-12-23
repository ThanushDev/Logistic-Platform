import { useState, useEffect, useRef } from "react";
import { MapPin } from "lucide-react";
import OptimizationMap from "../components/OptimizationMap";
import api, { getApiErrorMessage } from "../services/api";
import { getSocket } from "../services/websocket";

export default function LiveTracking() {
  const [activeTrips, setActiveTrips] = useState([]);
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const socketRef = useRef(null);
  const selectedTripRef = useRef(null);

  useEffect(() => {
    selectedTripRef.current = selectedTrip;
  }, [selectedTrip]);

  // Fetch active trips from backend
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    (async () => {
      try {
        const { data } = await api.get("/trips", {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        const active = (Array.isArray(data?.trips) ? data.trips : []).filter(
          (t) =>
            t.status === "in_progress" ||
            t.status === "planned" ||
            t.status === "active" ||
            t.status === "scheduled"
        );
        setActiveTrips(active);
        setError("");
        setSelectedTrip(
          (prev) => active.find((t) => t.id === prev?.id) ?? active[0] ?? null
        );
      } catch (err) {
        if (
          controller.signal.aborted ||
          err.name === "CanceledError" ||
          err.code === "ERR_CANCELED"
        ) {
          return;
        }
        setActiveTrips([]);
        setSelectedTrip(null);
        setError(getApiErrorMessage(err, "Failed to load trips"));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [reloadKey]);

  // Shared socket connection for real-time location updates. The socket is
  // owned by the app-level service; this component only attaches listeners.
  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;
    setConnected(socket.connected);

    const joinSelectedTrip = () => {
      const tripId = selectedTripRef.current?.id;
      if (tripId && socket.connected) socket.emit("join_trip", tripId);
    };

    const onConnect = () => {
      setConnected(true);
      // Re-join after reconnects because room membership is per-connection.
      joinSelectedTrip();
    };
    const onDisconnect = () => setConnected(false);
    const onLocationChanged = (data) => {
      if (!data || data.trip_id == null) return;
      const lat = Number(data.lat);
      const lng = Number(data.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      setActiveTrips((prev) =>
        prev.map((t) =>
          t.id === data.trip_id ? { ...t, current_lat: lat, current_lng: lng } : t
        )
      );
      setSelectedTrip((prev) => {
        if (prev && prev.id === data.trip_id) {
          return { ...prev, current_lat: lat, current_lng: lng };
        }
        return prev;
      });
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("location_changed", onLocationChanged);
    if (socket.connected) joinSelectedTrip();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("location_changed", onLocationChanged);
      socketRef.current = null;
      // Never disconnect the shared socket from a component.
    };
  }, []);

  // Join trip room when selected trip changes
  useEffect(() => {
    const socket = socketRef.current;
    if (selectedTrip?.id && socket?.connected) {
      socket.emit("join_trip", selectedTrip.id);
    }
  }, [selectedTrip?.id]);

  const hasLocation =
    selectedTrip?.current_lat != null && selectedTrip?.current_lng != null;
  const truckLocation = hasLocation
    ? {
        lat: Number(selectedTrip.current_lat),
        lng: Number(selectedTrip.current_lng),
      }
    : null;

  return (
    <div className="flex h-full">
      <aside className="w-80 bg-white border-r border-slate-200 flex flex-col shrink-0">
        <div className="p-4 border-b border-slate-200">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-800">Live Tracking</h2>
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                connected ? "bg-green-500" : "bg-red-400"
              }`}
              title={connected ? "Live" : "Disconnected"}
            />
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {activeTrips.length} active trip{activeTrips.length !== 1 ? "s" : ""}
          </p>
        </div>

        {error && (
          <div className="mx-3 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <p>{error}</p>
            <button
              onClick={() => setReloadKey((k) => k + 1)}
              className="mt-1 font-medium text-red-800 underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {loading ? (
            <p className="text-sm text-slate-400 text-center py-8">Loading trips...</p>
          ) : activeTrips.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">
              {error ? "Unable to load trips." : "No active trips to display."}
            </p>
          ) : (
            activeTrips.map((trip) => (
              <button
                key={trip.id}
                onClick={() => setSelectedTrip(trip)}
                className={`w-full text-left p-3 rounded-lg border transition cursor-pointer ${
                  selectedTrip?.id === trip.id
                    ? "border-blue-300 bg-blue-50"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2">
                  <MapPin
                    size={16}
                    className={
                      trip.status === "in_progress" || trip.status === "active"
                        ? "text-green-500"
                        : "text-blue-500"
                    }
                  />
                  <span className="text-sm font-medium text-slate-800">
                    Trip #{String(trip.id ?? "").slice(0, 6)}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                  <span
                    className={`px-1.5 py-0.5 rounded-full font-medium ${
                      trip.status === "in_progress" || trip.status === "active"
                        ? "bg-green-100 text-green-700"
                        : "bg-blue-100 text-blue-700"
                    }`}
                  >
                    {trip.status}
                  </span>
                  {trip.current_lat != null && trip.current_lng != null && (
                    <span className="font-mono">
                      {Number(trip.current_lat).toFixed(4)},{" "}
                      {Number(trip.current_lng).toFixed(4)}
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="p-4 border-t border-slate-200 text-sm text-slate-500">
          <div className="flex items-center gap-2 mb-2">
            <span
              className={`w-2 h-2 rounded-full ${
                connected ? "bg-green-500 animate-pulse" : "bg-red-400"
              }`}
            />
            <span>{connected ? "Connected" : "Disconnected"}</span>
          </div>
          {selectedTrip && (
            <div className="flex justify-between">
              <span>Selected</span>
              <span className="font-mono text-xs text-slate-500">
                Trip #{String(selectedTrip.id ?? "").slice(0, 6)}
              </span>
            </div>
          )}
        </div>
      </aside>

      <main className="flex-1 p-4">
        {!selectedTrip ? (
          <div className="w-full h-full flex items-center justify-center bg-white rounded-xl border border-slate-200">
            <p className="text-slate-400 text-sm">
              {loading ? "Loading..." : "Select a trip from the sidebar to view on map"}
            </p>
          </div>
        ) : (
          <OptimizationMap
            truckLocation={truckLocation}
            optimizedStops={[]}
            routeGeometry={null}
          />
        )}
      </main>
    </div>
  );
}

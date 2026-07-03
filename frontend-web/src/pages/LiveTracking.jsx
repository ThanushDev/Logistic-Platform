import { useState, useEffect, useRef, useCallback } from "react";
import { io } from "socket.io-client";
import OptimizationMap from "../components/OptimizationMap";

const MOCK_TRIP = {
  id: "trip-001",
  truck_location: { lat: 7.8731, lng: 80.7718 },
  optimized_stops: [
    { sequence: 0, order_id: "ORD-001", type: "pickup", lat: 7.2906, lng: 80.6337 },
    { sequence: 1, order_id: "ORD-002", type: "pickup", lat: 6.9271, lng: 79.8612 },
    { sequence: 2, order_id: "ORD-002", type: "dropoff", lat: 6.9497, lng: 80.7891 },
    { sequence: 3, order_id: "ORD-001", type: "dropoff", lat: 7.9403, lng: 81.0188 },
  ],
  route_geometry: {
    type: "LineString",
    coordinates: [
      [80.7718, 7.8731], [80.6337, 7.2906],
      [79.8612, 6.9271], [80.7891, 6.9497],
      [81.0188, 7.9403],
    ],
  },
  total_distance_m: 245000,
  total_duration_s: 14200,
};

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "http://localhost:4000";

export default function LiveTracking() {
  const [trip, setTrip] = useState(MOCK_TRIP);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef(null);

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      auth: { token: localStorage.getItem("token") || "mock-token" },
      transports: ["websocket"],
    });

    socket.on("connect", () => {
      setConnected(true);
      socket.emit("join_trip", trip.id);
    });

    socket.on("disconnect", () => setConnected(false));

    socket.on("location_changed", (data) => {
      setTrip((prev) => ({
        ...prev,
        truck_location: { lat: data.lat, lng: data.lng },
      }));
    });

    socketRef.current = socket;
    return () => socket.disconnect();
  }, [trip.id]);

  return (
    <div className="flex h-full">
      <aside className="w-80 bg-white border-r border-slate-200 flex flex-col shrink-0">
        <div className="p-4 border-b border-slate-200">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-800">Trip Overview</h2>
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                connected ? "bg-green-500" : "bg-red-400"
              }`}
              title={connected ? "Live" : "Disconnected"}
            />
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {trip.optimized_stops.length} stops &middot;{" "}
            {(trip.total_distance_m / 1000).toFixed(1)} km
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {trip.optimized_stops.map((stop) => (
            <div
              key={`${stop.order_id}-${stop.type}`}
              className={`flex items-start gap-3 p-3 rounded-lg border ${
                stop.type === "pickup"
                  ? "border-green-200 bg-green-50"
                  : "border-red-200 bg-red-50"
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0 ${
                  stop.type === "pickup" ? "bg-green-500" : "bg-red-500"
                }`}
              >
                {stop.sequence + 1}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800">
                  {stop.type === "pickup" ? "Pickup" : "Dropoff"}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  Order {stop.order_id}
                </p>
                <p className="text-xs text-slate-400 font-mono">
                  {stop.lat.toFixed(4)}, {stop.lng.toFixed(4)}
                </p>
              </div>
            </div>
          ))}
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
          <div className="flex justify-between">
            <span>Truck</span>
            <span className="font-mono text-xs text-slate-500">
              {trip.truck_location.lat.toFixed(4)}, {trip.truck_location.lng.toFixed(4)}
            </span>
          </div>
          <div className="flex justify-between mt-1">
            <span>Est. Distance</span>
            <span className="font-semibold text-slate-800">
              {(trip.total_distance_m / 1000).toFixed(1)} km
            </span>
          </div>
          <div className="flex justify-between mt-1">
            <span>Est. Duration</span>
            <span className="font-semibold text-slate-800">
              {Math.floor(trip.total_duration_s / 60)} min
            </span>
          </div>
        </div>
      </aside>

      <main className="flex-1 p-4">
        <OptimizationMap
          truckLocation={trip.truck_location}
          optimizedStops={trip.optimized_stops}
          routeGeometry={trip.route_geometry}
        />
      </main>
    </div>
  );
}

import { useEffect } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap,
} from "react-leaflet";
import L from "leaflet";

const truckIcon = L.divIcon({
  html: `<div style="background:#3b82f6;color:#fff;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:18px;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);">🚛</div>`,
  className: "",
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

const pickupIcon = L.divIcon({
  html: `<div style="background:#22c55e;color:#fff;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.2);">P</div>`,
  className: "",
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const dropoffIcon = L.divIcon({
  html: `<div style="background:#ef4444;color:#fff;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.2);">D</div>`,
  className: "",
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function BoundsFitter({ truckLocation, optimizedStops }) {
  const map = useMap();
  useEffect(() => {
    if (!truckLocation) return;
    const points = [[truckLocation.lat, truckLocation.lng]];
    if (optimizedStops?.length) {
      optimizedStops.forEach((s) => points.push([s.lat, s.lng]));
    }
    if (points.length > 1) {
      map.fitBounds(points, { padding: [50, 50] });
    }
  }, [map, truckLocation, optimizedStops]);
  return null;
}

export default function OptimizationMap({
  truckLocation,
  optimizedStops,
  routeGeometry,
}) {
  const positions = optimizedStops?.map((s) => [s.lat, s.lng]) || [];

  const polylinePositions = routeGeometry?.coordinates
    ? routeGeometry.coordinates.map((c) => [c[1], c[0]])
    : positions;

  return (
    <MapContainer
      center={[7.8731, 80.7718]}
      zoom={8}
      className="w-full h-full rounded-xl"
      scrollWheelZoom={true}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      <BoundsFitter
        truckLocation={truckLocation}
        optimizedStops={optimizedStops}
      />

      {truckLocation && (
        <Marker
          position={[truckLocation.lat, truckLocation.lng]}
          icon={truckIcon}
        >
          <Popup>Truck Starting Location</Popup>
        </Marker>
      )}

      {optimizedStops?.map((stop) => (
        <Marker
          key={`${stop.order_id}-${stop.type}-${stop.sequence}`}
          position={[stop.lat, stop.lng]}
          icon={stop.type === "pickup" ? pickupIcon : dropoffIcon}
        >
          <Popup>
            <strong>Stop {stop.sequence + 1}</strong>: {stop.type === "pickup" ? "Pickup" : "Dropoff"} — Order {stop.order_id.slice(0, 8)}
          </Popup>
        </Marker>
      ))}

      {polylinePositions.length > 1 && (
        <Polyline
          positions={polylinePositions}
          pathOptions={{
            color: "#3b82f6",
            weight: 4,
            opacity: 0.75,
            dashArray: "10 6",
          }}
        />
      )}
    </MapContainer>
  );
}

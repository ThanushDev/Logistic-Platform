import math
import requests
import numpy as np
from typing import List, Dict, Tuple, Optional

OSRM_BASE = "https://router.project-osrm.org"

class Stop:
    __slots__ = ("order_id", "stop_type", "lat", "lng")

    def __init__(self, order_id: str, stop_type: str, lat: float, lng: float):
        self.order_id = order_id
        self.stop_type = stop_type
        self.lat = lat
        self.lng = lng

    def coord_str(self) -> str:
        return f"{self.lng},{self.lat}"


# ── Haversine fallback (straight-line distance) ──────────
_EARTH_R = 6_371_000

def _haversine(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlng / 2) ** 2
    return _EARTH_R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))

def _haversine_matrix(coords: List[Tuple[float, float]]) -> np.ndarray:
    n = len(coords)
    m = np.zeros((n, n), dtype=np.float64)
    for i in range(n):
        for j in range(n):
            if i != j:
                m[i, j] = _haversine(coords[i][0], coords[i][1], coords[j][0], coords[j][1])
    return m

def _haversine_route(coords: List[Tuple[float, float]]) -> Dict:
    total_dist = 0.0
    for i in range(len(coords) - 1):
        total_dist += _haversine(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1])
    return {
        "distance_m": round(total_dist, 1),
        "duration_s": round(total_dist / 13.9, 1),
        "geometry": {
            "type": "LineString",
            "coordinates": [[lng, lat] for lat, lng in coords],
        },
    }


# ── OSRM calls ────────────────────────────────────────────
def _osrm_table(coords: List[str]) -> Optional[Tuple[np.ndarray, np.ndarray]]:
    try:
        url = f"{OSRM_BASE}/table/v1/driving/{';'.join(coords)}"
        resp = requests.get(url, params={"annotations": "distance,duration"}, timeout=10)
        resp.raise_for_status()
        data = resp.json()
        if data.get("code") != "Ok":
            return None
        distances = np.array(data["distances"], dtype=np.float64)
        durations = np.array(data["durations"], dtype=np.float64)
        return distances, durations
    except requests.RequestException:
        return None

def _osrm_route(coords: List[str]) -> Optional[Dict]:
    if len(coords) < 2:
        return None
    try:
        url = f"{OSRM_BASE}/route/v1/driving/{';'.join(coords)}"
        resp = requests.get(url, params={"geometries": "geojson", "overview": "full"}, timeout=10)
        resp.raise_for_status()
        data = resp.json()
        if data.get("code") != "Ok":
            return None
        leg = data["routes"][0]
        return {
            "distance_m": round(leg["distance"], 1),
            "duration_s": round(leg["duration"], 1),
            "geometry": leg["geometry"],
        }
    except requests.RequestException:
        return None


# ── Nearest-Neighbor solver ───────────────────────────────
def _nearest_neighbor(
    matrix: np.ndarray,
    stops: List[Stop],
) -> Tuple[List[int], float]:
    n = len(stops)
    visited = [False] * n
    picked_up = set()
    sequence = []
    current = 0
    total_dist = 0.0

    for _ in range(n):
        best_idx = -1
        best_dist = float("inf")

        for i in range(n):
            if visited[i]:
                continue
            if stops[i].stop_type == "dropoff" and stops[i].order_id not in picked_up:
                continue
            d = matrix[current, i]
            if d < best_dist:
                best_dist = d
                best_idx = i

        if best_idx == -1:
            break

        sequence.append(best_idx)
        visited[best_idx] = True
        if stops[best_idx].stop_type == "pickup":
            picked_up.add(stops[best_idx].order_id)
        if current != best_idx:
            total_dist += matrix[current, best_idx]
        current = best_idx

    return sequence, total_dist


# ── Public entry point ────────────────────────────────────
def optimize_route(
    truck_lat: float,
    truck_lng: float,
    orders: List[Dict],
) -> Dict:
    stops: List[Stop] = []
    for o in orders:
        stops.append(Stop(o["order_id"], "pickup", o["pickup_lat"], o["pickup_lng"]))
        stops.append(Stop(o["order_id"], "dropoff", o["dropoff_lat"], o["dropoff_lng"]))

    if not stops:
        return {
            "status": "ok",
            "optimized_stops": [],
            "total_distance_m": 0,
            "total_duration_s": 0,
            "route_geometry": None,
        }

    truck_coord_str = f"{truck_lng},{truck_lat}"
    stop_coord_strs = [s.coord_str() for s in stops]
    all_coord_strs = [truck_coord_str] + stop_coord_strs

    result = _osrm_table(all_coord_strs)
    if result is not None:
        dist_matrix, dur_matrix = result
        using_osrm = True
    else:
        latlngs = [(truck_lat, truck_lng)] + [(s.lat, s.lng) for s in stops]
        dist_matrix = _haversine_matrix(latlngs)
        using_osrm = False

    seq_indices, raw_dist = _nearest_neighbor(dist_matrix[1:, 1:], stops)

    route_coord_strs = [truck_coord_str] + [stops[i].coord_str() for i in seq_indices]

    if using_osrm:
        route_info = _osrm_route(route_coord_strs)
    else:
        latlngs = [(truck_lat, truck_lng)] + [(stops[i].lat, stops[i].lng) for i in seq_indices]
        route_info = _haversine_route(latlngs)

    optimized_stops = [
        {
            "sequence": seq,
            "order_id": s.order_id,
            "type": s.stop_type,
            "lat": s.lat,
            "lng": s.lng,
        }
        for seq, s in enumerate(stops[i] for i in seq_indices)
    ]

    return {
        "status": "ok",
        "optimized_stops": optimized_stops,
        "total_distance_m": route_info["distance_m"] if route_info else round(raw_dist, 1),
        "total_duration_s": route_info["duration_s"] if route_info else 0,
        "route_geometry": route_info["geometry"] if route_info else None,
    }

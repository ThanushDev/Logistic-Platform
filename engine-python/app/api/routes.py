from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Optional, Any

from app.services.optimizer import optimize_route as run_optimizer

router = APIRouter(prefix="/api", tags=["optimization"])

class TruckLocation(BaseModel):
    lat: float
    lng: float

class OrderInput(BaseModel):
    order_id: str
    pickup_lat: float
    pickup_lng: float
    dropoff_lat: float
    dropoff_lng: float
    weight_kg: float

class OptimizeRequest(BaseModel):
    truck_location: TruckLocation
    truck_capacity_kg: float
    orders: List[OrderInput]

class OptimizedStop(BaseModel):
    sequence: int
    order_id: str
    type: str
    lat: float
    lng: float

class OptimizeResponse(BaseModel):
    status: str
    optimized_stops: List[OptimizedStop]
    total_distance_m: Optional[float] = None
    total_duration_s: Optional[float] = None
    route_geometry: Optional[Any] = None

@router.post("/optimize-route", response_model=OptimizeResponse)
def optimize_route(body: OptimizeRequest):
    if not body.orders:
        return OptimizeResponse(
            status="ok",
            optimized_stops=[],
            total_distance_m=0,
            total_duration_s=0,
            route_geometry=None,
        )

    orders_dicts = [o.model_dump() for o in body.orders]

    try:
        result = run_optimizer(
            truck_lat=body.truck_location.lat,
            truck_lng=body.truck_location.lng,
            orders=orders_dicts,
        )
        return OptimizeResponse(**result)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))

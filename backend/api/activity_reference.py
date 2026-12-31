"""Public, read-only activity reference, with a non-persisted energy calculator."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict

from backend.core.activity_catalog import activity_catalog, estimate_activity_energy

router = APIRouter()


class EnergyRequest(BaseModel):
    model_config = ConfigDict(strict=True, extra='forbid')
    activity_id: str
    variant_code: str | None = None
    duration_seconds: int | float
    weight_kg: int | float | None = None
    age: int | None = None


@router.get('/activity-catalog')
def read_activity_catalog():
    return activity_catalog()


@router.post('/activity-energy/estimate')
def activity_energy(request: EnergyRequest):
    try:
        return estimate_activity_energy(**request.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

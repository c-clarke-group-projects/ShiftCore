"""FastAPI endpoints exposing Sri Lankan statutory rule packs, shift checks, cost estimation, and independent roster validation."""

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db_session
from app.rules.loader import (
    DEFAULT_RULE_PACK_VERSION,
    get_regime_rules,
    load_rule_pack,
    validate_shift_against_regime,
)
from app.services.cost_estimator import (
    CostEstimateRequest,
    CostEstimateResponse,
    estimate_roster_cost,
)
from app.services.independent_validator import (
    IndependentValidationRequest,
    IndependentValidationResponse,
    audit_roster_independently,
)

router = APIRouter(prefix="/compliance", tags=["compliance"])


class ShiftComplianceRequest(BaseModel):
    gross_shift_minutes: int = Field(..., gt=0, le=1440)
    break_minutes: int = Field(default=60, ge=0, le=240)
    is_night: bool = False
    night_work_consent: bool = False
    is_minor: bool = False
    regime: str = Field(default="shop_and_office")


class ShiftComplianceResponse(BaseModel):
    compliant: bool
    rule_pack_version: str
    regime: str
    violations: list[str]


@router.get("/rule-pack")
def read_rule_pack(version: str = Query(default=DEFAULT_RULE_PACK_VERSION)) -> dict:
    try:
        return load_rule_pack(version=version)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/regimes/{regime}")
def read_regime_rules(
    regime: str,
    version: str = Query(default=DEFAULT_RULE_PACK_VERSION),
) -> dict:
    try:
        return get_regime_rules(regime=regime, version=version)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/validate-shift", response_model=ShiftComplianceResponse)
def validate_shift(payload: ShiftComplianceRequest) -> ShiftComplianceResponse:
    try:
        violations = validate_shift_against_regime(
            gross_shift_minutes=payload.gross_shift_minutes,
            break_minutes=payload.break_minutes,
            is_night=payload.is_night,
            night_work_consent=payload.night_work_consent,
            is_minor=payload.is_minor,
            regime=payload.regime,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return ShiftComplianceResponse(
        compliant=len(violations) == 0,
        rule_pack_version=DEFAULT_RULE_PACK_VERSION,
        regime=payload.regime,
        violations=violations,
    )


@router.post("/cost-estimate", response_model=CostEstimateResponse)
def compute_cost_estimate(payload: CostEstimateRequest) -> CostEstimateResponse:
    """[SC-206] Calculate regular, overtime, weekly holiday, and Poya Day payroll cost estimates."""
    try:
        return estimate_roster_cost(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/validate-roster", response_model=IndependentValidationResponse)
def validate_roster_independently(
    payload: IndependentValidationRequest,
    session: Session = Depends(get_db_session),
) -> IndependentValidationResponse:
    """[SC-214] Run standalone compliance audit independently of the CP-SAT solver."""
    try:
        return audit_roster_independently(payload=payload, session=session)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
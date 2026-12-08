"""FastAPI endpoints exposing Sri Lankan statutory rule packs and shift compliance checks."""

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.rules.loader import (
    DEFAULT_RULE_PACK_VERSION,
    get_regime_rules,
    load_rule_pack,
    validate_shift_against_regime,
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
from collections.abc import Sequence
from datetime import time

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db_session
from app.models import CoverageRequirement, ShiftType, SkillRequirement
from app.rules.loader import validate_shift_against_regime
from app.schemas.shift_types import (
    CoverageRequirementCreate,
    CoverageRequirementRead,
    CoverageRequirementUpdate,
    ShiftTypeCreate,
    ShiftTypeRead,
    ShiftTypeUpdate,
    SkillRequirementCreate,
    SkillRequirementRead,
    SkillRequirementUpdate,
)

router = APIRouter(prefix="/api", tags=["shift types and coverage"])


def _gross_shift_minutes(start_time: time, end_time: time) -> int:
    start_mins = start_time.hour * 60 + start_time.minute
    end_mins = end_time.hour * 60 + end_time.minute
    if end_mins <= start_mins:
        end_mins += 24 * 60
    return end_mins - start_mins


def _enforce_sl_shift_compliance(
    start_time: time,
    end_time: time,
    break_minutes: int,
    is_night: bool,
) -> None:
    gross_minutes = _gross_shift_minutes(start_time, end_time)
    violations = validate_shift_against_regime(
        gross_shift_minutes=gross_minutes,
        break_minutes=break_minutes,
        is_night=is_night,
        night_work_consent=True,
    )
    if violations:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="; ".join(violations),
        )


def _commit(session: Session) -> None:
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The change conflicts with an existing record",
        ) from exc


def _get_or_404(session: Session, model: type, record_id: int):
    record = session.get(model, record_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    return record


@router.get("/shift-types", response_model=list[ShiftTypeRead])
def list_shift_types(session: Session = Depends(get_db_session)) -> Sequence[ShiftType]:
    return session.scalars(select(ShiftType).order_by(ShiftType.id)).all()


@router.post(
    "/shift-types",
    response_model=ShiftTypeRead,
    status_code=status.HTTP_201_CREATED,
)
def create_shift_type(
    payload: ShiftTypeCreate, session: Session = Depends(get_db_session)
) -> ShiftType:
    _enforce_sl_shift_compliance(
        start_time=payload.start_time,
        end_time=payload.end_time,
        break_minutes=payload.break_minutes,
        is_night=payload.is_night,
    )
    shift_type = ShiftType(**payload.model_dump())
    session.add(shift_type)
    _commit(session)
    session.refresh(shift_type)
    return shift_type


@router.get("/shift-types/{shift_type_id}", response_model=ShiftTypeRead)
def get_shift_type(
    shift_type_id: int, session: Session = Depends(get_db_session)
) -> ShiftType:
    return _get_or_404(session, ShiftType, shift_type_id)


@router.patch("/shift-types/{shift_type_id}", response_model=ShiftTypeRead)
def update_shift_type(
    shift_type_id: int,
    payload: ShiftTypeUpdate,
    session: Session = Depends(get_db_session),
) -> ShiftType:
    shift_type = _get_or_404(session, ShiftType, shift_type_id)
    candidate = {
        "name": shift_type.name,
        "start_time": shift_type.start_time,
        "end_time": shift_type.end_time,
        "break_minutes": shift_type.break_minutes,
        "is_night": shift_type.is_night,
        **payload.model_dump(exclude_unset=True),
    }
    try:
        validated = ShiftTypeCreate.model_validate(candidate)
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=jsonable_encoder(exc.errors(include_context=False)),
        ) from exc
    _enforce_sl_shift_compliance(
        start_time=validated.start_time,
        end_time=validated.end_time,
        break_minutes=validated.break_minutes,
        is_night=validated.is_night,
    )
    for field, value in validated.model_dump().items():
        setattr(shift_type, field, value)
    _commit(session)
    session.refresh(shift_type)
    return shift_type


@router.delete("/shift-types/{shift_type_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_shift_type(
    shift_type_id: int, session: Session = Depends(get_db_session)
) -> Response:
    shift_type = _get_or_404(session, ShiftType, shift_type_id)
    session.delete(shift_type)
    _commit(session)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/coverage-requirements", response_model=list[CoverageRequirementRead])
def list_coverage_requirements(
    shift_type_id: int | None = Query(default=None, gt=0),
    session: Session = Depends(get_db_session),
) -> Sequence[CoverageRequirement]:
    query = select(CoverageRequirement).order_by(CoverageRequirement.id)
    if shift_type_id is not None:
        query = query.where(CoverageRequirement.shift_type_id == shift_type_id)
    return session.scalars(query).all()


@router.post(
    "/coverage-requirements",
    response_model=CoverageRequirementRead,
    status_code=status.HTTP_201_CREATED,
)
def create_coverage_requirement(
    payload: CoverageRequirementCreate,
    session: Session = Depends(get_db_session),
) -> CoverageRequirement:
    _get_or_404(session, ShiftType, payload.shift_type_id)
    requirement = CoverageRequirement(**payload.model_dump())
    session.add(requirement)
    _commit(session)
    session.refresh(requirement)
    return requirement


@router.get(
    "/coverage-requirements/{requirement_id}",
    response_model=CoverageRequirementRead,
)
def get_coverage_requirement(
    requirement_id: int, session: Session = Depends(get_db_session)
) -> CoverageRequirement:
    return _get_or_404(session, CoverageRequirement, requirement_id)


@router.patch(
    "/coverage-requirements/{requirement_id}",
    response_model=CoverageRequirementRead,
)
def update_coverage_requirement(
    requirement_id: int,
    payload: CoverageRequirementUpdate,
    session: Session = Depends(get_db_session),
) -> CoverageRequirement:
    requirement = _get_or_404(session, CoverageRequirement, requirement_id)
    values = payload.model_dump(exclude_unset=True)
    if "shift_type_id" in values:
        _get_or_404(session, ShiftType, values["shift_type_id"])
    for field, value in values.items():
        setattr(requirement, field, value)
    _commit(session)
    session.refresh(requirement)
    return requirement


@router.delete(
    "/coverage-requirements/{requirement_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_coverage_requirement(
    requirement_id: int, session: Session = Depends(get_db_session)
) -> Response:
    requirement = _get_or_404(session, CoverageRequirement, requirement_id)
    session.delete(requirement)
    _commit(session)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/coverage-requirements/{requirement_id}/skills",
    response_model=list[SkillRequirementRead],
)
def list_skill_requirements(
    requirement_id: int, session: Session = Depends(get_db_session)
) -> Sequence[SkillRequirement]:
    _get_or_404(session, CoverageRequirement, requirement_id)
    query = (
        select(SkillRequirement)
        .where(SkillRequirement.coverage_requirement_id == requirement_id)
        .order_by(SkillRequirement.id)
    )
    return session.scalars(query).all()


@router.post(
    "/coverage-requirements/{requirement_id}/skills",
    response_model=SkillRequirementRead,
    status_code=status.HTTP_201_CREATED,
)
def create_skill_requirement(
    requirement_id: int,
    payload: SkillRequirementCreate,
    session: Session = Depends(get_db_session),
) -> SkillRequirement:
    _get_or_404(session, CoverageRequirement, requirement_id)
    skill = SkillRequirement(
        coverage_requirement_id=requirement_id, **payload.model_dump()
    )
    session.add(skill)
    _commit(session)
    session.refresh(skill)
    return skill


@router.get(
    "/coverage-requirements/{requirement_id}/skills/{skill_id}",
    response_model=SkillRequirementRead,
)
def get_skill_requirement(
    requirement_id: int, skill_id: int, session: Session = Depends(get_db_session)
) -> SkillRequirement:
    skill = _get_or_404(session, SkillRequirement, skill_id)
    if skill.coverage_requirement_id != requirement_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    return skill


@router.patch(
    "/coverage-requirements/{requirement_id}/skills/{skill_id}",
    response_model=SkillRequirementRead,
)
def update_skill_requirement(
    requirement_id: int,
    skill_id: int,
    payload: SkillRequirementUpdate,
    session: Session = Depends(get_db_session),
) -> SkillRequirement:
    skill = get_skill_requirement(requirement_id, skill_id, session)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(skill, field, value)
    _commit(session)
    session.refresh(skill)
    return skill


@router.delete(
    "/coverage-requirements/{requirement_id}/skills/{skill_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_skill_requirement(
    requirement_id: int, skill_id: int, session: Session = Depends(get_db_session)
) -> Response:
    skill = get_skill_requirement(requirement_id, skill_id, session)
    session.delete(skill)
    _commit(session)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
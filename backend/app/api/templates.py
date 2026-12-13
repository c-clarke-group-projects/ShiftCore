"""[SC-216] & [SC-205] Workplace setup and industry template seeding endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db_session
from app.models import Site
from app.services.template_seeder import (
    TemplateApplyResponse,
    TemplateSummary,
    apply_industry_template,
    list_available_templates,
)

router = APIRouter(prefix="/api/templates", tags=["workplace & templates"])


class SiteConfigOut(BaseModel):
    id: int
    name: str
    timezone: str


class SiteConfigUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    timezone: str = Field(default="Asia/Colombo", min_length=2, max_length=64)


@router.get("", response_model=list[TemplateSummary])
def get_templates() -> list[TemplateSummary]:
    return list_available_templates()


@router.post("/{template_key}/apply", response_model=TemplateApplyResponse)
def apply_template(
    template_key: str,
    session: Session = Depends(get_db_session),
) -> TemplateApplyResponse:
    try:
        return apply_industry_template(template_key=template_key, session=session)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/site/current", response_model=SiteConfigOut)
def get_current_site(session: Session = Depends(get_db_session)) -> SiteConfigOut:
    site = session.scalar(select(Site).order_by(Site.id.desc()))
    if site is None:
        site = Site(name="Colombo Main Operations", timezone="Asia/Colombo")
        session.add(site)
        session.commit()
        session.refresh(site)
    return SiteConfigOut(id=site.id, name=site.name, timezone=site.timezone)


@router.put("/site/current", response_model=SiteConfigOut)
def update_current_site(
    payload: SiteConfigUpdate,
    session: Session = Depends(get_db_session),
) -> SiteConfigOut:
    site = session.scalar(select(Site).order_by(Site.id.desc()))
    if site is None:
        site = Site(name=payload.name, timezone=payload.timezone)
        session.add(site)
    else:
        site.name = payload.name
        site.timezone = payload.timezone
    session.commit()
    session.refresh(site)
    return SiteConfigOut(id=site.id, name=site.name, timezone=site.timezone)
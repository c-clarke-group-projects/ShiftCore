feature/SC-115-roster-publish-export

from fastapi import FastAPI

﻿from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
 feature/SC-114-roster-persistence

from app.api.analytics import router as analytics_router
from app.api.auth import router as auth_router
from app.api.compliance import router as compliance_router
from app.api.leaves import router as leaves_router
from app.api.roster import router as roster_router
from app.api.roster_versions import router as roster_versions_router
from app.api.shift_types import router as shift_types_router
 feature/SC-115-roster-publish-export
from app.api.rosters import router as rosters_router

app = FastAPI(title="ShiftCore API")

app.include_router(shift_types_router)
app.include_router(rosters_router)
from app.api.staff import router as staff_router
from app.api.templates import router as templates_router

app = FastAPI(
    title="ShiftCore API",
    description="Constraint-based shift scheduling and roster repair system",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(staff_router)
app.include_router(shift_types_router)
app.include_router(compliance_router)
app.include_router(roster_router)
app.include_router(roster_versions_router)
app.include_router(leaves_router)
app.include_router(templates_router)
app.include_router(analytics_router)
feature/SC-114-roster-persistence


@app.get("/health")
def health_check() -> dict[str, str]:
 feature/SC-115-roster-publish-export
    return {"status": "ok"}

    return {"status": "ok", "service": "ShiftCore API"}
 feature/SC-114-roster-persistence

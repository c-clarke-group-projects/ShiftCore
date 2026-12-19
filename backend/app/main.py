feature/SC-304-employee-self-service
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.shift_types import router as shift_types_router
from app.api.rosters import router as rosters_router
from app.api.my_schedule import router as my_schedule_router
from app.api.leaves import router as leaves_router

﻿from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.analytics import router as analytics_router
from app.api.auth import router as auth_router
from app.api.compliance import router as compliance_router
from app.api.leaves import router as leaves_router
from app.api.roster import router as roster_router
from app.api.roster_versions import router as roster_versions_router
from app.api.shift_types import router as shift_types_router
from app.api.staff import router as staff_router
from app.api.templates import router as templates_router

app = FastAPI(
    title="ShiftCore API",
    description="Constraint-based shift scheduling and roster repair system",
    version="0.1.0",
)
develop

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

feature/SC-304-employee-self-service
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(shift_types_router)
app.include_router(rosters_router)
app.include_router(my_schedule_router)
app.include_router(leaves_router)

app.include_router(auth_router)
app.include_router(staff_router)
app.include_router(shift_types_router)
app.include_router(compliance_router)
app.include_router(roster_router)
app.include_router(roster_versions_router)
app.include_router(leaves_router)
app.include_router(templates_router)
app.include_router(analytics_router)
develop


@app.get("/health")
def health_check() -> dict[str, str]:
feature/SC-304-employee-self-service
    return {"status": "ok"}

    return {"status": "ok", "service": "ShiftCore API"}
develop

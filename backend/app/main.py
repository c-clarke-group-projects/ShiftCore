from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.shift_types import router as shift_types_router
from app.api.rosters import router as rosters_router
from app.api.my_schedule import router as my_schedule_router
from app.api.leaves import router as leaves_router

app = FastAPI(title="ShiftCore API")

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


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}
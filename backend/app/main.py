
from fastapi import FastAPI

from app.api.shift_types import router as shift_types_router
from app.api.rosters import router as rosters_router

app = FastAPI(title="ShiftCore API")

app.include_router(shift_types_router)
app.include_router(rosters_router)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}

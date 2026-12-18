"""Demo authentication endpoint for ShiftCore frontend sign-in."""

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel

router = APIRouter(tags=["auth"])


class LoginRequest(BaseModel):
    email: str
    password: str


class AuthUserOut(BaseModel):
    id: int
    full_name: str
    email: str
    role: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: AuthUserOut


@router.post("/auth/login", response_model=LoginResponse)
@router.post("/api/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest) -> LoginResponse:
    if payload.email.strip().lower() == "admin@shiftcore.lk" and payload.password == "Admin@123":
        return LoginResponse(
            access_token="shiftcore-dev-token-admin",
            user=AuthUserOut(
                id=1,
                full_name="Isiwara Kumarage",
                email="admin@shiftcore.lk",
                role="ADMIN",
            ),
        )
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid email or password.",
    )

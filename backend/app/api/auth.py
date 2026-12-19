feature/SC-304-employee-self-service
"""Authentication and role-based access control endpoints for ShiftCore."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.core.security import (
    CurrentUser,
    create_access_token,
    get_current_user,
    hash_password,
    require_roles,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["authentication"])


class RegisterRequest(BaseModel):
    email: str = Field(min_length=5, max_length=120)
    full_name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=6, max_length=128)
    role: Literal["admin", "supervisor", "staff"] = "staff"


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: CurrentUser


# In-memory user store seeded with a default admin account for local development & testing
_USERS_BY_EMAIL: dict[str, dict] = {}
_NEXT_USER_ID = 1


def reset_auth_store() -> None:
    global _NEXT_USER_ID
    _USERS_BY_EMAIL.clear()
    _NEXT_USER_ID = 1
    seed_admin()


def seed_admin() -> None:
    global _NEXT_USER_ID
    admin_email = "admin@shiftcore.lk"
    if admin_email not in _USERS_BY_EMAIL:
        _USERS_BY_EMAIL[admin_email] = {
            "id": _NEXT_USER_ID,
            "email": admin_email,
            "full_name": "ShiftCore Admin",
            "role": "admin",
            "password_hash": hash_password("Admin@123"),
        }
        _NEXT_USER_ID += 1


seed_admin()


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_user(payload: RegisterRequest) -> TokenResponse:
    global _NEXT_USER_ID
    normalized_email = payload.email.strip().lower()
    if normalized_email in _USERS_BY_EMAIL:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )
    record = {
        "id": _NEXT_USER_ID,
        "email": normalized_email,
        "full_name": payload.full_name.strip(),
        "role": payload.role,
        "password_hash": hash_password(payload.password),
    }
    _USERS_BY_EMAIL[normalized_email] = record
    _NEXT_USER_ID += 1

    user = CurrentUser(
        id=record["id"],
        email=record["email"],
        full_name=record["full_name"],
        role=record["role"],
    )
    return TokenResponse(access_token=create_access_token(user), user=user)


@router.post("/login", response_model=TokenResponse)
def login_user(payload: LoginRequest) -> TokenResponse:
    normalized_email = payload.email.strip().lower()
    record = _USERS_BY_EMAIL.get(normalized_email)
    if record is None or not verify_password(payload.password, record["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    user = CurrentUser(
        id=record["id"],
        email=record["email"],
        full_name=record["full_name"],
        role=record["role"],
    )
    return TokenResponse(access_token=create_access_token(user), user=user)


@router.get("/me", response_model=CurrentUser)
def get_me(current_user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    return current_user


@router.get("/admin-only")
def verify_admin_access(
    current_user: CurrentUser = Depends(require_roles("admin")),
) -> dict[str, str]:
    return {"status": "authorized", "role": current_user.role}


@router.get("/supervisor-or-admin")
def verify_supervisor_access(
    current_user: CurrentUser = Depends(require_roles("admin", "supervisor")),
) -> dict[str, str]:
    return {"status": "authorized", "role": current_user.role}
=======
﻿"""Demo authentication endpoint for ShiftCore frontend sign-in."""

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
develop

"""Shared metadata and environment-based database configuration."""

import os
from functools import lru_cache
from typing import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session


class Base(DeclarativeBase):
    """All application table models inherit from this base."""


def get_database_url() -> str:
    """Read configuration when needed, keeping credentials outside source code."""

    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        raise ValueError("Set DATABASE_URL before running database migrations")
    return url


@lru_cache(maxsize=1)
def get_engine():
    return create_engine(get_database_url(), pool_pre_ping=True)


def get_db_session() -> Generator[Session, None, None]:
    with Session(get_engine()) as session:
        yield session

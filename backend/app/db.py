"""Database engine and session factory (fully synchronous, psycopg3 driver)."""

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import settings


def sync_database_url(url: str) -> str:
    """Normalize the configured URL to a synchronous psycopg3 URL."""
    if "+asyncpg" in url:
        url = url.replace("+asyncpg", "+psycopg")
    if url.startswith("postgresql://"):
        # Bare postgresql:// would default to psycopg2, which is not installed.
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


engine: Engine = create_engine(sync_database_url(settings.database_url), pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)


class Base(DeclarativeBase):
    pass

"""Application settings, all sourced from environment variables."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(case_sensitive=False, extra="ignore")

    database_url: str
    jwt_secret: str
    jwt_access_ttl_seconds: int = 900
    jwt_refresh_ttl_seconds: int = 30 * 24 * 60 * 60

    vapid_private_key: str = ""
    vapid_public_key: str = ""
    vapid_subject: str = "mailto:admin@example.com"

    # Used to compose invite URLs: f"{app_url}/join/{token}"
    app_url: str = "http://localhost:8080"
    # zoneinfo name; all "today" logic runs in this timezone.
    app_timezone: str = "UTC"
    cookie_secure: bool = True


settings = Settings()

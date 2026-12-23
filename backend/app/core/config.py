from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Logeon"
    environment: str = "development"
    default_currency: str = "INR"

    database_url: str
    redis_url: str
    rabbitmq_url: str

    tmdb_access_token: str = ""
    tmdb_region: str = "IN"

    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7

    ticket_hmac_secret: str
    payment_webhook_secret: str
    seat_hold_ttl_seconds: int = 600


settings = Settings()  # type: ignore[call-arg]
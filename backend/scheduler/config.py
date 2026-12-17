import os

DEFAULT_DB_URL = "postgresql+psycopg://scheduler:scheduler@localhost:5432/scheduler"


def db_url() -> str:
    return os.environ.get("DATABASE_URL", DEFAULT_DB_URL)

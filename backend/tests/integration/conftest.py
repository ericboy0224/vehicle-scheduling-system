from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import sessionmaker
from testcontainers.community.postgres import PostgresContainer

from scheduler.config import db_url
from scheduler.main import create_app

ALEMBIC_INI = Path(__file__).resolve().parents[2] / "alembic.ini"


@pytest.fixture(scope="session")
def alembic_config() -> Iterator[Config]:
    with (
        PostgresContainer("postgres:17-alpine", driver="psycopg") as postgres,
        pytest.MonkeyPatch.context() as patch,
    ):
        patch.setenv("DATABASE_URL", postgres.get_connection_url())
        config = Config(str(ALEMBIC_INI))
        command.upgrade(config, "head")
        yield config


@pytest.fixture(scope="session")
def engine(alembic_config: Config) -> Iterator[Engine]:
    engine = create_engine(db_url())
    yield engine
    engine.dispose()


@pytest.fixture
def make_session(engine: Engine) -> Iterator[sessionmaker]:
    yield sessionmaker(bind=engine)
    with engine.begin() as connection:
        connection.execute(text("UPDATE blocks SET traversal_time_s = 30"))
        connection.execute(text("DELETE FROM services"))


@pytest.fixture
def client(make_session: sessionmaker) -> TestClient:
    return TestClient(create_app(make_session))

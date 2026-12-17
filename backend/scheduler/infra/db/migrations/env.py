from logging.config import fileConfig

from alembic import context
from sqlalchemy import create_engine

from scheduler.config import db_url
from scheduler.infra.db import records

if context.config.config_file_name is not None:
    fileConfig(context.config.config_file_name)


def run_migrations_offline() -> None:
    context.configure(
        url=db_url(),
        target_metadata=records.RecordBase.metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    with create_engine(db_url()).connect() as connection:
        context.configure(connection=connection, target_metadata=records.RecordBase.metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()

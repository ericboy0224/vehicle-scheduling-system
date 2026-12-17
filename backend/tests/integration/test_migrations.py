import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import Engine, inspect, text
from sqlalchemy.exc import IntegrityError

from scheduler.infra.db import records


def test_migration_0002_creates_and_drops_blocks(alembic_config: Config, engine: Engine) -> None:
    command.downgrade(alembic_config, "0001")
    assert not inspect(engine).has_table("blocks")

    command.upgrade(alembic_config, "head")
    schema = inspect(engine)
    assert schema.get_pk_constraint("blocks")["name"] == "pk_blocks"
    assert sorted(check["name"] for check in schema.get_check_constraints("blocks")) == [
        "ck_blocks_block_id_known",
        "ck_blocks_traversal_time_s_range",
    ]
    with engine.connect() as connection:
        rows = connection.execute(text("SELECT block_id, traversal_time_s FROM blocks")).all()
    assert sorted(rows) == sorted((f"B{number}", 30) for number in range(1, 15))


def test_migration_0004_creates_and_drops_services(alembic_config: Config, engine: Engine) -> None:
    command.downgrade(alembic_config, "0003")
    assert not inspect(engine).has_table("services")
    assert not inspect(engine).has_table("path_nodes")

    command.upgrade(alembic_config, "head")
    schema = inspect(engine)
    assert schema.get_pk_constraint("services")["name"] == "pk_services"
    assert schema.get_pk_constraint("path_nodes")["constrained_columns"] == ["service_id", "seq"]
    assert sorted(check["name"] for check in schema.get_check_constraints("services")) == [
        "ck_services_start_s_range",
        "ck_services_vehicle_id_format",
    ]
    assert sorted(check["name"] for check in schema.get_check_constraints("path_nodes")) == [
        "ck_path_nodes_stop_time_s_at_platform",
        "ck_path_nodes_stop_time_s_range",
    ]
    [foreign_key] = schema.get_foreign_keys("path_nodes")
    assert foreign_key["options"] == {"ondelete": "CASCADE"}


def test_records_match_migrations(alembic_config: Config, engine: Engine) -> None:
    command.upgrade(alembic_config, "head")

    with engine.connect() as connection:
        differences = compare_metadata(
            MigrationContext.configure(connection), records.RecordBase.metadata
        )

    assert differences == []


def test_migration_0005_limits_stop_time_to_3600_seconds(
    alembic_config: Config, engine: Engine
) -> None:
    command.upgrade(alembic_config, "head")
    insert_path_node = text(
        "INSERT INTO path_nodes (service_id, seq, node_id, stop_time_s) "
        "VALUES (:service_id, 0, 'P1A', :stop_time_s)"
    )

    with engine.begin() as connection:
        service_id = connection.scalar(
            text("INSERT INTO services (vehicle_id, start_s) VALUES ('V1', 0) RETURNING service_id")
        )
        connection.execute(insert_path_node, {"service_id": service_id, "stop_time_s": 3600})
    with (
        pytest.raises(IntegrityError, match="ck_path_nodes_stop_time_s_range"),
        engine.begin() as connection,
    ):
        connection.execute(insert_path_node, {"service_id": service_id, "stop_time_s": 3601})
    with engine.begin() as connection:
        connection.execute(text("DELETE FROM services"))


@pytest.mark.parametrize("vehicle_id", ["V0", "V01", "V1234567890"])
def test_migration_0006_limits_vehicle_id_to_1_to_999999999(
    alembic_config: Config, engine: Engine, vehicle_id: str
) -> None:
    command.upgrade(alembic_config, "head")
    insert_service = text("INSERT INTO services (vehicle_id, start_s) VALUES (:vehicle_id, 0)")

    with engine.begin() as connection:
        connection.execute(insert_service, {"vehicle_id": "V999999999"})
    with (
        pytest.raises(IntegrityError, match="ck_services_vehicle_id_format"),
        engine.begin() as connection,
    ):
        connection.execute(insert_service, {"vehicle_id": vehicle_id})
    with engine.begin() as connection:
        connection.execute(text("DELETE FROM services"))

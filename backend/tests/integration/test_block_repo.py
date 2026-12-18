import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from scheduler.domain.track.block import Block
from scheduler.infra.db.records import BlockRecord
from scheduler.infra.schedule_events import InProcessScheduleEvents
from scheduler.infra.unit_of_work import SqlUnitOfWork


def _traversal_times(make_session: sessionmaker) -> dict[str, int]:
    with make_session() as session:
        return {
            block.block_id: block.traversal_time_s
            for block in SqlUnitOfWork(
                session, InProcessScheduleEvents(lambda: "0")
            ).blocks.list_all()
        }


def test_unit_of_work_saves_blocks_on_commit(make_session: sessionmaker) -> None:
    with make_session() as session:
        unit_of_work = SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0"))
        unit_of_work.blocks.save_all(
            [Block(block_id="B7", traversal_time_s=90), Block(block_id="B2", traversal_time_s=15)]
        )
        unit_of_work.commit()

    traversal_times = _traversal_times(make_session)
    assert len(traversal_times) == 14
    assert (traversal_times["B7"], traversal_times["B2"], traversal_times["B1"]) == (90, 15, 30)


def test_repo_saves_nothing_without_commit(make_session: sessionmaker) -> None:
    with make_session() as session:
        SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0")).blocks.save_all(
            [Block(block_id="B1", traversal_time_s=45)]
        )

    assert set(_traversal_times(make_session).values()) == {30}


def test_commit_rolls_back_every_block_if_one_fails(make_session: sessionmaker) -> None:
    with make_session() as session, pytest.raises(IntegrityError):
        unit_of_work = SqlUnitOfWork(session, InProcessScheduleEvents(lambda: "0"))
        unit_of_work.blocks.save_all(
            [
                Block(block_id="B1", traversal_time_s=45),
                Block.model_construct(block_id="B2", traversal_time_s=0),
            ]
        )
        unit_of_work.commit()

    assert set(_traversal_times(make_session).values()) == {30}


def test_database_rejects_traversal_time_out_of_range(make_session: sessionmaker) -> None:
    with make_session() as session:
        session.merge(BlockRecord(block_id="B1", traversal_time_s=0))
        with pytest.raises(IntegrityError, match="ck_blocks_traversal_time_s_range"):
            session.commit()


def test_database_rejects_unknown_block(make_session: sessionmaker) -> None:
    with make_session() as session:
        session.add(BlockRecord(block_id="B99", traversal_time_s=30))
        with pytest.raises(IntegrityError, match="ck_blocks_block_id_known"):
            session.commit()

    assert len(_traversal_times(make_session)) == 14

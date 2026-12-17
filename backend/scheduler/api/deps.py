from scheduler.app.ports import ScheduleEvents, UnitOfWork


def unit_of_work() -> UnitOfWork:
    raise NotImplementedError


def schedule_events() -> ScheduleEvents:
    raise NotImplementedError

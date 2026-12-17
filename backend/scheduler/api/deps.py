from scheduler.app.ports import UnitOfWork


def unit_of_work() -> UnitOfWork:
    raise NotImplementedError

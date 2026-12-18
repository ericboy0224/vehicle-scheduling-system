from scheduler.app.ports import UnitOfWork
from scheduler.app.use_cases.services import list_services
from scheduler.domain.conflicts.conflict import Conflict, detect_timed_conflicts
from scheduler.domain.timeline.timeline import VehicleTimeline, compute_timeline


def read_timeline(unit_of_work: UnitOfWork) -> tuple[list[VehicleTimeline], list[Conflict]]:
    timed = list_services(unit_of_work)
    timelines = compute_timeline(timed)
    conflicts = detect_timed_conflicts(timed, timelines)
    return timelines, sorted(conflicts, key=lambda conflict: conflict.start_s)

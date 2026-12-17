import pytest

from scheduler.api.errors import ServiceFieldError, service_fields
from scheduler.domain.schedule.service import UnknownServiceError
from scheduler.domain.track.adjacency import PathError


@pytest.mark.parametrize(
    ("error", "status", "code", "field"),
    [
        (PathError("No link.", 2), 422, "invalid_path", "service.path.2.node_id"),
        (PathError("Too short."), 422, "invalid_path", "service.path"),
        (UnknownServiceError(7), 404, "unknown_service", "replaces"),
    ],
)
def test_service_fields_names_the_request_field_of_each_error(
    error: Exception, status: int, code: str, field: str
) -> None:
    with pytest.raises(ServiceFieldError) as raised, service_fields("service.path", "replaces"):
        raise error

    assert (raised.value.status, raised.value.code, raised.value.field) == (status, code, field)
    assert str(raised.value) == str(error)

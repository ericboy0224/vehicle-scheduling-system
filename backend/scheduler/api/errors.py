from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from scheduler.api.schemas.errors import ErrorResponse, FieldError
from scheduler.app.use_cases.generation import ScheduleChangedError
from scheduler.domain.conflicts.conflict import NewConflictError
from scheduler.domain.generation.generation import GenerationError, GenerationFieldError
from scheduler.domain.schedule.service import UnknownServiceError
from scheduler.domain.track.adjacency import PathError
from scheduler.domain.track.block import (
    DuplicateBlockError,
    EmptyChangesError,
    UnknownBlockError,
)


def _error(status: int, response: ErrorResponse) -> JSONResponse:
    return JSONResponse(status_code=status, content=response.model_dump())


def _field_name(location: tuple[int | str, ...]) -> str:
    return ".".join(str(part) for part in location[1:]) or str(location[0])


async def _validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    field_errors = [
        FieldError(field=_field_name(tuple(error["loc"])), message=error["msg"])
        for error in exc.errors()
    ]
    return _error(
        422,
        ErrorResponse(
            code="validation_error",
            message="The request is not valid.",
            field_errors=field_errors,
        ),
    )


def _change_error(status: int, code: str, field: str, exc: Exception) -> JSONResponse:
    return _error(
        status,
        ErrorResponse(
            code=code,
            message=str(exc),
            field_errors=[FieldError(field=field, message=str(exc))],
        ),
    )


async def _unknown_block(request: Request, exc: UnknownBlockError) -> JSONResponse:
    return _change_error(404, "unknown_block", f"changes.{exc.position}.block_id", exc)


async def _duplicate_block(request: Request, exc: DuplicateBlockError) -> JSONResponse:
    return _change_error(422, "validation_error", f"changes.{exc.position}.block_id", exc)


async def _empty_changes(request: Request, exc: EmptyChangesError) -> JSONResponse:
    return _change_error(422, "validation_error", "changes", exc)


class ServiceFieldError(Exception):
    def __init__(self, status: int, code: str, field: str, error: Exception) -> None:
        super().__init__(str(error))
        self.status = status
        self.code = code
        self.field = field


def _path_field(path: str, exc: PathError) -> str:
    return path if exc.position is None else f"{path}.{exc.position}.node_id"


@contextmanager
def service_fields(path: str, service_id: str) -> Iterator[None]:
    try:
        yield
    except PathError as error:
        raise ServiceFieldError(422, "invalid_path", _path_field(path, error), error) from error
    except UnknownServiceError as error:
        raise ServiceFieldError(404, "unknown_service", service_id, error) from error


async def _service_field_error(request: Request, exc: ServiceFieldError) -> JSONResponse:
    return _change_error(exc.status, exc.code, exc.field, exc)


async def _new_conflict(request: Request, exc: NewConflictError) -> JSONResponse:
    return _error(409, ErrorResponse(code="new_conflict", message=str(exc), field_errors=[]))


async def _generation_field_error(request: Request, exc: GenerationFieldError) -> JSONResponse:
    return _change_error(422, "validation_error", exc.field, exc)


async def _generation_error(request: Request, exc: GenerationError) -> JSONResponse:
    return _error(422, ErrorResponse(code="generation_failed", message=str(exc), field_errors=[]))


async def _schedule_changed(request: Request, exc: ScheduleChangedError) -> JSONResponse:
    return _error(409, ErrorResponse(code="schedule_changed", message=str(exc), field_errors=[]))


async def _http_error(request: Request, exc: HTTPException) -> JSONResponse:
    return _error(
        exc.status_code,
        ErrorResponse(code="http_error", message=str(exc.detail), field_errors=[]),
    )


async def _internal_error(request: Request, exc: Exception) -> JSONResponse:
    return _error(
        500,
        ErrorResponse(
            code="internal_error",
            message="The server could not complete the request.",
            field_errors=[],
        ),
    )


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(Exception, _internal_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(UnknownBlockError, _unknown_block)
    app.add_exception_handler(DuplicateBlockError, _duplicate_block)
    app.add_exception_handler(EmptyChangesError, _empty_changes)
    app.add_exception_handler(ServiceFieldError, _service_field_error)
    app.add_exception_handler(NewConflictError, _new_conflict)
    app.add_exception_handler(GenerationFieldError, _generation_field_error)
    app.add_exception_handler(GenerationError, _generation_error)
    app.add_exception_handler(ScheduleChangedError, _schedule_changed)
    app.add_exception_handler(HTTPException, _http_error)

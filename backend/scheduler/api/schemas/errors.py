from pydantic import BaseModel


class FieldError(BaseModel):
    field: str
    message: str


class ErrorResponse(BaseModel):
    code: str
    message: str
    field_errors: list[FieldError]


SERVER_ERROR_RESPONSES: dict[int | str, dict[str, object]] = {
    500: {"model": ErrorResponse},
}


def error_responses(*statuses: int) -> dict[int | str, dict[str, object]]:
    return {status: {"model": ErrorResponse} for status in statuses}


ERROR_RESPONSES = error_responses(404, 422)

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from scheduler.main import create_app

ERROR_RESPONSE_REF = "#/components/schemas/ErrorResponse"


def _broken_session() -> Session:
    raise RuntimeError("password=secret host=db.internal")


def test_unexpected_error_returns_internal_error_response() -> None:
    client = TestClient(create_app(_broken_session), raise_server_exceptions=False)

    response = client.get("/blocks")

    assert response.status_code == 500
    assert response.json() == {
        "code": "internal_error",
        "message": "The server could not complete the request.",
        "field_errors": [],
    }
    assert "secret" not in response.text


def test_each_error_response_in_contract_is_error_response() -> None:
    paths = create_app().openapi()["paths"]
    error_responses = {
        (path, method, status): response["content"]["application/json"]["schema"]
        for path, operations in paths.items()
        for method, operation in operations.items()
        for status, response in operation["responses"].items()
        if int(status) >= 400
    }

    assert {key[:2] for key in error_responses} == {
        (path, method) for path, operations in paths.items() for method in operations
    }
    assert {
        key: schema
        for key, schema in error_responses.items()
        if schema != {"$ref": ERROR_RESPONSE_REF}
    } == {}

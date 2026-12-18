FROM python:3.13-slim AS build
ENV POETRY_VIRTUALENVS_IN_PROJECT=true POETRY_NO_INTERACTION=1
RUN pip install --no-cache-dir poetry==2.0.1
WORKDIR /backend
COPY pyproject.toml poetry.lock ./
RUN poetry install --only main --no-root

FROM python:3.13-slim
WORKDIR /backend
ENV PATH=/backend/.venv/bin:$PATH PYTHONUNBUFFERED=1
COPY --from=build /backend/.venv .venv
COPY alembic.ini ./
COPY scheduler scheduler
EXPOSE 8000
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn scheduler.main:app --host 0.0.0.0 --port 8000 --timeout-graceful-shutdown 3"]

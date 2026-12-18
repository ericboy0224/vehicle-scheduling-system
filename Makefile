.PHONY: hooks hygiene hygiene-test dup check-walk-through contract client track-map codegen arch check check-fast check-backend check-backend-fast check-frontend check-frontend-fast

hooks:
	git config core.hooksPath .githooks

hygiene:
	python3 tools/hygiene/check.py --all

hygiene-test:
	python3 -m unittest discover -s tools/hygiene

dup:
	frontend/node_modules/.bin/jscpd --config tools/hygiene/jscpd.json

contract:
	cd backend && poetry run python -m scheduler.contract ../contracts/openapi.json

client:
	cd frontend && pnpm exec openapi-ts

track-map:
	cd backend && poetry run python -m scheduler.track_codegen ../frontend/src/app/domain/generated/track-map.ts

codegen: contract client track-map

arch:
	cd backend && poetry run lint-imports
	cd frontend && pnpm exec depcruise src --config .dependency-cruiser.cjs

check: hygiene hygiene-test dup check-walk-through check-backend check-frontend

check-fast: check-backend-fast check-frontend-fast

check-walk-through:
	python3 -m unittest discover -s tools/walk-through
	cd backend && poetry run ruff check --config ruff.toml ../tools/walk-through
	cd backend && poetry run ruff format --check --config ruff.toml ../tools/walk-through
	frontend/node_modules/.bin/prettier --config frontend/.prettierrc --check "tools/walk-through/*.js"

check-backend: check-backend-fast
	cd backend && poetry run pytest
	cd backend && poetry run alembic upgrade head --sql > /dev/null

check-backend-fast:
	cd backend && poetry run ruff check .
	cd backend && poetry run ruff format --check .
	cd backend && poetry run lint-imports

check-frontend: check-frontend-fast
	cd frontend && pnpm exec ng test --watch=false

check-frontend-fast:
	cd frontend && pnpm exec prettier --check src
	cd frontend && pnpm exec ng lint
	cd frontend && pnpm exec depcruise src --config .dependency-cruiser.cjs

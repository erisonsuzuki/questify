.DEFAULT_GOAL := help
.NOTPARALLEL:

COMPOSE ?= docker compose
LOCAL_UID ?= $(shell id -u)
LOCAL_GID ?= $(shell id -g)
export LOCAL_UID LOCAL_GID

RUN = $(COMPOSE) run --rm app

.PHONY: help setup prepare test-db build dev test test-api test-ui test-e2e jobs stop

help:
	@echo "make setup     Build the container, install dependencies and prepare databases"
	@echo "make dev       Build and serve UI + API at http://localhost:3000 (Ctrl-C to stop)"
	@echo "make build     Rebuild frontend assets after UI changes"
	@echo "make test      Run API, frontend, strict build and browser tests sequentially"
	@echo "make test-api  Run Rails tests"
	@echo "make test-ui   Run frontend unit tests"
	@echo "make test-e2e  Build and run full-stack browser tests"
	@echo "make jobs      Run the local Solid Queue worker in another terminal"
	@echo "make stop      Stop Compose services without deleting database volumes"

setup:
	$(COMPOSE) build app
	$(RUN) bundle install
	$(RUN) npm --prefix frontend ci
	$(MAKE) prepare test-db build

prepare:
	$(RUN) bin/rails db:prepare

test-db:
	$(COMPOSE) run --rm -e RAILS_ENV=test app bin/rails db:prepare

build:
	$(RUN) bin/verify B

dev: prepare build
	$(COMPOSE) up app

test: test-db
	$(RUN) bin/verify all

test-api: test-db
	$(RUN) bin/verify R

test-ui:
	$(COMPOSE) run --rm --no-deps app bin/verify F

test-e2e: test-db build
	$(RUN) bin/verify E

jobs: prepare
	$(RUN) bin/jobs

stop:
	$(COMPOSE) stop

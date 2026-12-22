# gameap-discord monorepo — one version, two halves (plugin + bot).
VERSION := $(shell cat VERSION)
GO      ?= go
NPM     ?= npm

.PHONY: check check-version check-bot check-plugin docs plugin bot

check: check-version check-bot check-plugin

check-version:
	$(NPM) --prefix bot run check:version

check-bot:
	cd bot && $(NPM) test && $(NPM) run check:docs

check-plugin:
	cd plugin && $(MAKE) test build inspect

docs:
	$(NPM) --prefix bot run check:docs

plugin:
	cd plugin && $(MAKE) build

bot:
	cd bot && $(NPM) ci

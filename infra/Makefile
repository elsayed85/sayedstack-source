SHELL := /bin/bash
INVENTORY := ansible/inventory/hosts.yml
ANSIBLE_CONFIG := ansible/ansible.cfg
ANSIBLE_PLAYBOOK := .venv/bin/ansible-playbook
ANSIBLE := .venv/bin/ansible
export ANSIBLE_CONFIG
# ansible-core 2.15 runs on Python 3.9 to 3.11; on newer Python every
# conditional fails ("module 'ast' has no attribute 'Str'"). CI uses 3.11.
ANSIBLE_PYTHON := 3.11

.PHONY: install-tools venv-check doctor test test-integration app new-app provision-app telegram-secrets grafana-secrets bootstrap harden deploy monitoring backups backup-now restore-test status logs

install-tools:
	rm -rf .venv
	@if command -v uv >/dev/null 2>&1; then \
		uv venv --quiet --seed --python $(ANSIBLE_PYTHON) .venv; \
	elif command -v python$(ANSIBLE_PYTHON) >/dev/null 2>&1; then \
		python$(ANSIBLE_PYTHON) -m venv .venv; \
	else \
		echo 'Install uv or Python $(ANSIBLE_PYTHON) first: ansible-core 2.15 does not run on newer Python.' >&2; \
		exit 1; \
	fi
	.venv/bin/pip install --quiet -r requirements-dev.txt
	.venv/bin/ansible-galaxy collection install -r ansible/requirements.yml

venv-check:
	@.venv/bin/python -c 'import sys; sys.exit(not (3, 9) <= sys.version_info[:2] <= (3, 11))' 2>/dev/null || \
		(echo '.venv is missing or uses a Python ansible-core 2.15 cannot run on: run make install-tools.' >&2; exit 1)

doctor:
	./scripts/doctor.sh

test:
	.venv/bin/python -m unittest discover -s tests -p 'test_*.py'

test-integration:
	SAYEDSTACK_INTEGRATION=1 .venv/bin/python -m unittest discover -s tests/integration -t . -p 'test_*.py' -v

app:
	./stackctl $(ARGS)

new-app:
	@test -n "$(APP)" || (echo 'Usage: make new-app APP=my-agent TARGET=/absolute/path [PORT=8000]' >&2; exit 1)
	@test -n "$(TARGET)" || (echo 'TARGET is required.' >&2; exit 1)
	./scripts/create-app.sh --name "$(APP)" --target "$(TARGET)" $(if $(PORT),--port "$(PORT)",)

provision-app:
	@test -n "$(APP)" || (echo 'Usage: make provision-app APP=my-agent' >&2; exit 1)
	./scripts/provision-app.sh --name "$(APP)"

telegram-secrets:
	./scripts/configure-telegram.sh

grafana-secrets:
	./scripts/import-grafana-secret.sh

bootstrap: venv-check
	$(ANSIBLE_PLAYBOOK) -i $(INVENTORY) ansible/playbooks/bootstrap.yml

harden: venv-check
	$(ANSIBLE_PLAYBOOK) -i $(INVENTORY) ansible/playbooks/harden.yml

deploy: venv-check
	$(ANSIBLE_PLAYBOOK) -i $(INVENTORY) ansible/playbooks/platform.yml

monitoring: venv-check
	$(ANSIBLE_PLAYBOOK) -i $(INVENTORY) ansible/playbooks/monitoring.yml

backups: venv-check
	$(ANSIBLE_PLAYBOOK) -i $(INVENTORY) ansible/playbooks/backups.yml

backup-now: venv-check
	$(ANSIBLE) all -i $(INVENTORY) -b -m ansible.builtin.systemd_service -a 'name=sayedstack-db-backup.service state=started'

restore-test: venv-check
	@test -n "$(DB)" || (echo 'Usage: make restore-test DB=app_auth' >&2; exit 1)
	$(ANSIBLE_PLAYBOOK) -i $(INVENTORY) ansible/playbooks/restore-test.yml \
		--extra-vars "database=$(DB) keep=$(if $(KEEP),true,false) owner=$(OWNER) key=$(KEY)"

status: venv-check
	$(ANSIBLE) all -i $(INVENTORY) -b -m shell -a 'cd /opt/sayedstack/platform && docker compose ps'

logs: venv-check
	$(ANSIBLE) all -i $(INVENTORY) -b -m shell -a 'cd /opt/sayedstack/platform && docker compose logs --tail=100'


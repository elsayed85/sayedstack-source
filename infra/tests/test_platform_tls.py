"""The platform gives Traefik a real wildcard certificate as its default.

Without it, any hostname the wildcard DNS record sends to the server but no
router claims (test.sayedstack.com) gets Traefik's self-signed certificate,
and browsers show a security warning instead of a plain 404.
"""

import unittest
from pathlib import Path

import jinja2
import yaml

ROLE = Path(__file__).resolve().parents[1] / "ansible/roles/platform"
TEMPLATE = ROLE / "templates/traefik/tls.yml.j2"


def render(domain_name):
    environment = jinja2.Environment(undefined=jinja2.StrictUndefined)
    return yaml.safe_load(
        environment.from_string(TEMPLATE.read_text()).render(domain_name=domain_name)
    )


class DefaultCertificateTests(unittest.TestCase):
    def test_default_certificate_is_a_wildcard_for_the_base_domain(self):
        cert = render("example.org")["tls"]["stores"]["default"]["defaultGeneratedCert"]

        self.assertEqual(cert["resolver"], "cloudflare")
        self.assertEqual(cert["domain"]["main"], "example.org")
        self.assertEqual(cert["domain"]["sans"], ["*.example.org"])

    def test_playbook_installs_it_into_the_file_provider_directory(self):
        tasks = yaml.safe_load((ROLE / "tasks/main.yml").read_text())
        installs = [
            task["ansible.builtin.template"]
            for task in tasks
            if task.get("ansible.builtin.template", {}).get("src")
            == "traefik/tls.yml.j2"
        ]

        self.assertEqual(len(installs), 1)
        self.assertEqual(
            installs[0]["dest"], "{{ platform_root }}/traefik/dynamic/tls.yml"
        )

    def test_resolver_name_matches_the_static_configuration(self):
        compose = (ROLE / "templates/compose.yml.j2").read_text()

        self.assertIn("--certificatesresolvers.cloudflare.acme.dnschallenge", compose)


if __name__ == "__main__":
    unittest.main()

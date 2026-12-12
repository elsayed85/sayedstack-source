import pytest

from ask.threads.domain.errors import InvalidThreadError
from tests.unit.threads.factories import work


@pytest.mark.parametrize("contact", ["me@example.com", "https://linkedin.com/in/x", "http://example.com/me"])
def test_contact_email_or_url(contact: str) -> None:
    assert work(contact=contact).contact == contact


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("contact", "call me"),
        ("link", "javascript:alert(1)"),
        ("link", "acme.example/jobs"),
        ("purpose", "dating"),
        ("name", "n" * 81),
        ("company", "c" * 81),
        ("link", "https://x.example/" + "a" * 300),
    ],
)
def test_work_validation(field: str, value: str) -> None:
    with pytest.raises(InvalidThreadError) as exc:
        work(**{field: value})
    assert exc.value.field == f"work.{field}"


def test_blank_optional_fields_become_none() -> None:
    w = work(name="  ", company="", link=None, contact=" ")
    assert (w.name, w.company, w.link, w.contact) == (None, None, None, None)
    assert w.purpose == "hiring"

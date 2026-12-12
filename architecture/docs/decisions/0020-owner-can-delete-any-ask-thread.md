# ADR 0020: Owner deletion is separate from spam

Status: accepted (2026-12-06) · Extends ADR 0019

Sayed can permanently delete any Ask thread in any status, including approved and answered questions.
`DELETE /ask/v1/admin/threads/{thread_id}` requires `ask:admin` and removes the thread, messages, return
key and likes using the existing deletion cascade. It does not block the sender. Spam keeps its separate
delete-and-block behavior. The dashboard offers Delete with confirmation and removes the thread from
the inbox after confirmation; failures restore it. Decline remains limited to pending and open questions.

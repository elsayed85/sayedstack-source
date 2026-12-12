# ADR 0019: Ask is the one door to Sayed: threads, private conversations, work, and questions on posts

Status: accepted (2026-12-06) · Changes ADR 0010, the Ask service (Project 3), the site (Project 5) and the
Ask site (Project 6); refines Content (Project 2)

## Context
ADR 0010 made Ask its own product: anyone asks a question, public or private, and Sayed answers. Before the
Ask service was built, Sayed widened what Ask is for. It becomes **the one way anyone reaches him**:

- **readers** asking about a specific blog post. These questions replace comments on sayedstack.com: the post
  page shows its answered public questions and an "Ask about this post" box, and the Ask site shows which post
  a question is about;
- **his audience** asking about anything: engineering, career, life;
- **recruiters and freelance clients** who want to work with him. This is his professional channel.

The reference product (`ask.hossameldin.dev`) has a public wall and a separate anonymous private chat. We take
the features that serve these three groups and leave the rest; we do not copy its look or content.

Two facts constrain the design: Content has no public way to look a post up by id, and post slugs can change
(`PUT /admin/posts/{id}` replaces the slug). And v1 sends no email (ADR 0005), so nothing tells a visitor, or
Sayed, that the other side has written.

## Decision

**Everything is a thread.** Ask stores `threads` and their `messages`. A message is from the asker or from the
owner (Sayed).

- A thread has a **kind**: `question` (public Q&A) or `conversation` (private back-and-forth).
- A **question** is exactly one asker message and at most one owner answer, which Sayed can edit. Answered
  public questions can be liked by members, shared, and followed up; a follow-up is a new question linked to
  the one it follows, so every answer page stays one question and one answer.
- A **conversation** is private and takes any number of messages from both sides. It replaces the "private
  question" of ADR 0010 and the reference's chat. It is asynchronous, not real-time: the thread page checks
  for new messages while it is open, and the answered dot covers the rest. No WebSockets.
- A **work** conversation is a conversation with a `work` block (Ask topics stay a separate, curated list
  for questions): purpose (`hiring` or `freelance`), optional name, company, a link (role or project) and an optional way to reach the asker
  (an email address or a URL). The thread is the channel; the contact field is for people who prefer to move
  off-platform, and Sayed then replies from his own mail. It is deleted with the thread.
- Visibility follows the kind and never changes silently: questions are public, conversations private.
  Turning a private exchange public (with the asker's consent) is a later feature.

**Lifecycles.**

```text
question:      pending ──accept──► open ──answer──► answered
                  ├──answer──► answered        ├──decline──► declined
                  └──decline──► declined
conversation:  awaiting_owner ◄──asker writes── awaiting_asker
                  └──owner replies──►┘         either ──close (owner)──► closed (asker may reopen by writing)
any thread:    delete (asker, any status; "withdraw" is this delete, not a state) ·
               spam (owner: delete + block the IP hash it was created from for 7 days)
```

**Questions about a post.**

- A thread may reference one post: `post_id` (Content's post UUID, stable across slug and title changes) plus
  a snapshot `{lang, slug, title}` taken when the reference is set. Questions and conversations can both
  reference a post; only answered public questions are shown under it.
- **Ask checks the post exists** when a thread is created with a `post_id`, through Content's new public
  `GET /content/v1/posts/by-id/{id}` (published posts only, summary without body), called over the internal
  Docker network with a short timeout. Unknown or unpublished: `422 post-not-found`. Content unreachable:
  `503`; a reader cannot be on a post page while Content is down, because the post page needs Content too.
  `by-id` answers the post's summary (the public post fields without the body) plus `translations` as
  `[{id, lang, slug}]`, so the site can redirect to the reader's language.
- **Snapshots are refreshed best effort.** When Sayed answers, Ask tries to refresh the snapshot; if the post
  is gone or Content is down, the answer goes through and keeps the old snapshot. Only an explicit "move to
  post" checks strictly (`422`/`503`), because there Sayed is choosing a post. Detaching never calls Content.
- **A post's questions show on all its translations.** The answer is about the content, not the language.
  English fallback pages (ADR 0015) already share the English post's id. For real translations, Content adds
  `id` to each item of `translations` on the post detail (additive), and the site asks Ask for every id in
  the group.
- **Posts that are later unpublished or deleted**: Ask is not told (no events in v1). Threads keep their
  answers. Every link to a post from Ask goes through a stable site route, `sayedstack.com/blog/p/{id}`, which
  answers `302` to the post's current URL (localized) or a "no longer published" page linking to the blog.
  In the dashboard Sayed can move a thread to another post or detach it (make it general).
- **The post page reads its questions on request.** The site's server calls Ask over the internal Docker
  network (`ASK_API_URL`) right after Content's post detail (which gives the post's id and its translations'
  ids), timeout 500 ms, no cache (ADR 0013). Up to 20 answered
  public questions, most liked first, are rendered into the HTML (search engines see the answers); the first
  5 are open and the rest sit behind a disclosure. If Ask fails, the section is left out; the post page never
  answers `503` because of Ask.
- **"Ask about this post" is an inline box on the post page**, not a link out. A reader halfway through an
  article should not have to leave it to ask, which is what made comments work. The box is a small island
  posting anonymously to the Ask API (public or private, honeypot, length counter). After sending it shows
  the return link, which opens the thread on the Ask site. Sign-in, likes and My questions stay on the Ask
  site; the site stays sign-in free. All abuse rules live in the Ask service, so two forms do not mean two
  rule sets. Ask allows `https://sayedstack.com` in CORS.

**Coming back without an account.**

- Creating a thread anonymously returns a **return key** once: `ask_rk_` + 32 random bytes (base64url),
  stored as SHA-256. It lives as long as the thread. The return link carries it in the URL **fragment**
  (`ask.sayedstack.com/t#<key>`), so it never reaches a server log; the Ask site sends it in an `X-Ask-Key`
  header. One key opens one thread.
- A member who signs in may **claim** threads they hold keys for into their account (could cut).
- An anonymous asker may give a **nickname** on a conversation so Sayed can address them. Public questions
  show "Anonymous" or, for members who opt in, their GitHub name and avatar; never a free-text name, so
  nobody can pose as someone else on the wall.

**Abuse and limits** (numbers are starting values, set in config):

- Honeypot field; lengths: title 120, question 2,000, conversation message 4,000, answer 20,000 characters.
- Per IP (keyed HMAC of the address with `IP_HASH_KEY`): 5 new threads an hour, 20 a day; 60 messages a day.
- Pending questions: at most 3 per member (`sub`), and at most 5 per IP hash for anonymous askers (a return
  key opens one thread, so it cannot be the counter; 5 leaves room for a shared office or NAT address).
- A conversation accepts at most 5 asker messages in a row without an owner reply.
- "Spam" deletes the thread and blocks its IP hash for 7 days.

**Telling Sayed.** Ask sends a Telegram message (the platform's existing bot) when a work conversation is
opened and, batched, when other threads or messages arrive: the thread kind (work, conversation, question)
and an inbox link only, never the message text, topic, post or contact details. Best effort, after commit, at most one per thread per 10 minutes; the
dashboard's counts are the reliable signal (could cut).

**Retention.** IP hashes: 7 days (then nulled on threads and purged). Anonymous conversations with no activity
for 12 months: deleted. Everything else: until the asker or Sayed deletes it, or the member deletes their
account (ADR 0010). The privacy notice says so, including the work contact field.

**Dashboard inbox** (Ask module, ADR 0016): tabs **Work**, **Conversations**, **Questions** with counts of
what waits for Sayed; questions filtered by status, all filtered by "about a post / general" and by one post;
sort by age or likes; search. A split view (list and thread) driven by the keyboard, optimistic actions and
prefetch, so it feels like the content editor and not like an admin table. A thread about a post shows a
context card (snapshot title, links to the live post and to its editor in the content module) and the note
that a public answer also appears under that post. Actions: accept, decline, answer or reply (Markdown, with
preview), edit an answer, close, spam, assign topic, move to another post or detach.

## Alternatives
- **Two models in one service** (`questions` and `conversations`): each simpler alone, but the inbox merges two
  lists with different statuses, and return keys, limits, deletion and export are built twice.
- **Conversations as their own service**: a clean product split, but a fourth service, more Auth hooks and a
  second dashboard module for something that shares nearly everything with Ask. It goes wide (design §2).
- **Reference posts by slug**: readable, but slugs change; a question would lose its post on the first rename.
- **Trust the client's post id without checking**: no call to Content, but anyone could attach threads to
  made-up ids and the snapshot title would come from the client.
- **Link out to the Ask site to ask about a post**: one form instead of two, but the reader leaves the article.
- **Real-time chat**: expectations of instant replies Sayed will not meet, and a WebSocket layer for little gain.
- **Collect no contact details for work**: less personal data, but a recruiter who loses the return link
  never sees the reply.

## Consequences
- Ask's model is `threads` + `messages` (+ `likes`, `topics`, `return_keys` inside threads, `ip_events`,
  `blocked_ips`). Routes are `/ask/v1/threads...` (design §8.3).
- Content gets one public route and an additive field (`translations[].id`), built in Project 3 as a small
  pull request to `content`, like the Auth changes.
- The site (Project 5, already live) gets a follow-up: post questions section, inline ask box, `/blog/p/{id}`,
  `ASK_API_URL`, CSP `connect-src` for the Ask API.
- The Ask site (Project 6) gets conversation and work pages and post chips.
- Ask needs `CONTENT_API_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `IP_HASH_KEY`.
- The portfolio stays free of selling: the work channel is a quiet entry (the Recruiter view, the Ask site,
  the footer), not a call to action on the home page.
- Project 3's time box grows from 1.5 to 2 weeks: the scope grew by decision, not by overrun.

## Revisit when
- Email arrives: notify askers of replies instead of relying on the return link (ADR 0005).
- Spam gets past the honeypot and limits: add a challenge (for example Cloudflare Turnstile) to anonymous asks.
- Sayed wants to publish a good private exchange: add consent-based publishing.

# What I learned building Content

Notes from building the Content API (v1), to turn into a post. Each point happened in this build; none is
general advice.

## Change the design before the code, not after

Halfway through planning, Ask moved out into its own service and site, posts gained kinds, topics, series and
an SEO section, and every API moved under one host with a prefix per service. Three short decision records
(0010–0012) and a rewritten brief came first. Not one line of code had to be undone, because none had been
written against the old design.

## A ranking bug hidden by SQL that looked right

Related posts are scored as 2 × shared topics + shared tags. The first version counted shared tags with an
`INTERSECT` of two `unnest` selects inside a scalar subquery. SQLAlchemy does not correlate the members of a
compound select, so the inner select read every post's tags, and every candidate got a phantom point.

The query ran, returned plausible results and passed a quick look. The test caught it because it included a
post that should not be related at all, and that post showed up second. A correlated `count(*)` over
`unnest(posts.tags)` fixed it. A ranking test needs at least one item that must *not* appear.

## "No imports" was not enough to keep code out of the build

The design said a post may not run code in the site build, and the first guard rails banned `import`,
`export` and `<script>`. But MDX evaluates every `{...}` as JavaScript. `{process.env.SECRET}` would have run
inside the site's GitHub Actions build.

Banning braces would have broken the site's own components, which take data props such as
`items={[{ title: 'x' }]}`. So a small parser now allows only literals: strings, numbers, booleans, null,
arrays and objects.

Running it over the site's real posts found one more legitimate case: LaTeX written as
``latex={String.raw`\frac{a}{b}`}``. That exact tagged template is allowed now. Checking a rule against
real content found what the hand-written tests had not.

## A checker that approximates a parser needs the parser as its judge

A fresh reviewer broke the MDX checker in minutes. A run of three backticks "closed" inline code opened by
one, a fence indented four spaces hid the expression after it, and `&#106;avascript:` was a link. Each case
compiled to running code in the site's own MDX compiler.

Fixing each case was not enough. A line-based fence detector still disagreed with Markdown about list items:
an item's closing fence looked like a new opening fence. What worked was a differential fuzz: generate
hundreds of bodies, keep those the checker accepts, compile them with the real compiler, and look for code
outside strings. It found two more bypasses that no hand-written test had.

The rule that came out of it: where the checker cannot tell what MDX will do, it checks more, never less. A
false refusal costs an escaped character; a false pass costs a compromised build. The real parser in the
site build is still the final check.

## FastAPI reads a form before it checks who is asking

A route with an `UploadFile` parameter has its multipart body parsed and spooled before any dependency runs,
including the one that checks the token. So anyone could make the server write 6 MiB to its in-memory `/tmp`.
The upload route now takes the raw request and reads the body itself, after the token check, counting bytes
as they arrive.

## Limits have to agree with each other

The first decompression-bomb limit was 40 million pixels, which sounds generous until you multiply: decoding
that many RGBA pixels needs about 160 MB, inside a container capped at 256 MB. The limit is now 16 million
pixels (4000 × 4000). An upload limit, a pixel limit and a memory limit are one decision, not three.

## A change and its side effect belong in one transaction

Every post change that the site would show records a rebuild request in the same database transaction. A
worker then turns a burst of requests into one GitHub dispatch: 60 s without edits, 10 minutes at most.

This removed a whole class of bugs. There is no "saved but never rebuilt" and no "rebuilt for a change that
rolled back". Tests drive it with a fake clock: requests at 0 s and 10 s, nothing sent at 65 s, exactly one
dispatch at 70 s.

## The best code to keep is code the design no longer needs

All of that rebuild machinery was built, reviewed and tested, then removed before its first deploy. Setting up
the GitHub token for it, Sayed asked why the site should rebuild at all when the content is already in a
database behind an API: a change should show on the next page load, and rebuilding the whole site for every
edit stops making sense once more people write on the platform.

The site now renders from the API on each request (ADR 0013). In Content that meant deleting one module, one
port, five settings and a table, with a migration to drop it. No other module changed, because `posts` only
knew the rebuild trigger as a one-method port. The tests that had asserted "a rebuild was requested" now
assert what the reader sees: the public API shows the change, or no longer shows the post, straight away.

The question that would have caught it earlier: what does the person using it wait for, and why? "A few
minutes is fine for a blog" was the designer's answer, not the writer's.

## Verify the artifact, not the wrapper

The first image build "succeeded": the background command's exit code was that of a `tail` after the build,
and the build itself had failed. The local Docker client used the legacy builder, which does not understand
`RUN --mount`. Running the image is what showed it was missing. The Dockerfile now builds with either
builder, and the check is a container that must answer `/health` as UID 10001 on a read-only filesystem.

## Test-first slipped once, and it showed

The topics and series code was written before its API tests. Those tests then passed on the first run, which
proves less than a test that has failed first. From the admin posts API onwards every test was written and
seen failing first, and that is how the related-posts bug above was caught.

## Small typing lessons

- `TypeVar` constraints (`T: (Topic, Series)`) made mypy treat each use as either type and reject the
  generic code. A bound (`T: Term`) with `Self`-returning methods on the base class says what was meant.
- FastAPI's included routers no longer expose `.path`; the route security test lists routes from
  `app.openapi()` instead, which is also the contract clients see.

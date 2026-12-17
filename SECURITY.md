# Security

Model Lab executes untrusted generated code and can use paid provider credentials.
The supported deployment is a trusted, single-host installation. The release
checks and remaining gates are recorded in [the release plan](docs/RELEASE_PLAN.md).

## Reporting a vulnerability

Send suspected vulnerabilities privately to **info@webstudiolabs.com**. Do not
include credentials or private benchmark outputs. GitHub's
[Security → Report a vulnerability](https://github.com/hugosmoreira/model-lab/security/advisories/new)
is also available; private vulnerability reporting is enabled and its setting
was verified for the public source release.
Please avoid public exploit reports until the maintainer has assessed them.

## Supported versions

Use source candidate `0.2.0-rc.2` or newer for the loopback listener, framing,
vote-read and diagnostic-redaction repairs. The immutable `0.2.0-rc.1` archive
does not contain these changes. See the [audit verification](docs/SECURITY_AUDIT_VERIFICATION-2026-09-22.md)
for remaining findings and evidence gaps. Container publication remains blocked.

The December 2026 dependency and browser updates are **unreleased**. The
published rc.2 archive predates them. For the updated checkout, install with
`pnpm install --frozen-lockfile`, then run `pnpm browser:install` before
processing generated artifacts. Review the [image checks and their limits](docs/CONTAINER_ADVISORY_REVIEW.md)
before deployment. Every HIGH or CRITICAL image finding blocks the image gate,
including advisories without a published fix.

## Generated artifacts

- The web application displays captured PNG evidence. It does not execute
  generated HTML in the user's browser. Missing captures are explicitly unavailable.
- The runner fulfills artifact HTML locally with a response-header CSP and an
  opaque sandbox origin. Inline scripts and styles and data images are allowed;
  connections, forms, embedded frames, workers and objects are denied.
- Context-wide HTTP and WebSocket controls apply before a page is created.
  Service workers, popups and downloads are restricted. Chromium disables direct
  WebRTC UDP and routes TCP through a private deny-only proxy, including loopback;
  QUIC and external DNS resolution are disabled. Controlled HTTP, WebSocket, UDP
  STUN and TCP TURN traps test these paths. Re-run these regressions after browser
  or platform changes. These controls depend on Chromium behavior and are not a
  certified OS sandbox or protection against browser vulnerabilities.
- Artifact execution uses a SHA-pinned Chrome Headless Shell installed by
  `pnpm browser:install`, and checks its minimum patched version before opening
  artifact pages. An executable override remains version-gated. No artifact-time
  download or fallback to Playwright's older bundled browser occurs.
- Each artifact has private frame-analysis state, a 30-second watchdog and a
  2 MiB source limit. Cancellation closes its contexts. Diagnostic retention is
  limited to 100 entries of 400 UTF-8 bytes each, with aggregate counters;
  excessive events terminate the check. These are retention limits, not a cap
  on transient browser IPC memory or renderer memory use.
- Downloads are attachments; output and commentary are rendered as text.
  New evidence uses full identity hashes and write-once files. Screenshot reads
  require a recorded reference inside the expected evidence directory.

Run the container with resource limits appropriate to the workload and keep
Node, Chromium and dependencies patched. Generated programs can consume CPU and
memory until termination; the tool is not a public arbitrary-code execution service.

## Subjective judge evidence

Generated source and text visible in captures are untrusted inputs to the LLM
judge. Current source serializes the brief and artifact source as quoted JSON
data and tells the judge to disregard embedded instructions. This preserves
structural framing; it does not establish that a live model ignores adversarial
instructions. Judge scores remain subjective and separate from measured browser
or objective scores. Order swapping detects position reversals, not injection.

New verdicts must be a single complete JSON object with exactly the requested
fields, no duplicate keys, finite scores in 0–10 and nonempty explanations of
at most 4,000 characters. Invalid replies get one schema retry, then are skipped;
they are never extracted from surrounding text or clamped into an accepted score.
Failed renders retain the existing maximum grade of five. Source-only fallback
uses corresponding prompt wording and recorded labels. A pair with different
render evidence modes across its two orders is skipped.

These controls are newer than the immutable rc.2 archive. Historical evidence
is not rewritten. Synthetic fixtures verify parsing, retry/budget behavior,
evidence labels and persistence/export separation; no live adversarial judge
evaluation has established semantic instruction integrity.

## Requests and credentials

The application ships **no authentication or general request rate limiting**. Put authentication
in front of the entire application, including APIs and event streams, before
allowing remote access to a private instance. Read APIs expose stored results.

All three mutation APIs require JSON and the configured exact application origin.
Without `MODEL_LAB_APP_ORIGIN`, only matching loopback requests are accepted.
Forwarded headers do not establish trust. Non-browser HTTP clients must send the
same Origin header; the CLI calls the service directly. This prevents browser
cross-origin writes; a direct HTTP client can forge Origin, so it is not authentication.
Read-only mode rejects all three mutations before processing their bodies.

Current source reads mutation JSON through a common 64 KiB byte limit and a
ten-second total read deadline. It counts streamed bytes even without a truthful
Content-Length, cancels rejected bodies without waiting for cancellation, and
rejects unsupported compression. Oversize, timeout and encoding errors return
413, 408 and 415 respectively; malformed JSON/lengths return 400. These controls
bound application body consumption, not connection count or upstream buffering.

New annotations through any store API require a 1–4,000 UTF-16-unit note and
at most 32 KiB of combined UTF-8 text (run/endpoint IDs, note, author, timestamp).
Unknown properties are stripped before persistence. Each run admits at most
1,000 annotations; a full run returns 409 without deleting or replacing notes.
SQLite triggers and the PostgreSQL migration provide an atomic count guard and
a byte-limit backstop for inserts. Apply
[`0003_annotation_limits.sql`](supabase/migrations/0003_annotation_limits.sql)
before starting upgraded Supabase writers. Its counter includes legacy rows and
is rolled back with failed inserts. Historical oversized/over-limit data remains
readable; the new-write policy does not rewrite it. A database administrator can
alter guards; these are application resource limits, not protection from a
privileged database administrator or an overall disk quota. The immutable rc.2
archive does not contain these changes.

The operator UI rejects framing through CSP `frame-ancestors 'none'` and
`X-Frame-Options: DENY`. It is intended to be opened as a top-level page.
Demo votes are created by explicit seeding, never by comparison-queue reads.

Provider keys and Supabase service credentials remain server-side. Docker build
exclusions cover nested dotenv files, databases and generated state, and release
checks inspect every image layer using synthetic sentinels. Error redaction is
best effort. Raw outputs, prompts, screenshots and annotations can contain private
information even when no API key is present: review deliberately selected data
before publishing it. Do not expose an operator's whole data volume as a demo.

## Provider limits and spending

Provider receipt has idle and total deadlines, frame and aggregate byte limits,
bounded error bodies, and cancellation. Generation and judge consumers enforce
their own output limits. Every paid request, including retries and judge fallbacks,
requires a shared conservative budget reservation before dispatch. Failed or
incompletely accounted requests retain uncertainty rather than becoming free.

The budget is an **admission estimate**, not a guaranteed invoice ceiling.
Tokenization, upstream usage reports, prices and unreported reasoning can differ
from estimates. Configure provider-side limits as appropriate. Unknown cloud
pricing is rejected for paid admission. Local and deterministic mock endpoints
have zero configured provider cost.

Current source additionally limits runs to 1–8 distinct endpoints, integer
1–10 samples per model, at most 80 generated samples (including verified tasks),
1–4 endpoint workers and 0–3 transport retries. Supplied names contain 1–200
characters. The service and raw runner enforce these bounds before creating runs;
the CLI rejects partially parsed numbers. Positive finite operator budget
overrides remain supported; the HTTP API retains its existing $1,000 maximum.

At most two runs can execute in one resolved artifact data directory. A dedicated
`.workload.sqlite` permit database shares this limit between web, CLI and direct
runner processes, even with memory metadata. Transactional dead-owner recovery
waits 30 seconds and never evicts a live or uncertain same-host PID. Cancellation
releases capacity only when execution settles. Saturated HTTP starts return 429.
Use one host and one shared artifact directory; separate directories, historical
versions and unrelated applications do not participate in this limit. Do not
delete the permit database while writers are running. These are local workload
bounds, not daily provider-account quotas or a substitute for access control.

Web provider-health calls share an in-flight batch and cache ordinary reads for
60 seconds. Forced refreshes and unexpected failures obey a 10-second minimum
interval per server process; the UI displays the remaining wait. Forced mock
and real health caches are separate. The explicit CLI `models --check` remains
one operator-requested batch. These hardening changes are newer than the
immutable rc.2 source archive.

`MODEL_LAB_MOCK_PROVIDERS=1` prevents provider generation, judging and health
probes from making provider requests. The application still serves its own UI and
uses local browser checks. A public demo should be keyless, forced mock and
read-only.

## Persistence and release scope

Memory and single-host SQLite have automated conformance coverage. Supabase is
experimental; its metadata migrations require isolated live integration testing
before production claims. Artifacts remain on local disk with every backend.
Back up both SQLite and evidence while writes are stopped. Interrupted-run
recovery identifies stale owners and records a partial run; it does not restart
paid requests automatically. See [deployment](docs/DEPLOY.md) for the limits.

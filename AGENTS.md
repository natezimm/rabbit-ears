# AGENTS.md

Guidance for coding agents working in this repository. `CLAUDE.md` imports this
file, so edit this one.

Rabbit Ears plays folders of old shows and movies as TV channels on a curved CRT
picture. One ASP.NET Core process (.NET 11, C# 15) owns the TV; an Angular 22 app draws
the TV page and a phone remote. It runs on a Linux mini PC in kiosk mode.

## Start here

**Write a contract before you change anything.** Put it in your first reply, and in `PROGRESS.md` for work that will span sessions:

- **Goal:** the outcome, in one sentence.
- **Inputs:** the files, issue or data you start from.
- **Output:** what will change: files, behavior, a pull request.
- **Constraints:** the rules below and anything the request rules out.
- **done_when:** the command whose result proves the work, such as a named test that fails now and will pass.

**Prove it; don't predict it.**

1. Write a test that fails on the current code, run it, and show the failure. For docs-only work, done_when is the check that covers the files (`python3 scripts/check_agent_rules.py`).
2. Make the change.
3. Run the full suite: `dotnet test`, then `(cd web && npm run lint && npm run test:browser)` when the change reaches the web app.
4. When the change affects what the app does, run the `verify` skill (`.claude/skills/verify/SKILL.md`), which drives the running TV and remote.
5. Run `/code-review` on the diff and fix or answer its findings before marking a pull request ready.
6. Report every check you ran and its result. For anything still failing, give the expected result, the actual result and the output, and name any check you did not run.

Stop after three attempts at the same failure, or as soon as an attempt gives the same result as the one before, and report what you tried instead of trying again. Never edit, skip or loosen the test that grades a fix to make it pass; if that test is wrong, stop and say why. "Should pass now" is not done: done_when passing in this session is.

**Where things live**

- Commands: [Commands](#commands) below.
- Design: [docs/architecture.md](docs/architecture.md) (diagrams), [docs/adr/](docs/adr/) (why), and [Architecture](#architecture) below.
- Principles: [docs/product.md](docs/product.md) (who it is for, what it will not do), [docs/design.md](docs/design.md) (look and interaction) and [docs/security.md](docs/security.md) (threat model, including what is not a concern). Read the one your change touches.
- Code: `src/RabbitEars.Core` (the TV as a state machine), `src/RabbitEars.Api` (server, SignalR hub, mpv), `web/src/app/` (TV page and remote).
- Tests: `tests/RabbitEars.Tests` (xUnit), `web/e2e/` (Playwright, see [docs/browser-tests.md](docs/browser-tests.md)), `tests/test_*.py` (media scripts).
- Setting up a box: [docs/box-setup.md](docs/box-setup.md).

**Rules a check enforces.** When a rule keeps being broken, add a check (a test, a lint rule, a hook, a CI step) rather than another line of prose.

- Branch names never start with `claude`, nothing is pushed straight to `main`, and nothing is force-pushed (`--force-with-lease` on your own unmerged branch is fine). `.claude/hooks/branch_guard.py` stops those commands in Claude Code, and `agent-rules.yml` fails a pull request from such a branch.
- Docs never name a server: no IP addresses (examples use 192.0.2.0/24, 198.51.100.0/24 or 203.0.113.0/24), home folder paths, SSH user names or private instance names. `scripts/check_agent_rules.py`, run by `agent-rules.yml`, checks every tracked Markdown file, and every tracked file for the terms in the `AGENT_RULES_FORBIDDEN` repository variable. Run it before pushing.
- `.claude/settings.json` keeps Claude Code from reading `.env` files.
- Commits and pull requests carry no AI attribution: no `Co-Authored-By` or session-link lines and no "Generated with" footers. `.claude/settings.json` (`attribution`) and `.codex/config.toml` (`commit_attribution`) turn them off; Gemini CLI has no such setting, so `.gemini/settings.json` points it at this file and this rule.
- Core takes no disk, network, thread, ASP.NET Core or `Microsoft.Extensions` dependency and never reads the real clock or makes an unseeded `Random`: `tests/RabbitEars.Tests/ArchitectureTests.cs`.
- `web/src/app/core/models.ts` matches the server's records: `tests/RabbitEars.Tests/ModelSyncTests.cs`.

**`PROGRESS.md`** (git-ignored) carries long work between sessions: the contract, what is done, decisions, dead ends and the next step. Read it first if it exists, and delete it once the work merges.

## Commands

Use Node 26 LTS: `.nvmrc` drives local selection and CI, `web/package.json`
declares `26.x`, and the Dockerfile uses Node 26. Keep them aligned.

```bash
bash scripts/dev.sh              # build the web app, then run the box at http://localhost:5080
bash scripts/dev.sh --no-build   # run with the web app as last built
dotnet test                      # all backend tests (xUnit)
dotnet test --filter "FullyQualifiedName~TelevisionTests.Typed_digits_tune_after_a_pause"   # one test
dotnet test --filter "FullyQualifiedName~ShuffleDeckTests"                                  # one class
(cd tests/RabbitEars.Tests && dotnet tool install dotnet-stryker --version 5.1.0 --tool-path ../../.tools && ../../.tools/dotnet-stryker)   # mutation testing of Core
(cd web && npx ng build)         # web app only; output goes to src/RabbitEars.Api/wwwroot
(cd web && npm run test:browser) # real app + API in Chromium, desktop and phone sizes
(cd web && npm run lint)         # ESLint (TypeScript + templates) and stylelint
(cd web && npm run format)       # Prettier, then stylelint --fix; CI runs format:check
```

- Open `/tv` for the television (`f` for full screen) and `/remote` for the phone
  remote. The first run generates short test shows in `dev-media/`.
- For frontend work with live reload: run the API (`cd src/RabbitEars.Api && dotnet run`),
  then `cd web && npm start` and use port 4200. It proxies `/api`, `/media` and
  `/hub` to 5080.
- The API serves the Angular build from `wwwroot`, which is git-ignored. `dotnet run`
  alone serves a stale or missing page until the web app has been built.
- CI's backend job fails when line coverage of `RabbitEars.Core` or `RabbitEars.Api` falls under its floor
  (`scripts/coverage-floor.py`, table in the job summary). `mutation.yml` runs Stryker.NET over Core on
  pull requests that change Core or its tests, every Sunday and on demand; it reports and never fails a build.
  `desktop.yml` builds and smoke tests the Mac and Windows packages after each merge (Windows only), weekly,
  and on pull requests that touch the launcher, packaging or mpv driver; it is kept off other pull requests because
  hosted macOS runners are sometimes unavailable. The Mac job tests the Intel package on an Intel runner,
  because GitHub often has no free Apple silicon one; a run by hand tests Apple silicon. It keeps the packages only when run by hand, for a day,
  because they are about 250 MB a run and count against the account's Actions storage.
- The web app is linted (angular-eslint, stylelint) and formatted (Prettier); CI fails on either.
  Design tokens (colours, type steps, radii, focus ring) live on `:root` in
  `web/src/styles.css`; use them rather than new literal values. Playwright tests in `web/e2e/` run the built Angular app
  against isolated ASP.NET Core processes with temporary media/state directories.
  Install Chromium once with `(cd web && npx playwright install chromium)`.
  See `docs/browser-tests.md` for commands and report artifacts.
  `accessibility.spec.ts` runs axe-core (WCAG 2.2 AA and best practices) on every page. .NET warnings
  are errors (`Directory.Build.props`).
- `/admin` manages home channel metadata in `StateDir/channels.json` through
  `ChannelCatalog`. `TvService` serializes metadata saves and rescans. Folder
  keys identify runtime/saved channels independently of display names; keep this
  distinction intact when editing `Television`. Admin APIs are disabled in demo
  mode and writes require the admin header and a same-origin request.
- `scripts/prepare-demo-media.py` prepares local, cleared sources from a manifest;
  `demo/compose.media.yaml` mounts the resulting library read-only. Prepared
  `.demo-media.json` supplies durations and public credits. Run
  `python3 -m unittest discover -s tests -p 'test_*.py'` with ffmpeg installed.
- `docker build -t rabbit-ears . && docker run --rm -p 8080:8080 rabbit-ears` runs
  the public demo site (see "Demo mode" below). `demo/` has the compose file and
  nginx config for hosting it. A push to `main` that passes CI publishes that image to GHCR and
  deploys it with `demo/deploy.sh`; never build on the VM, which other sites share.
- `.github/workflows/security.yml` runs CodeQL (C#, TypeScript, Python, the
  workflows), a Grype scan of the demo image, GitHub's dependency review on pull requests and an audit of NuGet
  and shipped npm packages for high or critical advisories, on pull requests,
  `main` and every Monday.
  Actions are pinned to commit SHAs with their version in a comment
  (`@<sha> # v7`); Dependabot updates both. The demo image is Ubuntu's chiseled
  .NET runtime and runs read-only with no capabilities (`demo/compose.yaml`).
- `scripts/` runs on the laptop (`publish.sh`, `deploy.sh YOU@host`,
  `convert-media.sh`). `deploy/` runs on the box. `docs/box-setup.md` is the
  step-by-step for bringing a box up.

## Architecture

Diagrams of all this are in `docs/architecture.md` and the reasons in
`docs/adr/`; update them when a change alters the shape they describe.
Finished plans live in `docs/archive/`.

**The server is the only source of truth.** The TV page and the phone remote send
button presses and render whatever state comes back. Neither holds its own idea
of the channel or volume, which is why they cannot disagree.

- `RabbitEars.Core/Television.cs` is the TV as a pure state machine: no disk, no
  web, no threads. Time and randomness are injected, so tests single-step it.
  New TV behaviour belongs here, with a test in `TelevisionTests.cs`.
  `ArchitectureTests` fails if Core takes a dependency on disk, network, threads, ASP.NET Core or
  `Microsoft.Extensions`, or reads the real clock or makes an unseeded `Random`.
- `RabbitEars.Api/TvService.cs` is the one television. `Press` takes a lock,
  applies a command, and if `Revision` changed, broadcasts a full `TvSnapshot`
  to every client over SignalR. A background loop ticks the state machine, saves
  `state.json` when dirty, and rescans the media folder.
- `TvHub.cs` is the wire: remote buttons in, plus three reports from the TV page
  (`EpisodeEnded`, `EpisodeFailed`, `ReportPosition`).

Three conventions carry most of the design:

- **Play tokens.** Every "play this" instruction has a unique token that the TV
  page echoes in its reports. A report with a stale token is ignored, so a late
  "episode ended" cannot skip an episode on a channel the viewer has since
  switched to. Position reports for a channel just left still land, which is how
  resume works.
- **Sequence counters.** `bannerSeq`, `volumeSeq` and `message.seq` in the
  snapshot tick when that piece of on-screen display should flash. Clients
  compare numbers; there are no separate "show the banner" events.
- **Snapshot ordering.** Snapshots carry `boot` and `revision`. Clients drop an
  older revision from the same boot (`web/src/app/core/tv-link.ts`).

The TV page (`web/src/app/tv/`) has three parts:

- `tube.ts` runs two `<video>` elements. One is on screen while the other loads
  the next episode muted and seeks to its start point; the cut happens only when
  it can play, so a channel change never shows a dead frame.
- `crt-renderer.ts` and `crt-shader.ts` copy each video frame into a WebGL
  texture and draw it through the shader (curvature, corner mask, vignette,
  scanlines). Snow, glitch and colour bars are generated in the shader.
- `tv-screen.*` follows snapshots and draws the green on-screen display as plain
  HTML over the canvas, sized against a 4:3 frame.

With `Picture.Crt.Enabled` false, or no WebGL, the shader is skipped and the
plain video is shown.

**On the box, mpv is the screen** (`Box:Player:Kind`, `mpv` by default and
`browser` in Development). The kiosk launcher asks `/api/player` and starts mpv
with `src/RabbitEars.Api/mpv/` as its config folder; mpv plays the original
files, so the scanner accepts MKV, AVI and the like. The server drives it over
mpv's JSON control socket:

- `MpvScreen.cs` does what the TV page does, by sending mpv commands: follows
  snapshots (`loadfile` with a `start`, volume, `stop` for standby, lavfi
  `smptebars` for no channels, a lavfi snow clip before a tune), and turns
  mpv's `end-file` events into `EpisodeEnded`/`EpisodeFailed`. mpv's playlist
  entry ids play the part of play tokens. Remote keys arrive as
  `script-message ears ...` from `mpv/input.conf`.
- `MpvOsd.cs` draws the green display as ASS text in an `osd-overlay`, laid out
  on the same 4:3 frame as `tv-screen.css`. Keep the two in step.
- `mpv/crt.glsl` is `crt-shader.ts`'s tube maths as an mpv hook shader. mpv
  0.37 (Ubuntu 24.04) has no shader parameters, so the server writes a copy
  with `Picture.Crt` baked into `#define`s into the state folder.
- `MpvPlayer.cs` connects, reconnects when the kiosk restarts mpv, and feeds
  `MpvScreen` from one queue, so it never runs two things at once.

mpv runs as the desktop user and the service as `rabbitears`; the socket lives
in `/run/rabbitears-tv`, which the installer makes group-owned by `rabbitears`.
To try mpv on a laptop, run the API with `Box__Player__Kind=mpv`, then
`mpv --config-dir=src/RabbitEars.Api/bin/Debug/net11.0/mpv --input-ipc-server=.local/mpv.sock`
from the repo root.

**Demo mode** (`Box:Demo:Enabled`, set by the `Dockerfile`) is the public demo
site. `TvService` then runs one `Television` per room instead of one for the
house: the browser makes up a room id (`tv-link.ts`, kept in `localStorage` or
taken from `?room=`), the hub joins the matching SignalR group, and snapshots go
to that group only. Nothing is saved, disconnected idle rooms are removed, `/api/rescan`
is off, and `/` is the demo page (TV, remote and QR code on one page; `/demo` shows the same page, with `/` as its canonical link).
The demo page's VCR (`core/tape-deck.ts`) plays a visitor's own files from blob
URLs: the hub's `LoadTapes` gets only random ids and names, and `Tapes.cs` turns
them into extra channels for that room (one per show folder, loose files on
CH 00). Tape episode ids start with `tape-`, which the TV page resolves locally.
Only the loading tab can play them, so they come out when its connection drops
and it sends them again, without retuning, after a reconnect. At
home the room id is ignored and everything behaves as before. Demo tape selections
are bounded to 5 files/3 channels; browser size/duration checks keep media local.
`LoadTapes` acknowledges acceptance before the browser releases old URLs.
`DemoMediaBudget` bounds direct media concurrency and aggregate reads; room and
connection admission live in `TvService`. See `demo/protection.md` for budgets
and rollout checks. Demo mode is not
authentication and must not grow into it.

**Kept in sync by hand:** `web/src/app/core/models.ts` mirrors the records in
`RabbitEars.Core/Models.cs` and the picture options in `RabbitEars.Api/BoxOptions.cs`.
Change both sides together. `ModelSyncTests.cs` reads `models.ts` and fails when
a field, type, nullability, play reason or `DEFAULT_PICTURE` value differs from
what the server sends; a new interface also needs an entry in its `Mirrors` map.

**Health and telemetry:** `/health` (`Health.cs`) reports the `library` and
`player` checks; `/api/health` stays a cheap liveness answer. OpenTelemetry
(`Telemetry.cs`) is registered only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set;
the TV's gauges never carry room ids, addresses or file names. See
`docs/observability.md`.

**Media:** each folder under the media root is a channel, numbered from 2 in
A-to-Z order. Episode ids are a hash of the relative path, and `/media/{id}`
serves only files the scanner found, with range requests.

**Configuration** is the `Box` section of `appsettings.json`. Development points
the media root at `dev-media/` and state at `.local/dev-state/`. On the box,
settings are overridden in `/etc/rabbitears/box.env` using `Box__Section__Name`.
`Box:RateLimit` caps requests and hub calls per client address (`ClientRateLimit.cs`,
429 with `Retry-After`); loopback is exempt so the box's own screen is never
throttled. The demo container sets a tighter limit; `demo/compose.yaml`, where
only nginx reaches it, also trusts nginx's `X-Forwarded-For`.

## Project rules

- **Home network only.** There are no accounts, logins or pairing, by design.
  Do not add authentication.
- **Describe what code does, not where it came from.**
- **Culture-invariant.** The API builds with `InvariantGlobalization`; avoid
  culture-sensitive formatting and comparisons.
- **Commit and push only when asked.**

## Style

- C#: file-scoped namespaces, XML doc summaries that explain intent.
- Angular: standalone components, signals, `OnPush`, zoneless; separate `.html`
  and `.css` files; no `Component` suffix on file or class names; `ears-`
  selector prefix.
- Comments say why, not what, and match the density of the surrounding code.

# Architecture decision records

Short records of the choices that shape Rabbit Ears: the context, the decision
and what follows from it. See [the architecture overview](../architecture.md)
for diagrams.

| # | Decision |
| --- | --- |
| [0001](0001-server-is-the-only-source-of-truth.md) | The server is the only source of truth |
| [0002](0002-play-tokens-and-sequence-counters.md) | Play tokens and sequence counters instead of events |
| [0003](0003-mpv-on-the-box-browser-as-fallback.md) | mpv draws the box's screen, the browser page is the fallback |
| [0004](0004-demo-rooms-are-not-authentication.md) | Demo rooms isolate visitors but are not authentication |
| [0005](0005-desktop-launcher-owns-the-session.md) | Desktop launcher owns the API and player session |
| [0006](0006-opentelemetry-off-unless-asked.md) | OpenTelemetry is off unless an endpoint is set |
| [0007](0007-github-builds-the-demo.md) | GitHub builds the demo's image; the VM only runs it |

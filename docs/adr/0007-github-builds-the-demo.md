# 7. GitHub builds the demo's image; the VM only runs it

Status: accepted

## Context

The demo shares a small VM (2 vCPU, 2 GB of memory) with other sites. Updating it meant building the Angular and
.NET apps there. During a build in December 2026 another site on the VM stopped answering its uptime checks, though
its process never restarted. The container's memory and CPU limits do not apply to an image build.

## Decision

- CI builds the image on GitHub, pushes it by digest, tests that digest and tags it with the commit in GHCR.
- After each merge to `main`, CI's `deploy` job signs in to the VM over SSH and runs `demo/deploy.sh`, which pulls the
  tested digest, starts it and verifies it, or goes back to the image that ran before.
- The media stays on the VM. `.env` there names the folder, and a deploy without that setting is refused rather than
  replacing the videos with the generated clips.

## Consequences

- An update costs the VM a download and a restart of a few seconds, which also happens for merges that change only docs.
- GitHub now holds a key to the VM ([threat model](../security.md)).
- Changing the videos is still done by hand ([media checklist](../../demo/release-checklist.md)).

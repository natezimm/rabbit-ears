# Threat model

What Rabbit Ears protects, from whom, and what it leaves alone on purpose. To report a problem, see
[SECURITY.md](../SECURITY.md). It runs in two places with different risks.

| | The box at home | The public demo |
| --- | --- | --- |
| Who can reach it | Anyone on the home network | Anyone on the internet, through nginx |
| What is worth protecting | The computer's other files, the media, the lineup | The shared VM, its bandwidth, other visitors' rooms |
| Trusted | Everyone on the network | No one |

The Mac and Windows packages are the box on one computer: they listen on loopback until the user turns on LAN access
([ADR 0005](adr/0005-desktop-launcher-owns-the-session.md)).

## Defenses to keep

**Both**

- `/media/{id}` serves only files the scanner found, looked up by id. A path never comes from a request.
- Requests and hub calls are limited per address (`ClientRateLimit.cs`).
- Telemetry is off by default and never carries room ids, addresses or file names.

**The box**

- Remote buttons and rescans are refused when a browser says the request comes from another website (`SameSite.cs`). A
  reverse proxy in front of the box must pass the original `Host` header, or the remote stops working.
- Lineup changes need the `X-RabbitEars-Admin` header and a same-origin request, so another website open on the same
  network cannot make them.
- The service runs as its own user, without access to home folders. External programs start from argument lists, never
  a shell string.

**The demo**

- Admin and rescan are off, nothing is saved, and media is mounted read-only.
- Rooms, connections, streams, bandwidth and request sizes all have caps. The numbers and rollout checks are in
  [demo/protection.md](../demo/protection.md).
- The container is read-only with no capabilities, and listens only on loopback behind nginx. nginx must set
  `X-Forwarded-For`, never append to it; trusting that header is safe only in this layout.
- Tapes stay in the visitor's browser. The server gets random ids and names.
- GitHub deploys the demo over SSH ([ADR 0007](adr/0007-github-builds-the-demo.md)). The key signs in to the shared VM as
  a user who can run Docker, so it can reach every app there. It lives only in the `production` environment, which only
  `main` may use, and `GCP_KNOWN_HOSTS` pins the VM's host key.
- The VM starts an image only if it is the exact digest CI tested. Its registry token is the job's own and expires with it.

## Accepted risks

- **Anyone on the home network can change the channel, edit the lineup or switch the box off.** It is a
  television in a shared room.
- **DNS rebinding.** A website that points its own domain at the box's address would pass the same-site checks. It could
  work the TV and edit the lineup, but not reach any other file. Closing it needs a list of names the box answers to,
  which some households would have to maintain.
- **A room id is a capability.** Whoever has the link can use that TV. It guards a toy, so that is enough
  ([ADR 0004](adr/0004-demo-rooms-are-not-authentication.md)).
- **Home traffic is plain HTTP.** Nothing secret crosses it.
- **Caps do not stop a network-level flood** or remove egress charges on the demo.

## Not a concern

Do not add these, and do not report their absence as a finding:

- Accounts, logins, pairing codes or API tokens.
- Encryption of the media, `state.json` or `channels.json`.
- Hiding the lineup or what is playing. `/api/state` and `/api/library` are open by design.

## When to update this page

In the same pull request as a new endpoint, a new way to reach the app, a new outside service, or the first secret.

# Product principles

What Rabbit Ears is for, and what settles an argument about it. The features are in the
[README](../README.md); the reasons behind the build are in [docs/adr/](adr/).

## Who it is for

- **The people on the sofa.** They have a remote and folders of old shows, and want something on.
- **The person who set the box up.** They add folders, and now and then tidy the lineup at `/admin`.
- **A visitor to the public demo.** They get a TV of their own within seconds, on a computer or a phone.

## What it promises

1. **Turn it on and something is already playing.** No menu, no picking an episode. A channel joins its show
   partway in and rolls on to the next.
2. **Every remote and every screen agree.** They all draw what the server says is on
   ([ADR 0001](adr/0001-server-is-the-only-source-of-truth.md)).
3. **It plays the files you have.** On the box, mpv plays common formats without converting them
   ([ADR 0003](adr/0003-mpv-on-the-box-browser-as-fallback.md)).
4. **Your videos stay yours.** The box sends nothing out unless you set a telemetry endpoint
   ([ADR 0006](adr/0006-opentelemetry-off-unless-asked.md)), and a demo visitor's tapes never leave their browser.

## When two ideas conflict

- **A television wins over a media player.** If a 90s TV would not do it, it needs a good reason to be here.
- **The sofa wins over the settings page.** Setup can take an extra step; changing the channel cannot.
- **A folder is the interface.** One folder is one channel. Lineup edits are saved apart from the media, and never
  rename, move or delete a file.
- **Home comes first.** The demo shows the same TV with limits added. It does not get to change how the box works.

## What it will not do

- Accounts, logins or pairing, at home or in the demo ([ADR 0004](adr/0004-demo-rooms-are-not-authentication.md)).
- Work as a service on the internet. The box is for the home network.
- Upload, transcode or host a visitor's videos.
- Put shows on the public demo without the rights to them ([media rights](media-rights.md)).

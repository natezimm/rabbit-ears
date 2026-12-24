---
name: verify
description: "Check a change to Rabbit Ears by running the TV and the phone remote together and trying to break them. Use before shipping any change to what the app does, but not for docs or tests alone."
user-invocable: true
---

Run everything from the repository root. This adds to the tests in [AGENTS.md](../../../AGENTS.md#commands); it does not replace them.

1. Build and start: `bash scripts/dev.sh`, in the background. It is up when `curl -fs http://localhost:5080/api/health` answers, and `/health` should list 5 channels. If something already answers on 5080, it is not your build: ask before stopping it.
2. Open `/tv` at desktop size and `/remote` at phone size (390 x 844) in two browser contexts, side by side. Press the buttons your change touches, then try to break it:
   - 12 fast channel-ups, then an arrow key on the TV page: both screens name the same channel.
   - Channel 99: the TV says `NO CHANNEL` and stays where it was.
   - Power, mute and volume twice each; reload `/tv` in the middle of an episode.
   - Stop the server with the remote open: it says `NO LINK` and its keys are disabled. Start it again with `bash scripts/dev.sh --no-build`: the same tab comes back on the same channel.
   - Demo changes: stop it, start with `Box__Demo__Enabled=true bash scripts/dev.sh --no-build` and open `/` in two contexts. Changing one TV must not move the other, and `/api/admin/channels` is 404.
   - Look at a screenshot of each screen, and at the console for errors.
3. Stop it: `kill $(lsof -ti tcp:5080 -sTCP:LISTEN)`.
4. Say what you ran and what it showed. If it didn't build or start, give the error. This runs the browser screen only, so say so if the change touches mpv (`Mpv*.cs`, `mpv/`) and you could not run it there.

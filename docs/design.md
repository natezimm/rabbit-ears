# Design principles

How Rabbit Ears should look and feel. Tokens live on `:root` in
[`web/src/styles.css`](../web/src/styles.css); use them, not new literal values.

## Principles

1. **The TV is an object, not a web page.** The picture is bent, has rounded corners and scanlines, and carries a
   chunky green display. Nothing on the TV page looks like a browser control, except the sound prompt the browser
   makes necessary.
2. **Never show a dead frame.** The next episode loads out of sight, and the cut happens when it can play. No
   spinners on the TV.
3. **The display speaks briefly, then leaves.** `CH 03`, `NO CHANNEL`, `GOODBYE`: a few words in capitals that a
   90s set could have shown.
4. **The remote is plastic.** Big coloured keys where a thumb expects them. It works without looking, and shows
   what the TV says is on, never a guess.
5. **Say when it is broken.** With no link the remote reads `NO LINK` and its keys are disabled. A press is never
   silently lost.
6. **Settings are not part of the set.** `/admin` is a calm form in its own `--settings-*` colours, with no phosphor
   and no scanlines.

## Rules that follow

- **Phosphor green is one setting.** `--phosphor` follows `Picture.Osd.Color`, so never write the hex in a component.
- **Two typefaces.** VT323 (`--font-display`) for anything the TV or the remote's display says, the system font
  (`--font-ui`) for everything else. Interface text uses the seven `--text-*` steps; the TV's own display scales with
  the picture.
- **Laid out on 4:3.** The display sits inside the picture on any screen shape. `tv-screen.css` and `MpvOsd.cs` draw
  the same layout, and `crt-shader.ts` and `crt.glsl` the same glass: change them in pairs.
- **Everyone can use it.** WCAG 2.2 AA on every page, checked by `web/e2e/accessibility.spec.ts`. Targets are at least
  44 px, there is one focus ring (`--focus-ring`), and motion respects `prefers-reduced-motion`.
- **390 px wide is a real size.** Every page works there without scrolling sideways.

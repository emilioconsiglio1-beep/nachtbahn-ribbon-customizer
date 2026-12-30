# Nachtbahn Ribbon Customizer

A mod for Nachtbahn 1.7.0 that puts your own picture on the ribbon of the key.
The player picks a picture in a small customizer window. The window writes the
picture as a skin mod into the mods folder of the game and switches it on.

## Use it

1. Close Nachtbahn. The customizer cannot change the mod list while the game runs.
2. Start `dist/RibbonCustomizer.exe`. A console window opens, and the customizer page opens in your browser.
3. Press **Choose a picture** (or drop a picture onto the window).
4. Adjust the picture on the ribbon:
   - **Fill the ribbon**: the picture fills the whole ribbon and is cropped. Drag it to move it, and use **Zoom**.
   - **Stretch the whole picture**: the whole picture is drawn across the ribbon.
   - **Rotate**: turns the picture from 0° to 359°. The picture always covers the whole ribbon.
5. Press **Put it on my ribbon**. The page shows "Saved" when the mod is written.
6. Start Nachtbahn. The ribbon on the key shows your picture. The mod appears in Settings, Mods as "My ribbon".

**Back to the normal ribbon** switches the mod off. The picture stays saved until you press "Put it on my ribbon" again.

Keep the console window open while you use the page. Close it to stop the customizer.

## What it writes

The game keeps its data in `%APPDATA%\nachtbahn`:

- `mods\ribbon-customizer\mod.json` — the mod: name "My ribbon", skin type `key` (the ribbon on the key), file `key.png`.
- `mods\ribbon-customizer\key.png` — your picture, 2048 x 464 pixels. This is the ribbon picture the game uses.
- `mods\ribbon-customizer\picture.png` — a small preview for the Mods page.
- `mods.json` — the mod is switched on (`on`) and marked as made on this PC (`mine`). All other entries stay as they are.

The ribbon picture is 15 cm long and 3.4 cm wide in the game, and the picture maps onto it with square pixels.
The loose end is on the left of the picture, the ring is on the right.

The game makes pixels that match the grey template (`mods\_templates\key.png`) transparent, so the normal
ribbon shows there. The customizer moves every pixel that is close to that grey a little away from it
(lighter or darker), so your picture is never partly replaced by the normal ribbon.

## Files

- `customizer/server.js` — the local server: serves the page, checks the pictures, writes the mod and `mods.json`.
- `customizer/page.html` — the customizer page: picture picker, ribbon preview, fill/stretch, zoom, drag, rotate.
- `customizer/ribbon.js` — shared rules: PNG check, `mod.json` contents, reading and changing `mods.json`.
- `customizer/test.js` — checks that write to a temporary folder and check the result with the game's own mod rules.
- `mod/mod.json` — the same manifest the customizer writes, for reference.
- `mod/key.png` — the game's grey ribbon template. A plain copy of it changes nothing in the game (every pixel matches the template).
- `dist/RibbonCustomizer.exe` — the built customizer for Windows.

## Build and test

Bun is needed (the Freebuff Bun works):

```
bun build customizer/server.js --compile --outfile dist/RibbonCustomizer.exe
bun run customizer/test.js
```

`test.js` reads the game's mod checker from the game files. When the game is installed in the default place,
start the test with `NB_MODFILE` pointing at the extracted `electron/modfile.cjs` (for example
`C:\Users\<you>\AppData\Local\Temp\nb_asar\electron\modfile.cjs`).

Options for `server.js` / the exe: `--dir <folder>` uses another game data folder than `%APPDATA%\nachtbahn`,
`--no-open` does not open the browser.

## Notes

- The game needs version 1.7.0 or newer (the version with mod support).
- The maker of Nachtbahn asked players not to release mods yet (itch.io comments, 30 December 2026). Use it for yourself first.

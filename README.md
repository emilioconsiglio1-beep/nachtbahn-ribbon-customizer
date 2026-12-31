# Nachtbahn Ribbon Customizer

A mod for Nachtbahn 1.7.1 that puts your own picture, background color and text on the ribbon of the key,
and hangs your own Blender model on the key as the charm.
The player makes the ribbon and the charm in a small customizer window. The window writes
them as mods into the mods folder of the game and switches them on.

## What's new

- **Blender charm on the key**: press **Choose a Blender model** and pick your own `.glb` model. It hangs on the key in the place of the steel tag. The charm is saved as the mod "My charm" and shows in the modded game (**Settings, Mods, Start modded**). The normal game shows only the ribbon.
- **Two mods**: the ribbon is the mod "My ribbon" (a skin mod, works in the normal game and in the modded game). The charm is the mod "My charm" (a code mod, works in the modded game only). A charm saved by the first charm version is moved to the two mods when the customizer starts.
- **Background color**: pick the color of the ribbon, with or without a picture.
- **Text on the ribbon**: type text, press Enter for a new line, pick one of 14 Windows fonts, the text color and the size. Drag the text to move it. Drag the red dot at its corner to change its size.
- **More texts**: press **Add text** to put several separate texts on the ribbon. Each text has its own place, size, font and color.
- **Rotate the picture**: turn the picture from 0° to 359°.
- **Game 1.7.1**: the customizer writes the mod in the form the game 1.7.1 expects.

## Use it

1. Close Nachtbahn. The customizer cannot change the mod list while the game runs.
2. Start `dist/RibbonCustomizer.exe`. A console window opens, and the customizer page opens in your browser.
3. Press **Choose a picture** (or drop a picture onto the window). You can also skip this step and use only a background color and text.
4. Adjust the ribbon:
   - **Fill the ribbon**: the picture fills the whole ribbon and is cropped. Drag it to move it, and use **Zoom**.
   - **Stretch the whole picture**: the whole picture is drawn across the ribbon.
   - **Rotate**: turns the picture from 0° to 359°. The picture always covers the whole ribbon.
   - **Background color**: the color of the ribbon. It shows where there is no picture.
   - **Text**: type words to draw them on the ribbon (up to 120 characters per text). Press Enter for a new line. Pick the **Font**, the **Text color** and the **Text size**. Drag the text in the preview to move it. Drag the red dot at the corner of the selected text to change its size. Text that is too big or too long gets smaller until it fits. The font list has 14 fonts that come with Windows: Segoe UI, Bahnschrift, Arial, Verdana, Trebuchet MS, Tahoma, Impact, Comic Sans MS, Georgia, Times New Roman, Palatino Linotype, Courier New, Consolas and Brush Script MT.
   - **More texts**: press **Add text** to put a second, third and more texts on the ribbon. Each text has its own place, size, font and color. Click a text in the preview or its name chip to change it. Press **×** on a chip to remove that text.
   - **Remove picture** takes the picture off the ribbon. The background color and the text stay.
5. Optional: press **Choose a Blender model** (or drop a `.glb` file onto the window) to hang your own 3D model on the key, in the place of the steel tag. In Blender use **File, Export, glTF 2.0** and pick **glTF Binary (.glb)**. Put the hole for the ring at the model origin (0, 0, 0); the charm hangs down from it. Make it about 5 cm long (0.05 m) and 2 to 4 cm wide, at most 1.2 cm thick. The game uses the colours, roughness and metalness of the materials; pictures do not show. The model may have up to 100,000 triangles and 60 MB, and everything must be inside the one GLB file. **Remove charm** takes the model off.
6. Press **Put it on my ribbon**. The page shows "Saved" when the mod is written.
7. Start Nachtbahn. The ribbon on the key shows your picture, background color and text. The mod appears in Settings, Mods as "My ribbon".
8. For the charm, start the modded game: **Settings, Mods, Start modded**. The charm appears in Settings, Mods as "My charm". The normal game loads only skin mods, so it shows the ribbon but not the charm. The modded game shows both.

**Back to the normal ribbon** switches the mod off. The picture stays saved until you press "Put it on my ribbon" again.

Keep the console window open while you use the page. Close it to stop the customizer.

## What it writes

The game keeps its data in `%APPDATA%\nachtbahn`:

- `mods\ribbon-customizer\mod.json` — the mod: name "My ribbon", skin type `key` (the ribbon on the key), file `key.png`.
- `mods\ribbon-customizer\key.png` — your ribbon, 2048 x 464 pixels: the background color, the picture and the text. This is the ribbon picture the game uses.
- `mods\ribbon-customizer\picture.png` — a small preview for the Mods page.
- `mods\ribbon-customizer-charm\mod.json` — the charm mod: name "My charm", no skins (a code mod, so the game runs it in the modded game only).
- `mods\ribbon-customizer-charm\charm.glb` — your Blender model, only when you chose one.
- `mods\ribbon-customizer-charm\main.js` — the small script of the charm mod: it loads `charm.glb` with `game.model` and hangs it on the key with `game.bike.charm(model, { name: 'My charm', weight: 20 })`.
- `mods.json` — both mods are switched on (`on`) and marked as made on this PC (`mine`). All other entries stay as they are.

The ribbon and the charm are two mods on purpose: the game loads the ribbon skin only from a mod without code (kind `skin`, normal game and modded game), and runs `main.js` only in the modded game. A ribbon mod of the first charm version (with `charm.glb` and `main.js` in its own folder) is moved to the two mods when the customizer starts.

The ribbon picture is 15 cm long and 3.4 cm wide in the game, and the picture maps onto it with square pixels.
The loose end is on the left of the picture, the ring is on the right.

The game makes pixels that match the grey template (`mods\_templates\key.png`) transparent, so the normal
ribbon shows there. The customizer moves every pixel that is close to that grey a little away from it
(lighter or darker), so your picture, background color and text are never partly replaced by the normal ribbon.
Every text is drawn from left to right in its font (bold; fonts that come with Windows). Each line is centered on the position of that text.
The dashed box and the red dot around the selected text are only on the preview, not in the saved ribbon.

## Files

- `customizer/server.js` — the local server: serves the page, checks the pictures, writes the mod and `mods.json`.
- `customizer/page.html` — the customizer page: picture picker, Blender model picker, ribbon preview, fill/stretch, zoom, drag, rotate, background color, several texts (move, resize, new lines), fonts.
- `customizer/ribbon.js` — shared rules: PNG check, GLB model check (size, triangles, charm length and width), `mod.json` contents, the `main.js` of the charm, reading and changing `mods.json`.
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

- The game needs version 1.7.1 or newer (the version with mod support and the charm on the key).
- The maker of Nachtbahn asked players not to release mods yet (itch.io comments, 30 December 2026). Use it for yourself first.

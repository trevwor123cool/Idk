# VOID PULSE

A one-button rhythm platformer for the browser with 8 game modes, black holes that pull you in, a full level editor and four hand-built levels. Everything is plain HTML5 canvas + JavaScript: no build step, no dependencies, no audio files (the soundtrack is synthesized live).

## Play

Open `index.html` in a browser. To serve it locally:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

**Controls:** click, tap, `Space` or `↑` to jump/fly. `Esc` pauses, `R` restarts. In practice mode `Z` places a checkpoint and `X` removes one (there are on-screen buttons too).

## Game modes

| Mode | Input |
| --- | --- |
| Cube | hold to jump (holding bunny-hops) |
| Ship | hold to fly up, release to fall |
| Ball | click on a surface to flip gravity |
| UFO | every click is a small hop, even mid-air |
| Wave | hold = 45° up, release = 45° down (mini wave is twice as steep) |
| Robot | hold longer to jump higher |
| Spider | click to teleport to the opposite surface |
| Swing | every click flips gravity, even mid-air |

Also: gravity, mini/normal size and 5 speed portals; yellow, pink, red, blue, green and black orbs; yellow, pink, red and blue pads; spikes, saws and **black holes**, which pull you toward them (only the black core kills).

## Levels

| # | Level | Difficulty | Modes |
| --- | --- | --- | --- |
| 1 | Nebula Drift | Hard | cube, ship, ball, UFO, wave |
| 2 | Event Horizon | Insane | cube, robot, ship, spider, wave, ball, UFO |
| 3 | Singularity | Demon | all 8, plus mini wave |
| 4 | Requiem | Extreme Demon | all 8 at high speed: mini wave, tight ship and swing corridors, black-hole gauntlets |

Each level has its own colour theme, synth track, colour/flash/shake triggers and music "energy" drops, plus animated decoration: planets, background black holes, gears, pulsing lights embedded in the walls, beat-reactive equalizers, and so on.

### Proving the levels are beatable

`tools/check-levels.js` runs a breadth-first search bot through each level using the **exact same physics code** as the game (`js/engine.js`). It only passes if it can reach the end, deciding hold/release every 25 ms:

```bash
node tools/check-levels.js          # all levels
node tools/check-levels.js 4 --k 8  # level 4 with 33 ms decisions
node tools/view.js 2 300            # ASCII view of level 2 around x=300 with the bot's path
```

## Level editor

**Create → New level**, or **Open in editor** on any official level to copy it and see how it is decorated.

- **Build**: pick an object from the palette and tap or drag on the grid. `R` / `Shift+R` rotates.
- **Edit**: select objects (shift-click or drag a box), drag to move, arrow keys to nudge (`Shift` = half block, `Alt` = fine). The side panel sets colour channel, scale, angle, **animation** (spin, beat pulse, float, orbit, blink, sway, breathe), layer, opacity, text, black-hole pull, portal length and corridor floor, and trigger settings.
- **Delete** and **Pan** (or right-drag / two fingers / mouse wheel to zoom).
- **Triggers**: colour (fade any channel), flash, screen shake, music energy (0 ambient to 3 full drop) and start positions for testing.
- **⚙ Level**: name, song (6 synth tracks), start mode and speed, and the 11 colour channels.
- `Ctrl+Z/Y` undo/redo, `Ctrl+C/V` copy/paste, `Ctrl+D` duplicate, `P` playtest.
- **Share** exports a `VP1:` code (or a `.json` file) that anyone can import.

Levels and progress are saved in the browser's local storage.

## Code map

```
index.html          screens + editor UI
css/style.css       UI styling
js/engine.js        deterministic physics + collision (shared with the Node tools)
js/builder.js       ASCII/path DSL used to author the official levels
js/levels.js        the four levels
js/decor.js         decoration pass for the official levels
js/render.js        canvas renderer: objects, black holes, player icons, background, particles
js/audio.js         Web Audio synth soundtrack + sound effects
js/game.js          play session: timestamped input, camera, triggers, practice mode, HUD
js/editor.js        level editor
js/main.js          menus, storage, icon kit, screen flow
tools/              solver bot, level checker, ASCII viewer
```

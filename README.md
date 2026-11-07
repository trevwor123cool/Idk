# BLACKTOP BRAWL

A 3D motorcycle combat racer that runs in your browser. You start **dead last** on the grid behind
every AI rider. Kick your way to the front, knock rivals off their bikes, and launch off the wooden
ramps on the parked box trucks to fly over the pack.

## Play

Open `index.html` in a modern browser (Chrome, Edge, Firefox or Safari). You don't need to build or
install anything, and Three.js is vendored in `js/lib/`, so the game also runs offline. The pixel
font loads from Google Fonts when you're online and falls back to a monospace font when you're not.

To serve it instead of opening the file directly:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Controls

| Key | Action |
| --- | --- |
| `↑` / `W` | Gas |
| `↓` / `S` | Brake |
| `←` `→` / `A` `D` | Steer |
| **`K`** | **Kick** (auto-aims at the closest rider) |
| `J` / `L` | Kick left / kick right |
| `C` | Switch camera |
| `P` / `Esc` | Pause |
| `M` | Mute |

On the menu, use the arrow keys or the mouse to change options, and `Enter` to start.

### Phones and tablets

The game switches to touch controls automatically on a touch screen:

- **Steering pad** (bottom left): slide your thumb left or right; the further from the centre, the harder you steer.
- **KICK** (big pink button) auto-aims at the closest rider, and **BRAKE** slows you down.
- **Gas is automatic**, so you only steer, kick and brake.
- **II** pauses and **CAM** switches the camera.

Landscape works best, though portrait is playable. Phones start on **GRAPHICS: LOW** (no real-time
shadows, 1x render scale). Switch it to HIGH on a fast device.

## Single-file build

`python3 tools/bundle.py dist/blacktop-brawl.html` writes the whole game, with Three.js inlined, into one
HTML file you can copy anywhere and open offline. Add `--cdn` to load Three.js from jsDelivr instead.

## Features

- **Pick your field:** 1 to 15 AI rivals, 1 to 5 laps, Easy, Normal or Hard difficulty, 6 bike colours and a
  HIGH/LOW graphics setting.
- **Start at the back:** the AI fill the grid and you line up behind all of them. The race starts
  with a 3-2-1 countdown on the gantry's start lights. If you hit the gas just before **GO**, you get
  a perfect-start boost.
- **Kick combat:** a kick knocks the target sideways, slows it down and takes off health. When a
  rider's health reaches zero they're knocked off: the rider tumbles down the road and the bike
  slides on its side throwing sparks. They respawn a few seconds later. Kicks thrown from the air
  hit harder.
- **AI that fights whoever is closest:** each AI targets the nearest rider, whether that's another
  AI or you. It pulls alongside and kicks. AIs also knock each other off.
- **Truck jumps:** five box trucks are parked on the circuit, each with a wooden ramp leaning on its
  back. Hit a ramp at speed to launch about 10 m up and up to 90 m down the road, with a speed boost.
  Pass riders in mid-air for an **AIR PASS** bonus. If you hit the side of a truck, you crash.
- **Procedural 3D models:** sculpted sport bikes with clear-coat paint, chrome, disc brakes, forks
  that steer, number plates, exhaust and lights. Riders in two-tone leathers with helmets, visors,
  boots and gloves, animated with inverse kinematics for leaning, tucking and side kicks. The box
  trucks have cabs, chrome stacks, logo boxes and flashing hazard lights, and the ramps have planks,
  supports and a JUMP sign.
- **The world:** a 2.8 km hilly circuit with curbs, guard rails, a grandstand with a cheering crowd,
  billboards, forests, mountains and clouds.
- **Retro UI:** pixel font, neon panels, CRT scanlines, LED speed and health bars, a minimap, a
  knock-out feed, comic-style "POW!" pops and an optional **PIXEL MODE** that renders the 3D scene
  at low resolution.
- **Synthesized audio:** engine sound with gear shifts, kicks, crashes, landings, and a chiptune
  soundtrack. All sound is generated with WebAudio, so there are no audio files.

## Code layout

| File | What's in it |
| --- | --- |
| `js/util.js` | Math helpers, canvas textures, geometry merging and shared materials |
| `js/models.js` | Bike, rider (IK pose) and truck/ramp models |
| `js/track.js` | Circuit spline, the track-space coordinate system, scenery, truck placement and collision surfaces |
| `js/racer.js` | Bike physics, kicking, crashing and respawning, and per-frame animation |
| `js/ai.js` | AI riders: racing line, closest-rider combat, choosing between the ramp and going around each truck |
| `js/game.js` | Menu, grid, countdown, race loop, collisions, camera, HUD, effects and results |
| `js/audio.js` | WebAudio engine sound, sound effects and music |
| `css/style.css` | Retro arcade UI, plus touch controls and phone layouts |
| `tools/bundle.py` | Builds the single-file version |

Three.js r159 is licensed under MIT (see `js/lib/THREE_LICENSE.txt`).

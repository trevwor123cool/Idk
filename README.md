# Genetics Quiz (Geode mod)

<img src="logo.png" width="120" alt="Genetics Quiz logo" />

A Geometry Dash mod that asks a **Chapter 4 Genetics** review question every time you beat a level.
95 questions, explanations after every answer, streaks, and a **Study Mode** button (the blue **?**) on the main menu.

Made for **Geode v5** and **Geometry Dash 2.2081**.

## Get the .geode file (GitHub builds it for you)

1. Put this whole folder in a GitHub repository (keep the hidden `.github/workflows/build.yml` file).
2. Open the repository's **Actions** tab. A run called **Build Geode Mod** starts by itself.
   If it doesn't, pick **Build Geode Mod** on the left, then **Run workflow**.
3. Wait for all the green checks (about 10 minutes).
4. Easiest: switch to the **genetics-quiz-build-2.2081** branch the build creates and download `studydash.genetics-quiz.geode` from there.
5. Or open the finished run, scroll to **Artifacts**, download **Build Output** and unzip it.

## Install it

Copy `studydash.genetics-quiz.geode` into your Geode **mods** folder, then restart Geometry Dash:

- **Windows:** your Geometry Dash folder → `geode` → `mods`
- **Android:** `/storage/emulated/0/Android/media/com.geode.launcher/game/geode/mods/`
- Anywhere: in game, open Geode's mod list and use the folder button to open the mods folder.

## Settings (in Geode → Genetics Quiz → settings)

| Setting | What it does | Default |
| --- | --- | --- |
| Quiz After Levels | Ask a question when you beat a level | On |
| Ask Every N Levels | 1 = every level, 2 = every other level... | 1 |
| Ask In Practice Mode | Also ask after practice runs | Off |
| Sound Effects | Sounds for right and wrong answers | On |
| Study Button On Main Menu | Show the blue ? button | On |

## Files

- `src/Questions.hpp`: all 95 questions. Add your own by copying a line.
- `src/main.cpp`: the quiz popup, the level-complete hook and the Study button.
- `mod.json`: name, version, settings.

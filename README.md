# Troggle

**Classic Boggle lifted into three dimensions — rotate, peel, and trace words through a floating cube of letters.**

## What is this?

You know Boggle: a tray of sixteen lettered dice, shaken and dropped into a
4×4 grid, and a couple of minutes to find as many words as you can by tracing
a path from letter to letter. Troggle takes that same idea and lifts it into
the third dimension. Instead of a flat tray, you're looking at a solid cube of
letters — stacked in layers from 3×3×3 up to 6×6×6 — floating in space.

Words are still found by walking from one letter to a neighbouring one without
reusing a cube, but now "neighbouring" can mean up, down, forward, back, or
even diagonally through the middle of the block. Half the word you're hunting
for might be hiding on the far side of the cube, behind letters you can
currently see, waiting to be uncovered as you spin and peel the block apart.

Scoring rewards both vocabulary and 3D thinking: longer words score more, as
in classic Boggle, and you earn extra bonuses for paths that genuinely use the
depth of the cube — crossing several layers, spanning all three axes, or
snaking through the hidden interior letters that are hardest to spot in the
first place. Finding "CAT" on the front face is fine; finding a seven-letter
word that weaves from one corner through the dead centre and out the other
side is the whole point.

## The idea in brief

Ordinary Boggle is a solved problem for your eyes: you can see the whole board
at once. The entire design challenge of Troggle is that you _can't_ — a
6×6×6 cube hides a 4×4×4 block inside it, and that inner block hides its own
words just as well as the outer shell does. So the game is really two puzzles
layered on top of each other: the word puzzle you already know, and the
_seeing_ puzzle of perceiving a path curling through a solid volume.

Troggle's answer to the seeing puzzle is a handful of simple tools rather than
one clever trick. You can rotate the cube freely with a drag of the mouse or
finger, slide the **peel** control so the outer layers pull away from the
centre, and watch every illegal cube quietly dim out of your way as soon as
you start spelling a word, leaving a bright trail of legal candidates to
follow. Together they make an otherwise-impossible 3D word search feel
manageable — sometimes even meditative, like untangling a knot.

## Why it's interesting

- **Seeing the board becomes part of the puzzle.** The peel slider, the dimming
  candidate trail, and the live-typed path preview don't exist in flat Boggle
  because they don't need to. Here they are the heart of the design, turning a
  dense block of letters into something tactile and readable.
- **Three ways to play, one shared score.** Tap or click letters in sequence on
  the cube, type the word you've spotted to watch its path light up in real
  time (green for a valid word, amber for a path on the cube), or speak words
  aloud on supported browsers with voice input. All three score identically.
- **Depth-aware bonuses.** Paths that climb across multiple layers, span all
  three axes (`◆3D`), or reach into the hidden interior (`★deep`) award extra
  points, encouraging you to explore the volume rather than skimming the surface.
- **Tunable geometry and fair boards.** Switch between 3³, 4³, 5³, and 6³ cubes
  and choose **corner** (26 neighbours), **edge** (18 neighbours), or **face**
  (6 neighbours) adjacency. Every generated cube passes a vowel-distribution
  and word-count quality gate so no round is a dud.

## Who might enjoy this

- Fans of Boggle, Scrabble, or word-search puzzles who want something with a
  genuinely different spatial shape, not just a bigger grid.
- Players who enjoy tactile 3D puzzles — rotating, slicing, and peeling a
  structure apart to understand how its pieces connect.
- Anyone curious about game design as translation — taking a familiar classic
  and adding just enough new tools for _seeing_ so it thrives in 3D.
- Quick-session players looking for a timed brain-warmer (90 seconds to 10
  minutes, or unlimited relaxed play) or a shared **Daily Cube** everyone can
  compare scores on.

## Playing a game

Drag on the canvas to orbit the cube, scroll or pinch to zoom, and use the
**peel** slider (or press `X`) to spread layers apart and peer into the core.
Click or tap adjacent letters to spell a word, type directly on your keyboard
(`Enter` to submit, `Esc` to clear), or tap the microphone button to speak
words aloud. Quick camera buttons (`1` front, `2` top, `3` iso), `H` for a
hint, `T` to cycle themes, and `M` for the settings menu keep everything within
reach.

Open the menu (`☰`) to pick cube size (3³–6³), adjacency (`corner`, `edge`, or
`face`), round length (`90 s` to `10 min`, or `Unlimited`), a custom seed, or
today's **Daily Cube**. Your active board settings and seed live in the page
URL, so any setup can be bookmarked or shared directly with a friend. There's
nothing to install and no account required — everything runs natively in the
browser.

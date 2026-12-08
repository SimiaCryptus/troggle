export default {
  project: 'Troggle',

  output: {
    css: 'tokens.css',
    manifest: 'themes.js',
    prefix: 'color-',
    format: 'oklch',
    scope: ':root',
    switchMode: ['attribute', 'class'],
    defaultTheme: 'mainMenu',
    fallback: false,
  },

  pcad: `space oklab
units none deg
gamut srgb

var canvasL     = 0.16  locked
var canvasC     = 0.02  locked
var canvasH     = 264   locked
var brandL      = 0.74  locked
var brandC      = 0.14  locked
var brandH      = 248   locked
var stepL       = 0.05  locked
var hoverStepL  = 0.06  locked
var textL       = 0.94  locked
var mutedL      = 0.72  locked
var borderL     = 0.56  locked
var onAccentL   = 0.16  locked
var accentC     = 0.15  locked
var accentDH    = 55    locked
var cursorDH    = -35   locked
var chipL       = 0.89  locked
var chipC       = 0.035 locked
var chipH       = 84    locked
var chipTextL   = 0.22  locked
var skyL        = 0.94  locked
var groundL     = 0.24  locked

# orientation references (not exported)
point readingGray at oklch(84% 0.02 255)   orientation
point dangerRef   at oklch(74% 0.17 24)    orientation
point warningRef  at oklch(80% 0.14 68)    orientation
point successRef  at oklch(79% 0.15 150)   orientation

# primary anchors
point canvas      at oklch(16% 0.02 264)   derived
point brand       at oklch(74% 0.14 248)   derived

# mandatory 14 core UI tokens
point surface1    at oklch(21% 0.02 268)   derived
point surface2    at oklch(26% 0.02 272)   derived
point text        at oklch(94% 0.02 255)   derived
point textMuted   at oklch(72% 0.02 255)   derived
point border      at oklch(56% 0.03 248)   derived
point brandHover  at oklch(80% 0.12 248)   derived
point accent      at oklch(74% 0.15 303)   derived
point onAccent    at oklch(16% 0.02 264)   derived
point link        at oklch(74% 0.14 248)   derived
point success     at oklch(79% 0.15 150)   derived
point warning     at oklch(80% 0.14 68)    derived
point danger      at oklch(74% 0.17 24)    derived

# Troggle game-specific tokens (letter chips + 3D cube & lighting)
point chip        at oklch(89% 0.035 84)   derived
point chipText    at oklch(22% 0.015 64)   derived
point cubeBase    at oklch(76% 0.07 248)   derived
point cubeDim     at oklch(42% 0.03 255)   derived
point cubeCursor  at oklch(80% 0.13 213)   derived
point lightSky    at oklch(94% 0.02 248)   derived
point lightGround at oklch(24% 0.02 264)   derived

# anchor targets (soft in L so contrast + gamut win; strong in C/H)
L canvas = canvasL weight 0.6
C canvas = canvasC weight 6
H canvas = canvasH weight 5
L brand  = brandL  weight 0.6
C brand  = brandC  weight 4
H brand  = brandH  weight 5

# strict sRGB gamut enforcement on all exported tokens
gamut canvas      <= 0 weight 30
gamut brand       <= 0 weight 30
gamut surface1    <= 0 weight 30
gamut surface2    <= 0 weight 30
gamut text        <= 0 weight 30
gamut textMuted   <= 0 weight 30
gamut border      <= 0 weight 30
gamut brandHover  <= 0 weight 30
gamut accent      <= 0 weight 30
gamut onAccent    <= 0 weight 30
gamut link        <= 0 weight 30
gamut success     <= 0 weight 30
gamut warning     <= 0 weight 30
gamut danger      <= 0 weight 30
gamut chip        <= 0 weight 30
gamut chipText    <= 0 weight 30
gamut cubeBase    <= 0 weight 30
gamut cubeDim     <= 0 weight 30
gamut cubeCursor  <= 0 weight 30
gamut lightSky    <= 0 weight 30
gamut lightGround <= 0 weight 30

# chromatic surface ramp
dL canvas surface1   = stepL weight 2.5
dL surface1 surface2 = stepL weight 2.5
distance canvas surface1   >= 0.04 weight 5
distance surface1 surface2 >= 0.04 weight 5
dH canvas surface1   = 4 weight 0.5
dH surface1 surface2 = 4 weight 0.5
lock C canvas surface1 surface2 weight 1.2

# reading family
lock H readingGray text textMuted
lock C readingGray text textMuted weight 1.5
L text      = textL  weight 0.3
L textMuted = mutedL weight 0.3
contrast text canvas        >= 7   weight 5
contrast text surface1      >= 5.5 weight 4
contrast text surface2      >= 4.5 weight 4
contrast textMuted canvas   >= 4.5 weight 4
contrast textMuted surface1 >= 4   weight 3
contrast textMuted surface2 >= 3.5 weight 3

# borders, brand, brandHover, link, accent, onAccent
lock H brand border weight 1.5
C border = 0.06 weight 1.0
L border = borderL weight 0.3
contrast border canvas >= 3 weight 3

contrast brand canvas >= 4.5 weight 4
lock H brand brandHover weight 2
dL brand brandHover = hoverStepL weight 2
C brandHover = brandC weight 1.0
contrast brandHover canvas >= 4.5 weight 4

lock H brand link
lock L brand link weight 0.5
lock C brand link weight 0.5
contrast link canvas   >= 4.5 weight 4
contrast link surface1 >= 4   weight 3

dH brand accent = accentDH weight 2
lock L brand accent weight 0.5
C accent = accentC weight 2
contrast accent canvas >= 4.5 weight 4

lock H canvas onAccent weight 1
lock C canvas onAccent weight 1
L onAccent = onAccentL weight 0.5
contrast onAccent brand   >= 4.5 weight 5
contrast onAccent accent  >= 4.5 weight 5
contrast onAccent warning >= 4.5 weight 4

# semantic status
lock H dangerRef danger
lock L brand danger weight 0.4
C danger = 0.16 weight 2
contrast danger canvas >= 4.5 weight 4

lock H warningRef warning
lock L brand warning weight 0.4
C warning = 0.14 weight 2
contrast warning canvas >= 4.5 weight 4

lock H successRef success
lock L brand success weight 0.4
C success = 0.14 weight 2
contrast success canvas >= 4.5 weight 4

# letter tile chip
L chip = chipL weight 1.5
C chip = chipC weight 2
H chip = chipH weight 2
L chipText = chipTextL weight 1.0
C chipText = 0.02 weight 1.0
H chipText = chipH weight 1.0
contrast chipText chip >= 7 weight 5

# 3D cube & lighting tokens
lock H brand cubeBase weight 1.5
L cubeBase = mutedL weight 0.5
C cubeBase = 0.08 weight 1.5
contrast cubeBase canvas >= 3.5 weight 3

lock H readingGray cubeDim weight 1.5
C cubeDim = 0.03 weight 1.5
L cubeDim = borderL weight 0.5

dH brand cubeCursor = cursorDH weight 2
lock L brand cubeCursor weight 0.5
C cubeCursor = 0.13 weight 2
contrast cubeCursor canvas >= 4.5 weight 4

lock H readingGray lightSky weight 1
C lightSky = 0.02 weight 1.5
L lightSky = skyL weight 2

lock H canvas lightGround weight 1
C lightGround = 0.02 weight 1.5
L lightGround = groundL weight 2

# ---- 8 Canonical Core Themes --------------------------------------------

theme mainMenu {
  var canvasL    = 0.16
  var canvasC    = 0.018
  var canvasH    = 264
  var brandL     = 0.74
  var brandC     = 0.14
  var brandH     = 248
  var accentDH   = 55
  var cursorDH   = -45
  canvas      at oklch(16% 0.018 264)
  brand       at oklch(74% 0.14 248)
  readingGray at oklch(84% 0.018 255)
  surface1    at oklch(21% 0.018 268)
  surface2    at oklch(26% 0.018 272)
  text        at oklch(94% 0.018 255)
  textMuted   at oklch(72% 0.018 255)
  border      at oklch(56% 0.04 248)
  brandHover  at oklch(80% 0.12 248)
  accent      at oklch(74% 0.15 303)
  onAccent    at oklch(16% 0.018 264)
  link        at oklch(74% 0.14 248)
  cubeBase    at oklch(72% 0.07 248)
  cubeDim     at oklch(50% 0.025 255)
  cubeCursor  at oklch(78% 0.12 203)
  lightSky    at oklch(94% 0.02 255)
  lightGround at oklch(24% 0.02 264)
}

theme newGame {
  var canvasL    = 0.97
  var canvasC    = 0.008
  var canvasH    = 250
  var brandL     = 0.48
  var brandC     = 0.16
  var brandH     = 252
  var stepL      = -0.045
  var hoverStepL = -0.06
  var textL      = 0.22
  var mutedL     = 0.44
  var borderL    = 0.56
  var onAccentL  = 0.97
  var accentC    = 0.15
  var accentDH   = 52
  var cursorDH   = -52
  var chipL      = 0.88
  var chipC      = 0.03
  var chipH      = 240
  var chipTextL  = 0.22
  var skyL       = 0.98
  var groundL    = 0.74
  canvas      at oklch(97% 0.008 250)
  brand       at oklch(48% 0.16 252)
  readingGray at oklch(30% 0.02 255)
  surface1    at oklch(92.5% 0.008 254)
  surface2    at oklch(88% 0.008 258)
  text        at oklch(22% 0.02 255)
  textMuted   at oklch(44% 0.02 255)
  border      at oklch(56% 0.04 252)
  brandHover  at oklch(42% 0.15 252)
  accent      at oklch(48% 0.15 304)
  onAccent    at oklch(97% 0.008 250)
  link        at oklch(48% 0.16 252)
  danger      at oklch(48% 0.17 24)
  warning     at oklch(48% 0.13 68)
  success     at oklch(48% 0.14 150)
  chip        at oklch(88% 0.03 240)
  chipText    at oklch(22% 0.02 240)
  cubeBase    at oklch(48% 0.08 252)
  cubeDim     at oklch(60% 0.03 255)
  cubeCursor  at oklch(48% 0.13 200)
  lightSky    at oklch(98% 0.01 255)
  lightGround at oklch(74% 0.02 250)
}

theme hardcoreMode {
  var canvasL    = 0.09
  var canvasC    = 0.004
  var canvasH    = 266
  var brandL     = 0.88
  var brandC     = 0.17
  var brandH     = 95
  var stepL      = 0.06
  var hoverStepL = 0.05
  var textL      = 0.98
  var mutedL     = 0.82
  var borderL    = 0.72
  var onAccentL  = 0.09
  var accentC    = 0.13
  var accentDH   = 180
  var cursorDH   = 85
  var chipL      = 0.94
  var chipC      = 0.06
  var chipH      = 95
  var chipTextL  = 0.12
  canvas      at oklch(9% 0.004 266)
  brand       at oklch(88% 0.17 95)
  readingGray at oklch(94% 0.004 255)
  surface1    at oklch(15% 0.004 270)
  surface2    at oklch(21% 0.004 274)
  text        at oklch(98% 0.004 255)
  textMuted   at oklch(82% 0.004 255)
  border      at oklch(72% 0.06 95)
  brandHover  at oklch(93% 0.12 95)
  accent      at oklch(84% 0.13 275)
  onAccent    at oklch(9% 0.004 266)
  link        at oklch(88% 0.17 95)
  danger      at oklch(78% 0.18 24)
  warning     at oklch(84% 0.15 68)
  success     at oklch(82% 0.16 150)
  chip        at oklch(94% 0.06 95)
  chipText    at oklch(12% 0.01 95)
  cubeBase    at oklch(82% 0.07 95)
  cubeDim     at oklch(60% 0.01 255)
  cubeCursor  at oklch(86% 0.13 180)
  lightSky    at oklch(96% 0.01 255)
  lightGround at oklch(18% 0.01 266)
}

theme synthwave {
  var canvasL    = 0.15
  var canvasC    = 0.055
  var canvasH    = 308
  var brandL     = 0.74
  var brandC     = 0.19
  var brandH     = 342
  var stepL      = 0.055
  var hoverStepL = 0.06
  var textL      = 0.95
  var mutedL     = 0.74
  var borderL    = 0.58
  var onAccentL  = 0.15
  var accentC    = 0.14
  var accentDH   = -145
  var cursorDH   = -60
  canvas      at oklch(15% 0.055 308)
  brand       at oklch(74% 0.19 342)
  readingGray at oklch(86% 0.025 305)
  surface1    at oklch(20.5% 0.055 312)
  surface2    at oklch(26% 0.055 316)
  text        at oklch(95% 0.025 305)
  textMuted   at oklch(74% 0.025 305)
  border      at oklch(58% 0.08 342)
  brandHover  at oklch(80% 0.15 342)
  accent      at oklch(78% 0.14 197)
  onAccent    at oklch(15% 0.055 308)
  link        at oklch(74% 0.19 342)
  danger      at oklch(75% 0.18 24)
  warning     at oklch(82% 0.15 72)
  success     at oklch(82% 0.16 145)
  cubeBase    at oklch(74% 0.08 342)
  cubeDim     at oklch(48% 0.03 305)
  cubeCursor  at oklch(78% 0.14 282)
  lightSky    at oklch(92% 0.03 305)
  lightGround at oklch(22% 0.04 308)
}

theme hydroZone {
  var canvasL    = 0.19
  var canvasC    = 0.055
  var canvasH    = 232
  var brandL     = 0.80
  var brandC     = 0.13
  var brandH     = 195
  var stepL      = 0.05
  var hoverStepL = 0.055
  var textL      = 0.94
  var mutedL     = 0.74
  var borderL    = 0.58
  var onAccentL  = 0.19
  var accentC    = 0.14
  var accentDH   = -165
  var cursorDH   = 45
  canvas      at oklch(19% 0.055 232)
  brand       at oklch(80% 0.13 195)
  readingGray at oklch(86% 0.025 230)
  surface1    at oklch(24% 0.055 236)
  surface2    at oklch(29% 0.055 240)
  text        at oklch(94% 0.025 230)
  textMuted   at oklch(74% 0.025 230)
  border      at oklch(58% 0.06 195)
  brandHover  at oklch(85.5% 0.10 195)
  accent      at oklch(78% 0.14 30)
  onAccent    at oklch(19% 0.055 232)
  link        at oklch(80% 0.13 195)
  danger      at oklch(75% 0.17 24)
  warning     at oklch(82% 0.13 75)
  success     at oklch(82% 0.14 155)
  cubeBase    at oklch(74% 0.07 195)
  cubeDim     at oklch(50% 0.03 230)
  cubeCursor  at oklch(80% 0.12 240)
  lightSky    at oklch(94% 0.025 230)
  lightGround at oklch(25% 0.035 232)
}

theme jungleBiome {
  var canvasL    = 0.18
  var canvasC    = 0.048
  var canvasH    = 155
  var brandL     = 0.80
  var brandC     = 0.16
  var brandH     = 142
  var stepL      = 0.05
  var hoverStepL = 0.055
  var textL      = 0.94
  var mutedL     = 0.74
  var borderL    = 0.58
  var onAccentL  = 0.18
  var accentC    = 0.14
  var accentDH   = -155
  var cursorDH   = 40
  canvas      at oklch(18% 0.048 155)
  brand       at oklch(80% 0.16 142)
  readingGray at oklch(86% 0.025 150)
  surface1    at oklch(23% 0.048 159)
  surface2    at oklch(28% 0.048 163)
  text        at oklch(94% 0.025 150)
  textMuted   at oklch(74% 0.025 150)
  border      at oklch(58% 0.06 142)
  brandHover  at oklch(85.5% 0.13 142)
  accent      at oklch(78% 0.14 347)
  onAccent    at oklch(18% 0.048 155)
  link        at oklch(80% 0.16 142)
  danger      at oklch(75% 0.17 24)
  warning     at oklch(80% 0.15 68)
  success     at oklch(80% 0.14 168)
  cubeBase    at oklch(74% 0.07 142)
  cubeDim     at oklch(50% 0.03 150)
  cubeCursor  at oklch(80% 0.12 182)
  lightSky    at oklch(94% 0.025 150)
  lightGround at oklch(24% 0.035 155)
}

theme questLog {
  var canvasL    = 0.95
  var canvasC    = 0.03
  var canvasH    = 82
  var brandL     = 0.45
  var brandC     = 0.14
  var brandH     = 32
  var stepL      = -0.045
  var hoverStepL = -0.06
  var textL      = 0.23
  var mutedL     = 0.43
  var borderL    = 0.54
  var onAccentL  = 0.96
  var accentC    = 0.13
  var accentDH   = 175
  var cursorDH   = -55
  var chipL      = 0.87
  var chipC      = 0.04
  var chipH      = 78
  var chipTextL  = 0.22
  var skyL       = 0.97
  var groundL    = 0.72
  canvas      at oklch(95% 0.03 82)
  brand       at oklch(45% 0.14 32)
  readingGray at oklch(30% 0.025 68)
  surface1    at oklch(90.5% 0.03 86)
  surface2    at oklch(86% 0.03 90)
  text        at oklch(23% 0.025 68)
  textMuted   at oklch(43% 0.025 68)
  border      at oklch(54% 0.05 32)
  brandHover  at oklch(39% 0.13 32)
  accent      at oklch(45% 0.13 207)
  onAccent    at oklch(96% 0.02 82)
  link        at oklch(45% 0.14 32)
  danger      at oklch(46% 0.16 24)
  warning     at oklch(46% 0.12 68)
  success     at oklch(46% 0.13 150)
  chip        at oklch(87% 0.04 78)
  chipText    at oklch(22% 0.02 68)
  cubeBase    at oklch(46% 0.08 32)
  cubeDim     at oklch(58% 0.03 68)
  cubeCursor  at oklch(45% 0.12 337)
  lightSky    at oklch(97% 0.015 82)
  lightGround at oklch(72% 0.025 82)
}

theme powerUp {
  var canvasL    = 0.95
  var canvasC    = 0.028
  var canvasH    = 162
  var brandL     = 0.46
  var brandC     = 0.18
  var brandH     = 352
  var stepL      = -0.045
  var hoverStepL = -0.06
  var textL      = 0.22
  var mutedL     = 0.43
  var borderL    = 0.54
  var onAccentL  = 0.96
  var accentC    = 0.14
  var accentDH   = -52
  var cursorDH   = -140
  var chipL      = 0.87
  var chipC      = 0.035
  var chipH      = 155
  var chipTextL  = 0.22
  var skyL       = 0.97
  var groundL    = 0.72
  canvas      at oklch(95% 0.028 162)
  brand       at oklch(46% 0.18 352)
  readingGray at oklch(30% 0.025 168)
  surface1    at oklch(90.5% 0.028 166)
  surface2    at oklch(86% 0.028 170)
  text        at oklch(22% 0.025 168)
  textMuted   at oklch(43% 0.025 168)
  border      at oklch(54% 0.05 352)
  brandHover  at oklch(40% 0.16 352)
  accent      at oklch(46% 0.14 300)
  onAccent    at oklch(96% 0.02 162)
  link        at oklch(46% 0.18 352)
  danger      at oklch(46% 0.17 24)
  warning     at oklch(46% 0.12 68)
  success     at oklch(46% 0.14 150)
  chip        at oklch(87% 0.035 155)
  chipText    at oklch(22% 0.02 168)
  cubeBase    at oklch(46% 0.08 352)
  cubeDim     at oklch(58% 0.03 168)
  cubeCursor  at oklch(46% 0.13 212)
  lightSky    at oklch(97% 0.015 162)
  lightGround at oklch(72% 0.025 162)
}

solver gauss-newton iterations 250 tolerance 1e-6`,

  preview: {
    html: `<h2>Troggle 4³</h2>
<p>Find words in a 3D cube of letters. <span class="muted">3:00 remaining</span></p>
<div class="card"><b>surface1</b><div class="card"><b>surface2</b></div></div>
<p><span class="btn">Play</span> <span class="badge">Accent</span> <span class="chip">Q</span></p>`,
    css: `body { margin: 0; padding: 20px; font: 14px/1.5 system-ui, sans-serif; background: var(--color-canvas); color: var(--color-text); }
.muted { color: var(--color-text-muted); }
.card { background: var(--color-surface-1); border: 1px solid var(--color-border); border-radius: 8px; padding: 12px; margin: 12px 0; }
.card .card { background: var(--color-surface-2); }
.btn { display: inline-block; background: var(--color-brand); color: var(--color-on-accent); border-radius: 6px; padding: 6px 12px; font-weight: 700; }
.badge { display: inline-block; background: var(--color-accent); color: var(--color-on-accent); border-radius: 6px; padding: 6px 12px; font-weight: 700; }
.chip { display: inline-block; background: var(--color-chip); color: var(--color-chip-text); border-radius: 6px; padding: 4px 10px; font-weight: 800; }`,
  },
};

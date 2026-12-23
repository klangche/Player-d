# Mixer screen design

Date: 2026-12-18. Guide: `mankidev/antialgorithm` (MIT). The screen is
`/mixer` in the WebGUI; the code is `web/src/screens/Mixer.tsx` and the
styles are at the end of `web/src/styles.css`. Test build screenshot:
[images/gui-mixer.png](images/gui-mixer.png).

Update 2026-12-23: the screen keeps the matrix field, but uses the
app's own colours, type and corner radius in light and dark, so it
reads as one product with the other screens. The dark board and copper
palette described below are replaced.

## The default and why it is not used

The first design that comes to mind is a dark studio dashboard: a left
sidebar, a row of channel cards, a grid of rounded panels, one amber
accent on gray, and a table for the matrix. It could belong to any audio
product. It also hides the one thing this screen is for: a 256 x 256
field of junctions.

## The move

The screen is the patch field itself. A Dante device is a terminal block
with 256 inputs and 256 outputs; a route is one copper pad at a junction
on a dark board. The page is a dark instrument panel inside the light or
dark app, not a set of cards.

The reason comes from this project: the zone app already has one Dante
device with up to 256 RX and 256 TX channels, and the mixer is a matrix
of single crosspoints. A table about that matrix adds a layer between
the user and the signal. The field removes it.

## Layout

- Header: a small kicker, a very large `Mixer` word, and a readout line
  with inputs, outputs, sample rate, route count and zone count.
- Field: a 32 x 32 window of the matrix with sticky `IN` row labels and
  `OUT` column numbers. A pager moves the window in blocks of 32.
- Junction panel: the selected `IN n -> OUT m`, its level in dB, a
  fader, mute, 1 dB steps and connect or disconnect.
- Map: one small square per 32-channel block, with a dot when the block
  has routes. Click a block to move the field there.
- Patch list: every route as `IN n -> OUT m`, its level and the output
  name. Click a row to jump to that junction.

On a wide screen the field is on the left and the panels are on the
right. On a narrow screen the panels sit below the field.

## Color, type and state

- Ground: green-black board (`#0c1310`), panels one step lighter.
- Signal: copper (`#e28f55`). A routed junction is a filled copper pad.
  A muted route is a hollow dashed pad. An open junction is a small dark
  dot. The state is the shape and fill, not a color swap.
- Text: bone white for values, gray-green for labels.
- Type: one monospace stack for the whole screen, like an instrument.
  The title is poster scale; the readouts are small and exact.
- No shadows, no rounded cards, no glow. The grid and the pads carry the
  look.

## Interaction

- Click a junction to select it. The row and column light up.
- An open junction shows `Connect at -12 dB`. A routed junction shows
  the fader and `Disconnect route`.
- Slider moves save after 250 ms to `PUT /api/mixer`; the screen shows
  `Saving...`, `Saved in the zone app` or the error.
- Each route is capped by the master level of the zone that owns its
  output. The header shows the zone count so the multi-zone layout is
  visible.
- The matrix is a real grid of buttons with labels and titles. The map
  and patch list give keyboard and screen reader users a second way to
  reach any junction.

## What is mock and what is not

- Live mode reads `GET /api/mixer` and writes `PUT /api/mixer`. The
  audio loop reads the matrix on the next block.
- Test build (zone app not reachable): the screen shows a 256 x 256 mock
  desk with routes in several blocks and one mock zone. It says `Mock
  desk` and `Local only`; changes stay in the browser.
- Not verified on real Dante hardware: the matrix math is unit tested,
  but no audio has passed through Inferno in this change.

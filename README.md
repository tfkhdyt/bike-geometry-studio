# Bike Geometry Studio

A client-side Svelte app that draws bike frame geometry against a rider, guesses the fork offset, and animates a pedaling rider in side view.

## Run it

```bash
npm install
npm run dev
```

Other scripts:

```bash
npm test        # Vitest unit tests
npm run check   # svelte-check and TypeScript for Vite config
npm run build   # static output in dist/
npm run preview # preview the production build
```

The production build uses relative asset paths, so `dist/` works from any static host path.

## Features

- 14 signed-off inputs: 12 bike geometry values and 2 rider values, grouped as Frame, Cockpit, Drivetrain, and Rider.
- Presets: Road race, Endurance, and Gravel. Each preset sets geometry, rider, and advanced assumptions.
- Edits switch the active label to Custom.
- Metric and imperial display. Values round-trip through canonical millimetres.
- Advanced assumptions for wheel standard, tire width, fork length, hood offsets, and saddle height and fore/aft overrides. Saddle fore/aft defaults to KOPS (knee over pedal spindle). Saddle height stops at the height where the leg is straight at the bottom pedal.
- Solved fork offset, wheel radius, stack, and reach.
- Inline SVG side elevation with wheels, frame, fork, drivetrain, drop bar, saddle, ground line, and dimension callouts.
- Fixed drawing frame and scale. Changing inputs, rider size, callouts, presets, or comparison side never rescales the bike or rider. Editor and comparison drawings share the same pixel scale at each layout width, and slots A and B always render at identical scale.
- Sticky side elevation on desktop. The stage stays 16 px from the top while you scroll the controls, including the expanded Advanced assumptions panel.
- Populated fit cards: bar drop, saddle-to-hood reach, knee angle at bottom, hip angle at top, back angle, elbow angle, saddle height, and saddle fore/aft.
- Saddle height equals the distance from saddle top to the heel resting on the 6 o'clock pedal. The pedaling animation instead places the metatarsal (ball of the foot) on top of the pedal at every crank angle.
- Saddle fore/aft shifts the saddle horizontally from the seat tube axis. By default it solves to KOPS: the knee sits over the pedal spindle with the forward crank horizontal at 3 o'clock and the metatarsal on the pedal.
- Pedaling animation with play/pause, cadence from 40 to 120 rpm, and a crank angle scrubber.
- URL state for sharing. The exact default setup uses a clean URL.
- Saved compare slots A and B. Save two setups, compare both drawings, and view an input, assumption, and outcome diff table. Saved slots persist in this browser's local storage.
- Soft amber hints for values outside common ranges. Geometry failures show a clear error panel instead of a broken drawing.
- Respects `prefers-reduced-motion` by starting paused.

## Conventions and formulas

### Geometry model

All coordinates use the bottom bracket (BB) centre as the origin, with x forward and y up.

- **BB offset** is treated as **BB drop**: the vertical distance from the wheel axle line down to the BB centre.
- **Wheel radius** = bead seat diameter / 2 + tire width. Example: 700c with a 28 mm tire = 622 / 2 + 28 = 339 mm.
- **Wheel standards**: 700c / 29 in (622 mm), 650b / 27.5 in (584 mm), and 26 in (559 mm).
- **Head tube angle** and **seat tube angle** are measured from horizontal.
- **Stem angle** is rise from a line square to the steerer. Positive values point up. Typical values are -6° and +6°.
- **Effective top tube** follows the standard fit definition: reach + stack / tan(seat tube angle).
- **Chainstay** is measured from the BB centre to the rear axle. Its horizontal projection is `sqrt(chainstay^2 - bbDrop^2)`.
- **Wheelbase** is the horizontal distance between axle centres. Front centre = wheelbase - horizontal chainstay projection.
- **Fork offset** is solved after fixing fork axle-to-crown length:

```text
C = frontCentre - (forkLength + headTubeLength) * cos(HTA)
    + (bbDrop + (forkLength + headTubeLength) * sin(HTA)) * cot(STA)
forkOffset = (C - effectiveTopTube) / (sin(HTA) + cos(HTA) * cot(STA))
stack = bbDrop + (forkLength + headTubeLength) * sin(HTA) - forkOffset * cos(HTA)
reach = frontCentre - (forkLength + headTubeLength) * cos(HTA) - forkOffset * sin(HTA)
```

An offset outside 40-60 mm shows an amber note. Offsets outside -25 to 125 mm are not drawn.

- **Spacers** sit on the steering axis between the head tube top and the stem clamp.
- **Stem** clamps at the steerer and points at `90 - HTA + stemAngle` degrees from horizontal.
- **Hood contact** is the bar clamp plus the hood forward offset and hood rise.

### Fixed drawing frame and scale

Every `BikeCanvas` uses the same world frame and SVG viewBox:

```text
x: -940 mm to 1300 mm (relative to the BB)
y: -455 mm to 1945 mm (relative to the BB)
viewBox: -940 -1945 2240 2400
```

The frame covers the input limits, including dimension labels below the ground line. The viewBox is a constant, so these actions never change the scale:

- Editing frame, cockpit, drivetrain, or rider values
- Switching presets or loading a saved slot
- Toggling Dimensions callouts
- Changing between editor and A/B comparison views

The SVG keeps `preserveAspectRatio="xMidYMid meet"`. Editor and comparison canvases use the same height rules at every breakpoint, so their pixel scale matches on desktop, tablet, and mobile. Slots A and B sit in equal-width grid columns with equal canvas heights and the same fixed viewBox, so they always render at identical scale. Only the browser viewport size changes the overall on-screen size.

### Editor layout and sticky stage

On desktop (viewport width 941 px or more and height 600 px or more):

- Controls sit in the left column. The side-elevation stage sits in the right column.
- `.stage-card` uses `position: sticky; top: 16px`, and `.visual-panel` stretches to the workspace height. The stage stays pinned while you scroll the full controls column, then releases at the end of the workspace.
- Fit cards sit below the workspace at full page width, so they never slide behind the sticky stage. As the workspace ends, the stage scrolls away and the fit cards enter below it.
- Canvas height uses `min(46vw, 100vh - 170px)` within its clamp on desktop, so the sticky stage fits inside the viewport. Editor and comparison canvases use the same height rules, so scale parity is unchanged.
- Below 941 px width, the workspace stacks into one column and sticky positioning is off.

### Saddle height and fore/aft

Saddle height is the straight-line distance from the saddle top to the heel resting on top of the 6 o'clock pedal. By default it equals the rider's inseam.

The pedal platform top sits `PEDAL_STACK = 12 mm` above the pedal spindle. At 6 o'clock with the heel on the pedal, the heel contact point is `(0, -crankLength + PEDAL_STACK)` relative to the BB. The saddle top sits horizontally offset by `foreAft` from the seat tube axis, with positive values forward. At seat-tube distance `s` from the BB:

```text
C = crankLength - PEDAL_STACK
S(s) = (-s * cos(STA) + foreAft, s * sin(STA))
|S(s) - (0, -C)| = saddleHeight
s = foreAft * cos(STA) - C * sin(STA) + sqrt(saddleHeight^2 - (C * cos(STA) + foreAft * sin(STA))^2)
```

If the radicand is not positive, the app stops with a saddle height and fore/aft error. If `s` is below the seat tube top, the app stops and explains that the saddle cannot sit inside the frame.

The Advanced assumptions panel can override saddle height. The override stops following inseam until you press Auto (inseam) or Reset. The saddle height is capped where the leg reaches the 6 o'clock pedal with a straight knee (180°). The cap uses the rider's leg lengths, seat tube angle, crank length, and effective saddle fore/aft. If fore/aft follows KOPS, the cap and KOPS offset solve together. The slider, number field, URL decode, and saved compare summary all respect this cap.

The Advanced assumptions panel can also override saddle fore/aft. By default, saddle fore/aft solves to KOPS: the knee sits over the pedal spindle with the forward crank horizontal at 3 o'clock (crank angle 0) and the metatarsal on the pedal. The solve keeps the saddle-height constraint and finds the offset where the knee x-coordinate equals the pedal spindle x-coordinate. A manual override stops following KOPS until you press KOPS (auto) or Reset.

### Rider model and foot contact

Rider dimensions derive from height (H) and inseam (I):

| Segment | Formula |
| --- | --- |
| Torso | 0.32 x H |
| Thigh | 0.53 x I |
| Shin | 0.52 x I |
| Upper arm | 0.17 x H |
| Forearm | 0.16 x H |
| Hip joint | 0.008 x H forward and 0.046 x H above saddle top |
| Foot length | 0.148 x H |
| Heel behind ankle | 0.24 x foot length |
| Metatarsal (ball of foot) ahead of ankle | 0.42 x foot length |
| Toe ahead of metatarsal | 0.34 x foot length |
| Ankle height above sole | 0.038 x H |
| Head radius | 0.058 x H |

Two foot placements use the same foot dimensions:

- **Saddle-height reference, heel on pedal**: the heel sole point rests on the pedal platform top. The ankle sits `heelBack` ahead of the pedal spindle and `PEDAL_STACK + ankleHeight` above it.
- **Riding and pedaling pose, metatarsal on pedal**: the metatarsal sole point rests on the pedal platform top. The ankle sits `metatarsalAhead` behind the pedal spindle and `PEDAL_STACK + ankleHeight` above it. The heel trails behind the pedal.

The pedaling animation keeps the sole horizontal and places the metatarsal directly over the pedal spindle at every crank angle. Fit cards use this riding pose. The saddle-height calculation uses the heel-on-pedal reference, so inseam equals saddle-top to heel-on-pedal distance while the animation shows the ball of the foot on the pedal. KOPS uses the riding pose at crank angle 0 (3 o'clock) and solves saddle fore/aft until the knee sits over the pedal spindle.

Knees and elbows use planar two-bone inverse kinematics. The near leg follows the crank; the far leg follows the opposite crank angle and draws in a lighter tone.

Shoulder position is a posture estimate. The solver scans back angles from 5° to 85° and minimises distance from a 42° back angle and a 155° elbow angle, subject to arm reach. If the hoods are out of reach, the arms draw straight and the fit card explains why.

### Fit ranges

| Metric | Common range |
| --- | --- |
| Knee angle at bottom of stroke | 140° to 150° |
| Hip angle at top of stroke | 45° to 80° |
| Back angle from horizontal | 30° to 55° |
| Elbow angle | 140° to 170° |
| Bar drop | 0 to 100 mm |

Knee and elbow angles are included angles where 180° is straight. A negative bar drop means the bars sit above the saddle. Saddle height, saddle fore/aft, and saddle-to-hood reach have no range.

Fit numbers are estimates from 2D geometry and generic body proportions. They are not medical or professional bike-fit advice.

### Animation

- Cadence: 80 rpm by default, adjustable from 40 to 120 rpm.
- Crank angle: 0° forward, 90° bottom, 180° back, 270° top. Dragging the scrubber pauses playback.
- Foot contact: metatarsal on top of the pedal, sole kept horizontal, heel behind the pedal.
- Wheel spin uses a decorative 50/17 gear ratio relative to crank rotation. It does not simulate speed or gearing.
- The URL stores bike setup only. Animation state is not saved.

## Presets

| Preset | Seat tube | STA | Head tube | HTA | ETT | BB drop | Chainstay | Wheelbase | Stem | Spacers | Crank | Rider |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Road race | 560 | 73.5° | 150 | 73° | 555 | 70 | 410 | 990 | 100 mm, -6° | 20 | 172.5 | 175 cm, 81 cm inseam |
| Endurance | 540 | 73.5° | 170 | 72.5° | 550 | 75 | 415 | 1000 | 100 mm, +6° | 30 | 172.5 | 172 cm, 80 cm inseam |
| Gravel | 550 | 73.5° | 170 | 71.5° | 565 | 80 | 430 | 1030 | 90 mm, +6° | 30 | 172.5 | 178 cm, 83 cm inseam |

Lengths are in mm unless noted. Road race and Endurance use 700c with 28 mm tires and a 370 mm fork. Gravel uses 700c with 40 mm tires and a 395 mm fork.

## Saving and comparing setups

The Compare bar above the workspace saves up to two setup snapshots:

1. Set up the bike and rider, then press **Save current** in slot **A**.
2. Change any inputs or choose another preset, then press **Save current** in slot **B**.
3. Press **Compare A + B** to open the comparison view.

Each slot stores all 12 frame and cockpit inputs, the 2 rider inputs, the advanced assumptions, and any saddle height or saddle fore/aft override. The active unit system is not stored with a slot; the comparison always renders in the current display units.

- **Slots:** A filled slot has **Load**, **Replace**, and clear actions. **Load** copies the snapshot into the editor. **Replace** overwrites the slot with the current editor setup. Clear removes the slot.
- **Save gating:** **Save current** and **Replace** are disabled while the current editor setup has a geometry error. Previously saved valid slots can still be compared.
- **Persistence:** Slots survive reloads through `localStorage` under `bike-geometry-studio.compare.v1`. They are local to this browser and are not included in Copy link URLs. Reset resets the editor setup only; it does not clear saved slots.
- **Compare view:** Both drawings share one fixed world frame, the same canvas height, one playback toolbar, crank angle, cadence, and Dimensions toggle. The two setups therefore render at identical scale. Each drawing has its own **Edit A** or **Edit B** button, which loads that snapshot into the editor and returns to editing.
- **Tables:** Three tables compare **Frame and rider inputs** (14 rows), **Assumptions** (5 rows), and **Solved geometry and fit** (12 rows). Each row shows A, B, and delta (B minus A) in the active display units. Changed rows are highlighted; unchanged rows show "same".
- **Errors:** If a stored snapshot no longer solves, its drawing shows an error panel, the solved outcome rows show `n/a`, and the other snapshot still renders its drawing.

## Project layout

```text
src/
  App.svelte                     Page layout, state, controls, URL and storage sync
  app.css                        Design tokens, layout, SVG styles, responsive rules
  main.ts                        Font and stylesheet imports, mount
  lib/
    geometry.ts                  Frame types, limits, wheel standards, solver, saddle fore/aft
    fit.ts                       Body model, IK, pose, fit metrics, KOPS solver, saddle height cap
    setup.ts                     Presets, setup state, preset matching, fore/aft resolution
    compare.ts                   Saved slots, validation, storage parsing, compare sides
    units.ts                     Display specs, converters, formatters
    urlState.ts                  Query string encode and decode
    components/
      BikeCanvas.svelte          SVG bike, rider, callouts
      CompareView.svelte         A/B drawings, shared playback, comparison tables
      PlaybackToolbar.svelte     Shared play, cadence, and crank angle controls
      FitCards.svelte            Fit metric cards
      InputField.svelte          Number field, slider, validation
      Icon.svelte                Inline icons
    *.test.ts                    Geometry, fit, units, URL, and compare tests
```

# Bike Geometry Studio

A client-side Svelte app that draws bike frame geometry against a rider, guesses the fork offset, and animates a pedaling rider in side view.

## Run it

```bash
pnpm install
pnpm dev
```

Requires Node 22.12 or later.

Other scripts:

```bash
pnpm test        # Vitest unit and component tests
pnpm run check   # svelte-check and TypeScript for config files
pnpm run build   # build Cloudflare Build Output in .cloudflare/output/
pnpm run preview # preview the production build in the Workers runtime
pnpm run deploy  # build and deploy to Cloudflare Workers
```

The production build uses relative asset paths, so the built HTML and client assets work from any static host path.

### Deploy to Cloudflare

The project uses the Cloudflare Vite plugin. `cloudflare.config.ts` configures an assets-only Worker with a single-page application fallback.

```bash
pnpm exec cf auth login # once per machine
pnpm run deploy
```

The deploy script runs `cf deploy`, which builds the app and deploys the Worker named `bike-geometry-studio`. To check the build and deployment output without publishing it, run `pnpm exec cf deploy --dry-run`. You do not need to sign in for a dry run.

## Features

- 13 signed-off bike inputs grouped as Frame, Cockpit, and Drivetrain, plus a global rider setting for height and inseam in the site header.
- No predefined setups. Every configuration is a custom current setup, and a fresh load starts from a baseline numeric setup. The global rider defaults to 175 cm height and 81 cm inseam.
- Global rider button in the header shows the current height and inseam and opens a popover with the two inputs. It stays visible in the editor and compare views, closes on Escape, the close button, or a click outside, and shows an error indicator if a rider value is invalid.
- Saved setups: name and store the current bike setup in this browser, then load, update, rename, or delete saved entries from the Setups bar. Saved setups do not include the global rider.
- Unsaved changes indicator appears when a loaded saved setup is edited. Unit changes and global rider changes do not count as unsaved changes.
- Metric and imperial display. Values round-trip through canonical millimetres.
- Advanced assumptions for wheel standard, tire width, headset lower stack, hood offsets, and saddle height and fore/aft overrides. Saddle fore/aft defaults to KOPS (knee over pedal spindle). Saddle height stops at the height where the leg is straight at the bottom pedal for the active global rider. A stored override above that cap shows the clamped value and a hint without rewriting the setup.
- Frame stack and frame reach inputs. Solved fork length (axle to crown), fork offset, effective top tube, and wheel radius.
- Inline SVG side elevation with wheels, frame, fork, drivetrain, drop bar, saddle, ground line, and dimension callouts.
- Fixed drawing frame and scale. Changing inputs, rider size, callouts, saved setup, or comparison side never rescales the bike or rider. Editor and comparison drawings share the same pixel scale at each layout width, and sides A and B always render at identical scale.
- Sticky side elevation on desktop. The stage stays 16 px from the top while you scroll the controls, including the expanded Advanced assumptions panel.
- Populated fit cards: bar drop, saddle-to-hood reach, knee angle at bottom, hip angle at top, back angle, elbow angle, saddle height, and saddle fore/aft.
- Saddle height is the distance from the saddle top to the BB centre. Its default follows the global rider's inseam, solved so the distance from saddle top to the heel resting on the 6 o'clock pedal equals the inseam. The pedaling animation instead places the metatarsal (ball of the foot) on top of the pedal at every crank angle.
- Saddle fore/aft shifts the saddle horizontally from the seat tube axis. By default it solves to KOPS: the knee sits over the pedal spindle with the forward crank horizontal at 3 o'clock and the metatarsal on the pedal.
- Pedaling animation with play/pause, cadence from 40 to 120 rpm, and a crank angle scrubber.
- URL state for sharing the current bike setup. The exact baseline setup uses a clean URL. Saved setup names, the saved setup library, and global rider height and inseam stay out of the URL. Legacy height and inseam query parameters are ignored.
- Saved setup library persisted in this browser's local storage. Existing compare A and B slots migrate once to saved setups named "Setup A" and "Setup B".
- Global rider persisted in this browser's local storage under a separate versioned key. Only valid rider values are written, so a reload recovers the last valid rider. Reset keeps the global rider and active display units.
- Compare setups button opens a chooser for two distinct saved setups, then shows both drawings and an input, assumption, and outcome diff table. Both compare sides use the single global rider, and changes to the global rider update the comparison live.
- Compare preview modes: Side by side and Switch preview. Switch preview shows one drawing at a time and morphs from Setup A to Setup B or back over 600 ms, including resolved saddle position and wheel diameter while keeping the single global rider. Reduced-motion preference switches instantly.
- Switch preview difference emphasis: **Emphasize changes** is on by default. It shows the other setup as a faint ghost and draws A-to-B arrows at tracked frame and rider points. Arrows are magnified 4x for visibility while labels show the true distance in the active units. The main drawing keeps its true shape, fixed drawing frame, and scale.
- Soft amber hints for values outside common ranges. Geometry failures show a clear error panel instead of a broken drawing.
- Respects `prefers-reduced-motion` by starting paused.

## Conventions and formulas

### Geometry model

All coordinates use the bottom bracket (BB) centre as the origin, with x forward and y up.

- **BB drop** (also called **BB offset**): the vertical distance from the wheel axle line down to the BB centre.
- **Wheel radius** = bead seat diameter / 2 + tire width. Example: 700c with a 28 mm tire = 622 / 2 + 28 = 339 mm.
- **Wheel standards**: 700c / 29 in (622 mm), 650b / 27.5 in (584 mm), and 26 in (559 mm).
- **Head tube angle** and **seat tube angle** are measured from horizontal.
- **Stem angle** is rise from a line square to the steerer. Positive values point up. Typical values are -6° and +6°.
- **Frame stack** and **frame reach** are measured from the BB centre to the head tube top centre: stack vertically and reach horizontally. Frame stack input range is 400 to 750 mm; frame reach input range is 300 to 550 mm.
- **Effective top tube** is solved from frame reach, frame stack, and seat tube angle: `frameReach + frameStack / tan(seatTubeAngle)`.
- **Chainstay** is measured from the BB centre to the rear axle. Its horizontal projection is `sqrt(chainstay^2 - bbDrop^2)`.
- **Wheelbase** is the horizontal distance between axle centres. Front centre = wheelbase - horizontal chainstay projection.
- **Fork length** and **fork offset** are solved together from frame stack and frame reach, using the front axle at `(frontCentre, bbDrop)` on the steering axis:

```text
X = cos(HTA) * (frontCentre - frameReach) + sin(HTA) * (frameStack - bbDrop)
effectiveForkLength = X - headTubeLength
forkLength = effectiveForkLength - headsetLowerStack
forkOffset = sin(HTA) * (frontCentre - frameReach) - cos(HTA) * (frameStack - bbDrop)
```

`effectiveForkLength` is measured from the frame head tube bottom to the fork axle projection. Actual axle-to-crown `forkLength` starts at the fork crown, which sits below the head tube bottom by `headsetLowerStack`. Headset lower stack input range is 0 to 30 mm with a 0.5 mm step. Default is 0 mm.

An offset outside 40-60 mm shows an amber note. Offsets outside -25 to 125 mm are not drawn. A solved fork length outside 330 to 480 mm shows an amber note. A non-positive solved fork length is an error.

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

- Editing frame, cockpit, drivetrain, or global rider values
- Loading a saved setup or saving a new one
- Toggling Dimensions callouts
- Changing between editor, Side by side, and Switch preview views

The SVG keeps `preserveAspectRatio="xMidYMid meet"`. Editor and comparison canvases use the same height rules at every breakpoint, so their pixel scale matches on desktop, tablet, and mobile. Sides A and B in Side by side view sit in equal-width grid columns with equal canvas heights and the same fixed viewBox, so they always render at identical scale. Only the browser viewport size changes the overall on-screen size.

Comparison drawings shift vertically so every ground line sits on one shared ground anchor inside the fixed viewBox. The ground is the vertical datum in Side by side and Switch preview, so differences in wheel radius, tire width, and BB drop show as height above the same ground line. The shift never changes scale or the fixed frame.

### Editor layout and sticky stage

On desktop (viewport width 941 px or more and height 600 px or more):

- Controls sit in the left column. The side-elevation stage sits in the right column.
- `.stage-card` uses `position: sticky; top: 16px`, and `.visual-panel` stretches to the workspace height. The stage stays pinned while you scroll the full controls column, then releases at the end of the workspace.
- Fit cards sit below the workspace at full page width, so they never slide behind the sticky stage. As the workspace ends, the stage scrolls away and the fit cards enter below it.
- Canvas height uses `min(46vw, 100vh - 170px)` within its clamp on desktop, so the sticky stage fits inside the viewport. Editor and comparison canvases use the same height rules, so scale parity is unchanged.
- Below 941 px width, the workspace stacks into one column and sticky positioning is off.

### Saddle height and fore/aft

Saddle height is the straight-line distance from the BB centre to the saddle top, `sqrt(saddleTop.x^2 + saddleTop.y^2)`. This is the value shown and edited in Advanced assumptions, the fit card, the compare table, and saved setup summaries.

By default, saddle height follows the global rider's inseam. The default solve places the saddle top so the distance from the saddle top to the heel resting on the 6 o'clock pedal equals the inseam, then converts that position to the BB-centre distance.

The pedal platform top sits `PEDAL_STACK = 12 mm` above the pedal spindle. At 6 o'clock with the heel on the pedal, the heel contact point is `(0, -crankLength + PEDAL_STACK)` relative to the BB. The saddle top sits horizontally offset by `foreAft` from the seat tube axis, with positive values forward. At seat-tube distance `s` from the BB:

```text
S(s) = (-s * cos(STA) + foreAft, s * sin(STA))
|S(s)| = saddleHeight
s = foreAft * cos(STA) + sqrt(saddleHeight^2 - (foreAft * sin(STA))^2)
```

For the default from inseam, `C = crankLength - PEDAL_STACK` and the heel reference is `(0, -C)`. The default saddle position solves `|S(s) - (0, -C)| = inseam`, and then `saddleHeight = |S(s)|`.

If the radicand is not positive, the app stops with a saddle height and fore/aft error. If `s` is below the seat tube top, the app stops and explains that the saddle cannot sit inside the frame.

The Advanced assumptions panel can override saddle height. The override is a BB-centre distance and stops following inseam until you press Auto (inseam) or Reset. The saddle height is capped where the leg reaches the 6 o'clock pedal with a straight knee (180°). The cap uses the global rider's leg lengths, seat tube angle, crank length, and effective saddle fore/aft. If fore/aft follows KOPS, the cap and KOPS offset solve together. Each setup stores its own manual saddle height and fore/aft overrides. When the active global rider changes, a stored saddle height override is not rewritten; the effective drawn and solved value clamps to the current rider's cap, the Saddle height field shows that clamped value, and the hint names the stored override. Share URLs accept any `saddleHeight` inside the field limits and clamp it at runtime, so a tall rider's override survives opening a link with a shorter global rider. Saved setup summaries calculate the capped saddle height with the active global rider.

The Advanced assumptions panel can also override saddle fore/aft. By default, saddle fore/aft solves to KOPS: the knee sits over the pedal spindle with the forward crank horizontal at 3 o'clock (crank angle 0) and the metatarsal on the pedal. The solve keeps the saddle-height constraint and finds the offset where the knee x-coordinate equals the pedal spindle x-coordinate. A manual override stops following KOPS until you press KOPS (auto) or Reset. KOPS uses the active global rider.

### Rider model and foot contact

The global rider setting holds rider height and inseam. Rider dimensions derive from height (H) and inseam (I):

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

The pedaling animation keeps the sole horizontal and places the metatarsal directly over the pedal spindle at every crank angle. Fit cards use this riding pose. The default saddle height uses the heel-on-pedal reference, so the default inseam equals saddle-top to heel-on-pedal distance while the animation shows the ball of the foot on the pedal. The saddle height value itself is the saddle-top to BB-centre distance. KOPS uses the riding pose at crank angle 0 (3 o'clock) and solves saddle fore/aft until the knee sits over the pedal spindle.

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
- The URL stores the current bike setup values only. Saved setup names, the saved setup library, global rider height and inseam, and animation state are not saved in the URL.

## Global rider

Rider height and inseam live outside setups as one global setting for the workspace.

- **Control:** The header button next to the Metric/Imperial toggle shows the current height and inseam, for example `175 cm / 81 cm`, and opens a popover with Rider height and Inseam length inputs. The button and popover stay available in the editor and compare views.
- **Persistence:** Valid global rider values persist under `localStorage` key `bike-geometry-studio.rider.v1` as `{ "v": 1, "height": mm, "inseam": mm }`. Invalid values are not written, so a reload restores the last valid rider. The stored rider loads on reload even with a clean URL.
- **Migration seed:** When upgrading without a `rider.v1` entry, migration seeds the global rider from the active saved setup's legacy rider (using `editor.v1` active id, if valid), otherwise the first valid legacy saved setup's rider, otherwise the baseline 175 cm / 81 cm.
- **Reset:** Reset restores the baseline current setup and keeps the active display units and global rider.

## Baseline setup

There are no predefined named setups. A fresh load with no URL parameters starts an unnamed current setup from these baseline values:

| Group | Baseline values |
| --- | --- |
| Frame | Seat tube 560 mm, STA 73.5°, head tube 150 mm, HTA 73°, frame stack 554.1 mm, frame reach 390.9 mm, BB drop 70 mm, chainstay 410 mm, wheelbase 990 mm |
| Cockpit | Stem 100 mm at -6°, spacer 20 mm |
| Drivetrain | Crank 172.5 mm |
| Assumptions | 700c, tire 28 mm, headset lower stack 0 mm, hood 70 mm forward, 10 mm rise |

The global rider baseline is height 175 cm and inseam 81 cm. A fresh load uses the stored global rider when one exists, otherwise the baseline.

Reset restores these baseline setup values, keeps the active display units and global rider, clears the active saved setup name, and keeps the saved setup library.

## Setups and comparison

The Setups bar above the workspace manages the current setup and the saved setup library.

- **Current setup:** The label shows the active saved setup name or "Current setup". An "Unsaved changes" badge appears when an active saved setup differs from its stored snapshot. Toggling units or changing the global rider does not count as an unsaved change.
- **Update setup:** Overwrites the active saved setup with the current values while keeping its id and name. It is enabled only when an active saved setup exists, the current setup has unsaved changes, and geometry is valid. Saving changes back to a loaded setup requires this explicit action.
- **Revert changes:** Discards unsaved edits to the active saved setup and restores its stored values while keeping the active display units and global rider. It is enabled only when an active saved setup exists and the current setup has unsaved changes.
- **Save as new setup:** Opens an inline dialog with an autofocus name field. Enter saves and Escape cancels. Names trim whitespace, stay non-empty, are unique ignoring case, and allow up to 60 characters. Save is disabled while the current setup has a geometry error, independent of global rider validity. A successful save creates a new setup entry, makes it active, and clears the unsaved badge. Editing a loaded setup never updates it silently.
- **Saved setup dropdown:** Lists saved setups alphabetically ignoring case. Selecting an entry only picks it; it does not change the editor. **Load** applies the picked setup to the editor, **Rename** edits its name with the same validation, and **Delete** removes it. When the current setup is unnamed with no picked entry, the dropdown shows a placeholder.
- **Confirmations:** Load asks for confirmation when the active saved setup has unsaved edits or when the current unnamed setup differs from the baseline. Delete always asks for confirmation. Reset stays immediate. Rename and Save validate inline.
- **Deleting the active setup:** Removes the saved entry, clears the active identity, and leaves the current editor values as an unnamed current setup.
- **Storage:** Saved setups persist through `localStorage` under `bike-geometry-studio.setups.v3`. Each saved setup stores all 13 frame and cockpit inputs, advanced assumptions, and saddle height and fore/aft overrides. The global rider and active unit system are not stored with a saved setup; loading and comparing use the current global rider and display units.
- **Migration:** On first load without the new key, `setups.v2`, `setups.v1`, and legacy `compare.v1` data migrate once. Old effective top tube and fork length values become frame stack and frame reach. Legacy compare slots A and B become saved setups named "Setup A" and "Setup B". Rider fields are dropped from saved setups; if `rider.v1` is absent, the global rider is seeded from the active saved setup's legacy rider (using `editor.v1` active id, if valid), otherwise the first valid legacy saved setup's rider, otherwise the baseline. Old keys are removed after migration.
- **URL migration:** New share URLs encode `stack` and `reach` instead of `topTube` and `fork`, and omit `height` and `inseam`. Old URLs with `topTube` and `fork` still decode by solving stack and reach from those old values. Legacy `height` and `inseam` query parameters are ignored so shared links keep the viewer's global rider.
- **Active identity after reload:** The active saved setup id and last URL search are stored under `bike-geometry-studio.editor.v1`. On reload, the active identity is restored only when the URL search matches that stored search. Shared links and new tabs otherwise load values as an unnamed current setup.
- **Compare chooser:** **Compare setups** stays disabled until at least two saved setups exist. It opens a picker for Setup A and Setup B. Setup A defaults to the active saved setup when possible, otherwise the first saved setup; Setup B defaults to the first different saved setup. Compare requires two distinct setups.

### Compare view

- **Preview modes:** **Side by side** is the default and draws both setups in equal columns. **Switch preview** requires both setups to be drawable; otherwise its toggle is disabled with a note while Side by side remains available.
- **Side by side:** Both drawings use one fixed world frame, share one ground line as the vertical anchor, and use the same canvas height, playback toolbar, crank angle, cadence, and Dimensions toggle. Both sides use the single global rider, and changing the global rider updates both drawings and tables live. Each drawing has its own **Edit A** or **Edit B** button, which loads that saved setup into the editor and exits compare mode.
- **Switch preview:** Shows one shared-scale drawing starting on Setup A. A **Switch to B** button morphs to Setup B and becomes **Switch to A**. Pressing Switch during a morph retargets smoothly from the current frame. The active setup badge, name, summary, and **Edit setup** action follow the active side. Playback keeps its play/pause state, cadence, and crank angle during the morph. Changing the global rider updates the Switch preview drawing live.
- **Difference emphasis:** **Emphasize changes** is on by default in Switch preview. It draws the other setup as a faint ghost and adds A-to-B arrows at tracked points (head tube, hood, seat tube, saddle, BB, front axle, and rear axle). Arrows use a 4x length multiplier and may be capped for very large changes, while each label shows the true distance in the active units. A legend states `A → B`, `Ghost = other setup`, `Arrows ×4`, and `Labels = true distance`. The drawing itself is never distorted. Turn the control off to see only the true-scale morph and ghost-free drawing.
- **Switch morph:** Interpolates all numeric geometry inputs, numeric advanced assumptions, resolved saddle height and fore/aft, and wheel diameter across wheel standards, then re-solves bike geometry and rider model each frame with the single global rider. The ground line stays anchored to the shared baseline throughout the morph. The morph takes 600 ms with ease-in-out timing. With `prefers-reduced-motion`, the switch is instant. If an intermediate frame cannot solve, the last valid frame stays visible and the morph lands on the target frame.
- **Tables:** Three tables compare **Frame inputs** (13 rows), **Assumptions** (5 rows), and **Solved geometry and fit** (12 rows). Columns show the chosen setup names, A, B, and delta (B minus A) in the active display units. Changed rows are highlighted; unchanged rows show "same". Tables stay visible in both preview modes. Rider height and inseam are not rows because both sides share the global rider.
- **Errors:** If a saved setup no longer solves, its drawing shows an error panel, the solved outcome rows show `n/a`, and the other setup still renders its drawing. Switch preview requires both sides to be valid.

## Project layout

```text
docs/
  adr/                           Architecture decision records
src/
  App.svelte                     Page layout, state, controls, URL and storage sync
  app.css                        Design tokens, layout, SVG styles, responsive rules
  main.ts                        Font and stylesheet imports, mount
  lib/
    geometry.ts                  Frame types, limits, wheel standards, solver, saddle fore/aft
    fit.ts                       Body model, IK, pose, fit metrics, KOPS solver, saddle height cap
    setup.ts                     Baseline setup state, global rider storage, and fore/aft resolution
    setups.ts                    Saved setup types, names, validation, storage, migration, metadata
    compare.ts                   Compare sides and switch-preview frame interpolation
    units.ts                     Display specs, converters, formatters
    urlState.ts                  Query string encode and decode
    components/
      BikeCanvas.svelte          SVG bike, rider, callouts
      CompareView.svelte         Side by side and Switch preview drawings, playback, tables
      DifferenceOverlay.svelte   Magnified A-to-B arrows and true-distance labels for Switch preview
      PlaybackToolbar.svelte     Shared play, cadence, and crank angle controls
      FitCards.svelte            Fit metric cards
      InputField.svelte          Number field, slider, validation
      Icon.svelte                Inline icons
    *.test.ts                    Geometry, fit, units, URL, saved setup, and compare tests
```


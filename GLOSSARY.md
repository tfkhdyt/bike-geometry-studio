# Bike Geometry Studio

A 2D side-view workspace for exploring bike frame geometry against a rider.

## Language

### Setups

**Current setup**:
The editable bike configuration in the editor. It includes geometry, advanced assumptions, saddle overrides, and the active display units. It does not include the **Global rider**.

**Global rider**:
The shared rider height and inseam used across the editor, **Saved setup** summaries, and comparisons. Changing it recalculates default **Saddle height** and **Saddle fore/aft**, but does not modify a **Current setup** or create **Unsaved changes**.

**Saved setup**:
A named snapshot of a **Current setup** kept by the user. It stores geometry, advanced assumptions, and saddle overrides, but not the **Global rider** or the active display units.
_Avoid_: Preset, slot, profile

**Saved setup library**:
The collection of **Saved setup** entries available in the editor.

**Baseline setup**:
The default numeric values used when a fresh **Current setup** loads and when Reset runs. The baseline has no saved name.

**Unsaved changes**:
Edits to a **Current setup** that differ from its active **Saved setup**.

**Compare setup**:
A **Saved setup** selected for comparison.

**Compare side**:
One of the two positions, side A or side B, in a comparison of two **Compare setups**.

**Side by side**:
The comparison preview mode that draws both **Compare setup** entries at the same scale with their ground lines on one shared anchor.

**Switch preview**:
The comparison preview mode that shows one drawing and morphs between the two **Compare setup** entries on demand.
_Avoid_: Overlay mode, animation mode

**Switch morph**:
The change in **Switch preview** from one **Compare setup** drawing to the other.

### Frame and geometry

**BB drop**:
Vertical distance from the wheel axle line down to the bottom bracket centre.
_Also called_: BB offset

**Seat tube angle**:
Angle of the seat tube axis from horizontal.

**Head tube angle**:
Angle of the head tube axis from horizontal.

**Stem angle**:
Rise angle of the stem from a line square to the steerer. Positive values point up.

**Frame stack**:
Vertical distance from the bottom bracket centre to the head tube top centre.

**Frame reach**:
Horizontal distance from the bottom bracket centre to the head tube top centre.

**Effective top tube**:
Horizontal distance from the head tube top to the seat tube axis at the same height. It is solved from **Frame reach**, **Frame stack**, and seat tube angle.

**Wheel standard**:
The bead seat diameter class of the wheels: 700c / 29 in, 650b / 27.5 in, or 26 in.

**Wheel radius**:
Distance from the wheel axle to the outer tire edge. It is half the bead seat diameter plus the tire width.

**Chainstay length**:
Distance from the bottom bracket centre to the rear axle.

**Wheelbase**:
Horizontal distance between the rear axle and the front axle.

**Headset lower stack**:
Distance along the steering axis from the frame head tube bottom to the fork crown race seat. It is subtracted from effective fork length to report axle-to-crown length.

**Fork length**:
Axle-to-crown length along the steering axis from the fork crown to the front axle projection, solved with **Fork offset** from **Frame stack**, **Frame reach**, and **Headset lower stack**.

**Fork offset**:
Perpendicular distance from the steering axis to the front axle. It is solved together with **Fork length**.

**Pedal stack**:
Height of the pedal platform top above the pedal spindle.

**Shoe stack**:
Default height from the pedal platform top to the foot sole, including shoe sole and cleat thickness.

### Rider and fit

**Metatarsal**:
The ball of the foot. It rests on the pedal platform top in the riding and pedaling pose.

**KOPS**:
Knee over pedal spindle. The default saddle fore/aft rule that places the knee over the pedal spindle with the forward crank horizontal.

**Saddle height**:
The distance from the saddle top to the bottom bracket centre. This is the value shown and edited in Advanced assumptions, the fit readout, the compare table, and saved setup summaries. Its default is 0.85 times the rider's inseam, rounded to the nearest 5 mm.

**Saddle fore/aft**:
Horizontal offset of the saddle top from the seat tube axis. Positive values are forward. Its default follows **KOPS**.

**Bar drop**:
Vertical distance from the saddle top down to the top of the handlebar at the stem clamp. A negative value means the handlebar top sits above the saddle.

**Riding pose**:
The pedaling pose where the **Metatarsal** rests on the pedal platform top and the sole stays horizontal.

**Fit range**:
The common range for a fit metric. A value outside its **Fit range** shows a hint, not an error.

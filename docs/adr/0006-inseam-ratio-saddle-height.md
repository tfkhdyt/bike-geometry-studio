# Default saddle height uses the 0.85 inseam ratio

The default saddle height is `0.85 x inseam`, rounded to the nearest 5 mm saddle height field step. KOPS still solves saddle fore/aft at that height, and the rider's reachable saddle height still caps the result. This replaces the heel-on-6-o'clock-pedal solve from ADR 0002 because that solve placed the default about 3 cm below a real bike-fit result: an 80.5 cm inseam gave 65.4 cm instead of 68.5 cm.

## Considered Options

- Keep the heel-on-6-o'clock-pedal solve: rejected because the distance from the saddle top to the heel on the pedal is not the rider's standing inseam, so the default saddle height was too low.
- Scale the heel-on-pedal solve to match one fit result: rejected because a single fit result does not justify a geometry-dependent correction factor.
- Use the common 0.85 inseam ratio and snap to the 5 mm field step: accepted because it is a standard fit rule and gives 685 mm for an 805 mm inseam.

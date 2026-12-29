# Saddle height uses the heel-on-pedal reference

Superseded by [ADR 0006](0006-inseam-ratio-saddle-height.md).

The default saddle height is solved so the distance from the saddle top to the heel resting on the 6 o'clock pedal equals the rider's inseam, while the riding and pedaling pose places the metatarsal on the pedal. We kept the heel reference because it matches the common inseam-based fit rule, and we kept the metatarsal riding pose because it matches how riders pedal. Changing the reference would change every default saddle height and fit readout.

## Considered Options

- Use the metatarsal-on-pedal pose for both saddle height and riding: rejected because the default saddle height would no longer match the common heel-to-pedal inseam rule.
- Use the heel-on-pedal pose for the animation too: rejected because the metatarsal is the natural pedal contact point while riding.
- Store one foot placement only: rejected because saddle height and pedaling contact answer different domain questions.

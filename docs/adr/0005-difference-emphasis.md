# Difference emphasis keeps true-scale geometry

Switch preview keeps the real bike shape and the fixed drawing scale while adding a difference layer. The layer draws the other setup as a faint ghost and marks tracked points that move between Setup A and Setup B with direction arrows. The arrows use a 4x length multiplier so a 25 mm change is easy to see, and the attached labels show the true distance in the active units. The `Emphasize changes` control turns the layer off.

## Considered Options

- Amplify the geometry itself by extrapolating beyond the target setup: rejected because the drawn frame, fork, and rider would no longer match the solved setup, and large changes could become invalid.
- Zoom or refit the camera during the morph: rejected because the fixed drawing frame and shared scale are what make true differences comparable.
- Draw only true-scale arrows: rejected because a 25 mm change is about 1 percent of the drawing width and is easy to miss during the morph.
- Separate inset drawing: rejected because it adds another drawing to read and still needs a different scale than the main comparison.

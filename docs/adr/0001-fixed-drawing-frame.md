# Fixed drawing frame and shared scale

Every side-elevation drawing uses one fixed world frame and SVG viewBox, and the editor and comparison views use the same canvas height rules. The scale never refits to the current setup, rider, callouts, saved setup, or compare side, because a changing scale would hide real geometry differences and make visual comparison unreliable. Comparison drawings instead shift vertically so all ground lines share one anchor.

## Considered Options

- Fit the drawing to the current bike and rider: rejected because two setups would get different scales and look more alike than they are.
- Keep a fixed frame but recenter on the ground line: rejected because `viewBox` height and vertical reference would change between setups and views.
- Keep one frame and use separate editor and comparison canvas heights: rejected because editor and comparison drawings would show different scales.

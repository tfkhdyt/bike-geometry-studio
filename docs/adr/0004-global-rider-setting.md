# Global rider settings live outside setups and share URLs

Rider height and inseam are one global setting for the workspace. They persist in browser storage under `bike-geometry-studio.rider.v1`, stay available from the site header in the editor and compare views, and are excluded from saved setups and share URLs. Saved setups store bike geometry, advanced assumptions, and saddle overrides only. Changing the global rider recalculates default saddle height and KOPS fore/aft, but does not modify a current setup or create unsaved changes. Manual saddle height overrides stay stored on the setup and clamp to the current rider's reachable maximum at runtime, so switching riders never rewrites setup data. Legacy share URL height and inseam parameters are ignored.

## Considered Options

- Store rider height and inseam in each saved setup: rejected because one rider compares bike fits against the same body dimensions, and changing body dimensions should not fork every saved setup into unsaved edits.
- Include height and inseam in share URLs: rejected because opening a shared bike setup should keep the viewer's own rider dimensions, matching how setup names and the saved setup library stay local.
- Clamp or overwrite stored saddle overrides when the global rider changes: rejected because it mutates setup data and creates unsaved changes. Clamping only the effective value keeps saved overrides reversible for taller riders.
- Keep rider inputs in the editor controls panel: rejected because they apply to every setup and comparison rather than belonging to the bike setup being edited.
- Keep legacy rider fields in saved setups or ignore old browser data: rejected because versioned migration should keep the current schema small without losing the last rider values. One-time migration drops rider fields from saved setups and seeds `rider.v1` from the active or first valid legacy setup rider, then the baseline.

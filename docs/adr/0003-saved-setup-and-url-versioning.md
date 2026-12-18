# Saved setups and share URLs are versioned and migrate once

Saved setups live in versioned browser storage, and share URLs carry the current setup values while saved setup names and the library stay local. When frame stack and frame reach replaced effective top tube and fork length, we added one-way migration paths for local storage and old URLs instead of keeping both input models. This keeps the current model small and avoids losing saved data or old shared links.

## Considered Options

- Keep effective top tube and fork length as editable inputs alongside stack and reach: rejected because two sources for one frame shape create conflicts and extra validation.
- Ignore old browser data and old URLs: rejected because users would lose saved setups and shared links.
- Continue reading legacy keys on every load: rejected because the old keys are removed after the first migration.

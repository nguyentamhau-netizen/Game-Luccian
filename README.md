# Lucian Dodge Trainer

A lightweight browser game for practicing League-style skillshot dodging with Lucian.

## Controls

- Right click: move
- E: dash toward cursor
- Space: 2s stasis
- Enter: retry after death

## Profiles and ranking

The current version stores player profiles, personal bests, and run history in browser `localStorage`.
This means each browser/device keeps its own saved data.

## Deploy on Render

This repository is ready for Render Static Site deployment.

### Option 1: Blueprint

1. Create a new Blueprint on Render.
2. Connect this GitHub repository.
3. Render will read `render.yaml` automatically.

### Option 2: Manual Static Site

Use these settings:

- Service type: Static Site
- Branch: `main`
- Build Command: leave empty
- Publish Directory: `.`

## Notes

- The game is fully static and does not require a backend.
- Shared online accounts and a global multiplayer leaderboard would require a backend/database.

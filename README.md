# Lucian Dodge Trainer

A browser game for practicing League-style skillshot dodging with Lucian.

## Controls

- Right click: move
- E: dash toward cursor
- Space: 2s stasis
- Enter: retry after death

## Shared profiles and leaderboard

This project now supports two modes:

- Online mode: shared profiles, best times, and run history through the built-in API
- Offline mode: browser-only fallback using `localStorage`

When deployed on Render with the configured database, players on different machines can use the same shared leaderboard.

## Deploy on Render

This repository is prepared for Render Blueprint deployment.

### Recommended

1. Create a new Blueprint on Render.
2. Connect this GitHub repository.
3. Render will read `render.yaml`.
4. It will create:
   - one Node web service
   - one Render Postgres database

### Local structure

- `server.js`: Express server and shared leaderboard API
- `game.js`: Frontend game logic with online/offline save support
- `render.yaml`: Render Blueprint config

## Important note about Render Free

Render free web services do not keep local files permanently, so the shared leaderboard uses Postgres instead of SQLite.

Free Render Postgres is suitable for testing, but it is not ideal for long-term production use. Check Render's current limits and expiration rules before relying on it permanently.

# AGENTS.md — Petalwild

An original garden arena game in the "orbiting petals" genre. The game, its name, art, creatures, petals and zones are all original. Keep it that way: don't add names, art or content copied from existing games.

## Architecture

- `index.html` + `src/main.ts`: the app shell and UI controller. It mounts four DOM overlays into `#ui` (title, HUD, bag, death screen) and runs the `requestAnimationFrame` loop that calls `game.update(dt)` and then `render(...)`.
- `src/game/data.ts`: **all tunable content**. This includes rarities, petal and creature stats, zones, the XP curve, slot unlocks and graft chances. Balance changes should usually happen only here.
- `src/game/engine.ts`: the simulation. The `Game` class owns the player, orbiting petal `units`, `mobs`, `drops`, projectiles and particles. It reports to the UI only through the `GameEvents` callbacks. It has no DOM access.
- `src/game/render.ts`: draws the world in world coordinates (the camera is centred on the bud, and the scale comes from `viewScale`). It also draws the minimap in screen space.
- `src/game/art.ts`: procedural canvas drawings: `drawBud`, `drawPetal`, `drawMob`, plus `drawPetalTile` for UI icons. Every drawing shares the ink outline colour `INK`.
- `src/game/input.ts`: merges mouse, keyboard and touch into an `InputState`.
- `src/game/profile.ts`: player progress (level, xp, `slots`, `reserve`, `bag` counts keyed as `"petalId:rarity"`), saved in `localStorage` on this device. It also holds the equip, swap and graft logic.
- `src/api.ts`: the client for the leaderboard API.
- `netlify/server/index.ts`: a Netlify Server (Hono, default export) that handles only `/api/*` (see `export const config`). It provides `GET /api/scores?window=all|today` and `POST /api/scores`, with input validation and a loose plausibility cap.
- `db/schema.ts` and `db/index.ts`: the Drizzle schema (`runs` table) and the client, using `drizzle-orm/netlify-db` from the `@beta` release line. Migrations live in `netlify/database/migrations/`.

## Conventions and decisions

- There is no framework on purpose. Avoid per-frame DOM churn: `updateHud()` only changes text and transforms, and the hotbar is rebuilt only when the loadout changes.
- Static files come from `dist/` (Vite). Don't add a catch-all redirect, because the server must keep receiving `/api/*`.
- Petal power scales as `2.6^rarity`. Creature HP scales as `3^rarity` and creature damage as `2.2^rarity`. XP is `base × 3^rarity`.
- Changing a slot creates fresh units that start reloading. This is intentional, so that swapping petals mid-fight isn't free.
- Progress stays in `localStorage` because there are no accounts yet. Only finished runs go to the database.
- Never apply migrations manually. Edit `db/schema.ts`, then run `npx drizzle-kit generate --name <name>`.

## Possible next steps

See "Ideas for later" in README.md: multiplayer over WebSockets, accounts with Netlify Identity, and server-validated runs.

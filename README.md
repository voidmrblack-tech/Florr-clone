# Petalwild

Petalwild is a browser arena game set in a hand-drawn garden. You play a small bud with a ring of petals orbiting around it. Swing the petals out to hit creatures, pull them in to guard, pick up the petals creatures drop, and graft five matching petals into one rarer one. The world gets harder as you travel east through five zones: Meadow, Thicket, Bramblewood, Ember Hollow and Moonmire. When your bud wilts, the run is posted to a global leaderboard called the **Hall of Blooms**.

## Features

- Canvas-rendered world with procedural, ink-outlined art (no image assets)
- 8 petal types (Leaf, Thorn, Dewdrop, Bark, Twin Seed, Pollen, Ember, Breeze) across 6 rarities, from Seedling to Celestial
- 8 creature types with distinct behaviours: rooted, skittish, territorial, aggressive, ranged (Waspling) and charging (Cinder Beetle)
- A primary petal row plus a reserve row you can swap with the number keys, and more slots as you level up
- A bag with petal stats, equipping, and grafting (combine five petals for a chance at the next rarity)
- Progress (level, petals, best score) is saved in the browser
- A global leaderboard (all time and last 24 hours) stored in Netlify Database
- Mouse, keyboard and touch controls

## Controls

| Action | Input |
| --- | --- |
| Move | Mouse direction (can be toggled off), `WASD` / arrow keys, or touch-drag |
| Swing petals out | Hold left click or `Space` |
| Pull petals in | Hold right click or `Shift` |
| Open the bag | `B` |
| Swap a slot with its reserve | `1`–`8` |
| Swap every slot | `R` |

## Tech

- **Client:** Vite + TypeScript with no framework. The game is a single `<canvas>` and the menus are DOM overlays.
- **Server:** a Netlify Server (Hono) at `netlify/server/index.ts` that serves `/api/scores`.
- **Data:** Netlify Database (managed Postgres) through Drizzle ORM. The schema is in `db/schema.ts` and the migrations are in `netlify/database/migrations/`.

## Running locally

```bash
npm install
npm run dev      # runs `netlify dev` on http://localhost:8889 (Vite + the API server + a local database)
```

After changing `db/schema.ts`, generate a migration with:

```bash
npx drizzle-kit generate --name <describe_the_change>
```

Netlify applies migrations automatically on deploy.

## Ideas for later

- Real-time multiplayer rooms over WebSockets on the Netlify Server
- Accounts (Netlify Identity) so progress follows a player across devices
- Server-side checks on runs to make the leaderboard harder to cheat
- Boss creatures at the end of each zone, plus more petal types

# Ashen Hallow architecture

The TypeScript engine owns the rules. The browser supplies inputs, elapsed time and optional storage. The same engine runs campaign tests in Node with no canvas or audio APIs.

## Campaign lifecycle

1. `src/engine/game/vigil.ts` builds a 35 × 20 field, places both starting armies and calls `spawnEnemyUnits` once. The displayed enemy army is the one that fights. Daily and shared challenges specify the seed before scouting.
2. `orders.ts` validates the full footprint of a purchase or move. The reducer charges for the unlock and deployment together. The screen keeps previous immutable states for undo. Buildings are fixed and occupy no troop slot.
3. `battle` constructs the combatants from deployments. `oaths.ts` adds round bonuses without modifying the underlying veterans. `Recording.advance` drives one 120 ms tick. Speed controls change the number of ticks per display frame.
4. `resolve` consumes the completed round once. It applies the minimum victory damage and eclipse, checks for defeat before healing, then prepares income, enemy scouting and any oath choices. `swear` commits one offered boon. The next round can start after the draft.

## Combat

- `engine/domain` contains the shared data contracts. `engine/catalog` holds unit stats, building rules and ability descriptions.
- `engine/ai/enemy/enemySpawner.ts` spends the enemy budget, evaluates counters and places valid formations using the seeded generator.
- `game/simulateBattle.ts` stages the tick. `battle/simulationSupport.ts` provides footprint checks, targeting, movement and status helpers. `battle/damage.ts` resolves simultaneous strikes, armor, XP, bleeding and hit credit. `battle/aftermath.ts` handles chained deaths, blinks and summon placement before move reservations commit.
- `game/chronicle.ts` totals direct hits after mitigation, capped at remaining health. Bleed and death explosions do not count as direct strikes. `game/recording.ts` holds just the current battle. Replaying consumes recorded frames without touching the campaign or win record.
- The older `createInitialGameState` and reducer actions remain usable by the low-level scenarios and simulation utilities. Use `muster` for player-facing campaigns.

## Browser

`app/ui/App.ts` owns the current screen. `GameScreen.ts` coordinates the clock, dialogs, sound, undo and camera. The HUD, shop, battle report, history and reference text live under `app/ui/screens/game`. `app/ui/save.ts` persists one versioned planning checkpoint and local statistics. The grid is reconstructed on resume. A missing or unreadable save leaves New game available.

`presentation/input` distinguishes deployment, drag, inspection and panning. `CanvasViewport` maps tile and screen coordinates and can track an active fight. `CanvasRenderer` draws the arena and formations using the atlas bounds in `renderTheme`. `Effects` interpolates movement and renders hits, deaths and skill cues. The renderer reads the battle state without writing to it.

`app/audio/AudioService.ts` manages the music and effects with an opt-in sound preference. `assets.ts` resolves the same resources for the hosted site and embedded edition. `scripts/packageGame.mjs` uses Vite to build a single HTML file and writes a checksum.

## Verification

`npm test` covers the production build, gameplay fixtures, seeded campaigns and architecture contracts. `npm run test:balance` checks position, HP, economy, identity and termination invariants over many more seeds. The automated recruiter uses a single strategy. Its win rates help flag changes between builds.

`scripts/testBrowser.mjs` runs complete campaigns in a clean browser context. Set `GAME_URL` to point at an existing site or the offline file. Set `WEBKIT=1` to use touch emulation, or `CAPTURE=1` on Chromium to refresh README screenshots.

GitHub Pages serves `dist` from the workflow on `main`. Multiplayer and account-backed persistence remain exploratory in the [networking proposal](SPACETIMEDB_INTEGRATION.md).

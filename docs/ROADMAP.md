# Ashen Hallow roadmap

## v0.1.0 · The first vigil

[Release notes](releases/v0.1.0.md) · [Architecture](ARCHITECTURE.md)

- Playable Human and Orc campaigns with three difficulty settings, scouting, persistent armies, local saves and nine oaths.
- Illustrated battlefield, character portraits, moving miniatures, contextual attack and buff cues, replay controls and battle reports.
- Daily challenges, shareable seeds and a standalone download.
- Separate damage and death resolution, declarative ability descriptions, browser tests and seeded full-campaign checks.

## Next playtests

- Compare game lengths and draw rates across factions with human players. Orc campaigns ran longer than Human ones in the automated recruiter tests.
- Check the smallest supported touch targets on physical phones, including long-press inspection and ambush deployment.
- Test late-game crowd readability with several summon-heavy armies and tune the camera using the same seeds.
- Explore additional deployment choices and field layouts once the current campaign rules have player feedback.

Online persistence and multiplayer remain longer-term research. The [SpacetimeDB proposal](SPACETIMEDB_INTEGRATION.md) describes one possible path.

## Earlier releases

## v0.0.10 - Oil-field movement timing polish

Delivered in this phase:

- fixed Archer oil-field slow so movement delay is applied in one place instead of being multiplied once on cooldown assignment and again on cooldown decay
- added a regression proving a Goblin inside oil moves after one slowed cooldown instead of waiting through an accidental double slow
- kept oil fields as readable pathing-control terrain while reducing sticky-feeling movement debuffs

## v0.0.09 - Human round-scaling combat correctness

Delivered in this phase:

- fixed human kill-blow round damage so stored `roundDamageBonusPct` affects later attacks for non-aura units
- added a regression proving a +1% Archer kill-blow bonus turns 4.00 damage into lethal 4.04 follow-up damage
- kept the damage-bonus helper compatible with Orc pack bonuses by separating ally aura scaling from generic round scaling

## v0.0.08 - Pathfinding and current-version UX polish

Delivered in this phase:

- corrected same-lane movement to compare target positions against unit centers, not top-left anchors
- added deterministic fallback movement scoring so crowded lanes choose stable detours instead of right-biased drift
- added a gameplay regression for same-lane pathing behavior
- added mobile touch-drag canvas panning while preserving tap placement and long-press tooltips
- collapsed the debug monitor by default and kept it available as expand-on-demand diagnostics
- extended architecture contracts to guard the new input and UI polish expectations

## v0.0.07 - Production TypeScript architecture pass

Goals:

- raise the project quality bar through clearer TypeScript boundaries and smaller modules
- keep current gameplay behavior stable while reshaping internals
- add automated modularity guardrails so the codebase does not drift back into god files
- keep GitHub Pages release flow unchanged and safe

Delivered in this phase:

- domain types moved into `src/engine/domain`
- unit and building catalogs moved into `src/engine/catalog` with compatibility facades
- enemy AI moved into `src/engine/ai/enemy`
- battle geometry, targeting, movement, spawn, and intent helpers moved into `src/engine/battle/simulationSupport.ts`
- reducer helper logic moved into `src/engine/game/reducerHelpers.ts`
- rendering viewport/camera math moved into `src/presentation/rendering/CanvasViewport.ts`
- render constants moved into `src/presentation/rendering/renderTheme.ts`
- canvas input action mapping moved into `src/presentation/input/GameCanvasInteractor.ts`
- audio logic moved behind `src/app/audio/AudioService.ts`
- tooltip copy/format helpers moved into `src/app/ui/screens/game/gameText.ts`
- architecture contract test added to enforce module paths and file-size budgets
- debug overlay mounting path fixed

## v0.0.06 - Combat readability and escalation polish

Delivered in this phase:

- Archer Tower upgrades now double tower combat stats and gain +1 target per tier
- Archer Towers gain +1% round attack speed per kill
- Knight upgrades now grant +10% damage reduction per upgraded tier
- Goblin Cave gains +1% round spawn rate per spawned unit
- Blood Goblin death now splashes 1 damage to nearby enemies within 5 tiles
- combat tooltips now surface live HP, bleed, temporary buffs, and other in-round stats

## v0.0.05 - Foundation hardening

Delivered in this phase:

- refreshed README and architecture notes
- contributor and security documentation
- GitHub issue templates and PR template
- roadmap for simulation, UI, rendering, AI, and networking evolution

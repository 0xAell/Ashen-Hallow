import { difficulties, field, type Vigil } from '../../engine/game/vigil';
import { gifts } from '../../engine/game/oaths';
import { pieces, structure } from '../../engine/catalog/abilities';
import { isInBounds } from '../../engine/game/grid';
const SLOT = 'ashen:v1:run';
const STATS = 'ashen:v1:fame';
export interface Fame {
  games: number;
  wins: number;
  daily: string;
  best: number;
}
export function fame(): Fame {
  try {
    const v = JSON.parse(localStorage.getItem(STATS) ?? 'null');
    if (v && [v.games, v.wins, v.best].every(Number.isSafeInteger) && typeof v.daily === 'string') return v;
  } catch {
    /* Optional browser storage */
  }
  return { games: 0, wins: 0, best: 0, daily: '' };
}
export function save(run: Vigil): boolean {
  try {
    if (run.state.matchResult) {
      localStorage.removeItem(SLOT);
      const f = fame();
      f.games++;
      if (run.state.matchResult.winner === 'PLAYER') {
        f.wins++;
        if (run.rules.daily) f.daily = run.rules.daily;
        f.best = Math.max(f.best, Math.ceil(run.state.playerHp));
      }
      localStorage.setItem(STATS, JSON.stringify(f));
    } else {
      const state = { ...run.state, grid: undefined, strikes: undefined, message: null };
      localStorage.setItem(SLOT, JSON.stringify({ ...run, state }));
    }
    return true;
  } catch {
    return false;
  }
}
export function resume(): Vigil | null {
  try {
    const run: Vigil = JSON.parse(localStorage.getItem(SLOT) ?? 'null');
    if (!run) return null;
    const s = run.state;
    s.grid = field();
    const { rules, history, gifts: owned, choices } = run;
    const validTeam = (team: string) => team === 'PLAYER' || team === 'ENEMY';
    if (
      s.phase !== 'DEPLOYMENT' ||
      s.matchResult ||
      !Number.isInteger(s.turn) ||
      s.turn < 1 ||
      s.turn > 13 ||
      !['HUMAN', 'ORC'].includes(s.playerRace) ||
      !['HUMAN', 'ORC'].includes(s.enemyRace) ||
      rules.race !== s.playerRace ||
      s.enemyRace === s.playerRace ||
      !Object.hasOwn(difficulties, rules.difficulty) ||
      (rules.daily !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(rules.daily)) ||
      !s.enemyUnlockedUnits ||
      !s.unlockedBuildings ||
      !s.unlockedUnits ||
      ![
        s.gold,
        s.playerHp,
        s.enemyHp,
        s.maxHp,
        s.enemyGold,
        s.rngSeed,
        s.nextUnitId,
        s.nextBuildingId,
        s.goldDebtNextTurn,
        rules.seed,
        s.placementSlots,
        s.placementsUsedThisTurn,
        s.nextPlacementSlotCost,
      ].every(Number.isFinite) ||
      s.maxHp !== 32 ||
      s.gold < 0 ||
      s.gold > 10000 ||
      s.placementSlots < 1 ||
      s.placementSlots > 100 ||
      history.length !== s.turn - 1 ||
      !history.every(
        (h) =>
          (validTeam(h.winner) || h.winner === 'DRAW') &&
          [h.dealt, h.taken, h.pressure, h.seconds].every(Number.isFinite)
      ) ||
      !Array.isArray(owned) ||
      !Array.isArray(choices) ||
      ![...owned, ...choices].every((g) => typeof g === 'string' && Object.hasOwn(gifts, g)) ||
      (choices.length !== 0 && choices.length !== 3) ||
      ![...s.units, ...s.buildings].every(
        (a) => validTeam(a.team) && Number.isFinite(a.hp) && Number.isFinite(a.maxHp)
      ) ||
      ![...s.units, ...s.deployments, ...s.enemyDeployments].every(
        (u) => !structure(u.type) && Number.isFinite(u.xp)
      ) ||
      !s.units.every((u) =>
        [u.roundKillBlows, u.bleedStacks, u.inactiveMsRemaining, u.statMultiplier].every(Number.isFinite)
      ) ||
      !s.buildings.every((b) => structure(b.type)) ||
      ![...s.units, ...s.buildings, ...s.deployments, ...s.enemyDeployments].every(
        (x) =>
          pieces.includes(x.type) &&
          isInBounds(s.grid, x) &&
          Number.isInteger(x.id) &&
          Number.isInteger(x.tier) &&
          x.tier > 0 &&
          x.tier < 24
      )
    )
      return null;
    return run;
  } catch {
    return null;
  }
}

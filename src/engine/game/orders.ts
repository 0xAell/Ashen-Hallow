import type { CellCoord, GameState, UnitType } from './types';
import { structure, type Piece } from '../catalog/abilities';
import { getBuildingBlueprint } from './buildingCatalog';
import { getUnitBlueprint } from './unitCatalog';
import { getBuildingPlacementIssue, getPlacementIssue } from './reducerHelpers';
import { getDeploymentUpgradeGroup } from './upgrades';
import { getUnitAt, isEnemyFlankCell } from './grid';
import { GAME_CONFIG } from '../config/gameConfig';
import { gameReducer } from './reducer';
import { getRaceBuildingTypes, getRaceUnitTypes } from './races';

export type Order = { piece: Piece; move?: number };
export const roster = (s: GameState): Piece[] => [
  ...getRaceUnitTypes(s.playerRace),
  ...getRaceBuildingTypes(s.playerRace),
];
export const blueprint = (p: Piece) => (structure(p) ? getBuildingBlueprint(p) : getUnitBlueprint(p));
export const price = (s: GameState, p: Piece) => {
  const unlocked = structure(p) ? s.unlockedBuildings[p] : s.unlockedUnits[p];
  const bp = blueprint(p);
  return bp.placementCost + (unlocked ? 0 : bp.unlockCost);
};
export const limit = (s: GameState, p: Piece) =>
  structure(p)
    ? s.buildings.filter((b) => b.team === 'PLAYER' && b.type === p).length >=
      (getBuildingBlueprint(p).maxCount ?? 1)
    : s.placementsUsedThisTurn >= s.placementSlots;

export function group(s: GameState, id: number) {
  const d = s.deployments.find((x) => x.id === id);
  return d ? getDeploymentUpgradeGroup(s.deployments, d) : [];
}

export function moveTarget(s: GameState, order: Order, cell: CellCoord): 'cancel' | 'reselect' | 'commit' {
  if (order.move == null) return 'commit';
  const members = group(s, order.move);
  if (members[0] && cell.x === members[0].x && cell.y === members[0].y) return 'cancel';
  const unit = getUnitAt(s.units, cell);
  if (unit && unit.team === 'PLAYER' && !members.some((m) => m.id === unit.id)) return 'reselect';
  return 'commit';
}

export function issue(s: GameState, order: Order, cell: CellCoord): string | null {
  const p = order.piece;
  if (s.matchResult || s.phase === 'BATTLE' || !roster(s).includes(p)) return 'Order unavailable.';
  if (order.move != null) {
    if (structure(p)) return 'Buildings cannot move.';
    const members = group(s, order.move);
    if (!members.length || members[0].type !== p) return 'Select your own troops.';
    return getPlacementIssue({ ...s, deployments: s.deployments.filter((x) => !members.includes(x)) }, p, cell);
  }
  if (limit(s, p)) return structure(p) ? 'Building limit reached.' : 'Buy a slot or fight to refresh your orders.';
  if (price(s, p) > s.gold) return 'You need ' + (price(s, p) - s.gold) + ' more gold.';
  return structure(p) ? getBuildingPlacementIssue(s, p, cell) : getPlacementIssue(s, p, cell);
}

// Commit both unlock and first hire together. Invalid targets never consume gold.
export function orderAt(s: GameState, order: Order, cell: CellCoord): GameState {
  const error = issue(s, order, cell);
  if (error) return { ...s, message: { kind: 'error', text: error } };
  const p = order.piece;
  if (order.move != null) {
    const members = group(s, order.move);
    const moved = new Map(
      members.map((d) => {
        const x = d.x - members[0].x + cell.x,
          y = d.y - members[0].y + cell.y;
        const entered =
          isEnemyFlankCell(s.grid, { x, y }, GAME_CONFIG.flankColsPerSide) &&
          !isEnemyFlankCell(s.grid, d, GAME_CONFIG.flankColsPerSide);
        return [d.id, { x, y, placedTurn: entered ? s.turn : d.placedTurn }];
      })
    );
    return {
      ...s,
      message: null,
      deployments: s.deployments.map((d) => ({ ...d, ...moved.get(d.id) })),
      units: s.units.map((u) => ({ ...u, ...moved.get(u.id) })),
    };
  }
  return structure(p)
    ? gameReducer(gameReducer(s, { type: 'SELECT_BUILDING', buildingType: p }), { type: 'PLACE_BUILDING', cell })
    : gameReducer(gameReducer(s, { type: 'SELECT_UNIT', unitType: p }), { type: 'PLACE_UNIT', cell });
}

// One useful formation per click, no loans or involuntary spending on structures.
export function reinforce(s: GameState): GameState {
  const queue: UnitType[] =
    s.playerRace === 'HUMAN'
      ? ['MAGE', 'KNIGHT', 'SNIPER', 'ARCHER', 'KNIGHT']
      : ['BLOOD_MAGE', 'GOLEM', 'HOBGOBLIN', 'GOBLIN', 'HOBGOBLIN'];
  const available = queue.filter((p) => !limit(s, p) && price(s, p) <= s.gold);
  const count = (p: UnitType) => s.deployments.filter((d) => d.type === p).length / (p === 'GOBLIN' ? 6 : 1);
  available.sort((a, b) => count(a) - count(b));
  for (const piece of available) {
    const y0 = getUnitBlueprint(piece).attackRange <= 3 ? 12 : 16;
    for (let y = y0; y < 20; y++)
      for (let dx = 0; dx < 22; dx++) {
        const cell = { x: 17 + Math.ceil(dx / 2) * (dx % 2 ? 1 : -1), y };
        if (!issue(s, { piece }, cell)) return orderAt(s, { piece }, cell);
      }
  }
  return { ...s, message: { kind: 'error', text: 'No affordable recruit fits. Check gold and slots.' } };
}

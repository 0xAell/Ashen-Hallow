import type { BuildingState, GridState, Team, UnitState } from './types';
import {
  getUnitBlueprint,
  getUnitCenter,
  getUnitFootprint,
  getUnitFootprintCells,
  getUnitMoveCooldownMs,
} from './unitCatalog';
import { getBuildingAttackStats, getBuildingCenter, getBuildingFootprint } from './buildingCatalog';
import { resolveDamage } from '../battle/damage';
import { aftermath } from '../battle/aftermath';

import {
  applyUnitHpBonuses,
  canOccupyAnchor,
  chebyshev,
  findNeutralCenterY,
  getMoveSlowMultiplier,
  getMoveStepToward,
  getOilFieldsForTeam,
  getUnitAttackDamage,
  getUnitTargetsInAttackRange,
  isUnitWithinAttackRange,
  keyOf,
  manhattan,
  pickNearestTarget,
  zoneOf,
  type AttackIntent,
  type MoveIntent,
} from '../battle/simulationSupport';

export const stepBattle = (params: {
  grid: GridState;
  units: readonly UnitState[];
  buildings: readonly BuildingState[];
  deltaMs: number;
  nextUnitId?: number;
}): {
  units: UnitState[];
  buildings: BuildingState[];
  strikes: AttackIntent[];
  nextUnitId: number;
  xpGains: Map<number, number>;
  knightKnightHits: number;
  knightArcherHits: number;
  knightMageHits: number;
} => {
  const playerOilFields = getOilFieldsForTeam(params.units, 'PLAYER');
  const enemyOilFields = getOilFieldsForTeam(params.units, 'ENEMY');

  const alive = applyUnitHpBonuses(
    params.units
      .filter((u) => u.hp > 0)
      .map((u) => {
        const enemyOil = u.team === 'PLAYER' ? enemyOilFields : playerOilFields;
        const moveSlowMultiplier = getMoveSlowMultiplier(u, enemyOil);
        return {
          ...u,
          attackCooldownMs: Math.max(0, u.attackCooldownMs - params.deltaMs),
          moveCooldownMs: Math.max(0, u.moveCooldownMs - params.deltaMs * moveSlowMultiplier),
          inactiveMsRemaining: Math.max(0, u.inactiveMsRemaining - params.deltaMs),
          roundHpBonusPct: u.roundHpBonusPct ?? 0,
          roundDamageBonusPct: u.roundDamageBonusPct ?? 0,
          roundKillBlows: u.roundKillBlows ?? 0,
          bleedStacks: u.bleedStacks ?? 0,
          bloodMageSpawnsCreated: u.bloodMageSpawnsCreated ?? 0,
          mageBlinkUsed: u.mageBlinkUsed ?? false,
          isMirrorImage: u.isMirrorImage ?? false,
          statMultiplier: u.statMultiplier ?? 1,
          oilFlaskUsed: u.oilFlaskUsed ?? false,
          oilFlaskX: u.oilFlaskX ?? null,
          oilFlaskY: u.oilFlaskY ?? null,
        };
      })
  );

  const aliveBuildings = params.buildings
    .filter((b) => b.hp > 0)
    .map((b) => ({
      ...b,
      attackCooldownMs: Math.max(0, b.attackCooldownMs - params.deltaMs),
      roundAttackSpeedBonusPct: b.roundAttackSpeedBonusPct ?? 0,
      roundSpawnRateBonusPct: b.roundSpawnRateBonusPct ?? 0,
    }));

  const playerUnits = alive.filter((u) => !u.inactiveMsRemaining && u.team === 'PLAYER');
  const enemyUnits = alive.filter((u) => !u.inactiveMsRemaining && u.team === 'ENEMY');
  const playerBuildings = aliveBuildings.filter((b) => b.team === 'PLAYER');
  const enemyBuildings = aliveBuildings.filter((b) => b.team === 'ENEMY');

  const occupiedByKey = new Map<string, string>();
  for (const unit of alive) {
    const footprint = getUnitFootprint(unit.type);
    for (let dy = 0; dy < footprint.height; dy++) {
      for (let dx = 0; dx < footprint.width; dx++) {
        occupiedByKey.set(keyOf(unit.x + dx, unit.y + dy), `unit:${unit.id}`);
      }
    }
  }
  for (const building of aliveBuildings) {
    const footprint = getBuildingFootprint(building.type);
    for (let dy = 0; dy < footprint.height; dy++) {
      for (let dx = 0; dx < footprint.width; dx++) {
        occupiedByKey.set(keyOf(building.x + dx, building.y + dy), `building:${building.id}`);
      }
    }
  }
  const neutralCenterY = findNeutralCenterY(params.grid);

  const zoneCounts: Record<Team, Record<'PLAYER' | 'NEUTRAL' | 'ENEMY', number>> = {
    PLAYER: { PLAYER: 0, NEUTRAL: 0, ENEMY: 0 },
    ENEMY: { PLAYER: 0, NEUTRAL: 0, ENEMY: 0 },
  };
  for (const unit of alive) {
    if (unit.inactiveMsRemaining) continue;
    const zone = zoneOf(params.grid, unit);
    zoneCounts[unit.team][zone] += 1;
  }

  const attacks: AttackIntent[] = [];
  const moves: MoveIntent[] = [];
  const buildingsThatAttacked = new Set<number>();
  const oilFlaskDrops = new Map<number, { x: number; y: number }>();

  const considerUnit = (
    unit: UnitState,
    allies: readonly UnitState[],
    enemies: readonly UnitState[],
    enemyBuildings: readonly BuildingState[]
  ): void => {
    if (unit.inactiveMsRemaining > 0) return;
    const target = pickNearestTarget(unit, enemies, enemyBuildings);
    if (!target) return;

    const blueprint = getUnitBlueprint(unit.type);
    const unitCenter = getUnitCenter(unit);
    const targetCenter = target.center;
    const dist =
      blueprint.attackDistance === 'CHEBYSHEV'
        ? chebyshev(unitCenter, targetCenter)
        : manhattan(unitCenter, targetCenter);
    const inRange = dist <= blueprint.attackRange;
    if (
      unit.type === 'ARCHER' &&
      target.kind === 'UNIT' &&
      inRange &&
      !unit.oilFlaskUsed &&
      !oilFlaskDrops.has(unit.id)
    ) {
      oilFlaskDrops.set(unit.id, { x: target.unit.x, y: target.unit.y });
    }

    const canAttack = inRange && unit.attackCooldownMs === 0;

    if (canAttack) {
      const attackDamage = getUnitAttackDamage(unit, allies);
      if (blueprint.attacksAllUnitsInRange && target.kind === 'UNIT') {
        for (const otherUnit of enemies) {
          if (!isUnitWithinAttackRange(unit, otherUnit)) continue;
          attacks.push({
            attackerId: unit.id,
            attackerKind: 'UNIT',
            defenderId: otherUnit.id,
            defenderKind: 'UNIT',
            damage: attackDamage,
          });
        }
      } else if (target.kind === 'BUILDING') {
        attacks.push({
          attackerId: unit.id,
          attackerKind: 'UNIT',
          defenderId: target.id,
          defenderKind: 'BUILDING',
          damage: attackDamage,
        });
      } else {
        const aoeRadius = blueprint.aoeRadius ?? 0;
        if (aoeRadius > 0) {
          for (const enemy of enemies) {
            if (chebyshev(getUnitCenter(enemy), targetCenter) > aoeRadius) continue;
            attacks.push({
              attackerId: unit.id,
              attackerKind: 'UNIT',
              defenderId: enemy.id,
              defenderKind: 'UNIT',
              damage: attackDamage,
            });
          }
        } else {
          const archerExtraTargets = unit.type === 'ARCHER' ? (unit.roundKillBlows ?? 0) : 0;
          const targetsToHit =
            archerExtraTargets > 0
              ? getUnitTargetsInAttackRange(unit, enemies).slice(0, 1 + archerExtraTargets)
              : [target.unit];
          for (const targetUnit of targetsToHit) {
            attacks.push({
              attackerId: unit.id,
              attackerKind: 'UNIT',
              defenderId: targetUnit.id,
              defenderKind: 'UNIT',
              damage: attackDamage,
            });
          }
        }
      }
      return;
    }

    // Stay put while waiting on cooldown to avoid jittery ping-pong movement.
    if (inRange) return;
    if (unit.moveCooldownMs > 0) return;

    const currentZone = zoneOf(params.grid, unit);
    const enemyZoneCounts = zoneCounts[unit.team === 'PLAYER' ? 'ENEMY' : 'PLAYER'];
    const shouldStageToNeutral =
      target.kind !== 'BUILDING' &&
      neutralCenterY !== null &&
      currentZone !== 'NEUTRAL' &&
      enemyZoneCounts.NEUTRAL === 0 &&
      enemyZoneCounts[currentZone] === 0;

    const moveTarget = shouldStageToNeutral ? { x: unit.x, y: neutralCenterY } : targetCenter;
    const tieBreaker = unit.id < target.id ? 'VERTICAL' : 'HORIZONTAL';
    const orbitDirection: 1 | -1 = (unit.id + target.id) % 2 === 0 ? 1 : -1;
    const step = getMoveStepToward(params.grid, unit, moveTarget, occupiedByKey, tieBreaker, orbitDirection);
    if (!step) return;
    moves.push({ unitId: unit.id, toX: step.x, toY: step.y });
  };

  const considerBuilding = (building: BuildingState, enemies: readonly UnitState[]): void => {
    const attackStats = getBuildingAttackStats(building.type, building.tier ?? 1);
    if (!attackStats) return;
    if (building.attackCooldownMs > 0) return;
    const buildingCenter = getBuildingCenter(building);
    const targets = enemies
      .map((enemy) => {
        const enemyCenter = getUnitCenter(enemy);
        const dist =
          attackStats.attackDistance === 'CHEBYSHEV'
            ? chebyshev(buildingCenter, enemyCenter)
            : manhattan(buildingCenter, enemyCenter);
        return { enemy, dist };
      })
      .filter((candidate) => candidate.dist <= attackStats.attackRange)
      .sort((a, b) => (a.dist === b.dist ? a.enemy.id - b.enemy.id : a.dist - b.dist))
      .slice(0, attackStats.maxTargets)
      .map((candidate) => candidate.enemy);
    if (targets.length === 0) return;
    for (const target of targets) {
      attacks.push({
        attackerId: building.id,
        attackerKind: 'BUILDING',
        defenderId: target.id,
        defenderKind: 'UNIT',
        damage: attackStats.attackDamage,
      });
    }
    buildingsThatAttacked.add(building.id);
  };

  for (const unit of alive) {
    const allies = unit.team === 'PLAYER' ? playerUnits : enemyUnits;
    const enemies = unit.team === 'PLAYER' ? enemyUnits : playerUnits;
    const buildings = unit.team === 'PLAYER' ? enemyBuildings : playerBuildings;
    considerUnit(unit, allies, enemies, buildings);
  }

  for (const building of aliveBuildings) {
    const enemies = building.team === 'PLAYER' ? enemyUnits : playerUnits;
    considerBuilding(building, enemies);
  }

  const {
    afterAttacks,
    afterBuildingAttacks,
    unitsById,
    damageByDefender,
    xpGains,
    knightKnightHits,
    knightArcherHits,
    knightMageHits,
  } = resolveDamage(params, alive, aliveBuildings, attacks, buildingsThatAttacked, oilFlaskDrops);
  const { afterDeathBuffs, spawnedUnitsFromDeaths, occupiedAfterAttacks, nextSpawnId, blinked } = aftermath(
    params,
    alive,
    aliveBuildings,
    attacks,
    afterAttacks,
    afterBuildingAttacks,
    unitsById,
    damageByDefender
  );

  const unitsAfterSpawns = [...afterDeathBuffs, ...spawnedUnitsFromDeaths];
  const aliveIdsAfterAttacks = new Set<number>(unitsAfterSpawns.map((u) => u.id));
  const afterAttacksById = new Map<number, UnitState>(unitsAfterSpawns.map((u) => [u.id, u]));

  const winners = new Map<number, MoveIntent>();
  const takenTargets = new Set<string>();
  for (const move of moves) {
    if (blinked.has(move.unitId) || !aliveIdsAfterAttacks.has(move.unitId)) continue;
    const mover = afterAttacksById.get(move.unitId);
    if (!mover) continue;
    if (!canOccupyAnchor(params.grid, mover, { x: move.toX, y: move.toY }, occupiedAfterAttacks)) continue;
    const targetCells = getUnitFootprintCells(mover.type, { x: move.toX, y: move.toY });
    if (targetCells.some((cell) => takenTargets.has(keyOf(cell.x, cell.y)))) continue;
    for (const cell of targetCells) {
      takenTargets.add(keyOf(cell.x, cell.y));
    }
    winners.set(move.unitId, move);
  }

  const movedUnits = unitsAfterSpawns.map((u) => {
    const winner = winners.get(u.id);
    if (!winner) return u;
    const movedUnit = { ...u, x: winner.toX, y: winner.toY };
    return {
      ...movedUnit,
      moveCooldownMs: getUnitMoveCooldownMs(u.type),
    };
  });

  return {
    strikes: attacks,
    nextUnitId: nextSpawnId,
    units: movedUnits,
    buildings: afterBuildingAttacks,
    xpGains,
    knightKnightHits,
    knightArcherHits,
    knightMageHits,
  };
};

export const countAliveByTeam = (units: readonly UnitState[], team: Team): number =>
  units.reduce((count, u) => (u.team === team && u.hp > 0 ? count + 1 : count), 0);

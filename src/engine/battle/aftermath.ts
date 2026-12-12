import type { AttackIntent } from '../domain/events';
import type { BuildingState, GridState, UnitState } from '../game/types';
import { getBuildingFootprint, getBuildingCenter } from '../game/buildingCatalog';
import {
  getUnitBlueprint,
  getUnitCenter,
  getUnitFootprint,
  getUnitFootprintCells,
  getPlacementOffsets,
  isGoblinPackUnitType,
} from '../game/unitCatalog';
import {
  applyUnitHpBonuses,
  chebyshev,
  findNearestOpenSpawnAnchor,
  isUnitWithinAttackRange,
  keyOf,
  spawnUnitNearOrigin,
} from './simulationSupport';

// Resolve chained explosions before placing echoes, golem squads and blood summons.
export function aftermath(
  params: { grid: GridState; nextUnitId?: number },
  alive: UnitState[],
  aliveBuildings: BuildingState[],
  attacks: AttackIntent[],
  afterAttacks: UnitState[],
  afterBuildingAttacks: BuildingState[],
  unitsById: Map<number, UnitState>,
  damageByDefender: Map<number, number>
) {
  const blinked = new Set<number>();
  const processedBloodGoblinDeaths = new Set<number>();
  while (true) {
    const newlyDeadBloodGoblins = alive.filter(
      (unit) =>
        unit.type === 'BLOOD_GOBLIN' &&
        !processedBloodGoblinDeaths.has(unit.id) &&
        !afterAttacks.some((survivor) => survivor.id === unit.id)
    );
    if (newlyDeadBloodGoblins.length === 0) break;
    const splashDamageByUnit = new Map<number, number>();
    for (const deadBloodGoblin of newlyDeadBloodGoblins) {
      processedBloodGoblinDeaths.add(deadBloodGoblin.id);
      for (const survivor of afterAttacks) {
        if (survivor.inactiveMsRemaining || survivor.team === deadBloodGoblin.team) continue;
        if (chebyshev(getUnitCenter(survivor), getUnitCenter(deadBloodGoblin)) > 5) continue;
        splashDamageByUnit.set(survivor.id, (splashDamageByUnit.get(survivor.id) ?? 0) + 1);
      }
    }
    if (splashDamageByUnit.size === 0) continue;
    afterAttacks = afterAttacks
      .map((unit) => ({ ...unit, hp: Math.max(0, unit.hp - (splashDamageByUnit.get(unit.id) ?? 0)) }))
      .filter((unit) => unit.hp > 0);
  }

  const deadUnits = alive.filter((unit) => !afterAttacks.some((survivor) => survivor.id === unit.id));
  let afterDeathBuffs = afterAttacks.map((unit) => ({ ...unit }));
  for (const deadUnit of deadUnits) {
    if (!isGoblinPackUnitType(deadUnit.type)) continue;
    afterDeathBuffs = afterDeathBuffs.map((unit) => {
      const blueprint = getUnitBlueprint(unit.type);
      const deathBonusRadius = blueprint.goblinDeathHpBonusRadius ?? 0;
      const deathBonusPerDeath = blueprint.goblinDeathHpBonusPerDeath ?? 0;
      if (deathBonusRadius <= 0 || deathBonusPerDeath <= 0) return unit;
      if (chebyshev(getUnitCenter(unit), getUnitCenter(deadUnit)) > deathBonusRadius) return unit;
      return { ...unit, roundHpBonusPct: (unit.roundHpBonusPct ?? 0) + deathBonusPerDeath };
    });
  }
  afterDeathBuffs = applyUnitHpBonuses(afterDeathBuffs);

  // Summon IDs must outlive a death and stay disjoint from cave recruits.
  let nextSpawnId = Math.max(
    params.nextUnitId ?? 1,
    alive.reduce((n, u) => Math.max(n, u.id + 1), 1)
  );
  const spawnedUnitsFromDeaths: UnitState[] = [];

  const occupiedAfterAttacks = new Map<string, string>();
  const buildingsById = new Map<number, BuildingState>(aliveBuildings.map((building) => [building.id, building]));
  for (const unit of afterDeathBuffs) {
    const footprint = getUnitFootprint(unit.type);
    for (let dy = 0; dy < footprint.height; dy++) {
      for (let dx = 0; dx < footprint.width; dx++) {
        occupiedAfterAttacks.set(keyOf(unit.x + dx, unit.y + dy), `unit:${unit.id}`);
      }
    }
  }
  for (const building of afterBuildingAttacks) {
    const footprint = getBuildingFootprint(building.type);
    for (let dy = 0; dy < footprint.height; dy++) {
      for (let dx = 0; dx < footprint.width; dx++) {
        occupiedAfterAttacks.set(keyOf(building.x + dx, building.y + dy), `building:${building.id}`);
      }
    }
  }

  afterDeathBuffs = afterDeathBuffs.map((unit) => {
    if (unit.type !== 'MAGE' || unit.isMirrorImage || unit.mageBlinkUsed) return unit;
    if ((damageByDefender.get(unit.id) ?? 0) <= 0) return unit;

    const incomingAttack = attacks.find(
      (attack) => attack.defenderKind === 'UNIT' && attack.defenderId === unit.id
    );
    const attackerUnit = incomingAttack?.attackerKind === 'UNIT' ? unitsById.get(incomingAttack.attackerId) : null;
    const attackerBuilding =
      incomingAttack?.attackerKind === 'BUILDING' ? buildingsById.get(incomingAttack.attackerId) : null;
    const attackerCenter = attackerUnit
      ? getUnitCenter(attackerUnit)
      : attackerBuilding
        ? getBuildingCenter(attackerBuilding)
        : { x: unit.x, y: unit.team === 'PLAYER' ? unit.y + 1 : unit.y - 1 };

    const unitCenter = getUnitCenter(unit);
    const deltaX = unitCenter.x - attackerCenter.x;
    const deltaY = unitCenter.y - attackerCenter.y;
    const blinkDirection =
      Math.abs(deltaY) >= Math.abs(deltaX) && deltaY !== 0
        ? { x: 0, y: Math.sign(deltaY) }
        : deltaX !== 0
          ? { x: Math.sign(deltaX), y: 0 }
          : { x: 0, y: unit.team === 'PLAYER' ? -1 : 1 };
    const blinkOrigin = { x: unit.x + blinkDirection.x * 5, y: unit.y + blinkDirection.y * 5 };

    for (const cell of getUnitFootprintCells(unit.type, { x: unit.x, y: unit.y })) {
      occupiedAfterAttacks.delete(keyOf(cell.x, cell.y));
    }

    const blinkAnchor = findNearestOpenSpawnAnchor(params.grid, unit, blinkOrigin, occupiedAfterAttacks) ?? {
      x: unit.x,
      y: unit.y,
    };
    blinked.add(unit.id);
    const blinkedMage = { ...unit, x: blinkAnchor.x, y: blinkAnchor.y, mageBlinkUsed: true };

    for (const cell of getUnitFootprintCells(blinkedMage.type, blinkAnchor)) {
      occupiedAfterAttacks.set(keyOf(cell.x, cell.y), `unit:${blinkedMage.id}`);
    }

    for (let i = 0; i < 4; i++) {
      const spawn = spawnUnitNearOrigin({
        grid: params.grid,
        occupiedByKey: occupiedAfterAttacks,
        unitType: 'MAGE',
        origin: blinkAnchor,
        team: blinkedMage.team,
        tier: blinkedMage.tier,
        nextSpawnId,
      });
      if (!spawn) break;
      spawnedUnitsFromDeaths.push({
        ...spawn,
        hp: blinkedMage.maxHp * 0.1,
        maxHp: blinkedMage.maxHp * 0.1,
        attackCooldownMs: blinkedMage.attackCooldownMs,
        moveCooldownMs: blinkedMage.moveCooldownMs,
        inactiveMsRemaining: blinkedMage.inactiveMsRemaining,
        xp: blinkedMage.xp,
        roundHpBonusPct: blinkedMage.roundHpBonusPct,
        roundDamageBonusPct: blinkedMage.roundDamageBonusPct,
        roundKillBlows: blinkedMage.roundKillBlows,
        bleedStacks: blinkedMage.bleedStacks,
        bloodMageSpawnsCreated: blinkedMage.bloodMageSpawnsCreated,
        mageBlinkUsed: true,
        isMirrorImage: true,
        statMultiplier: 0.1,
        oilFlaskUsed: false,
        oilFlaskX: null,
        oilFlaskY: null,
      });
      nextSpawnId += 1;
    }

    return blinkedMage;
  });

  const bloodMages = alive.filter(
    (unit) => !unit.inactiveMsRemaining && getUnitBlueprint(unit.type).spawnsOnDeathsInRange
  );
  const bloodMageSpawnCounts = new Map<number, number>(
    bloodMages.map((unit) => [unit.id, unit.bloodMageSpawnsCreated ?? 0])
  );

  for (const deadUnit of deadUnits) {
    if (deadUnit.type !== 'GOLEM') continue;
    const goblinSquadSize = getPlacementOffsets('GOBLIN').length;
    for (let i = 0; i < goblinSquadSize; i++) {
      const spawn = spawnUnitNearOrigin({
        grid: params.grid,
        occupiedByKey: occupiedAfterAttacks,
        unitType: 'GOBLIN',
        origin: { x: deadUnit.x, y: deadUnit.y },
        team: deadUnit.team,
        tier: deadUnit.tier,
        nextSpawnId,
      });
      if (!spawn) break;
      spawnedUnitsFromDeaths.push(spawn);
      nextSpawnId += 1;
    }
  }

  for (const bloodMage of bloodMages) {
    for (const deadUnit of deadUnits) {
      if (deadUnit.type === 'BLOOD_GOBLIN' || (bloodMageSpawnCounts.get(bloodMage.id) ?? 0) >= 6) continue;
      if (!isUnitWithinAttackRange(bloodMage, deadUnit)) continue;
      const spawn = spawnUnitNearOrigin({
        grid: params.grid,
        occupiedByKey: occupiedAfterAttacks,
        unitType: 'BLOOD_GOBLIN',
        origin: { x: deadUnit.x, y: deadUnit.y },
        team: bloodMage.team,
        tier: deadUnit.tier,
        nextSpawnId,
      });
      if (!spawn) continue;
      spawnedUnitsFromDeaths.push(spawn);
      bloodMageSpawnCounts.set(bloodMage.id, (bloodMageSpawnCounts.get(bloodMage.id) ?? 0) + 1);
      nextSpawnId += 1;
    }
  }

  for (const deadUnit of deadUnits) {
    if (deadUnit.type !== 'BLOOD_MAGE') continue;
    const explosionCount = Math.min(8, (bloodMageSpawnCounts.get(deadUnit.id) ?? 0) * 2);
    for (let i = 0; i < explosionCount; i++) {
      const spawn = spawnUnitNearOrigin({
        grid: params.grid,
        occupiedByKey: occupiedAfterAttacks,
        unitType: 'BLOOD_GOBLIN',
        origin: { x: deadUnit.x, y: deadUnit.y },
        team: deadUnit.team,
        tier: deadUnit.tier,
        nextSpawnId,
      });
      if (!spawn) break;
      spawnedUnitsFromDeaths.push(spawn);
      nextSpawnId += 1;
    }
  }

  afterDeathBuffs = afterDeathBuffs.map((unit) =>
    unit.type === 'BLOOD_MAGE'
      ? { ...unit, bloodMageSpawnsCreated: bloodMageSpawnCounts.get(unit.id) ?? unit.bloodMageSpawnsCreated }
      : unit
  );

  return { afterDeathBuffs, spawnedUnitsFromDeaths, occupiedAfterAttacks, nextSpawnId, blinked };
}

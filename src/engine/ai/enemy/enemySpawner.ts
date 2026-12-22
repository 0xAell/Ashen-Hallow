import type { BuildingState, BuildingType, DeploymentUnit, GridState, UnitState, UnitType } from '../../game/types';
import {
  createUnit,
  getCounterUnitType,
  getPlacementFootprint,
  getPlacementOffsets,
  getUnitBlueprint,
  getUnitFootprint,
} from '../../game/unitCatalog';
import { createBuilding, getBuildingBlueprint, getBuildingFootprint } from '../../game/buildingCatalog';
import { isEnemyDeployableCell, isPlayerFlankCell } from '../../game/grid';
import { GAME_CONFIG } from '../../config/gameConfig';
import { addXp, xpRequiredForTier } from '../../game/xp';
import { getRaceBuildingTypes, getRaceUnitTypes } from '../../game/races';

interface EnemyPlacement {
  type: UnitType;
  anchor: { x: number; y: number };
  deploymentIds: number[];
}

const createUnitCountRecord = (): Record<UnitType, number> => ({
  KNIGHT: 0,
  GOBLIN: 0,
  BLOOD_GOBLIN: 0,
  ARCHER: 0,
  SNIPER: 0,
  MAGE: 0,
  BLOOD_MAGE: 0,
  GOLEM: 0,
  HOBGOBLIN: 0,
});

export const spawnEnemyUnits = (params: {
  grid: GridState;
  playerUnits: readonly UnitState[];
  buildings: readonly BuildingState[];
  existingEnemyDeployments: readonly DeploymentUnit[];
  nextUnitId: number;
  nextBuildingId: number;
  rngSeed: number;
  turn: number;
  enemyGoldDebtNextTurn: number;
  enemyGold: number;
  enemyUnlockedUnits: Record<UnitType, boolean>;
  enemyPlacementSlots: number;
  enemyNextPlacementSlotCost: number;
  enemyRace: 'HUMAN' | 'ORC';
  tactical?: boolean;
}): {
  enemyUnits: UnitState[];
  enemyDeployments: DeploymentUnit[];
  buildings: BuildingState[];
  nextUnitId: number;
  nextBuildingId: number;
  nextSeed: number;
  nextEnemyGoldDebtNextTurn: number;
  nextEnemyGold: number;
  nextEnemyUnlockedUnits: Record<UnitType, boolean>;
  nextEnemyPlacementSlots: number;
  nextEnemyNextPlacementSlotCost: number;
} => {
  const enemyUnits: UnitState[] = [];
  const nextBuildings: BuildingState[] = [...params.buildings];
  const enemyDeployments: DeploymentUnit[] = params.existingEnemyDeployments.map(d => ({
    ...d,
    xp: d.xp ?? 0,
    tier: d.tier ?? 1,
  }));
  let nextUnitId = params.nextUnitId;
  let nextBuildingId = params.nextBuildingId;
  let seed = params.rngSeed;
  const unlockedUnits: Record<UnitType, boolean> = { ...params.enemyUnlockedUnits };
  let placementSlots = params.enemyPlacementSlots;
  let nextPlacementSlotCost = params.enemyNextPlacementSlotCost;
  const newPlacements: EnemyPlacement[] = [];

  const nextRand = (): number => {
    // xorshift32
    seed |= 0;
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    // Convert to [0, 1)
    return (seed >>> 0) / 0x100000000;
  };

  const keyOf = (x: number, y: number): string => `${x},${y}`;

  const shuffleInPlace = <T>(items: T[]): void => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(nextRand() * (i + 1));
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
  };

  const allTypes = getRaceUnitTypes(params.enemyRace);

  const placementCost = (unitType: UnitType): number => getUnitBlueprint(unitType).placementCost;
  const unlockCost = (unitType: UnitType): number => getUnitBlueprint(unitType).unlockCost;
  const incrementalCost = (unitType: UnitType): number =>
    placementCost(unitType) + (unlockedUnits[unitType] ? 0 : unlockCost(unitType));
  const minIncrementalCost = allTypes.reduce((min, type) => Math.min(min, incrementalCost(type)), Number.POSITIVE_INFINITY);

  const playerCounts: Record<UnitType, number> = createUnitCountRecord();
  for (const unit of params.playerUnits) playerCounts[unit.type] += 1;

  const enemyCounts: Record<UnitType, number> = createUnitCountRecord();
  for (const deployment of enemyDeployments) enemyCounts[deployment.type] += 1;

  const occupied = new Set<string>();
  const addFootprintToOccupied = (unitType: UnitType, anchor: { x: number; y: number }): void => {
    const footprint = getUnitFootprint(unitType);
    for (let dy = 0; dy < footprint.height; dy++) {
      for (let dx = 0; dx < footprint.width; dx++) {
        occupied.add(keyOf(anchor.x + dx, anchor.y + dy));
      }
    }
  };
  const addBuildingToOccupied = (building: BuildingState): void => {
    const footprint = getBuildingFootprint(building.type);
    for (let dy = 0; dy < footprint.height; dy++) {
      for (let dx = 0; dx < footprint.width; dx++) {
        occupied.add(keyOf(building.x + dx, building.y + dy));
      }
    }
  };

  for (const unit of params.playerUnits) {
    addFootprintToOccupied(unit.type, unit);
  }

  for (const building of params.buildings) {
    addBuildingToOccupied(building);
  }

  for (const deployment of enemyDeployments) {
    addFootprintToOccupied(deployment.type, deployment);
  }

  const isAnchorValidWithOccupied = (
    unitType: UnitType,
    anchor: { x: number; y: number },
    occupiedKeys: ReadonlySet<string>
  ): boolean => {
    const footprint = getPlacementFootprint(unitType);
    for (let dy = 0; dy < footprint.height; dy++) {
      for (let dx = 0; dx < footprint.width; dx++) {
        const x = anchor.x + dx;
        const y = anchor.y + dy;
        if (x < 0 || x >= params.grid.cols || y < 0 || y >= params.grid.rows) return false;
        if (
          !isEnemyDeployableCell(
            params.grid,
            { x, y },
            params.turn,
            GAME_CONFIG.flankColsPerSide,
            GAME_CONFIG.flankUnlockTurn
          )
        ) {
          return false;
        }
        if (occupiedKeys.has(keyOf(x, y))) return false;
      }
    }
    return true;
  };

  const getAnchorsForType = (
    unitType: UnitType,
    occupiedKeys: ReadonlySet<string> = occupied
  ): Array<{ x: number; y: number }> => {
    const footprint = getPlacementFootprint(unitType);
    const anchors: Array<{ x: number; y: number }> = [];
    const maxX = params.grid.cols - footprint.width;
    const maxY = params.grid.rows - footprint.height;
    for (let y = 0; y <= maxY; y++) {
      for (let x = 0; x <= maxX; x++) {
        const anchor = { x, y };
        if (!isAnchorValidWithOccupied(unitType, anchor, occupiedKeys)) continue;
        anchors.push(anchor);
      }
    }
    return anchors;
  };

  const isBuildingAnchorValid = (
    buildingType: BuildingType,
    anchor: { x: number; y: number },
    occupiedKeys: ReadonlySet<string>
  ): boolean => {
    const footprint = getBuildingFootprint(buildingType);
    for (let dy = 0; dy < footprint.height; dy++) {
      for (let dx = 0; dx < footprint.width; dx++) {
        const x = anchor.x + dx;
        const y = anchor.y + dy;
        if (x < 0 || x >= params.grid.cols || y < 0 || y >= params.grid.rows) return false;
        if (params.grid.cells[y][x].zone !== 'ENEMY') return false;
        if (
          !isEnemyDeployableCell(
            params.grid,
            { x, y },
            params.turn,
            GAME_CONFIG.flankColsPerSide,
            GAME_CONFIG.flankUnlockTurn
          )
        ) {
          return false;
        }
        if (occupiedKeys.has(keyOf(x, y))) return false;
      }
    }
    return true;
  };

  const getAnchorsForBuilding = (
    buildingType: BuildingType,
    occupiedKeys: ReadonlySet<string> = occupied
  ): Array<{ x: number; y: number }> => {
    const footprint = getBuildingFootprint(buildingType);
    const anchors: Array<{ x: number; y: number }> = [];
    const maxX = params.grid.cols - footprint.width;
    const maxY = params.grid.rows - footprint.height;
    for (let y = 0; y <= maxY; y++) {
      for (let x = 0; x <= maxX; x++) {
        const anchor = { x, y };
        if (!isBuildingAnchorValid(buildingType, anchor, occupiedKeys)) continue;
        if (params.tactical && (params.grid.cells[y][x].zone !== 'ENEMY' ||
          (buildingType === 'GOLD_MINE' ? y > 2 : y < 3))) continue;
        anchors.push(anchor);
      }
    }
    return anchors;
  };

  const openEnemyCells: Array<{ x: number; y: number }> = [];
  let minEnemyY = Number.POSITIVE_INFINITY;
  let maxEnemyY = Number.NEGATIVE_INFINITY;
  for (let y = 0; y < params.grid.rows; y++) {
    for (let x = 0; x < params.grid.cols; x++) {
      if (
        !isEnemyDeployableCell(
          params.grid,
          { x, y },
          params.turn,
          GAME_CONFIG.flankColsPerSide,
          GAME_CONFIG.flankUnlockTurn
        )
      )
        continue;
      if (occupied.has(keyOf(x, y))) continue;
      openEnemyCells.push({ x, y });
      minEnemyY = Math.min(minEnemyY, y);
      maxEnemyY = Math.max(maxEnemyY, y);
    }
  }
  const openCellCount = openEnemyCells.length;

  let availableGold = Math.max(0, params.enemyGold);
  let nextEnemyGoldDebtNextTurn = 0;

  if (openCellCount > 0) {
    const shouldTakeLoan =
      availableGold < minIncrementalCost ||
      (availableGold < minIncrementalCost * 2 && nextRand() < 0.6) ||
      nextRand() < 0.15;
    if (shouldTakeLoan) {
      availableGold += 2;
      nextEnemyGoldDebtNextTurn = 3;
    }
  }

  const upgradeCost = (unitType: UnitType): number => getUnitBlueprint(unitType).placementCost;

  const applyEnemyUpgrades = (): void => {
    if (availableGold <= 0) return;
    const candidates = enemyDeployments.slice();
    shuffleInPlace(candidates);
    for (const deployment of candidates) {
      const cost = upgradeCost(deployment.type);
      let tier = deployment.tier ?? 1;
      let xp = deployment.xp ?? 0;
      const requiredXp = xpRequiredForTier(deployment.type, tier);
      if (deployment.lastUpgradeTurn === params.turn) continue;
      if (availableGold >= cost && xp >= requiredXp) {
        availableGold -= cost;
        const nextTier = tier + 1;
        xp = addXp(Math.max(0, xp - requiredXp), 0, deployment.type, nextTier);
        tier = nextTier;
        const squad = deployment.squadId === undefined ? [deployment] :
          enemyDeployments.filter(d => d.squadId === deployment.squadId);
        for (const member of squad) {
          member.tier = tier;
          member.xp = xp;
          member.lastUpgradeTurn = params.turn;
        }
      }
    }
  };

  applyEnemyUpgrades();

  const enemyBuildingTypes = getRaceBuildingTypes(params.enemyRace);
  const buildingCounts = new Map<BuildingType, number>();
  for (const building of nextBuildings) {
    if (building.team !== 'ENEMY') continue;
    buildingCounts.set(building.type, (buildingCounts.get(building.type) ?? 0) + 1);
  }

  const placeEnemyBuilding = (buildingType: BuildingType, anchor: { x: number; y: number }): void => {
    const building = createBuilding({
      id: nextBuildingId++,
      team: 'ENEMY',
      type: buildingType,
      x: anchor.x,
      y: anchor.y,
    });
    nextBuildings.push(building);
    addBuildingToOccupied(building);
    buildingCounts.set(buildingType, (buildingCounts.get(buildingType) ?? 0) + 1);
  };

  const affordableBuildingTypes = (): BuildingType[] =>
    enemyBuildingTypes.filter(buildingType => {
      const blueprint = getBuildingBlueprint(buildingType);
      const maxCount = blueprint.maxCount ?? 1;
      if ((buildingCounts.get(buildingType) ?? 0) >= maxCount) return false;
      if (blueprint.placementCost > availableGold) return false;
      const goldAfterBuild = availableGold - blueprint.placementCost;
      if (enemyDeployments.length === 0 && goldAfterBuild < minIncrementalCost) return false;
      return getAnchorsForBuilding(buildingType).length > 0;
    });

  const preferredBuildingOrder = [...enemyBuildingTypes].sort((a, b) => {
    if (params.enemyRace === 'HUMAN') {
      if (params.turn >= 4 && a === 'ARCHER_TOWER') return -1;
      if (params.turn >= 4 && b === 'ARCHER_TOWER') return 1;
    }
    if (a === 'GOLD_MINE' && (buildingCounts.get(a) ?? 0) === 0) return -1;
    if (b === 'GOLD_MINE' && (buildingCounts.get(b) ?? 0) === 0) return 1;
    return getBuildingBlueprint(a).placementCost - getBuildingBlueprint(b).placementCost;
  });

  let buildingPlacementsRemaining = params.tactical
    ? Number(params.turn >= 2 && (params.turn === 2 || params.turn % 3 === 1))
    : Number(!nextBuildings.some(building => building.team === 'ENEMY'));
  while (buildingPlacementsRemaining > 0) {
    const affordable = affordableBuildingTypes();
    if (affordable.length === 0) break;
    const picked = preferredBuildingOrder.find(type => affordable.includes(type)) ?? affordable[0];
    const anchors = getAnchorsForBuilding(picked);
    if (anchors.length === 0) break;
    const anchor = anchors[Math.floor(nextRand() * anchors.length)];
    availableGold -= getBuildingBlueprint(picked).placementCost;
    placeEnemyBuilding(picked, anchor);
    buildingPlacementsRemaining -= 1;
  }

  const weights: Record<UnitType, number> = {
    ...createUnitCountRecord(),
    KNIGHT: 1,
    GOBLIN: 1,
    BLOOD_GOBLIN: 0,
    ARCHER: 1,
    SNIPER: 1,
    MAGE: 1,
    BLOOD_MAGE: 1,
    GOLEM: 1,
    HOBGOBLIN: 1,
  };
  const goblinMageCounterWeight = 0.12;
  if (params.enemyRace === 'HUMAN') {
    weights.MAGE += 4.5;
    weights.ARCHER += 1.2;
    weights.SNIPER = Math.max(0.4, weights.SNIPER - 0.35);
  }

  let mostCommon: UnitType = allTypes[0] ?? 'KNIGHT';
  let mostCommonCount = -1;
  for (const type of Object.keys(playerCounts) as UnitType[]) {
    const count = playerCounts[type];
    if (count > mostCommonCount) {
      mostCommon = type;
      mostCommonCount = count;
    }
    if (count > 0) {
      const counter = getCounterUnitType(type);
      weights[counter] += count * 0.35;
      if (params.enemyRace === 'ORC') {
        weights.GOLEM += (type === 'MAGE' ? 0.7 : 0.1) * count;
        weights.BLOOD_MAGE += (type === 'KNIGHT' ? 0.6 : 0.14) * count;
        weights.HOBGOBLIN += (type === 'ARCHER' ? 0.7 : 0.1) * count;
      }
      if (type === 'GOBLIN') {
        weights.MAGE += count * goblinMageCounterWeight;
      }
    }
  }

  for (const type of allTypes) {
    if (enemyCounts[type] > 0) {
      weights[type] = Math.max(0.4, weights[type] - enemyCounts[type] * 0.2);
    }
  }

  const strategyRoll = nextRand();
  if (strategyRoll < 0.25) {
    weights[getCounterUnitType(mostCommon)] += 1.2;
  } else if (strategyRoll < 0.5) {
    weights.ARCHER += 1.8;
    weights.MAGE += 1.2;
  } else if (strategyRoll < 0.7) {
    weights.KNIGHT += 2;
  } else if (strategyRoll < 0.85) {
    weights.MAGE += 2;
  } else {
    weights.KNIGHT += 0.6;
    weights.ARCHER += 0.6;
    weights.MAGE += 0.6;
  }

  for (const type of allTypes) {
    weights[type] += nextRand() * 0.5;
  }

  const zoneHeight = Number.isFinite(minEnemyY) && Number.isFinite(maxEnemyY) ? maxEnemyY - minEnemyY + 1 : 0;
  const backMaxY = minEnemyY + Math.floor(zoneHeight / 3);
  const frontMinY = minEnemyY + Math.floor((zoneHeight * 2) / 3);

  const rowBand = (y: number): 'front' | 'mid' | 'back' => {
    if (y <= backMaxY) return 'back';
    if (y >= frontMinY) return 'front';
    return 'mid';
  };

  const pickCellForType = (
    type: UnitType,
    occupiedKeys: ReadonlySet<string> = occupied
  ): { x: number; y: number } | null => {
    const anchors = getAnchorsForType(type, occupiedKeys);
    if (anchors.length === 0) return null;
    shuffleInPlace(anchors);
    const preferences: Array<'front' | 'mid' | 'back'> =
      type === 'KNIGHT' || type === 'GOLEM' || type === 'GOBLIN' || type === 'BLOOD_GOBLIN' || type === 'HOBGOBLIN'
        ? ['front', 'mid', 'back']
        : type === 'ARCHER' || type === 'BLOOD_MAGE'
          ? ['mid', 'back', 'front']
          : ['back', 'mid', 'front'];
    for (const band of preferences) {
      const index = anchors.findIndex(cell => rowBand(cell.y) === band &&
        (!params.tactical || Math.abs(cell.x - params.grid.cols / 2) < 11 || params.turn % 3 === 0));
      if (index >= 0) return anchors[index];
    }
    return anchors[0] ?? null;
  };

  const placeEnemyFormation = (
    type: UnitType,
    anchor: { x: number; y: number },
    existingIds: readonly number[] = []
  ): EnemyPlacement => {
    const deploymentIds: number[] = [];
    const squadId = existingIds[0] ?? nextUnitId;
    const spawnOffsets = getPlacementOffsets(type);
    for (let index = 0; index < spawnOffsets.length; index++) {
      const offset = spawnOffsets[index];
      const x = anchor.x + offset.x;
      const y = anchor.y + offset.y;
      addFootprintToOccupied(type, { x, y });
      const id = existingIds[index] ?? nextUnitId++;
      enemyDeployments.push({
        id,
        type,
        x,
        y,
        xp: 0,
        tier: 1,
        squadId: type === 'GOBLIN' ? squadId : undefined,
        placedTurn: params.turn,
      });
      deploymentIds.push(id);
    }
    return { type, anchor, deploymentIds };
  };

  const buildCountsByType = (deployments: readonly DeploymentUnit[]): Record<UnitType, number> => {
    const counts: Record<UnitType, number> = createUnitCountRecord();
    for (const deployment of deployments) counts[deployment.type] += 1;
    return counts;
  };

  const isExactMirror = (deployments: readonly DeploymentUnit[]): boolean => {
    if (deployments.length !== params.playerUnits.length) return false;
    const counts = buildCountsByType(deployments);
    return allTypes.every(type => counts[type] === playerCounts[type]);
  };

  const buildOccupiedWithoutPlacement = (placement: EnemyPlacement): Set<string> => {
    const placementIds = new Set(placement.deploymentIds);
    const occupiedWithoutPlacement = new Set<string>();
    const addFootprint = (unitType: UnitType, anchor: { x: number; y: number }): void => {
      const footprint = getUnitFootprint(unitType);
      for (let dy = 0; dy < footprint.height; dy++) {
        for (let dx = 0; dx < footprint.width; dx++) {
          occupiedWithoutPlacement.add(keyOf(anchor.x + dx, anchor.y + dy));
        }
      }
    };

    for (const unit of params.playerUnits) addFootprint(unit.type, unit);
    for (const building of nextBuildings) {
      const footprint = getBuildingFootprint(building.type);
      for (let dy = 0; dy < footprint.height; dy++) {
        for (let dx = 0; dx < footprint.width; dx++) {
          occupiedWithoutPlacement.add(keyOf(building.x + dx, building.y + dy));
        }
      }
    }
    for (const deployment of enemyDeployments) {
      if (placementIds.has(deployment.id)) continue;
      addFootprint(deployment.type, deployment);
    }

    return occupiedWithoutPlacement;
  };

  const pickWeightedType = (choices: UnitType[]): UnitType => {
    let total = 0;
    for (const type of choices) total += weights[type];
    let roll = nextRand() * total;
    for (const type of choices) {
      roll -= weights[type];
      if (roll <= 0) return type;
    }
    return choices[choices.length - 1];
  };

  const maxByGold = Math.floor(availableGold / minIncrementalCost);
  const baseLimit = Math.max(1, Math.floor(params.turn * 0.8));
  const jitter = nextRand() < 0.4 ? 1 : 0;
  const placementLimit = Math.min(openCellCount, maxByGold, baseLimit + jitter);

  const canAffordAny = (budget: number): boolean => allTypes.some(type => incrementalCost(type) <= budget);

  const getAffordableTypesWithAnchors = (budget: number): UnitType[] => {
    const affordable = allTypes.filter(type => incrementalCost(type) <= budget);
    if (affordable.length === 0) return [];
    return affordable.filter(type => getAnchorsForType(type).length > 0);
  };

  let placementsMade = 0;
  while (placementsMade < placementLimit && canAffordAny(availableGold)) {
    if (placementsMade >= placementSlots) {
      const canBuySlot =
        nextPlacementSlotCost > 0 &&
        availableGold >= nextPlacementSlotCost &&
        canAffordAny(availableGold - nextPlacementSlotCost) &&
        nextRand() < 0.7;
      if (canBuySlot) {
        availableGold -= nextPlacementSlotCost;
        placementSlots += 1;
        nextPlacementSlotCost = 2;
      } else {
        break;
      }
    }

    const affordable = getAffordableTypesWithAnchors(availableGold);
    if (affordable.length === 0) break;
    const picked = pickWeightedType(affordable);
    const cell = pickCellForType(picked);
    if (!cell) break;

    availableGold -= incrementalCost(picked);
    unlockedUnits[picked] = true;
    weights[picked] = Math.max(0.4, weights[picked] * 0.85);
    newPlacements.push(placeEnemyFormation(picked, cell));
    placementsMade += 1;
  }

  if (isExactMirror(enemyDeployments) && newPlacements.length > 0) {
    const candidates = [...newPlacements];
    shuffleInPlace(candidates);

    for (const placement of candidates) {
      const originalPlacementCost = placementCost(placement.type);
      const occupiedWithoutPlacement = buildOccupiedWithoutPlacement(placement);
      const alternatives = allTypes.filter(
        type => type !== placement.type && placementCost(type) <= originalPlacementCost && unlockedUnits[type]
      );
      shuffleInPlace(alternatives);

      for (const alternative of alternatives) {
        const replacementAnchor = isAnchorValidWithOccupied(alternative, placement.anchor, occupiedWithoutPlacement)
          ? placement.anchor
          : pickCellForType(alternative, occupiedWithoutPlacement);
        if (!replacementAnchor) continue;

        const placementIds = new Set(placement.deploymentIds);
        const remainingDeployments = enemyDeployments.filter(deployment => !placementIds.has(deployment.id));
        enemyDeployments.length = 0;
        enemyDeployments.push(...remainingDeployments);

        occupied.clear();
        for (const key of occupiedWithoutPlacement) occupied.add(key);

        const replacement = placeEnemyFormation(alternative, replacementAnchor, placement.deploymentIds);
        placement.type = replacement.type;
        placement.anchor = replacement.anchor;
        placement.deploymentIds = replacement.deploymentIds;
        break;
      }

      if (!isExactMirror(enemyDeployments)) {
        break;
      }
    }
  }

  for (const deployment of enemyDeployments) {
    const placedTurn = deployment.placedTurn ?? -1;
    const inactiveMsRemaining =
      placedTurn === params.turn && isPlayerFlankCell(params.grid, deployment, GAME_CONFIG.flankColsPerSide)
        ? GAME_CONFIG.flankDeployDelayMs
        : 0;
    enemyUnits.push(
      createUnit({
        id: deployment.id,
        team: 'ENEMY',
        type: deployment.type,
        x: deployment.x,
        y: deployment.y,
        xp: deployment.xp,
        tier: deployment.tier,
        inactiveMsRemaining,
      })
    );
  }

  return {
    enemyUnits,
    enemyDeployments,
    buildings: nextBuildings,
    nextUnitId,
    nextBuildingId,
    nextSeed: seed,
    nextEnemyGoldDebtNextTurn,
    nextEnemyGold: availableGold,
    nextEnemyUnlockedUnits: unlockedUnits,
    nextEnemyPlacementSlots: placementSlots,
    nextEnemyNextPlacementSlotCost: nextPlacementSlotCost,
  };
};

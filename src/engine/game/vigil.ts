import type { DeploymentUnit, GameState, Race, Team, UnitType } from './types';
import { createInitialGameState } from './initialState';
import { createGrid, isPlayerFlankCell } from './grid';
import { createUnit, getPlacementOffsets } from './unitCatalog';
import { spawnEnemyUnits } from './enemySpawner';
import { GAME_CONFIG } from '../config/gameConfig';
import {
  deploymentsToPlayerUnitsForBattle,
  getBuildingGoldIncome,
  prepareBuildingsForBattle,
} from './reducerHelpers';
import { gameReducer } from './reducer';
import { consecrate, offering, type Gift } from './oaths';

export const difficulties = {
  pilgrim: {
    name: 'Pilgrim',
    hint: 'A generous purse. The enemy musters slowly.',
    opening: 7,
    enemy: 4,
    income: 2,
  },
  veteran: {
    name: 'Veteran',
    hint: 'Read the enemy formation and exploit its gaps.',
    opening: 6,
    enemy: 5,
    income: 1,
  },
  forsaken: {
    name: 'Forsaken',
    hint: 'The enemy brings extra gold and reinforcements.',
    opening: 6,
    enemy: 7,
    income: 0,
  },
};
export type Difficulty = keyof typeof difficulties;
export interface Rules {
  race: Race;
  difficulty: Difficulty;
  seed: number;
  daily?: string;
}
export interface Vigil {
  rules: Rules;
  state: GameState;
  gifts: Gift[];
  choices: Gift[];
  history: { winner: Team | 'DRAW'; dealt: number; taken: number; pressure: number; seconds: number }[];
}
export const field = () => createGrid(20, 35, 8, 4);
export const eclipse = (turn: number) => Math.max(0, 2 * turn - 15);
export const dailyRules = (day: string): Rules => {
  const seed = [...day].reduce((v, c) => Math.imul(v ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return { seed, race: seed % 2 ? 'ORC' : 'HUMAN', difficulty: 'veteran', daily: day };
};

function scout(s: GameState, rules: Rules): GameState {
  const plan = spawnEnemyUnits({
    ...s,
    playerUnits: s.units.filter((u) => u.team === 'PLAYER'),
    existingEnemyDeployments: s.enemyDeployments,
    enemyPlacementSlots: rules.difficulty === 'forsaken' ? 3 : 2,
    tactical: true,
  });
  return {
    ...s,
    phase: 'DEPLOYMENT',
    rngSeed: plan.nextSeed,
    enemyGold: plan.nextEnemyGold,
    enemyUnlockedUnits: plan.nextEnemyUnlockedUnits,
    enemyGoldDebtNextTurn: plan.nextEnemyGoldDebtNextTurn,
    enemyDeployments: plan.enemyDeployments,
    nextUnitId: plan.nextUnitId,
    nextBuildingId: plan.nextBuildingId,
    buildings: plan.buildings,
    units: [...s.units.filter((u) => u.team === 'PLAYER'), ...plan.enemyUnits],
    message: null,
    intermissionMsRemaining: 0,
    result: null,
    strikes: [],
    battleTimeMs: 0,
    sfxEvents: [],
    hoveredCell: null,
  };
}

export function muster(rules: Rules): Vigil {
  const s = createInitialGameState(rules.race);
  const level = difficulties[rules.difficulty];
  const start = (team: Team, race: Race) => {
    const troops: DeploymentUnit[] = [];
    const add = (type: UnitType, x: number, y: number) => {
      const squadId = s.nextUnitId;
      if (team === 'PLAYER') s.unlockedUnits[type] = true;
      else s.enemyUnlockedUnits[type] = true;
      for (const d of getPlacementOffsets(type))
        troops.push({
          id: s.nextUnitId++,
          type,
          x: x + d.x,
          y: team === 'PLAYER' ? y + d.y : 19 - y - d.y,
          squadId: type === 'GOBLIN' ? squadId : undefined,
          tier: 1,
          xp: 0,
          placedTurn: 1,
        });
    };
    if (race === 'HUMAN') {
      add('KNIGHT', 12, 13);
      add('KNIGHT', 17, 13);
      add('KNIGHT', 22, 13);
      add('ARCHER', 14, 16);
      add('ARCHER', 20, 16);
    } else {
      add('HOBGOBLIN', 14, 13);
      add('HOBGOBLIN', 20, 13);
      add('GOBLIN', 16, 15);
    }
    return troops;
  };
  s.grid = field();
  s.maxHp = s.playerHp = s.enemyHp = 32;
  s.rngSeed = rules.seed || 1;
  s.gold = level.opening;
  s.enemyGold = level.enemy;
  s.placementSlots = 2;
  s.deployments = start('PLAYER', s.playerRace);
  s.enemyDeployments = start('ENEMY', s.enemyRace);
  s.units = deploymentsToPlayerUnitsForBattle(s);
  return { rules, state: scout(s, rules), gifts: [], choices: [], history: [] };
}

export function battle(run: Vigil): GameState {
  const s = run.state;
  if (s.matchResult || s.phase !== 'DEPLOYMENT' || run.choices.length) return s;
  const player = deploymentsToPlayerUnitsForBattle(s).map((u) =>
    consecrate(u, run.gifts, s.playerHp < s.maxHp / 2)
  );
  const enemy = s.enemyDeployments.map((d) =>
    createUnit({
      ...d,
      team: 'ENEMY',
      inactiveMsRemaining:
        d.placedTurn === s.turn && isPlayerFlankCell(s.grid, d, GAME_CONFIG.flankColsPerSide)
          ? GAME_CONFIG.flankDeployDelayMs
          : 0,
    })
  );
  return {
    ...s,
    phase: 'BATTLE',
    units: [...player, ...enemy],
    buildings: prepareBuildingsForBattle(s.buildings),
    battleTimeMs: 0,
    message: null,
    strikes: [],
    result: null,
    sfxEvents: [],
  };
}

export function tick(s: GameState): GameState {
  return gameReducer(s, { type: 'TICK', preserveSurvivors: true, deltaMs: GAME_CONFIG.simulationStepMs });
}

// Both hearts pay the eclipse toll, even during tower standoffs. Resolve death before healing.
export function resolve(run: Vigil, end: GameState): Vigil {
  const summary = end.lastRoundSummary;
  if (!summary || !end.result || summary.round !== run.state.turn || run.history.length !== summary.round - 1)
    return run;
  const { playerDamage, enemyDamage, round, winner } = summary;
  // Breaking a line always matters, even if only a tower or blood summons survived.
  const dealt = winner === 'PLAYER' ? Math.max(2, playerDamage) : playerDamage;
  const taken = winner === 'ENEMY' ? Math.max(2, enemyDamage) : enemyDamage;
  const pressure = eclipse(round);
  const history = [...run.history, { winner, dealt, taken, pressure, seconds: end.battleTimeMs / 1000 }];
  const playerHp = Math.max(0, Math.round((end.playerHp - pressure - (taken - enemyDamage)) * 100) / 100);
  const enemyHp = Math.max(0, Math.round((end.enemyHp - pressure - (dealt - playerDamage)) * 100) / 100);
  if (!playerHp || !enemyHp)
    return {
      ...run,
      history,
      state: {
        ...end,
        turn: round,
        playerHp,
        enemyHp,
        matchResult: {
          winner: playerHp === enemyHp ? 'DRAW' : playerHp > enemyHp ? 'PLAYER' : 'ENEMY',
          reason: 'HP',
        },
      },
    };
  const has = (id: Gift) => run.gifts.includes(id);
  const choices = [2, 5, 8].includes(end.turn) ? offering(run.rules.seed, end.turn, run.gifts) : [];
  const tune = difficulties[run.rules.difficulty];
  const dawnIncome = Math.max(6, end.turn);
  const playerMineIncome = getBuildingGoldIncome(end.buildings, 'PLAYER');
  const enemyMineIncome = getBuildingGoldIncome(end.buildings, 'ENEMY');
  // Human archers chain kills against packs. Stagger their AI budget on Veteran
  // so the Orc player gets a window to invest in an armored line.
  const enemyBonus =
    run.rules.difficulty === 'forsaken'
      ? 1
      : run.rules.difficulty === 'pilgrim'
        ? -1
        : -Number(end.enemyRace === 'HUMAN' && end.turn % 2 === 0);
  const state = scout(
    {
      ...end,
      units: deploymentsToPlayerUnitsForBattle(end),
      enemyHp,
      playerHp: Math.min(end.maxHp, playerHp + (has('mercy') ? 2 : 0)),
      placementSlots: has('banner') ? 3 : 2,
      gold: Math.max(
        0,
        run.state.gold + dawnIncome + playerMineIncome + tune.income + Number(has('tithe')) - run.state.goldDebtNextTurn
      ),
      enemyGold: Math.max(
        1,
        run.state.enemyGold + dawnIncome + enemyMineIncome + enemyBonus - run.state.enemyGoldDebtNextTurn
      ),
    },
    run.rules
  );
  return { ...run, history, choices, state };
}

export function swear(run: Vigil, gift: Gift): Vigil {
  if (!run.choices.includes(gift)) return run;
  const s = run.state;
  return {
    ...run,
    choices: [],
    gifts: [...run.gifts, gift],
    state: {
      ...s,
      playerHp: Math.min(s.maxHp, s.playerHp + (gift === 'mercy' ? 8 : 0)),
      gold: s.gold + (gift === 'tithe' ? 4 : 0),
      placementSlots: s.placementSlots + Number(gift === 'banner'),
    },
  };
}

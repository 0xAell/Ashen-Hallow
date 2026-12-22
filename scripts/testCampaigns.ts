import {
  muster,
  dailyRules,
  swear,
  battle,
  resolve,
  difficulties,
  eclipse,
  type Difficulty,
} from '../src/engine/game/vigil';
import { moveTarget, orderAt, price, reinforce, group, issue, roster } from '../src/engine/game/orders';
import { gameReducer } from '../src/engine/game/reducer';
import { getPlacementOffsets, createUnit, getUnitFootprintCells } from '../src/engine/game/unitCatalog';
import { createBuilding, getBuildingFootprintCells } from '../src/engine/game/buildingCatalog';
import { applyXpToDeployments } from '../src/engine/game/reducerHelpers';
import { isInBounds } from '../src/engine/game/grid';
import type { GameState, Race } from '../src/engine/game/types';
import { offering, consecrate } from '../src/engine/game/oaths';
import { applyUnitHpBonuses } from '../src/engine/battle/simulationSupport';
import { Recording } from '../src/engine/game/recording';
import { stepBattle } from '../src/engine/game/simulateBattle';
import { xpRequiredForTier } from '../src/engine/game/xp';

function check(value: unknown, msg: string): asserts value {
  if (!value) throw Error(msg);
}
const same = (a: unknown, b: unknown, msg: string) => check(JSON.stringify(a) === JSON.stringify(b), msg);
function audit(s: GameState) {
  const ids = new Set<number>(),
    cells = new Set<number>();
  const occupied = [
    ...s.units.flatMap((u) => getUnitFootprintCells(u.type, u)),
    ...s.buildings.flatMap((b) => getBuildingFootprintCells(b.type, b)),
  ];
  for (const p of occupied) {
    const key = p.x + p.y * s.grid.cols;
    check(
      isInBounds(s.grid, p) && !cells.has(key),
      `Overlapping or off-board at ${p.x},${p.y} round ${s.turn} tick ${s.battleTimeMs}`
    );
    cells.add(key);
  }
  for (const u of s.units) {
    check(u.hp > 0 && u.hp <= u.maxHp + 0.000001, 'Invalid health for ' + u.type);
    check(
      !ids.has(u.id) && u.id < s.nextUnitId,
      'Reused or invalid unit ID ' + u.id + ' / ' + s.nextUnitId + ' ' + u.type + ' t=' + s.battleTimeMs
    );
    ids.add(u.id);
  }
  check(Number.isInteger(s.gold) && s.gold >= 0 && s.enemyGold >= 0, 'Impossible economy');
}

const wounded = { ...createUnit({ id: 1, type: 'HOBGOBLIN', team: 'ENEMY', x: 2, y: 3 }), hp: 1, maxHp: 35.2 };
check(applyUnitHpBonuses([wounded]).length === 0, 'Expiring aura left a dead fighter on the board');
const human = muster({ race: 'HUMAN', difficulty: 'veteran', seed: 27 });
const s = human.state;
check(s.units.length > s.deployments.length && s.placementSlots === 2, 'Opening scouting');
same(
  s.units.map((u) => [u.type, u.id, u.x, u.y]),
  battle(human).units.map((u) => [u.type, u.id, u.x, u.y]),
  'Enemy replanned after scouting'
);
const hero = roster(s);
check(hero.length === 6 && price(s, 'MAGE') === 6, 'First hire includes a single unlock');
const failed = orderAt(s, { piece: 'MAGE' }, { x: 17, y: 13 });
same({ ...failed, message: null }, s, 'Invalid placement charged gold or unlocked a hire');
for (const x of [NaN, 0.5, -1, Infinity, 35]) {
  check(issue(s, { piece: 'KNIGHT' }, { x, y: 14 }), 'Accepted invalid coordinates');
}
const bought = orderAt(s, { piece: 'MAGE' }, { x: 17, y: 18 });
check(bought.gold === 0 && price(bought, 'MAGE') === 3, 'Combined purchase');
const borrowed = gameReducer(s, { type: 'TAKE_LOAN' });
check(
  borrowed.gold === s.gold + 2 && gameReducer(borrowed, { type: 'TAKE_LOAN' }).gold === borrowed.gold,
  'Unlimited loan'
);
const loanRun = { ...human, state: borrowed };
const loan = resolve(loanRun, new Recording(loanRun).finish());
const plain = resolve(human, new Recording(human).finish());
check(plain.state.gold === loan.state.gold + 1, 'Debt should be paid only once');
const spentNoLoanRun = { ...human, state: bought };
const spentWithLoanState = orderAt(orderAt(borrowed, { piece: 'MAGE' }, { x: 17, y: 18 }), { piece: 'ARCHER' }, { x: 16, y: 16 });
check(spentWithLoanState.gold === 0 && spentWithLoanState.goldDebtNextTurn === 3, 'Borrowed gold should be fully spent');
const spentNoLoanNext = resolve(spentNoLoanRun, new Recording(spentNoLoanRun).finish());
const spentWithLoanNext = resolve(
  { ...human, state: spentWithLoanState },
  new Recording({ ...human, state: spentWithLoanState }).finish()
);
check(
  spentWithLoanNext.state.gold === spentNoLoanNext.state.gold - 3,
  'Spent opening loan must still repay the full 3 gold next round'
);
const end = new Recording(human).finish();
const breach = resolve(human, {
  ...end,
  enemyHp: 32,
  lastRoundSummary: { ...end.lastRoundSummary!, winner: 'PLAYER', playerDamage: 0 },
});
check(
  breach.state.enemyHp === 30 && breach.history[0].dealt === 2,
  'Winning with only summons must breach the heart'
);
check(plain.choices.length === 3 && new Set(plain.choices).size === 3, 'Missing oath');
check(battle(plain).phase !== 'BATTLE', 'Oath bypassed');
const blessed = swear(plain, plain.choices[0]);
check(blessed.gifts.length === 1 && swear(blessed, plain.choices[0]) === blessed, 'Duplicate blessing');
check(
  offering(27, 5, blessed.gifts).every((g) => !blessed.gifts.includes(g)),
  'Repeated offering'
);
const flank = orderAt(blessed.state, { piece: 'KNIGHT' }, { x: 0, y: 2 });
const ambush = battle({ ...blessed, state: flank, gifts: [] }).units.find((u) => u.x === 0 && u.y === 2);
check(ambush && ambush.inactiveMsRemaining === 5000, 'Ambush delay missing');
const fast = consecrate(ambush, ['blood'], false);
check(fast.roundDamageBonusPct === 0.35 && !fast.inactiveMsRemaining, 'Blood pact');
const near = createUnit({ id: 300, team: 'ENEMY', type: 'ARCHER', x: 1, y: 2 });
const waiting = stepBattle({ grid: s.grid, units: [ambush, near], buildings: [], deltaMs: 120 });
check(!waiting.strikes.length, 'Flankers were attacked before arriving');
const orc = muster({ race: 'ORC', difficulty: 'veteran', seed: 1 });
const g = orc.state.deployments.find((u) => u.type === 'GOBLIN')!;
const squadMoveOrder = { piece: 'GOBLIN' as const, move: g.id };
check(moveTarget(orc.state, squadMoveOrder, { x: g.x, y: g.y }) === 'cancel', 'Same squad anchor should cancel');
check(moveTarget(orc.state, squadMoveOrder, { x: g.x + 1, y: g.y }) === 'commit', 'Overlapping squadmate cell should commit move');
check(moveTarget(orc.state, squadMoveOrder, { x: 14, y: 13 }) === 'reselect', 'Other friendly unit should reselect');
const shiftedSquad = orderAt(orc.state, squadMoveOrder, { x: g.x + 1, y: g.y });
same(
  group(shiftedSquad, g.id).map((d) => ({ x: d.x - (g.x + 1), y: d.y - g.y })),
  getPlacementOffsets('GOBLIN'),
  'Goblin squad failed to shift onto overlapping cells'
);
const withGolem = orderAt({ ...orc.state, gold: 10 }, { piece: 'GOLEM' }, { x: 8, y: 13 });
const golem = withGolem.deployments.find((u) => u.type === 'GOLEM')!;
const golemMoveOrder = { piece: 'GOLEM' as const, move: golem.id };
check(moveTarget(withGolem, golemMoveOrder, { x: 8, y: 13 }) === 'cancel', 'Same golem anchor should cancel');
check(moveTarget(withGolem, golemMoveOrder, { x: 9, y: 13 }) === 'commit', 'Overlapping golem footprint cell should commit move');
const shiftedGolem = orderAt(withGolem, golemMoveOrder, { x: 9, y: 13 });
check(
  shiftedGolem.deployments.find((u) => u.id === golem.id)?.x === 9,
  'Golem failed to shift by one cell onto overlapping footprint'
);
const moved = orderAt(orc.state, { piece: 'GOBLIN', move: g.id }, { x: 4, y: 14 });
check(moved.gold === orc.state.gold && moved.placementsUsedThisTurn === 0, 'Free movement consumed gold or slot');
same(
  group(moved, g.id).map((d) => ({ x: d.x - 4, y: d.y - 14 })),
  getPlacementOffsets('GOBLIN'),
  'Formation broke on move'
);
check(issue(moved, { piece: 'GOBLIN', move: g.id }, { x: 30, y: 14 }), 'Multi-tile out of bounds');
const leveled = {
  ...moved,
  deployments: applyXpToDeployments(moved.deployments, new Map([[g.id, xpRequiredForTier('GOBLIN', 1)]])),
};
const promoted = gameReducer(leveled, { type: 'UPGRADE_UNIT', unitId: g.id });
check(group(promoted, g.id).every((d) => d.tier === 2) && promoted.gold === moved.gold - 1, 'Squad promotion');
const towers = [1, 2].map((id) =>
  createBuilding({ id, type: 'ARCHER_TOWER', team: 'PLAYER', x: 4 * id, y: 15, upgradeReady: true })
);
const raised = gameReducer(
  { ...s, buildings: towers },
  { type: 'UPGRADE_BUILDING', buildingType: 'ARCHER_TOWER', buildingId: 2 }
);
same(
  raised.buildings.map((b) => b.tier),
  [1, 2],
  'Wrong tower upgraded'
);
check(raised.gold === s.gold - 3, 'Upgrade payment');
check(
  gameReducer(
    { ...raised, buildings: raised.buildings.map((b) => ({ ...b, upgradeReady: true })) },
    { type: 'UPGRADE_BUILDING', buildingType: 'ARCHER_TOWER', buildingId: 2 }
  ).gold === raised.gold,
  'Tower cap ignored'
);
const day = dailyRules('2026-12-12');
same(muster(day), muster(dailyRules('2026-12-12')), 'Daily seed unstable');
check(day.seed !== dailyRules('2026-12-13').seed, 'Day did not rotate');
const a = new Recording(human),
  b = new Recording(human);
a.advance();
a.advance();
a.finish();
b.finish();
same(a.frames, b.frames, 'Skip changed the simulation');
same(a.log, b.log, 'Skip changed strike totals');
check(a.frames.length > 2 && a.finish() === a.end, 'Replay changed the outcome');
check(eclipse(7) === 0 && eclipse(8) === 1 && eclipse(9) === 3, 'Eclipse progression');
console.log('[pass] scouting, purchases, formations, oaths, flanks, debt, building tiers and replay determinism');

export function campaigns(n: number) {
  let total = 0,
    ticks = 0;
  for (const difficulty of Object.keys(difficulties) as Difficulty[])
    for (const race of ['HUMAN', 'ORC'] as Race[]) {
      let wins = 0,
        draws = 0,
        rounds = 0;
      for (let seed = 1; seed <= n; seed++) {
        let run = muster({ difficulty, race, seed: seed * 565459 });
        while (!run.state.matchResult) {
          if (run.choices.length) run = swear(run, run.choices[0]);
          let s = gameReducer(run.state, { type: 'UPGRADE_ALL_UNITS' });
          for (let j = 0; j < s.placementSlots; j++) s = reinforce(s);
          audit(s);
          run = { ...run, state: s };
          const recording = new Recording(run);
          const end = recording.finish();
          check(recording.frames.length <= 501, 'Timeout missed');
          for (const f of recording.frames) {
            audit(f);
            ticks++;
          }
          const out = resolve(run, end);
          check(out.history.length === s.turn && out.history.length <= 13, 'No bounded progress');
          check(resolve(out, end) === out, 'Applied settlement twice');
          run = out;
          rounds++;
        }
        wins += Number(run.state.matchResult.winner === 'PLAYER');
        draws += Number(run.state.matchResult.winner === 'DRAW');
        total++;
      }
      console.log(`[pass] ${race} ${difficulty} · ${wins}/${n} wins · ${draws} draws · ${rounds} rounds`);
    }
  console.log(`[pass] ${total} campaigns · ${ticks} checked simulation frames`);
}

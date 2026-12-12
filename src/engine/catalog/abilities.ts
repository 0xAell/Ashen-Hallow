import type { BuildingType, UnitType } from '../game/types';

export type Piece = UnitType | BuildingType;
// Order matches the 4 x 3 portrait and miniature sheets.
export const pieces: Piece[] = [
  'KNIGHT',
  'ARCHER',
  'SNIPER',
  'MAGE',
  'GOBLIN',
  'GOLEM',
  'BLOOD_MAGE',
  'HOBGOBLIN',
  'GOLD_MINE',
  'ARCHER_TOWER',
  'GOBLIN_CAVE',
  'BLOOD_GOBLIN',
];
export const structure = (p: Piece): p is BuildingType =>
  p === 'GOLD_MINE' || p === 'ARCHER_TOWER' || p === 'GOBLIN_CAVE';

export const abilities: Record<Piece, { role: string; skill: string; effect: string; tip: string }> = {
  KNIGHT: {
    role: 'Vanguard',
    skill: 'Briar mail',
    effect: 'Attackers bleed each second for 1% of their health per hit. Each promotion blocks 10% more damage.',
    tip: 'Screen your archers with knights.',
  },
  ARCHER: {
    role: 'Control',
    skill: 'Pitch rain',
    effect: 'First contact creates slowing oil. Every kill adds another target for this battle.',
    tip: 'Hold a lane against goblin swarms.',
  },
  SNIPER: {
    role: 'Marksman',
    skill: 'Long sight',
    effect: 'Rapid shots reach 13 tiles. Slow to move and vulnerable at close quarters.',
    tip: 'Cover the front from the rear ranks.',
  },
  MAGE: {
    role: 'Artillery',
    skill: 'Afterimage',
    effect: 'Blasts a cluster. The first hit survived triggers a blink and four echoes at 10% strength.',
    tip: 'Punish enemies packed tightly together.',
  },
  GOBLIN: {
    role: 'Swarm',
    skill: 'Pack fury',
    effect: 'Six goblins fight as a squad. Each nearby packmate adds 10% damage, up to double.',
    tip: 'Surround lone fighters or rush an exposed flank.',
  },
  GOLEM: {
    role: 'Bulwark',
    skill: 'Break the seal',
    effect: 'Strikes a cluster of enemies. Six goblins emerge from the rubble on death.',
    tip: 'Draw fire away from your blood mages.',
  },
  BLOOD_MAGE: {
    role: 'Summoner',
    skill: 'Blood rite',
    effect: 'Strikes all foes in reach. Nearby deaths raise up to six blood goblins. Death releases a final brood.',
    tip: 'Follow your goblins into a crowded fight.',
  },
  HOBGOBLIN: {
    role: 'Bruiser',
    skill: 'Blood kin',
    effect: 'Cleaves adjacent foes. Gains health from nearby hobgoblins and fallen goblins.',
    tip: 'Pair up to anchor a front line.',
  },
  GOLD_MINE: {
    role: 'Income',
    skill: 'Gold vein',
    effect: 'Earn one extra gold per tier each round this mine survives. Limit one.',
    tip: 'Protect your income in the back row.',
  },
  ARCHER_TOWER: {
    role: 'Fortress',
    skill: 'Arrow storm',
    effect: 'Gains attack speed on kills. An upgrade doubles power and adds a second target. Limit two.',
    tip: 'Place near the front to cover more ground.',
  },
  GOBLIN_CAVE: {
    role: 'Reinforcements',
    skill: 'Endless horde',
    effect: 'Spawns one goblin per tier each second. Each birth hastens the next. Limit one.',
    tip: 'Leave free tiles around its walls.',
  },
  BLOOD_GOBLIN: {
    role: 'Summon',
    skill: 'Last breath',
    effect: 'Bursts on death for 1 damage to enemies within five tiles.',
    tip: 'Raised by blood mages.',
  },
};

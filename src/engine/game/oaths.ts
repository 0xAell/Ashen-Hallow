import type { UnitState } from './types';
import { getUnitBlueprint, isGoblinPackUnitType } from './unitCatalog';

export const gifts = {
  iron: ['Iron covenant', 'Frontline troops with range 1–3 gain 30% health.', 'shield'],
  tithe: ['The tithe', 'Receive 4 gold now and 1 extra each dawn.', 'gold'],
  fervor: ['Fervor', 'All your deployed troops deal 15% more damage.', 'swords'],
  mercy: ['Mercy', 'Restore 8 heart health now and 2 at each new dawn.', 'heart'],
  hunters: ['High ground', 'Troops with range 4 or more deal 25% extra damage.', 'target'],
  banner: ['War banner', 'Gain an extra free recruitment slot every round.', 'flag'],
  blood: ['Blood pact', 'Your flankers join instantly and deal 35% more damage on arrival.', 'bolt'],
  embers: ['Last embers', 'Below half heart health your troops deal 45% extra damage.', 'flame'],
  kin: ['Oathbound', 'Knights and goblin squads fight with 35% more health and damage.', 'crown'],
} as const;
export type Gift = keyof typeof gifts;
export function offering(seed: number, turn: number, owned: Gift[]): Gift[] {
  const pool = (Object.keys(gifts) as Gift[]).filter((x) => !owned.includes(x));
  let n = (seed ^ (turn * 7919)) >>> 0;
  for (let i = pool.length - 1; i > 0; i--) {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0;
    const j = n % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3);
}
export function consecrate(u: UnitState, owned: Gift[], wounded: boolean): UnitState {
  let damage = 0,
    hp = 0;
  const front = getUnitBlueprint(u.type).attackRange <= 3;
  if (front && owned.includes('iron')) hp += 0.3;
  if (!front && owned.includes('hunters')) damage += 0.25;
  if (owned.includes('fervor')) damage += 0.15;
  if (owned.includes('embers') && wounded) damage += 0.45;
  if (owned.includes('kin') && (u.type === 'KNIGHT' || isGoblinPackUnitType(u.type))) {
    hp += 0.35;
    damage += 0.35;
  }
  if (owned.includes('blood') && u.inactiveMsRemaining > 0) {
    damage += 0.35;
    u = { ...u, inactiveMsRemaining: 0 };
  }
  return {
    ...u,
    roundHpBonusPct: hp,
    roundDamageBonusPct: damage,
    hp: u.maxHp * (1 + hp),
    maxHp: u.maxHp * (1 + hp),
  };
}

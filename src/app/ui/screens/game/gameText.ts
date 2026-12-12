import type { UnitState, BuildingState } from '../../../../engine/game/types';
import { xpRequiredForTier } from '../../../../engine/game/xp';
import { getUnitStats, getUnitBlueprint } from '../../../../engine/game/unitCatalog';
import {
  getBuildingAttackStats,
  getKnightDamageReductionPctForTier,
} from '../../../../engine/game/buildingCatalog';

export const formatHp = (x: number) => String(Math.round(x * 10) / 10);
export function actorStats(a: UnitState | BuildingState) {
  const line = ['HP ' + formatHp(a.hp) + '/' + formatHp(a.maxHp)];
  if ('xp' in a) {
    const stats = getUnitStats(a.type, a.tier);
    line.push(
      'ATK ' + formatHp(stats.attackDamage * a.statMultiplier),
      'Range ' + getUnitBlueprint(a.type).attackRange,
      'XP ' + a.xp + '/' + xpRequiredForTier(a.type, a.tier)
    );
    if (a.bleedStacks) line.push('Bleed ' + a.bleedStacks);
    if (a.type === 'KNIGHT' && a.tier > 1)
      line.push('DMG reduction ' + Math.round(getKnightDamageReductionPctForTier(a.tier) * 100) + '%');
    if (a.roundDamageBonusPct) line.push('Round ATK +' + Math.round(a.roundDamageBonusPct * 100) + '%');
    if (a.roundKillBlows) line.push('Kills ' + a.roundKillBlows);
    if (a.inactiveMsRemaining) line.push('Ambush in ' + Math.ceil(a.inactiveMsRemaining / 1000) + 's');
    if (a.isMirrorImage) line.push('Echo');
  } else {
    const stats = getBuildingAttackStats(a.type, a.tier);
    if (stats) line.push('ATK ' + stats.attackDamage, 'Range ' + stats.attackRange);
    if (a.type === 'GOLD_MINE') line.push('+' + a.tier + ' gold per round');
    if (a.roundAttackSpeedBonusPct) line.push('Speed +' + Math.round(a.roundAttackSpeedBonusPct * 100) + '%');
    if (a.roundSpawnRateBonusPct) line.push('Spawn rate +' + Math.round(a.roundSpawnRateBonusPct * 100) + '%');
  }
  return line.join(' · ');
}

import type { AttackIntent } from '../domain/events';
import type { BuildingState, UnitState } from '../game/types';
import { getBuildingAttackStats, getKnightDamageReductionPctForTier } from '../game/buildingCatalog';
import { getUnitBlueprint, isHumanUnitType } from '../game/unitCatalog';
import { addXp, XP_REWARD } from '../game/xp';

// Intent objects are local to this tick. Store damage after armor for the battle report.
export function resolveDamage(
  params: { deltaMs: number },
  alive: UnitState[],
  aliveBuildings: BuildingState[],
  attacks: AttackIntent[],
  buildingsThatAttacked: Set<number>,
  oilFlaskDrops: Map<number, { x: number; y: number }>
) {
  const unitsById = new Map<number, UnitState>(alive.map((u) => [u.id, u]));
  const buildingsById = new Map(aliveBuildings.map((b) => [b.id, b]));
  let knightKnightHits = 0;
  let knightArcherHits = 0;
  let knightMageHits = 0;
  for (const attack of attacks) {
    if (attack.attackerKind !== 'UNIT' || attack.defenderKind !== 'UNIT') continue;
    const attacker = unitsById.get(attack.attackerId);
    const defender = unitsById.get(attack.defenderId);
    if (attacker?.type !== 'KNIGHT' || !defender) continue;
    if (defender.type === 'KNIGHT') knightKnightHits += 1;
    if (defender.type === 'ARCHER') knightArcherHits += 1;
    if (defender.type === 'MAGE') knightMageHits += 1;
  }

  const damageByDefender = new Map<number, number>();
  const attacksByDefender = new Map<number, AttackIntent[]>();
  const damageByBuilding = new Map<number, number>();
  for (const a of attacks) {
    const source = (a.attackerKind === 'UNIT' ? unitsById : buildingsById).get(a.attackerId);
    const victim = (a.defenderKind === 'UNIT' ? unitsById : buildingsById).get(a.defenderId);
    if (!source || !victim) continue;
    const taken = (a.defenderKind === 'UNIT' ? damageByDefender : damageByBuilding).get(a.defenderId) ?? 0;
    const remaining = Math.max(0, victim.hp - taken);
    if (victim.type === 'KNIGHT') a.damage *= 1 - getKnightDamageReductionPctForTier(victim.tier);
    if (remaining > 0)
      a.credit = {
        piece: source.type,
        team: source.team,
        damage: Math.min(a.damage, remaining),
        kill: a.damage >= remaining,
      };
    if (a.defenderKind === 'BUILDING') {
      damageByBuilding.set(a.defenderId, (damageByBuilding.get(a.defenderId) ?? 0) + a.damage);
      continue;
    }
    damageByDefender.set(a.defenderId, taken + a.damage);
    const list = attacksByDefender.get(a.defenderId);
    if (list) {
      list.push(a);
    } else {
      attacksByDefender.set(a.defenderId, [a]);
    }
  }

  const attackedByAttacker = new Set(attacks.filter((a) => a.attackerKind === 'UNIT').map((a) => a.attackerId));
  const knightBleedStacksAdded = new Map<number, number>();
  for (const attack of attacks) {
    if (attack.attackerKind !== 'UNIT' || attack.defenderKind !== 'UNIT') continue;
    const defender = unitsById.get(attack.defenderId);
    if (defender?.type !== 'KNIGHT') continue;
    knightBleedStacksAdded.set(attack.attackerId, (knightBleedStacksAdded.get(attack.attackerId) ?? 0) + 1);
  }
  const xpGains = new Map<number, number>();
  const humanKillBlowCounts = new Map<number, number>();
  const buildingKillCounts = new Map<number, number>();

  for (const [defenderId, defenderAttacks] of attacksByDefender) {
    const defender = unitsById.get(defenderId);
    if (!defender) continue;
    let remainingHp = defender.hp;
    let killerAttack: AttackIntent | null = null;
    for (const attack of defenderAttacks) {
      remainingHp -= attack.damage;
      if (remainingHp <= 0) {
        killerAttack = attack;
        break;
      }
    }
    if (!killerAttack) continue;
    if (killerAttack.attackerKind === 'UNIT') {
      const gain = XP_REWARD[defender.type];
      xpGains.set(killerAttack.attackerId, (xpGains.get(killerAttack.attackerId) ?? 0) + gain);
      const killer = unitsById.get(killerAttack.attackerId);
      if (killer && isHumanUnitType(killer.type)) {
        humanKillBlowCounts.set(
          killerAttack.attackerId,
          (humanKillBlowCounts.get(killerAttack.attackerId) ?? 0) + 1
        );
      }
    } else {
      buildingKillCounts.set(killerAttack.attackerId, (buildingKillCounts.get(killerAttack.attackerId) ?? 0) + 1);
    }
  }

  const afterBuildingAttacks = aliveBuildings
    .map((b) => {
      const damage = damageByBuilding.get(b.id) ?? 0;
      const hp = Math.max(0, b.hp - damage);
      const attackStats = getBuildingAttackStats(b.type, b.tier ?? 1);
      const killCount = buildingKillCounts.get(b.id) ?? 0;
      const roundAttackSpeedBonusPct = (b.roundAttackSpeedBonusPct ?? 0) + killCount * 0.01;
      const attackCooldownMs =
        buildingsThatAttacked.has(b.id) && attackStats
          ? attackStats.attackCooldownMs / (1 + roundAttackSpeedBonusPct)
          : b.attackCooldownMs;
      return { ...b, hp, attackCooldownMs, roundAttackSpeedBonusPct };
    })
    .filter((b) => b.hp > 0);

  const afterAttacks = alive
    .map((u) => {
      const totalDamage = damageByDefender.get(u.id) ?? 0;
      const attackCooldownMs = attackedByAttacker.has(u.id)
        ? getUnitBlueprint(u.type).attackCooldownMs
        : u.attackCooldownMs;
      const gainedXp = xpGains.get(u.id) ?? 0;
      const xp = addXp(u.xp, gainedXp, u.type, u.tier);
      const killBlowsThisStep = humanKillBlowCounts.get(u.id) ?? 0;
      const roundDamageBonusPct = (u.roundDamageBonusPct ?? 0) + killBlowsThisStep * 0.01;
      const roundKillBlows = (u.roundKillBlows ?? 0) + killBlowsThisStep;
      const bleedStacks = (u.bleedStacks ?? 0) + (knightBleedStacksAdded.get(u.id) ?? 0);
      const bleedDamage = u.maxHp * 0.01 * bleedStacks * (params.deltaMs / 1000);
      const hp = Math.max(0, u.hp - totalDamage - bleedDamage);
      const oilFlaskDrop = oilFlaskDrops.get(u.id);
      return {
        ...u,
        hp,
        attackCooldownMs,
        xp,
        roundDamageBonusPct,
        roundKillBlows,
        bleedStacks,
        oilFlaskUsed: u.oilFlaskUsed || !!oilFlaskDrop,
        oilFlaskX: oilFlaskDrop?.x ?? u.oilFlaskX,
        oilFlaskY: oilFlaskDrop?.y ?? u.oilFlaskY,
      };
    })
    .filter((u) => u.hp > 0);

  return {
    afterAttacks,
    afterBuildingAttacks,
    unitsById,
    damageByDefender,
    xpGains,
    knightKnightHits,
    knightArcherHits,
    knightMageHits,
  };
}

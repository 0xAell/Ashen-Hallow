import type { GameState, Team } from './types';
import type { Piece } from '../catalog/abilities';
export interface RecordLine {
  piece: Piece;
  team: Team;
  damage: number;
  kills: number;
}
export type Ledger = Record<string, RecordLine>;

// Credit the actual HP removed, including focus fire, without counting overkill.
export function tally(log: Ledger, next: GameState) {
  for (const { credit } of next.strikes ?? []) {
    if (!credit) continue;
    const { piece, team, damage, kill } = credit;
    const line = (log[team + piece] ??= { piece, team, damage: 0, kills: 0 });
    line.damage += damage;
    line.kills += Number(kill);
  }
}
export function ranking(log: Ledger, team: Team): RecordLine[] {
  return Object.values(log)
    .filter((x) => x.team === team)
    .sort((a, b) => b.damage - a.damage);
}

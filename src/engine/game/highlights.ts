import type { BuildingState, GameState, UnitState } from "./types";

// Keep decisions cheap to replay. A mark is a coordinate into the original
// frame log, with credited HP loss and the killing blow flag.
export type StrikeMark = [frame: number, hit: number, damage: number, kill: boolean];
export interface Highlight {
  index: number;
  strike: number;
  ms: number;
  labels: string[];
  damage: number;
  kill: boolean;
  from: UnitState | BuildingState;
  to: UnitState | BuildingState;
}

// A dependency-free function so the real choice can run in Jillclimb.
// Keep the first of equal peaks. A missing kill has no timeline marker.
export function chooseHighlights(rows: readonly StrikeMark[]): number[] {
  if (!rows.length) return [];
  let firstKill = -1,
    peak = 0;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i][3] && firstKill === -1) firstKill = i;
    if (rows[i][2] > rows[peak][2]) peak = i;
  }
  return [0, firstKill, peak];
}

function find(before: GameState, kind: "UNIT" | "BUILDING", id: number) {
  return (kind === "UNIT" ? before.units : before.buildings).find((a) => a.id === id);
}

export function scoreStrikes(frames: readonly GameState[]): StrikeMark[] {
  const rows: StrikeMark[] = [];
  for (let i = 1; i < frames.length; i++) {
    const hits = frames[i].strikes ?? [];
    for (let j = 0; j < hits.length; j++) {
      const { credit, attackerKind, attackerId, defenderKind, defenderId } = hits[j];
      if (!credit || !(credit.damage > 0)) continue;
      // Only offer a shot whose two subjects are present. A casualty may
      // already be absent from the next frame. Unit and building IDs can overlap.
      const prev = frames[i - 1];
      if (find(prev, attackerKind, attackerId) && find(prev, defenderKind, defenderId)) {
        rows.push([i, j, credit.damage, credit.kill]);
      }
    }
  }
  return rows;
}

export function highlights(frames: readonly GameState[]): Highlight[] {
  const marks = scoreStrikes(frames);
  const titles = ["First hit", "First kill", "Biggest hit"];
  const cuts = new Map<number, Highlight>();
  chooseHighlights(marks).forEach((row, reason) => {
    if (row < 0) return;
    const [index, strike, damage, kill] = marks[row];
    const hit = frames[index].strikes![strike];
    const previous = frames[index - 1];
    if (!cuts.has(row))
      cuts.set(row, {
        index,
        strike,
        damage,
        kill,
        ms: frames[index].battleTimeMs,
        labels: [],
        from: find(previous, hit.attackerKind, hit.attackerId)!,
        to: find(previous, hit.defenderKind, hit.defenderId)!,
      });
    cuts.get(row)!.labels.push(titles[reason]);
  });
  return [...cuts.values()].sort((a, b) => a.index - b.index || a.strike - b.strike);
}

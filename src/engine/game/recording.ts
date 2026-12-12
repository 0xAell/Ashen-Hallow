import { battle, tick, type Vigil } from './vigil';
import { tally, type Ledger } from './chronicle';
import type { GameState } from './types';

// Keep only one round. Playback speed, skipping and replay cannot influence game logic.
export class Recording {
  readonly frames: GameState[] = [];
  readonly log: Ledger = {};
  private terminal: GameState | null = null;
  constructor(run: Vigil) {
    const start = battle(run);
    if (start.phase !== 'BATTLE') throw new Error('Finish deployment before recording.');
    this.frames.push(start);
  }
  advance() {
    if (this.terminal) return this.terminal;
    const before = this.frames.at(-1)!;
    const after = tick(before);
    tally(this.log, after);
    if (after.phase !== 'BATTLE') {
      this.terminal = after;
      this.frames.push({
        ...before,
        units: after.units,
        buildings: after.buildings,
        nextUnitId: after.nextUnitId,
        battleTimeMs: after.battleTimeMs,
        strikes: after.strikes,
        sfxEvents: after.sfxEvents,
        sfxEventId: after.sfxEventId,
      });
    } else this.frames.push(after);
    return this.terminal;
  }
  finish() {
    while (!this.terminal) this.advance();
    return this.terminal;
  }
  get end() {
    return this.terminal;
  }
}

import type { GameState, CellCoord } from '../../engine/game/types';
import { getBuildingAt, getUnitAt } from '../../engine/game/grid';
import type { CanvasInputOptions } from './inputTypes';

export function pieceAt(s: GameState, cell: CellCoord | null) {
  if (!cell) return null;
  return getUnitAt(s.units, cell) ?? getBuildingAt(s.buildings, cell) ?? null;
}
export function canvasPoint(opts: CanvasInputOptions, event: MouseEvent) {
  const bounds = opts.canvas.getBoundingClientRect();
  const x = event.clientX - bounds.left,
    y = event.clientY - bounds.top;
  return { x, y, cell: opts.viewport.canvasToCell(opts.state().grid, x, y) };
}

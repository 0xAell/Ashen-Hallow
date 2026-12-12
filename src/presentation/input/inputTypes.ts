import type { CellCoord, GameState } from '../../engine/game/types';
import type { CanvasViewport } from '../rendering/CanvasViewport';

export interface CanvasInputOptions {
  canvas: HTMLCanvasElement;
  viewport: CanvasViewport;
  state: () => GameState;
  hover: (cell: CellCoord | null, point?: CellCoord) => void;
  pick: (cell: CellCoord, inspect: boolean) => void;
  beginMove: (cell: CellCoord) => boolean;
  cancel: () => void;
  manual: () => void;
}

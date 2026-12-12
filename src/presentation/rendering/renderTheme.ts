import { asset } from '../../assets';
import { pieces, structure, type Piece } from '../../engine/catalog/abilities';
import type { UnitState, BuildingState } from '../../engine/game/types';
import { getUnitFootprint } from '../../engine/game/unitCatalog';
import { getBuildingFootprint } from '../../engine/game/buildingCatalog';

export type Actor = UnitState | BuildingState;
export const colors = { PLAYER: '#79d8ff', ENEMY: '#ff7863' };
export const footprint = (type: Piece) => (structure(type) ? getBuildingFootprint(type) : getUnitFootprint(type));
export const key = (a: Actor) => (structure(a.type) ? 'B' : 'U') + a.id;
export function center(a: Actor) {
  const f = footprint(a.type);
  return { x: a.x + f.width / 2, y: a.y + f.height / 2 };
}
export const size = (p: Piece) =>
  p === 'GOBLIN' || p === 'BLOOD_GOBLIN'
    ? 1.12
    : p === 'GOLEM'
      ? 2.44
      : p === 'GOBLIN_CAVE'
        ? 3.29
        : structure(p)
          ? 2.18
          : 1.73;
export function loadArt(file: string) {
  const image = new Image();
  image.src = asset('art/' + file + '.webp');
  return image;
}
const sheet = loadArt('pieces');
// Source bounds for the miniatures, in pixels of the 1448 x 1086 atlas.
const bounds = [
  [0, 0, 360, 356],
  [366, 0, 723, 358],
  [724, 0, 1085, 352],
  [1087, 0, 1448, 353],
  [0, 369, 340, 703],
  [346, 361, 722, 708],
  [724, 357, 1084, 706],
  [1086, 365, 1448, 710],
  [0, 730, 361, 1086],
  [369, 712, 692, 1086],
  [702, 715, 1085, 1086],
  [1088, 731, 1448, 1086],
];
export function miniature(
  c: CanvasRenderingContext2D,
  type: Piece,
  x: number,
  y: number,
  w: number,
  flip: boolean
) {
  if (!sheet.naturalWidth) {
    c.fillStyle = flip ? colors.ENEMY : colors.PLAYER;
    c.fillRect(x - w * 0.3, y - w * 0.3, w * 0.6, w * 0.6);
    return;
  }
  const [l, t, r, b] = bounds[pieces.indexOf(type)];
  c.save();
  c.translate(x, y);
  if (flip) c.scale(-1, 1);
  c.drawImage(sheet, l, t, r - l, b - t, -w / 2, -w / 2, w, w);
  c.restore();
}

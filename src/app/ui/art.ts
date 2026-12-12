import { asset } from '../../assets';
import { pieces, type Piece } from '../../engine/catalog/abilities';
import type { Race } from '../../engine/game/types';
import { getSoundEnabled } from './audio';

const symbols = {
  shield: 'M12 2 21 5v6c0 5-5 9-9 11-4-2-9-6-9-11V5z M12 6v11m-4-7h8',
  swords: 'm4 3 4 1 12 13-3 2L4 7z M21 21l-3-3m-4 1 6-6 M10 14l-5 5-2-2 5-5m6-4 4-4 3-1-1 4-4 4 M3 21l3-3m-2-5 6 6',
  flag: 'M5 22V3l4-1 7 2 5-1v11l-5 1-7-2-4 1',
  sun: 'M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3 M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0Z',
  gold: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M12 5l5 7-5 7-5-7Z',
  crown: 'M3 6l5 5 4-8 4 8 5-5-2 11H5z M6 20h12',
  book: 'M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4q-5-1-10 2v15 M6 8l3 1m-3 3 3 1m6-4 3-1m-3 5 3-1',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
  heart: 'M12 21 3 12C-2 5 7 0 12 7c5-7 14-2 9 5Z',
  flame: 'M10 2c6 6-3 7 0 12 3-1 6-4 5-8 10 10 3 16-3 16-7 0-12-7-6-14 0 2 1 2 1 2 3-3 2-6 3-8Z',
  target: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 1v6m0 10v6M1 12h6m10 0h6 M11 12h2',
  play: 'M6 3l14 9L6 21Z',
  pause: 'M6 4h3v16H6z M15 4h3v16h-3z',
  undo: 'M4 11h11a6 6 0 1 1 0 12M9 5l-6 6 6 6',
  back: 'M21 12H3m8-8-8 8 8 8',
  right: 'M3 12h18m-8-8 8 8-8 8',
  off: 'M3 9h4l6-6v18l-6-6H3z M17 10l5 5m0-5-5 5',
  on: 'M3 9h4l6-6v18l-6-6H3z M16 8q4 4 0 8m3-11q6 7 0 14',
  plus: 'M3 12h18M12 3v18',
  minus: 'M3 12h18',
  close: 'M4 4l16 16M20 4 4 20',
  menu: 'M3 6h18M3 12h18M3 18h18',
  check: 'M3 12l6 6L21 5',
  star: 'M12 1l2.3 8.7L23 12l-8.7 2.3L12 23l-2.3-8.7L1 12l8.7-2.3Z',
  eye: 'M1 12q11-15 22 0-11 15-22 0 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  promote: 'M5 12l7-7 7 7M5 19l7-7 7 7',
  skull: 'M8 20v-3l-4-2V9l3-5 5-2 5 2 3 5v6l-4 2v3h-8Zm0-9 2 1m6-1-2 1m-2 5v3',
  move: 'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3',
  dice: 'M3 3h18v18H3zM7 7h.5m9 10h.5M12 12h.5m-5.5 5h.5m9-10h.5',
};
export type Icon = keyof typeof symbols;
export const icon = (key: Icon) =>
  '<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  symbols[key] +
  '"/></svg>';
export const button = (doIt: string, key: Icon, label: string, extra = '') =>
  '<button class="square ' +
  extra +
  '" data-do="' +
  doIt +
  '" title="' +
  label +
  '" aria-label="' +
  label +
  '">' +
  icon(key) +
  '</button>';
export const sound = () =>
  button('sound', getSoundEnabled() ? 'on' : 'off', getSoundEnabled() ? 'Mute sound' : 'Enable sound');
export const nameOf = (race: Race) => (race === 'HUMAN' ? 'Humans' : 'Orcs');
export function portrait(p: Piece) {
  const i = pieces.indexOf(p);
  return (
    '<i aria-hidden="true" class="portrait" style="background-position:' +
    ((i % 4) * 100) / 3 +
    '% ' +
    Math.floor(i / 4) * 50 +
    '%"></i>'
  );
}
export const sigil = '<img class="sigil" src="' + asset('sun.svg') + '" alt="">';
export const divider = '<div class="filigree">' + icon('star') + '</div>';
export const coin = (n: number) => '<span class="coin">' + icon('gold') + n + '</span>';
export function listen(el: HTMLElement, act: (cmd: string, button: HTMLElement) => void) {
  el.addEventListener('click', (event) => {
    const target = (event.target as Element).closest<HTMLElement>('[data-do]');
    if (target && el.contains(target)) act(target.dataset.do!, target);
  });
}

import type { CellCoord } from '../../engine/game/types';

interface RecruitActions {
  start(index: number): boolean;
  aim(event: PointerEvent): CellCoord | null;
  drop(cell: CellCoord | null): void;
}

// Capture on the deck, which survives a redraw of its cards. Taps still use the
// normal click handler, including keyboard activation and screen readers.
export function bindRecruitDrag(deck: HTMLElement, actions: RecruitActions) {
  let anchor: PointerEvent | null = null;
  let index = -1,
    active = false;
  deck.addEventListener('pointerdown', (e) => {
    const card = (e.target as Element).closest<HTMLElement>('.recruit:not(.dim)');
    if (!card || !e.isPrimary || e.button !== 0) return;
    anchor = e;
    index = Number(card.dataset.do!.split('-')[1]);
  });
  deck.addEventListener('pointermove', (e) => {
    if (!anchor || e.pointerId !== anchor.pointerId || !e.buttons) return;
    if (!active && Math.hypot(anchor.clientX - e.clientX, anchor.clientY - e.clientY) > 7) {
      deck.setPointerCapture(e.pointerId);
      active = actions.start(index);
    }
    if (active) actions.aim(e);
  });
  deck.addEventListener('pointerleave', () => {
    if (!active) anchor = null;
  });
  const end = (e: PointerEvent) => {
    if (!anchor || e.pointerId !== anchor.pointerId) return;
    anchor = null;
    if (!active) return;
    active = false;
    actions.drop(e.type === 'pointercancel' ? null : actions.aim(e));
  };
  deck.addEventListener('pointerup', end);
  deck.addEventListener('pointercancel', end);
}

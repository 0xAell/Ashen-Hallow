import type { CanvasInputOptions } from './inputTypes';
import { canvasPoint } from './GameCanvasInteractor';

export function bindCanvas(opts: CanvasInputOptions) {
  const { canvas, viewport } = opts;
  const ctrl = new AbortController(),
    signal = ctrl.signal;
  let point: ReturnType<typeof canvasPoint> | null = null;
  let previous = { x: 0, y: 0 },
    pointer = -1,
    hold = 0,
    held = false,
    drag = false,
    isTouchPanning = false;
  const clear = () => {
    window.clearTimeout(hold);
    point = null;
    pointer = -1;
    drag = false;
    held = false;
    isTouchPanning = false;
    canvas.style.cursor = '';
  };
  canvas.addEventListener(
    'contextmenu',
    (e) => {
      e.preventDefault();
      opts.cancel();
    },
    { signal }
  );
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || pointer !== -1) return;
      canvas.setPointerCapture(e.pointerId);
      pointer = e.pointerId;
      point = previous = canvasPoint(opts, e);
      if (e.pointerType === 'touch')
        hold = window.setTimeout(() => {
          if (point?.cell) {
            held = true;
            opts.pick(point.cell, true);
          }
        }, 450);
    },
    { signal }
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      const q = canvasPoint(opts, e);
      if (pointer !== -1) {
        if (pointer !== e.pointerId || !point || held) return;
        if (!drag && Math.hypot(q.x - point.x, q.y - point.y) > 6) {
          window.clearTimeout(hold);
          drag = true;
          isTouchPanning = !point.cell || !opts.beginMove(point.cell);
          if (isTouchPanning) opts.manual();
          canvas.style.cursor = isTouchPanning ? 'grabbing' : 'move';
        }
        if (isTouchPanning) viewport.panBy(opts.state().grid, q.x - previous.x, q.y - previous.y);
        previous = q;
      }
      opts.hover(q.cell, drag ? undefined : q);
    },
    { signal }
  );
  canvas.addEventListener(
    'pointerup',
    (e) => {
      if (pointer !== e.pointerId) return;
      const q = canvasPoint(opts, e);
      if (!held && !isTouchPanning && q.cell) opts.pick(q.cell, false);
      if (drag && !isTouchPanning && !q.cell) opts.cancel();
      clear();
      opts.hover(null);
    },
    { signal }
  );
  canvas.addEventListener(
    'pointercancel',
    () => {
      clear();
      opts.hover(null);
    },
    { signal }
  );
  canvas.addEventListener(
    'pointerleave',
    () => {
      if (pointer === -1) opts.hover(null);
    },
    { signal }
  );
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const q = canvasPoint(opts, e);
      opts.manual();
      viewport.zoomBy(opts.state().grid, Math.exp(-Math.sign(e.deltaY) * 0.15), q.x, q.y);
      opts.hover(canvasPoint(opts, e).cell);
    },
    { signal, passive: false }
  );
  return () => {
    ctrl.abort();
    clear();
  };
}

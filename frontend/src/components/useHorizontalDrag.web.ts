import { useEffect, type ComponentRef, type RefObject } from 'react';
import type { ScrollView } from 'react-native';

export function useHorizontalDrag(ref: RefObject<ComponentRef<typeof ScrollView> | null>, itemCount: number) {
  useEffect(() => {
    const element: unknown = ref.current?.getScrollableNode();
    const node = element;
    if (!(node instanceof HTMLElement)) return;
    const originalCursor = node.style.cursor, originalSelection = node.style.userSelect;
    let start: { id: number; x: number; left: number } | null = null, moved = false, suppressClick = false;
    let reset: ReturnType<typeof setTimeout> | undefined;
    const updateCursor = () => { if (!start) node.style.cursor = node.scrollWidth > node.clientWidth ? 'grab' : originalCursor; };
    const down = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.button !== 0 || node.scrollWidth <= node.clientWidth) return;
      clearTimeout(reset); suppressClick = false; moved = false;
      start = { id: event.pointerId, x: event.clientX, left: node.scrollLeft };
    };
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const distance = event.clientX - start.x;
      if (!moved && Math.abs(distance) < 6) return;
      if (!moved) { moved = true; node.setPointerCapture(event.pointerId); }
      node.style.cursor = 'grabbing'; node.style.userSelect = 'none';
      event.preventDefault(); node.scrollLeft = start.left - distance;
    };
    const finish = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const id = start.id; start = null;
      if (node.hasPointerCapture(id)) node.releasePointerCapture(id);
      node.style.userSelect = originalSelection; updateCursor();
      suppressClick = moved;
      reset = setTimeout(() => { suppressClick = false; }, 0);
    };
    const click = (event: MouseEvent) => {
      if (suppressClick) { event.preventDefault(); event.stopPropagation(); suppressClick = false; }
    };
    node.addEventListener('pointerdown', down); node.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish, true); window.addEventListener('pointercancel', finish, true);
    node.addEventListener('click', click, true);
    const observer = new ResizeObserver(updateCursor); observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    updateCursor();
    return () => {
      clearTimeout(reset);
      if (start && node.hasPointerCapture(start.id)) node.releasePointerCapture(start.id);
      observer.disconnect(); node.removeEventListener('pointerdown', down); node.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish, true); window.removeEventListener('pointercancel', finish, true);
      node.removeEventListener('click', click, true); node.style.cursor = originalCursor; node.style.userSelect = originalSelection;
    };
  }, [ref, itemCount]);
}

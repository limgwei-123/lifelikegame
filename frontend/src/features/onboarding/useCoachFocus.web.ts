import { useEffect, type ComponentRef, type RefObject } from 'react';
import type { View } from 'react-native';
import type { GuideController } from './controller';

export function useCoachFocus(active: boolean, target: RefObject<ComponentRef<typeof View> | null> | undefined, panel: RefObject<ComponentRef<typeof View> | null>, controller: GuideController) {
  useEffect(() => {
    if (!active) return;
    const previous = document.activeElement as HTMLElement | null;
    const hidden = new Map<HTMLElement, { inert: boolean; aria: string | null }>();
    const roots = () => [target?.current, panel.current].filter(Boolean) as unknown as HTMLElement[];
    const protect = (parent: HTMLElement) => {
      const allowed = roots(); if (!allowed.length || allowed.includes(parent)) return;
      for (const element of Array.from(parent.children)) {
        if (!(element instanceof HTMLElement)) continue;
        if (allowed.some(root => element === root || element.contains(root))) protect(element);
        else {
          if (!hidden.has(element)) hidden.set(element, { inert: element.inert, aria: element.getAttribute('aria-hidden') });
          element.inert = true; element.setAttribute('aria-hidden', 'true');
        }
      }
    };
    const controls = () => roots().flatMap(root => [root, ...Array.from(root.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],[tabindex]'))])
      .filter(node => node.tabIndex >= 0 && !node.closest('[inert]') && !node.hasAttribute('disabled') && node.getClientRects().length > 0);
    const focus = (node?: HTMLElement) => {
      node?.focus({ preventScroll: true });
      if (node && (panel.current as unknown as HTMLElement | null)?.contains(node)) node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const nodes = controls(); if (!nodes.length) return;
      event.preventDefault(); const index = nodes.indexOf(document.activeElement as HTMLElement);
      focus(nodes[(index + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length]);
    };
    const focusIn = (event: FocusEvent) => {
      if (!roots().some(root => root.contains(event.target as Node))) focus(controls()[0]);
    };
    protect(document.body);
    const observer = new MutationObserver(() => protect(document.body)); observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('keydown', key, true); document.addEventListener('focusin', focusIn, true);
    const frame = requestAnimationFrame(() => focus(controls()[0]));
    return () => {
      cancelAnimationFrame(frame); observer.disconnect(); document.removeEventListener('keydown', key, true); document.removeEventListener('focusin', focusIn, true);
      hidden.forEach((value, node) => { node.inert = value.inert; if (value.aria === null) node.removeAttribute('aria-hidden'); else node.setAttribute('aria-hidden', value.aria); });
      if (!controller.getSnapshot().open && previous?.isConnected) focus(previous);
    };
  }, [active, target, panel, controller]);
}

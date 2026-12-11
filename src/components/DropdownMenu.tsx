import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  anchor: RefObject<HTMLButtonElement | null>;
  label: string;
  align?: 'start' | 'end';
  onClose: () => void;
  children: ReactNode;
}

type Placement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';

export function DropdownMenu({ anchor, label, align = 'start', onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number; maxHeight: number; placement: Placement }>();

  useLayoutEffect(() => {
    const menu = ref.current;
    const button = anchor.current;
    if (!menu || !button) return;
    const place = () => {
      const rect = button.getBoundingClientRect();
      const viewport = window.visualViewport;
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const below = Math.max(0, y + height - rect.bottom - 20);
      const above = Math.max(0, rect.top - y - 20);
      const upward = menu.scrollHeight > below && above > below;
      const maxHeight = upward ? above : below;
      const left = align === 'end' ? rect.right - menu.offsetWidth : rect.left;
      const placement: Placement = `${upward ? 'top' : 'bottom'}-${align}`;
      setPosition({
        left: Math.max(x + 12, Math.min(left, x + width - menu.offsetWidth - 12)),
        top: upward ? rect.top - 8 - Math.min(menu.scrollHeight, maxHeight) : rect.bottom + 8,
        maxHeight,
        placement,
      });
    };
    place();
    const outside = (event: PointerEvent) => {
      if (!menu.contains(event.target as Node) && !button.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    return () => {
      if (menu.contains(document.activeElement)) button.focus();
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
    };
  }, [anchor, align, onClose]);

  const placed = position !== undefined;
  useLayoutEffect(() => {
    if (!placed) return;
    const menu = ref.current!;
    const item = menu.querySelector<HTMLElement>('[aria-checked="true"]:not(:disabled)')
      ?? menu.querySelector<HTMLElement>('[role="menuitemradio"]:not(:disabled), [role="menuitem"]:not(:disabled)');
    item?.focus({ preventScroll: true });
  }, [placed]);

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      data-placement={position?.placement ?? `bottom-${align}`}
      className="dropdown-menu"
      style={
        position
          ? { left: position.left, top: position.top, maxHeight: position.maxHeight, visibility: 'visible' }
          : { visibility: 'hidden' }
      }
      onKeyDown={(event) => {
        if (event.key === 'Escape' || event.key === 'Tab') {
          if (event.key === 'Escape') event.preventDefault();
          onClose();
          return;
        }
        const items = Array.from(ref.current!.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]:not(:disabled), [role="menuitem"]:not(:disabled)'));
        if (items.length === 0) return;
        const current = items.indexOf(document.activeElement as HTMLButtonElement);
        let next: number;
        if (event.key === 'ArrowDown') next = (current + 1) % items.length;
        else if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = items.length - 1;
        else return;
        event.preventDefault();
        items[next]?.focus();
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

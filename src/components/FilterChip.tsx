import type { ReactNode } from 'react';

export function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`filter-chip ${active ? 'is-active' : ''}`}
    >
      {children}
    </button>
  );
}

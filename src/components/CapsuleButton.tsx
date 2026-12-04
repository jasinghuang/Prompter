import type { ReactNode } from 'react';

export function Capsule({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-12 shrink-0 items-center rounded-full border border-border bg-surface px-0.5">
      {children}
    </div>
  );
}

export function CapsuleDivider() {
  return <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-white/10" />;
}

interface CapsuleButtonProps {
  label: string;
  onClick: () => void;
  children: ReactNode;
  /** 高亮态（如已拍摄标记）：格内衬绿底、图标绿色 */
  active?: boolean;
}

export function CapsuleButton({ label, onClick, children, active }: CapsuleButtonProps) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex h-11 min-w-11 items-center justify-center rounded-full px-3 transition-colors active:scale-[0.96] ${
        active ? 'bg-green-500/[0.16] text-green-400' : 'text-white/65 hover:bg-white/10 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

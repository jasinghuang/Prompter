import type { ReactNode } from 'react';

export function Capsule({ children }: { children: ReactNode }) {
  return (
    <div className="surface-dock flex h-12 shrink-0 items-center rounded-full border border-white/[0.09] px-0.5">
      {children}
    </div>
  );
}

export function CapsuleDivider() {
  return <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-white/[0.09]" />;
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
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex h-11 min-w-11 items-center justify-center rounded-full px-3 transition-[background-color,color,transform] duration-150 active:scale-[0.94] ${
        active
          ? 'bg-green-500/[0.16] text-green-400 hover:bg-green-500/[0.24]'
          : 'text-white/70 hover:bg-white/[0.09] hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

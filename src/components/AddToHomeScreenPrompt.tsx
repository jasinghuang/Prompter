import { useEffect, useState } from 'react';
import { Share, X } from 'lucide-react';
import { ATTS_DISMISSED_KEY, detectStandalone, detectIOS } from '../lib/pwa';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

interface Props {
  onVisibilityChange?: (visible: boolean) => void;
}

export function AddToHomeScreenPrompt({ onVisibilityChange }: Props = {}) {
  const [show, setShow] = useState(false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    let dismissed = false;
    try { dismissed = localStorage.getItem(ATTS_DISMISSED_KEY) === '1'; } catch { /* The install hint does not require persistence. */ }
    if (detectIOS() && !dismissed && !detectStandalone()) {
      setShow(true);
    }
    const onBIP = (e: Event) => {
      e.preventDefault();
      const ev = e as BeforeInstallPromptEvent;
      setDeferred(ev);
      if (!dismissed && !detectStandalone()) setShow(true);
    };
    window.addEventListener('beforeinstallprompt', onBIP);
    return () => window.removeEventListener('beforeinstallprompt', onBIP);
  }, []);

  useEffect(() => {
    onVisibilityChange?.(show);
  }, [show, onVisibilityChange]);

  const dismiss = () => {
    try { localStorage.setItem(ATTS_DISMISSED_KEY, '1'); } catch { /* Dismissing still works for this session. */ }
    setShow(false);
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    setDeferred(null);
    setShow(false);
  };

  if (!show) return null;
  const isIOS = detectIOS();

  return (
    <div className="toast-in-bottom surface-dock glass-surface fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-[90] flex w-[92vw] max-w-md -translate-x-1/2 items-center gap-3 rounded-2xl border border-white/[0.1] p-4">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-dim">
        <Share size={18} className="text-accent" />
      </div>
      <div className="flex-1 text-sm leading-snug text-secondary">
        {isIOS
          ? '点 Safari 底部「分享」→「添加到主屏幕」，以后像 App 一样全屏打开'
          : '安装到主屏幕，以后全屏打开'}
      </div>
      <button
        type="button"
        onClick={isIOS ? dismiss : install}
        className="flex h-11 shrink-0 items-center justify-center rounded-full bg-accent px-4 text-xs font-semibold text-canvas transition-[background-color,transform] duration-150 hover:bg-accent-bright active:scale-[0.96]"
      >
        {isIOS ? '知道了' : '安装'}
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="关闭"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-muted transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white active:scale-[0.94]"
      >
        <X size={16} />
      </button>
    </div>
  );
}

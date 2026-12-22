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
    <div className="toast-in-bottom surface-dock glass-surface fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-[90] grid w-[92vw] max-w-md -translate-x-1/2 grid-cols-[1fr_auto_auto] items-center gap-2 rounded-2xl border border-ink/[0.1] p-3">
      <div className="col-span-2 flex items-center gap-2 text-support leading-snug text-secondary sm:col-span-1">
        <Share size={22} className="shrink-0 text-accent" />
        {isIOS
          ? '点 Safari 底部「分享」→「添加到主屏幕」，以后像 App 一样全屏打开'
          : '安装到主屏幕，以后全屏打开'}
      </div>
      <button
        type="button"
        onClick={isIOS ? dismiss : install}
        className="col-span-3 row-start-2 flex h-11 items-center justify-center rounded-full bg-accent px-4 text-control sm:col-span-1 sm:row-start-auto font-semibold text-canvas transition-[background-color,scale] duration-150 hover:bg-accent-bright active:scale-[0.96]"
      >
        {isIOS ? '知道了' : '安装'}
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="关闭"
        className="icon-action col-start-3 row-start-1 flex size-11 items-center justify-center rounded-full text-text-muted transition-[background-color,color,scale] duration-150 hover:bg-ink/10 hover:text-ink active:scale-[0.96]"
      >
        <X size={22} />
      </button>
    </div>
  );
}

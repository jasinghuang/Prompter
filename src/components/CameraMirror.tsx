import { useEffect, useRef, useState } from 'react';
import { CameraOff, RotateCcw, X } from 'lucide-react';
import { Dialog } from './Dialog';

interface Props {
  open: boolean;
  onClose: () => void;
}

/**
 * 前置化妆镜：打开才取流（getUserMedia 前置摄像头），关闭立即释放全部轨道
 * （系统摄像头指示灯熄灭）。纯本地预览：不录制、不上传、水平镜像。
 */
export function CameraMirror({ open, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStatus('loading');
    setErrorMsg('');

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new DOMException('no mediaDevices', 'NotFoundError');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop()); // 关闭发生在取流飞行中 → 释放刚拿到的流
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => { /* muted 自动播放，失败由状态兜底 */ });
        }
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        const name = (err as DOMException).name;
        if (name === 'NotAllowedError' || name === 'SecurityError') setErrorMsg('摄像头权限被拒绝，可在系统设置中允许后重试');
        else if (name === 'NotFoundError' || name === 'OverconstrainedError') setErrorMsg('未检测到可用的摄像头');
        else setErrorMsg('摄像头暂时不可用（可能被其他应用占用）');
        setStatus('error');
      }
    };
    start();

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [open, retryTick]);

  if (!open) return null;

  return (
    <Dialog label="前置镜子" onClose={onClose}>
      <div
        className="relative aspect-square h-[72%] max-w-[66%] overflow-hidden rounded-[22px] border border-white/10 bg-surface shadow-2xl landscape:aspect-[16/10] landscape:h-[75%] landscape:max-w-[80%]"
        style={{ animation: 'mirror-pop 0.22s cubic-bezier(0.22, 1, 0.36, 1)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <video ref={videoRef} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" />
        {status !== 'ready' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-[13px] text-secondary">
            {status === 'loading' ? (
              <>
                <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-white/15 border-t-accent" />
                <span>正在开启前置摄像头…</span>
              </>
            ) : (
              <>
                <CameraOff size={22} className="text-text-muted" />
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setRetryTick((t) => t + 1)}
                  className="action-secondary mt-1"
                >
                  <RotateCcw size={14} />
                  重新尝试
                </button>
              </>
            )}
          </div>
        )}
        <button
          onClick={onClose}
          aria-label="关闭镜子"
          className="absolute right-2.5 top-2.5 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white transition-colors hover:bg-black/70 active:scale-[0.96]"
        >
          <X size={15} />
        </button>
      </div>
    </Dialog>
  );
}

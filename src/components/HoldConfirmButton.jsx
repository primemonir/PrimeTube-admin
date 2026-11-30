import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

export default function HoldConfirmButton({
  label = 'Hold 3s to confirm',
  holdingLabel = 'Keep holding…',
  holdDurationMs = 3000,
  onConfirm,
  disabled = false,
  className = 'danger-btn',
  icon: Icon = ShieldAlert,
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const rafRef = useRef(null);
  const startRef = useRef(0);
  const triggeredRef = useRef(false);

  const stopHold = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    setHolding(false);
    setProgress(0);
    triggeredRef.current = false;
  };

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
  }, []);

  const startHold = (event) => {
    if (disabled) return;
    if (event.type === 'keydown' && event.key !== ' ' && event.key !== 'Enter') return;
    if (holding) return;
    setHolding(true);
    triggeredRef.current = false;
    startRef.current = performance.now();

    const tick = (now) => {
      const elapsed = now - startRef.current;
      const pct = Math.min(100, Math.round((elapsed / holdDurationMs) * 100));
      setProgress(pct);
      if (pct >= 100 && !triggeredRef.current) {
        triggeredRef.current = true;
        setHolding(false);
        setProgress(0);
        onConfirm?.();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      className={`hold-confirm-btn ${className} ${holding ? 'is-holding' : ''}`}
      onMouseDown={startHold}
      onMouseUp={stopHold}
      onMouseLeave={stopHold}
      onTouchStart={startHold}
      onTouchEnd={stopHold}
      onTouchCancel={stopHold}
      onKeyDown={startHold}
      onKeyUp={stopHold}
      aria-label={`${label} (press and hold for ${Math.round(holdDurationMs / 1000)} seconds)`}
    >
      <span className="hold-confirm-fill" style={{ width: `${progress}%` }} aria-hidden="true" />
      <span className="hold-confirm-content">
        {Icon && <Icon size={14} />}
        <span>{holding ? `${holdingLabel} (${Math.ceil(((100 - progress) / 100) * (holdDurationMs / 1000))}s)` : label}</span>
      </span>
    </button>
  );
}

import React from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
export default function ToastViewport({ notice, kind = 'success', onDismiss }) {
  if (!notice) return null;
  return <div className={`toast-notice ${kind}`} role="status" aria-live="polite"><div>{kind === 'success' ? <Check size={17}/> : <AlertTriangle size={17}/>}<span>{notice}</span></div><button onClick={onDismiss} aria-label="Dismiss notification"><X size={16}/></button></div>;
}

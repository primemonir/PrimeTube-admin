import React from 'react';
import { ShieldAlert } from 'lucide-react';

export default function ConfirmDialog({ title, description, code, onCancel, onConfirm, confirmLabel = 'Confirm', disabled = false, inputLabel, inputValue, onInputChange, inputPlaceholder }) {
  return <div className="confirm-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onCancel(); }}>
    <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="shared-confirm-title">
      <div className="confirm-icon"><ShieldAlert size={22}/></div>
      <h3 id="shared-confirm-title">{title}</h3>
      <p>{description}</p>
      {code && <code>{code}</code>}
      {inputLabel && <label className="config-field"><span>{inputLabel}</span><input value={inputValue || ''} onChange={event => onInputChange?.(event.target.value)} placeholder={inputPlaceholder || ''} autoComplete="off"/></label>}
      <div className="confirm-actions"><button className="secondary-btn" onClick={onCancel}>Cancel</button><button className="primary-btn" disabled={disabled} onClick={onConfirm}>{confirmLabel}</button></div>
    </section>
  </div>;
}

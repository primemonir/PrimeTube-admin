import React, { useMemo } from 'react';
import { GitCompare, RotateCcw, Check } from 'lucide-react';
import HoldConfirmButton from './HoldConfirmButton.jsx';

export { computeConfigDiff } from '../lib/config-diff.js';
import { computeConfigDiff } from '../lib/config-diff.js';

export default function ConfigDiffViewer({
  baselineConfig,
  draftConfig,
  versions = [],
  onRollbackVersion,
  rollbackBusy = false,
  isOffline = false,
}) {
  const changes = useMemo(() => computeConfigDiff(baselineConfig, draftConfig), [baselineConfig, draftConfig]);

  return (
    <div className="config-diff-container">
      <div className="config-diff-header">
        <div>
          <div className="eyebrow"><GitCompare size={13} /> CONFIGURATION DIFF ENGINE</div>
          <h3>Red / Green Change Inspector ({changes.length} {changes.length === 1 ? 'change' : 'changes'})</h3>
          <p>Compare baseline server configuration against your current draft before publishing to Android.</p>
        </div>
      </div>

      {changes.length === 0 ? (
        <div className="diff-empty-state">
          <Check size={16} /> No differences between baseline configuration and current draft.
        </div>
      ) : (
        <div className="diff-table-wrap">
          <table className="diff-table">
            <thead>
              <tr>
                <th>Config Key Path</th>
                <th>Previous Value (- Red)</th>
                <th>New Proposed Value (+ Green)</th>
              </tr>
            </thead>
            <tbody>
              {changes.map(item => (
                <tr key={item.path} className={`diff-row-${item.kind}`}>
                  <td className="diff-key"><code>{item.path}</code></td>
                  <td className="diff-old"><code>- {item.oldValue}</code></td>
                  <td className="diff-new"><code>+ {item.newValue}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {versions.length > 0 && (
        <div className="rollback-versions-box">
          <h4>Server Published Versions (1-Click Rollback Time-Machine)</h4>
          <div className="rollback-version-list">
            {versions.slice(0, 8).map(v => (
              <div className="rollback-version-row" key={v.versionId || v.version}>
                <div>
                  <b>Version #{v.version}</b>
                  <small>Status: {v.status} · Hash: {(v.configHash || '').slice(0, 12)}… · {v.createdAt ? new Date(v.createdAt).toLocaleString() : 'Server record'}</small>
                </div>
                {onRollbackVersion && (
                  <HoldConfirmButton
                    label={`Hold 3s: Rollback to v${v.version}`}
                    holdingLabel="Rolling back…"
                    holdDurationMs={3000}
                    disabled={rollbackBusy || isOffline}
                    icon={RotateCcw}
                    className="secondary-btn"
                    onConfirm={() => onRollbackVersion(v)}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

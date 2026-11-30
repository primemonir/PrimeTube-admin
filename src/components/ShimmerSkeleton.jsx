import React from 'react';

export default function ShimmerSkeleton({ rows = 4, variant = 'table', label = 'Loading workspace data…' }) {
  return (
    <div className={`shimmer-skeleton-wrap variant-${variant}`} role="status" aria-label={label}>
      <div className="shimmer-header-line" />
      <div className="skeleton-stack">
        {Array.from({ length: rows }, (_, idx) => (
          <div className="skeleton-row shimmer-animated" key={idx} />
        ))}
      </div>
    </div>
  );
}

import React from 'react';
export default function PaginationControls({ page, count, hasPrevious, hasNext, onPrevious, onNext, busy = false }) {
  if (!hasPrevious && !hasNext && count === 0) return null;
  return <div className="table-pagination"><span>Page {page} · {count} records</span><div><button className="secondary-btn" onClick={onPrevious} disabled={!hasPrevious || busy}>Previous</button><button className="secondary-btn" onClick={onNext} disabled={!hasNext || busy}>Next</button></div></div>;
}

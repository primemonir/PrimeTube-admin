/**
 * Phones cannot show wide tables, so CSS turns each row into a labelled card.
 * The label comes from the matching column header; applying it here covers every table
 * (including future ones) without repeating `data-label` on each cell.
 */
export function labelTableCells(root = document) {
  for (const table of root.querySelectorAll('table')) {
    const headers = [...(table.tHead?.rows[0]?.cells ?? [])].map(cell => cell.textContent.trim());
    if (!headers.length) continue;
    if (!table.classList.contains('responsive-table')) table.classList.add('responsive-table');
    for (const row of table.tBodies[0]?.rows ?? []) {
      [...row.cells].forEach((cell, index) => {
        const label = headers[index];
        if (label && cell.dataset.label !== label) cell.dataset.label = label;
      });
    }
  }
}

export function watchTables(root = document.getElementById('root')) {
  if (!root || typeof MutationObserver === 'undefined') return () => {};
  let queued = false;
  const run = () => { queued = false; labelTableCells(root); };
  const observer = new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } });
  observer.observe(root, { childList: true, subtree: true });
  run();
  return () => observer.disconnect();
}

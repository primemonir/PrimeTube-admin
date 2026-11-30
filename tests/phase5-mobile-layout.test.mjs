import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { labelTableCells } from '../src/lib/responsive-tables.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

function fakeTable(headers, rows) {
  const cell = text => ({ textContent: text, dataset: {} });
  const classes = new Set();
  return {
    classList: { add: name => classes.add(name), contains: name => classes.has(name) },
    classes,
    tHead: { rows: [{ cells: headers.map(cell) }] },
    tBodies: [{ rows: rows.map(values => ({ cells: values.map(cell) })) }],
  };
}

test('labelTableCells copies each column header onto the matching body cells', () => {
  const table = fakeTable([' Version ', 'Status'], [['3.1.0', 'draft'], ['3.0.0', 'live']]);
  labelTableCells({ querySelectorAll: () => [table] });
  assert.ok(table.classes.has('responsive-table'));
  assert.deepEqual(table.tBodies[0].rows.map(row => row.cells.map(c => c.dataset.label)), [['Version', 'Status'], ['Version', 'Status']]);
});

test('labelTableCells ignores tables without a header and never overwrites correct labels', () => {
  const headerless = { classList: { add() { throw new Error('must not touch'); }, contains: () => false }, tHead: null, tBodies: [] };
  assert.doesNotThrow(() => labelTableCells({ querySelectorAll: () => [headerless] }));
  const table = fakeTable(['A'], [['x']]);
  labelTableCells({ querySelectorAll: () => [table] });
  labelTableCells({ querySelectorAll: () => [table] });
  assert.equal(table.tBodies[0].rows[0].cells[0].dataset.label, 'A');
});

test('mobile stylesheet: dock-safe scrolling, no zoom-on-focus inputs, 44px primary targets, card tables', async () => {
  const css = await read('src/styles.css');
  const mobile = css.slice(css.indexOf('Mobile polish'));
  assert.match(mobile, /\.main-area\{padding-bottom:calc\(88px/);
  assert.match(mobile, /font-size:16px!important;min-height:44px/);
  assert.match(mobile, /\.icon-btn\{min-width:44px;min-height:44px\}/);
  assert.match(mobile, /\.responsive-table td::before\{content:attr\(data-label\)/);
  assert.match(mobile, /\.sidebar \.help-card\{display:none\}/);
  assert.match(mobile, /\.user-table-tools\{display:grid;grid-template-columns:repeat\(3/);
});

test('table labelling is started once by the app shell', async () => {
  const main = await read('src/main.jsx');
  assert.match(main, /import \{ watchTables \} from "\.\/lib\/responsive-tables\.js"/);
  assert.match(main, /React\.useEffect\(\(\) => watchTables\(\), \[\]\)/);
});

test('viewport allows pinch-zoom (accessibility) and covers notches', async () => {
  const html = await read('index.html');
  assert.match(html, /viewport-fit=cover/);
  assert.doesNotMatch(html, /user-scalable=no|maximum-scale=1\b/);
});

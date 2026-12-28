import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyManualOverride,
  buildCsvContent,
  calcExportDims,
  cleanOcrLabel,
  counts,
  cumCounts,
  defaultProject,
  filterAndSortPoints,
  mergeProject,
  nextLabel,
  rowVals,
  sortKey,
} from './projectLogic';

test('counts and cumCounts accumulate in exact stage order biru -> ungu -> oranye -> hijau -> kuning', () => {
  const p = defaultProject();
  p.points = [
    { id: '1', label: 'D-01', x: 10, y: 10, status: 'biru' },
    { id: '2', label: 'D-02', x: 20, y: 10, status: 'ungu' },
    { id: '3', label: 'D-03', x: 30, y: 10, status: 'oranye' },
    { id: '4', label: 'D-04', x: 40, y: 10, status: 'hijau' },
    { id: '5', label: 'D-05', x: 50, y: 10, status: 'kuning' },
    { id: '6', label: 'D-06', x: 60, y: 10, status: 'merah' },
  ];
  const c = counts(p.points);
  const cum = cumCounts(c);
  assert.deepEqual(c, { biru: 1, ungu: 1, oranye: 1, hijau: 1, kuning: 1, merah: 1 });
  assert.deepEqual(cum, { biru: 1, ungu: 2, oranye: 3, hijau: 4, kuning: 5, merah: 1 });
});

test('rowVals respects manual target and offset overrides', () => {
  let p = defaultProject();
  p.points = [
    { id: '1', label: 'D-01', x: 10, y: 10, status: 'biru' },
    { id: '2', label: 'D-02', x: 20, y: 10, status: 'merah' },
  ];
  p = applyManualOverride(p, 'biru', 't', '4');
  p = applyManualOverride(p, 'biru', 'd', '2');
  const v = rowVals('biru', p);
  assert.equal(v.target, 4);
  assert.equal(v.done, 2);
  assert.equal(v.rem, 2);
  assert.equal(v.pct, 50);
  assert.equal(v.manual, true);

  // Adding another biru point keeps the +1 manual offset applied
  p.points.push({ id: '3', label: 'D-03', x: 30, y: 10, status: 'biru' });
  const v2 = rowVals('biru', p);
  assert.equal(v2.done, 3);
  assert.equal(v2.rem, 1);

  // Clearing overrides returns to automatic
  p = applyManualOverride(p, 'biru', 't', '');
  p = applyManualOverride(p, 'biru', 'd', '');
  const v3 = rowVals('biru', p);
  assert.equal(v3.manual, false);
  assert.equal(v3.target, 3);
  assert.equal(v3.done, 2);
});

test('nextLabel increments numeric suffix while preserving zero padding', () => {
  const p = defaultProject();
  p.prefix = 'D-';
  assert.equal(nextLabel(p), 'D-01');
  p.points = [
    { id: '1', label: 'D-05', x: 0, y: 0, status: 'merah' },
    { id: '2', label: 'D-12', x: 0, y: 0, status: 'merah' },
    { id: '3', label: 'A-99', x: 0, y: 0, status: 'merah' },
  ];
  assert.equal(nextLabel(p), 'D-13');
});

test('filterAndSortPoints performs natural alphanumeric sorting and status filtering', () => {
  const pts = [
    { id: '1', label: 'D-10', x: 0, y: 0, status: 'biru' as const },
    { id: '2', label: 'D-2', x: 0, y: 0, status: 'hijau' as const },
    { id: '3', label: 'A-1', x: 0, y: 0, status: 'biru' as const },
  ];
  assert.deepEqual(sortKey('D-10'), ['D-', 10]);
  assert.deepEqual(
    filterAndSortPoints(pts, '', '').map((p) => p.label),
    ['A-1', 'D-2', 'D-10']
  );
  assert.deepEqual(
    filterAndSortPoints(pts, 'd-', 'biru').map((p) => p.label),
    ['D-10']
  );
});

test('mergeProject normalizes legacy biru legend text', () => {
  const merged = mergeProject({
    legend: {
      biru: 'Kamera & Bracket Terpasang',
      ungu: 'Bracket',
      oranye: 'Holesaw',
      hijau: 'Pulling',
      kuning: 'Piping',
      merah: 'Pending',
    },
  });
  assert.equal(merged.legend.biru, 'Kamera Terpasang');
  assert.equal(merged.legend.ungu, 'Bracket');
});

test('calcExportDims computes A3 landscape dimensions at 300 DPI', () => {
  const d = calcExportDims(4000, 2000, 'A3', 300);
  assert.equal(d.outW, Math.round((420 / 25.4) * 300));
  assert.equal(d.outH, Math.round((297 / 25.4) * 300));
  assert.equal(d.dpi, 300);
  assert.ok(d.dx === 0 && d.dy > 0);
});

test('buildCsvContent emits Excel sep=; header and cumulative recap', () => {
  const p = defaultProject();
  p.points = [{ id: '1', label: 'D-01', x: 100.4, y: 200.6, status: 'biru', note: 'OK; siap' }];
  const csv = buildCsvContent(p);
  assert.ok(csv.startsWith('sep=;\r\n'));
  assert.ok(csv.includes('"OK; siap"'));
  assert.ok(csv.includes('TOTAL TITIK;1'));
});

test('cleanOcrLabel parses noisy CCTV pill labels', () => {
  assert.deepEqual(cleanOcrLabel(' d-12 '), { prefix: 'D', num: '12' });
  assert.deepEqual(cleanOcrLabel('D12'), { prefix: 'D', num: '12' });
  assert.deepEqual(cleanOcrLabel('0-07'), { prefix: null, num: '07' });
  assert.equal(cleanOcrLabel('???'), null);
});

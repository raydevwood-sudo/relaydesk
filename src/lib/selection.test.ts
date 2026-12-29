import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getSelectionState,
  pruneSelection,
  toggleRangeSelection,
  toggleSelectAllVisible,
  toggleSelection,
} from './selection.ts';

test('toggleSelection adds missing id and removes existing id', () => {
  assert.deepEqual(toggleSelection([], 'a'), ['a']);
  assert.deepEqual(toggleSelection(['a', 'b'], 'c'), ['a', 'b', 'c']);
  assert.deepEqual(toggleSelection(['a', 'b'], 'a'), ['b']);
});

test('toggleSelectAllVisible selects all visible IDs without duplicating or losing hidden IDs', () => {
  const next = toggleSelectAllVisible(['hidden', 'a'], ['a', 'b', 'c']);
  assert.deepEqual(next, ['hidden', 'a', 'b', 'c']);
});

test('toggleSelectAllVisible clears only visible IDs when all visible are selected', () => {
  const next = toggleSelectAllVisible(['hidden', 'a', 'b'], ['a', 'b']);
  assert.deepEqual(next, ['hidden']);
});

test('toggleSelectAllVisible is a no-op when there are no visible IDs', () => {
  const current = ['a'];
  assert.equal(toggleSelectAllVisible(current, []), current);
});

test('getSelectionState reports none, partial, and all states against visible IDs', () => {
  assert.deepEqual(getSelectionState([], ['a', 'b']), {
    visibleSelectedIds: [],
    selectedCount: 0,
    visibleCount: 2,
    allSelected: false,
    someSelected: false,
  });

  assert.deepEqual(getSelectionState(['a', 'hidden'], ['a', 'b']), {
    visibleSelectedIds: ['a'],
    selectedCount: 1,
    visibleCount: 2,
    allSelected: false,
    someSelected: true,
  });

  assert.deepEqual(getSelectionState(['a', 'b', 'hidden'], ['a', 'b']), {
    visibleSelectedIds: ['a', 'b'],
    selectedCount: 2,
    visibleCount: 2,
    allSelected: true,
    someSelected: false,
  });

  assert.deepEqual(getSelectionState(['a'], []), {
    visibleSelectedIds: [],
    selectedCount: 0,
    visibleCount: 0,
    allSelected: false,
    someSelected: false,
  });
});

test('pruneSelection removes stale IDs while keeping reference when unchanged', () => {
  const unchanged = ['a', 'b'];
  assert.equal(pruneSelection(unchanged, ['a', 'b', 'c']), unchanged);
  assert.deepEqual(pruneSelection(['a', 'deleted', 'b'], ['a', 'b']), ['a', 'b']);
});

test('toggleRangeSelection selects and deselects contiguous ranges in order', () => {
  const ordered = ['t1', 't2', 't3', 't4', 't5'];
  assert.deepEqual(toggleRangeSelection(['t2'], ordered, 't2', 't4'), ['t2', 't3', 't4']);
  assert.deepEqual(toggleRangeSelection(['t4'], ordered, 't4', 't2'), ['t4', 't2', 't3']);
  assert.deepEqual(toggleRangeSelection(['t1', 't2', 't3', 't4'], ordered, 't2', 't4'), ['t1']);
  assert.deepEqual(toggleRangeSelection([], ordered, null, 't3'), ['t3']);
  assert.deepEqual(toggleRangeSelection([], ordered, 'missing', 't3'), ['t3']);
});

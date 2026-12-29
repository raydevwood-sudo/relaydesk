export interface SelectionState {
  visibleSelectedIds: string[];
  selectedCount: number;
  visibleCount: number;
  allSelected: boolean;
  someSelected: boolean;
}

/** Toggle a single ID in or out of the selection list. */
export function toggleSelection(current: string[], id: string): string[] {
  if (current.includes(id)) {
    return current.filter((item) => item !== id);
  }
  return [...current, id];
}

/**
 * Toggle all currently visible IDs:
 * - If every visible ID is already selected, remove only the visible IDs.
 * - Otherwise, add all visible IDs while preserving any non-visible selections.
 */
export function toggleSelectAllVisible(current: string[], visibleIds: string[]): string[] {
  if (visibleIds.length === 0) return current;
  const currentSet = new Set(current);
  const allVisibleSelected = visibleIds.every((id) => currentSet.has(id));
  if (allVisibleSelected) {
    const visibleSet = new Set(visibleIds);
    return current.filter((id) => !visibleSet.has(id));
  }
  const merged = new Set(current);
  for (const id of visibleIds) {
    merged.add(id);
  }
  return Array.from(merged);
}

/** Compute checkbox state strictly against currently visible IDs. */
export function getSelectionState(current: string[], visibleIds: string[]): SelectionState {
  const currentSet = new Set(current);
  const visibleSelectedIds = visibleIds.filter((id) => currentSet.has(id));
  const selectedCount = visibleSelectedIds.length;
  const visibleCount = visibleIds.length;
  const allSelected = visibleCount > 0 && selectedCount === visibleCount;
  const someSelected = selectedCount > 0 && selectedCount < visibleCount;
  return {
    visibleSelectedIds,
    selectedCount,
    visibleCount,
    allSelected,
    someSelected,
  };
}

/** Drop any selected IDs that no longer exist in the master list. */
export function pruneSelection(current: string[], validIds: string[]): string[] {
  if (current.length === 0) return current;
  const validSet = new Set(validIds);
  const next = current.filter((id) => validSet.has(id));
  return next.length === current.length ? current : next;
}

/**
 * Select or deselect the contiguous range between anchorId and targetId
 * in orderedIds. Falls back to single-item toggle if either endpoint is missing.
 */
export function toggleRangeSelection(
  current: string[],
  orderedIds: string[],
  anchorId: string | null,
  targetId: string,
): string[] {
  if (!anchorId) return toggleSelection(current, targetId);
  const start = orderedIds.indexOf(anchorId);
  const end = orderedIds.indexOf(targetId);
  if (start === -1 || end === -1) {
    return toggleSelection(current, targetId);
  }
  const [low, high] = start <= end ? [start, end] : [end, start];
  const rangeIds = orderedIds.slice(low, high + 1);
  const shouldSelect = !current.includes(targetId);
  const next = new Set(current);
  for (const id of rangeIds) {
    if (shouldSelect) next.add(id);
    else next.delete(id);
  }
  return Array.from(next);
}

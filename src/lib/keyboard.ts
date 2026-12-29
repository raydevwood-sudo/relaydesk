export type TicketDrawerEscapeAction = 'close-delete' | 'close-reject' | 'close-drawer';

export function resolveTicketDrawerEscape(state: {
  confirmDeleteOpen: boolean;
  rejectOpen: boolean;
}): TicketDrawerEscapeAction {
  if (state.confirmDeleteOpen) return 'close-delete';
  if (state.rejectOpen) return 'close-reject';
  return 'close-drawer';
}

export function shouldHandleEscape(event: {
  key: string;
  defaultPrevented?: boolean;
}): boolean {
  return event.key === 'Escape' && !event.defaultPrevented;
}

export function isTypingTarget(
  target: { tagName?: string; isContentEditable?: boolean } | null | undefined,
): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = (target.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function isSubmitChord(event: {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
}): boolean {
  return event.key === 'Enter' && Boolean(event.metaKey || event.ctrlKey);
}

export function getAdjacentTicketId(
  orderedIds: string[],
  currentId: string,
  direction: 'next' | 'prev',
): string | null {
  if (orderedIds.length === 0) return null;
  const idx = orderedIds.indexOf(currentId);
  if (idx === -1) return null;
  const nextIdx = direction === 'next' ? idx + 1 : idx - 1;
  if (nextIdx < 0 || nextIdx >= orderedIds.length) return null;
  return orderedIds[nextIdx];
}

export interface ShortcutEntry {
  keys: string[];
  description: string;
  operatorOnly?: boolean;
}

export interface ShortcutGroup {
  title: string;
  items: ShortcutEntry[];
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Global',
    items: [
      { keys: ['?'], description: 'Show or hide this shortcuts guide' },
      { keys: ['Esc'], description: 'Close the topmost open overlay or inline form' },
      { keys: ['c'], description: 'Create a new support request' },
      { keys: ['/'], description: 'Jump to Board search', operatorOnly: true },
      { keys: ['1–4'], description: 'Switch Overview, Board, Client Orgs, Plugins', operatorOnly: true },
    ],
  },
  {
    title: 'Board & Table',
    items: [
      { keys: ['b'], description: 'Toggle Board and Table layouts', operatorOnly: true },
      { keys: ['d'], description: 'Toggle Possible duplicates filter', operatorOnly: true },
      { keys: ['Shift', 'Click'], description: 'Select or deselect a range of tickets', operatorOnly: true },
    ],
  },
  {
    title: 'Ticket Drawer & Modals',
    items: [
      { keys: ['j', 'k'], description: 'Open next or previous ticket' },
      { keys: ['r'], description: 'Open the reject ticket panel', operatorOnly: true },
      { keys: ['⌘/Ctrl', 'Enter'], description: 'Post comment, confirm rejection, or submit request' },
    ],
  },
];

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAdjacentTicketId,
  isSubmitChord,
  isTypingTarget,
  resolveTicketDrawerEscape,
  shouldHandleEscape,
} from './keyboard';

test('resolveTicketDrawerEscape peels back the topmost open inline panel first', () => {
  assert.equal(
    resolveTicketDrawerEscape({ confirmDeleteOpen: true, rejectOpen: true }),
    'close-delete',
  );
  assert.equal(
    resolveTicketDrawerEscape({ confirmDeleteOpen: false, rejectOpen: true }),
    'close-reject',
  );
  assert.equal(
    resolveTicketDrawerEscape({ confirmDeleteOpen: false, rejectOpen: false }),
    'close-drawer',
  );
});

test('shouldHandleEscape only matches unhandled Escape events', () => {
  assert.equal(shouldHandleEscape({ key: 'Escape', defaultPrevented: false }), true);
  assert.equal(shouldHandleEscape({ key: 'Escape' }), true);
  assert.equal(shouldHandleEscape({ key: 'Escape', defaultPrevented: true }), false);
  assert.equal(shouldHandleEscape({ key: 'Enter', defaultPrevented: false }), false);
});

test('isTypingTarget detects form controls and editable elements', () => {
  assert.equal(isTypingTarget({ tagName: 'INPUT' }), true);
  assert.equal(isTypingTarget({ tagName: 'textarea' }), true);
  assert.equal(isTypingTarget({ tagName: 'SELECT' }), true);
  assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: 'BUTTON' }), false);
  assert.equal(isTypingTarget({ tagName: 'DIV' }), false);
  assert.equal(isTypingTarget(null), false);
});

test('isSubmitChord matches Cmd+Enter and Ctrl+Enter only', () => {
  assert.equal(isSubmitChord({ key: 'Enter', metaKey: true }), true);
  assert.equal(isSubmitChord({ key: 'Enter', ctrlKey: true }), true);
  assert.equal(isSubmitChord({ key: 'Enter' }), false);
  assert.equal(isSubmitChord({ key: 'k', metaKey: true }), false);
});

test('getAdjacentTicketId steps safely within bounds', () => {
  const ids = ['a', 'b', 'c'];
  assert.equal(getAdjacentTicketId(ids, 'a', 'prev'), null);
  assert.equal(getAdjacentTicketId(ids, 'a', 'next'), 'b');
  assert.equal(getAdjacentTicketId(ids, 'b', 'prev'), 'a');
  assert.equal(getAdjacentTicketId(ids, 'b', 'next'), 'c');
  assert.equal(getAdjacentTicketId(ids, 'c', 'next'), null);
  assert.equal(getAdjacentTicketId(ids, 'missing', 'next'), null);
});

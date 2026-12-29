import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAttachmentStoragePath,
  formatBytes,
  isImageContentType,
  isSafeHttpsUrl,
  mapStorageErrorMessage,
  MAX_ATTACHMENT_BYTES,
  sanitizeAttachmentFilename,
  validateAttachmentFile,
} from './attachments.ts';

test('sanitizeAttachmentFilename strips path traversal and unsafe characters', () => {
  assert.equal(sanitizeAttachmentFilename('../../secret/my shot (1).png'), 'my_shot_1_.png');
  assert.equal(sanitizeAttachmentFilename('...hidden'), 'hidden');
  assert.equal(sanitizeAttachmentFilename(''), 'attachment');
});

test('sanitizeAttachmentFilename preserves extension when truncating long names', () => {
  const longName = `${'a'.repeat(160)}.png`;
  const result = sanitizeAttachmentFilename(longName, 40);
  assert.equal(result.length, 40);
  assert.equal(result.endsWith('.png'), true);
});

test('buildAttachmentStoragePath builds deterministic org-scoped storage path', () => {
  assert.equal(
    buildAttachmentStoragePath({
      orgId: 'acme-logistics',
      ticketId: 'tkt-flt-101',
      attachmentId: 'att-abc',
      fileName: 'Error Shot.PNG',
    }),
    'orgs/acme-logistics/tickets/tkt-flt-101/att-abc-Error_Shot.PNG',
  );
});

test('validateAttachmentFile accepts valid images and PDFs within limit', () => {
  assert.deepEqual(
    validateAttachmentFile({ name: 'screen.png', type: 'image/png', size: 1024 }),
    { ok: true },
  );
  assert.deepEqual(
    validateAttachmentFile({ name: 'trace.pdf', type: 'application/pdf', size: MAX_ATTACHMENT_BYTES }),
    { ok: true },
  );
});

test('validateAttachmentFile rejects empty, oversized, and disallowed files', () => {
  assert.equal(validateAttachmentFile({ name: 'empty.png', type: 'image/png', size: 0 }).ok, false);
  assert.equal(
    validateAttachmentFile({ name: 'huge.png', type: 'image/png', size: MAX_ATTACHMENT_BYTES + 1 }).ok,
    false,
  );
  assert.equal(
    validateAttachmentFile({ name: 'script.exe', type: 'application/x-msdownload', size: 512 }).ok,
    false,
  );
});

test('formatBytes formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(840), '840 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(2.5 * 1024 * 1024), '2.5 MB');
});

test('isImageContentType and isSafeHttpsUrl behave strictly', () => {
  assert.equal(isImageContentType('image/webp'), true);
  assert.equal(isImageContentType('application/pdf'), false);
  assert.equal(isSafeHttpsUrl('https://firebasestorage.googleapis.com/v0/b/x/o/y'), true);
  assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpsUrl('http://example.com/a.png'), false);
});

test('mapStorageErrorMessage highlights Toronto setup for bucket/rule errors', () => {
  assert.match(
    mapStorageErrorMessage({ code: 'storage/bucket-not-found' }),
    /northamerica-northeast2 \(Toronto\)/,
  );
  assert.match(
    mapStorageErrorMessage({ code: 'storage/unauthorized' }),
    /storage\.rules/,
  );
});

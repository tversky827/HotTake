import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeBack, untilFromDuration, withFlash } from './flash.ts';

test('safeBack blocks open redirects', () => {
  assert.equal(safeBack('/reports?x=1'), '/reports?x=1');
  assert.equal(safeBack('//evil.com'), '/');
  assert.equal(safeBack('https://evil.com'), '/');
  assert.equal(safeBack('/\\evil.com'), '/');
  assert.equal(safeBack(undefined), '/');
});

test('withFlash replaces previous messages', () => {
  assert.equal(withFlash('/users?q=bob&error=old', 'ok', 'Done'), '/users?q=bob&ok=Done');
});

test('untilFromDuration', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  assert.equal(untilFromDuration('7d', now), '2026-01-08T00:00:00.000Z');
  assert.equal(untilFromDuration('0d', now), null);
  assert.equal(untilFromDuration('forever', now), null);
});

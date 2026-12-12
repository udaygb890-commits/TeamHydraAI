import test from 'node:test';
import assert from 'node:assert/strict';
import { parseResumeBuffer } from './documentParser';

test('parseResumeBuffer extracts sections and SHA-256 hash from TXT resume', async () => {
  const sample = `FICTIONAL TEST RESUME
Jane Doe
Email: jane@example.test

EXPERIENCE
Built distributed TypeScript APIs with PostgreSQL and Node.js for 5 years.`;

  const parsed = await parseResumeBuffer(
    'jane_fictional.txt',
    Buffer.from(sample, 'utf8')
  );

  assert.equal(parsed.fileType, 'txt');
  assert.equal(parsed.contentHash.length, 64);
  assert.ok(parsed.sections.length >= 2);
  assert.ok(parsed.rawText.includes('TypeScript APIs'));
});

test('parseResumeBuffer rejects unsupported extensions and empty text', async () => {
  await assert.rejects(
    () => parseResumeBuffer('bad.csv', Buffer.from('a,b,c', 'utf8')),
    /Unsupported file type/
  );
  await assert.rejects(
    () => parseResumeBuffer('tiny.txt', Buffer.from('hi', 'utf8')),
    /insufficient extractable text/i
  );
});

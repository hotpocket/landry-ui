// core-source-link.test.mjs — label rules for the transcript's Original Source link.
//
// Run: node --test test/core-source-link.test.mjs

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sourceLinkLabel } from '../audiobook/player-src/src/core/transcript.ts';

test('dated source uses the formatted date', () => {
  assert.equal(
    sourceLinkLabel({
      source_url: 'https://www.youtube.com/watch?v=abc12345678',
      source_date: '2020-10-19',
    }),
    '2020/10/19',
  );
});

test('estimated date keeps the leading tilde', () => {
  assert.equal(
    sourceLinkLabel({
      source_url: 'https://www.youtube.com/watch?v=abc12345678',
      source_date: '2020-10-19',
      source_date_estimated: true,
    }),
    '~2020/10/19',
  );
});

test('undated YouTube URL falls back to "YouTube"', () => {
  for (const url of [
    'https://www.youtube.com/watch?v=2_4ecWDohnk',
    'https://youtube.com/watch?v=2_4ecWDohnk',
    'https://m.youtube.com/watch?v=2_4ecWDohnk',
    'https://youtu.be/2_4ecWDohnk',
    'https://YOUTUBE.COM/watch?v=2_4ecWDohnk',
  ]) {
    assert.equal(sourceLinkLabel({ source_url: url }), 'YouTube', url);
    assert.equal(sourceLinkLabel({ source_url: url, source_date: null }), 'YouTube', url);
    assert.equal(sourceLinkLabel({ source_url: url, source_date: 'garbage' }), 'YouTube', url);
    // Estimated flag without a usable date must never produce a lone "~".
    assert.equal(
      sourceLinkLabel({ source_url: url, source_date: '', source_date_estimated: true }),
      'YouTube',
      url,
    );
  }
});

test('undated non-YouTube URL falls back to "Original source"', () => {
  for (const url of [
    'https://example.com/talk',
    'https://podcasts.apple.com/us/podcast/id123',
    'https://notyoutube.com/watch?v=1',
    'https://evil-youtube.com/watch?v=1',
    'https://example.com/?next=https://youtube.com/watch?v=1',
  ]) {
    assert.equal(sourceLinkLabel({ source_url: url }), 'Original source', url);
    assert.equal(sourceLinkLabel({ source_url: url, source_date: 'bad' }), 'Original source', url);
  }
});

test('missing source_url yields no label even when a date exists', () => {
  assert.equal(sourceLinkLabel(null), '');
  assert.equal(sourceLinkLabel(undefined), '');
  assert.equal(sourceLinkLabel({ source_date: '2020-10-19' }), '');
  assert.equal(sourceLinkLabel({ source_url: '   ', source_date: '2020-10-19' }), '');
});

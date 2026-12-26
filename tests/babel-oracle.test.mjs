import test from 'node:test';
import assert from 'node:assert/strict';
import { ALPHA, getPage } from '../js/babel-engine.js';
import {
  ORACLE_DICT_STATS,
  ORACLE_EN_WORDS,
  ORACLE_RU_WORDS,
  findOracleWords,
} from '../js/babel-oracle.js';

test('oracle dictionaries contain only unique lowercase alphabet words of length >= 3', () => {
  const allowed = new Set(ALPHA);
  for (const [label, list] of [['ru', ORACLE_RU_WORDS], ['en', ORACLE_EN_WORDS]]) {
    assert.ok(list.length >= 200, `${label} dictionary should be substantial`);
    const seen = new Set();
    for (const w of list) {
      assert.equal(w, w.toLowerCase(), `${label} word must be lowercase: ${w}`);
      assert.ok(w.length >= 3, `${label} word must be >= 3 chars: ${w}`);
      assert.ok(!seen.has(w), `${label} duplicate word: ${w}`);
      seen.add(w);
      for (const ch of w) {
        assert.ok(allowed.has(ch), `${label} word "${w}" has invalid char "${ch}"`);
      }
    }
  }
  assert.equal(ORACLE_DICT_STATS.total, ORACLE_RU_WORDS.length + ORACLE_EN_WORDS.length);
});

test('findOracleWords picks longest non-overlapping matches', () => {
  const sample = 'xxxвавилонyyy123libraryzzz';
  const matches = findOracleWords(sample);
  const words = matches.map((m) => m.word);
  assert.ok(words.includes('вавилон'), `expected "вавилон" in ${words.join(', ')}`);
  assert.ok(words.includes('library'), `expected "library" in ${words.join(', ')}`);
  assert.ok(!words.includes('вал'));
  assert.ok(!words.includes('ион'));
  assert.ok(!words.includes('lib'));

  for (let i = 1; i < matches.length; i++) {
    assert.ok(matches[i].start >= matches[i - 1].end, 'matches must not overlap');
  }
});

test('findOracleWords respects excludeRange', () => {
  const text = 'ааававилонбббкосмосввв';
  const exStart = text.indexOf('вавилон');
  const exEnd = exStart + 'вавилон'.length;
  const matches = findOracleWords(text, { excludeRange: { start: exStart, end: exEnd } });
  assert.ok(!matches.some((m) => m.word === 'вавилон'));
  assert.ok(matches.some((m) => m.word === 'космос'));
});

test('findOracleWords detects words spanning the 80-char line boundary', () => {
  const prefix = 'x'.repeat(77);
  const text = `${prefix}оракул${'z'.repeat(40)}`;
  const matches = findOracleWords(text);
  const found = matches.find((m) => m.word === 'оракул');
  assert.ok(found, 'expected "оракул" across index 79..80');
  assert.equal(found.start, 77);
  assert.equal(found.end, 83);
});

test('findOracleWords runs fast on a real 3200-char page and returns sorted exact slices', () => {
  const text = getPage({ hex: 'borges', wall: 1, shelf: 1, vol: 1, page: 1 });
  const t0 = performance.now();
  const matches = findOracleWords(text);
  const elapsed = performance.now() - t0;

  assert.ok(elapsed < 20, `expected < 20ms, got ${elapsed.toFixed(2)}ms`);
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    assert.equal(text.slice(m.start, m.end), m.word);
    if (i > 0) {
      assert.ok(m.start >= matches[i - 1].end);
    }
  }
});

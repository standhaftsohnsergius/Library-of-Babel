import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALPHA,
  BASE,
  FLOOR_STRIDE,
  LIMITS,
  MAX_VALUE,
  PAGE_LEN,
  findPageForText,
  formatHexShort,
  getPage,
  moveHex,
  normalizeHex,
  randomAddress,
  stepAddress,
} from '../js/babel-engine.js';

test('alphabet has exactly 82 unique characters', () => {
  assert.equal(ALPHA.length, 82);
  assert.equal(BASE, 82);
  assert.equal(new Set(ALPHA).size, 82);
  assert.ok(ALPHA.includes('ё'));
  assert.ok(ALPHA.includes('—'));
});

test('findPageForText -> getPage round-trip works in noise and spaces modes', () => {
  const cases = [
    'привет, вавилон!',
    'съешь ещё этих мягких французских булок, да выпей чаю.',
    'hello world! 0123456789 .,!?;:-—()"\'',
    'ё',
    'a',
    '3.14159265358979323846',
    ALPHA.repeat(Math.ceil(PAGE_LEN / ALPHA.length)).slice(0, PAGE_LEN),
  ];

  for (const query of cases) {
    for (const mode of ['noise', 'spaces']) {
      const res = findPageForText(query, { mode });
      assert.ok(res, `Expected result for query length ${query.length} in ${mode}`);
      const pageText = getPage(res);
      assert.equal(pageText.length, PAGE_LEN);
      assert.equal(pageText.slice(res.pos, res.pos + res.len), res.normalized);

      if (mode === 'spaces') {
        assert.equal(res.pos, 0);
        assert.equal(pageText.slice(res.len), ' '.repeat(PAGE_LEN - res.len));
      }
    }
  }
});

test('findPageForText returns null when no characters are in alphabet', () => {
  assert.equal(findPageForText(''), null);
  assert.equal(findPageForText('@#$%^&*+=[]{}|\\/<>~`'), null);
});

test('full address -> page -> address bijection is strictly invertible', () => {
  const fullHexLen = (MAX_VALUE - 1n).toString(36).length;
  const fixedAddrs = [
    { hex: '0', wall: 1, shelf: 1, vol: 1, page: 1 },
    { hex: '1', wall: 1, shelf: 1, vol: 1, page: 1 },
    { hex: 'borges', wall: 2, shelf: 3, vol: 17, page: 205 },
    { hex: '0000abc', wall: 4, shelf: 5, vol: 32, page: 410 },
    { hex: (MAX_VALUE - 1n).toString(36), wall: 3, shelf: 2, vol: 10, page: 99 },
  ];

  const randAddrs = Array.from({ length: 15 }, (_, idx) =>
    randomAddress({ hexLength: idx % 2 === 0 ? 16 : fullHexLen - 1 })
  );

  for (const addr of [...fixedAddrs, ...randAddrs]) {
    const pageText = getPage(addr);
    assert.equal(pageText.length, PAGE_LEN);
    const inv = findPageForText(pageText, {
      mode: 'spaces',
      wall: addr.wall,
      shelf: addr.shelf,
      vol: addr.vol,
      page: addr.page,
    });
    assert.ok(inv);
    assert.equal(inv.hex, normalizeHex(addr.hex));
    assert.equal(inv.wall, addr.wall);
    assert.equal(inv.shelf, addr.shelf);
    assert.equal(inv.vol, addr.vol);
    assert.equal(inv.page, addr.page);
  }
});

test('avalanche diffusion: small coordinate or hex change alters >95% of characters', () => {
  const p1 = getPage({ hex: '1', wall: 1, shelf: 1, vol: 1, page: 1 });
  const p2 = getPage({ hex: '2', wall: 1, shelf: 1, vol: 1, page: 1 });
  const p3 = getPage({ hex: '1', wall: 1, shelf: 1, vol: 1, page: 2 });

  const diff = (a, b) => {
    let count = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) count++;
    }
    return count / a.length;
  };

  const hexDiff = diff(p1, p2);
  const pageDiff = diff(p1, p3);
  assert.ok(hexDiff > 0.95, `Expected hex diff > 0.95, got ${hexDiff}`);
  assert.ok(pageDiff > 0.95, `Expected page diff > 0.95, got ${pageDiff}`);
});

test('stepAddress handles rollovers and boundary clamping accurately', () => {
  assert.deepEqual(
    stepAddress({ hex: 'abc', wall: 1, shelf: 1, vol: 1, page: 410 }, 1),
    { hex: 'abc', wall: 1, shelf: 1, vol: 2, page: 1 }
  );
  assert.deepEqual(
    stepAddress({ hex: 'abc', wall: 1, shelf: 1, vol: 32, page: 410 }, 1),
    { hex: 'abc', wall: 1, shelf: 2, vol: 1, page: 1 }
  );
  assert.deepEqual(
    stepAddress({ hex: 'abc', wall: 1, shelf: 5, vol: 32, page: 410 }, 1),
    { hex: 'abc', wall: 2, shelf: 1, vol: 1, page: 1 }
  );
  assert.deepEqual(
    stepAddress({ hex: 'abc', wall: 2, shelf: 1, vol: 1, page: 1 }, -1),
    { hex: 'abc', wall: 1, shelf: 5, vol: 32, page: 410 }
  );
  assert.deepEqual(
    stepAddress({ hex: 'abc', wall: 1, shelf: 1, vol: 1, page: 1 }, -1),
    { hex: 'abc', wall: 1, shelf: 1, vol: 1, page: 1 }
  );
  assert.deepEqual(
    stepAddress({ hex: 'abc', wall: LIMITS.walls, shelf: LIMITS.shelves, vol: LIMITS.volumes, page: LIMITS.pages }, 1),
    { hex: 'abc', wall: LIMITS.walls, shelf: LIMITS.shelves, vol: LIMITS.volumes, page: LIMITS.pages }
  );
});

test('formatHexShort truncates long addresses and preserves short ones', () => {
  assert.equal(formatHexShort('borges', 8), 'borges');
  assert.equal(formatHexShort('123456789abcdefghij', 6), '123456…efghij');
  assert.equal(formatHexShort('000123456789abcdefghij', 6), '123456…efghij');
});

test('performance: getPage and findPageForText complete well under 200ms', () => {
  // Прогрев кэша степеней
  getPage({ hex: '1', wall: 1, shelf: 1, vol: 1, page: 1 });

  const t0 = performance.now();
  const res = findPageForText('библиотека вавилона существует вечно', { mode: 'noise' });
  const t1 = performance.now();
  const page = getPage(res);
  const t2 = performance.now();

  assert.equal(page.slice(res.pos, res.pos + res.len), res.normalized);
  assert.ok(t1 - t0 < 200, `findPageForText took ${(t1 - t0).toFixed(1)}ms`);
  assert.ok(t2 - t1 < 200, `getPage took ${(t2 - t1).toFixed(1)}ms`);
});

test('moveHex is strictly invertible across north/south, up/down, and wrap-around', () => {
  const maxHex = (MAX_VALUE - 1n).toString(36);
  assert.equal(FLOOR_STRIDE > 1n, true);
  assert.equal(moveHex('borges', 'north'), 'borget');
  assert.equal(moveHex('borget', 'south'), 'borges');
  assert.equal(moveHex('0', 'south'), maxHex);
  assert.equal(moveHex(maxHex, 'north'), '0');

  for (const hex of ['0', 'borges', maxHex, randomAddress({ hexLength: 32 }).hex]) {
    assert.equal(moveHex(moveHex(hex, 'north'), 'south'), normalizeHex(hex));
    assert.equal(moveHex(moveHex(hex, 'south'), 'north'), normalizeHex(hex));
    assert.equal(moveHex(moveHex(hex, 'up'), 'down'), normalizeHex(hex));
    assert.equal(moveHex(moveHex(hex, 'down'), 'up'), normalizeHex(hex));
    assert.notEqual(moveHex(hex, 'up'), normalizeHex(hex));
  }
});

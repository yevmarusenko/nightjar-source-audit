import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { generateReceipts, replayReceipt } from './receipts.mjs';

const scratch = join(import.meta.dirname, '.local');
mkdirSync(scratch, { recursive: true });
const run = mkdtempSync(join(scratch, 'check-'));
const file = (...parts) => join(run, ...parts);
const documents = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [
  'desk-' + i, 'Fictional exercise.\nThe pennant is ' + (i === 2 ? 'violet.' : 'green.')
]));
const queries = { all: 'pennant', one: 'violet', none: 'cinnamon' };

test('replay an MCP query away from the builder, including more than eight and zero matches', async () => {
  const first = await generateReceipts({ documents, queries }, file('first'));
  assert.equal(first.results.all.hits.length, 10);
  assert.equal(first.results.one.hits.length, 1);
  assert.match(first.results.one.hits[0].excerpt, /source: skills\/desk-2\/SKILL\.md/);
  assert.equal(first.results.none.hits.length, 0);
  assert.equal(readdirSync(file('first')).length, 12);
  for (const name of readdirSync(file('first'))) {
    assert(!readFileSync(file('first', name)).includes(import.meta.dirname));
  }
  for (const id of Object.keys(queries)) {
    const { verify, cite } = replayReceipt(file('first', id + '.receipt.json'), file('first', 'skills.v5'));
    for (const [suffix, data] of Object.entries({ verify, cite })) {
      assert.deepEqual(data, JSON.parse(readFileSync(file('first', id + '.' + suffix + '.json'))));
    }
    assert.equal(verify.redactedCaller, true);
    assert.equal(verify.decision, 'allow');
  }
  await assert.rejects(generateReceipts({ documents, queries }, file('first')), /fresh output/);
});

test('image repeats across input order and line endings, while a different source changes the pin', async () => {
  const questions = { all: 'pennant' };
  const build = (docs, dir) => generateReceipts({ documents: docs, queries: questions }, file(dir));
  const normal = await build(documents, 'lf');
  const reversed = Object.fromEntries(Object.entries(documents).reverse().map(
    ([key, text]) => [key, text.replaceAll('\n', '\r\n')]));
  const repeat = await build(reversed, 'crlf');
  assert.deepEqual(normal.pin, repeat.pin);
  assert.deepEqual(readFileSync(file('lf', 'skills.v5')), readFileSync(file('crlf', 'skills.v5')));
  const changed = await build({ ...documents, 'desk-2': 'Fictional exercise. The pennant is yellow.' }, 'changed');
  assert.notEqual(changed.pin.sha256, normal.pin.sha256);
  assert.notEqual(changed.pin.stateRoot, normal.pin.stateRoot);
  mkdirSync(file('replay'));
  copyFileSync(file('lf', 'all.receipt.json'), file('replay', 'a.json'));
  copyFileSync(file('crlf', 'skills.v5'), file('replay', 'b.v5'));
  assert(replayReceipt(file('replay', 'a.json'), file('replay', 'b.v5')).verify.ok);
  assert.throws(() => replayReceipt(file('replay', 'a.json'), file('changed', 'skills.v5')), /digest|hash|pin|match/i);
});

test('reject empty or path-shaped input before building', async () => {
  await assert.rejects(generateReceipts({ documents: {}, queries }, file('empty')), /Missing documents/);
  await assert.rejects(generateReceipts({ documents: { 'bad/name': 'example' }, queries }, file('bad')), /kebab-case/);
  await assert.rejects(generateReceipts({ documents, queries: { empty: ' ' } }, file('blank')), /Missing text/);
});

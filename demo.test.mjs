import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { compare, openEvidence } from './demo.mjs';
import { generateReceipts } from './receipts.mjs';

const base = import.meta.dirname;
const dir = join(base, 'evidence');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const corpus = read(join(base, 'corpus.json'));
const local = join(base, '.local');
mkdirSync(local, { recursive: true });
const scratch = mkdtempSync(join(local, 'rebuild-'));
const run = (...args) => execFileSync(process.execPath, [join(base, 'demo.mjs'), ...args], {
  encoding: 'utf8', timeout: 30_000
});

test('the prediction reveals the six reports without revealing the source disclosures', () => {
  const before = JSON.parse(run('--predict', '--json'));
  const expected = Object.entries(corpus.documents).filter(([id]) => id.startsWith('report-'));
  assert.deepEqual(before, { reports: Object.fromEntries(expected) });
  assert.doesNotMatch(run('--predict'), /reed|choir|ledger|unresolved|relay|weave/i);
});

test('a JSON answer cites both inputs and abstains on missing provenance', () => {
  const output = JSON.parse(run('--json'));
  assert.deepEqual(output.withdrawn, ['reed']);
  assert.deepEqual(Object.keys(output.histories), ['relay', 'choir', 'weave', 'gap']);
  const digest = key => read(join(dir, key + '.cite.json')).bundleSha256;
  for (const [name, answer] of Object.entries(output.histories)) {
    assert.deepEqual(answer.citations, { reports: digest('reports'), ledger: digest(name) });
  }
  const { relay, choir, weave, gap } = output.histories;
  for (const [result, expected] of [[relay, [1, 1, 0]], [choir, [6, 6, 5]], [weave, [1, 2, 2]]]) {
    assert.equal(result.status, 'complete');
    assert.deepEqual([result.disjoint.length, result.cut.length, result.survivors.length], expected);
  }
  assert.deepEqual(weave.survivors, ['report-diary', 'report-gazette']);
  assert.equal(gap.status, 'unresolved');
  assert.deepEqual(gap.missing, ['report-club']);
  for (const key of ['disjoint', 'cut', 'survivors']) assert(!(key in gap));
});

test('the pinned image rebuilds exactly and all retrieved texts match their originals', async () => {
  const out = join(scratch, 'evidence');
  const { pin } = await generateReceipts(corpus, out);
  assert.deepEqual(pin, read(join(dir, 'pin.json')));
  assert.deepEqual(readFileSync(join(out, 'skills.v5')), readFileSync(join(dir, 'skills.v5')));
  const retrieve = openEvidence(out);
  const records = [];
  for (const [name, query] of Object.entries(corpus.queries)) {
    records.push(...retrieve(name, query).records);
  }
  assert.equal(records.length, Object.keys(corpus.documents).length);
  assert.deepEqual(Object.fromEntries(records), corpus.documents);
});

test('query mismatch or a citation copied from another history stops the exercise', () => {
  assert.throws(() => openEvidence(dir)('relay', 'choirledger'), /Wrong query/);
  const bad = join(scratch, 'mismatch');
  mkdirSync(bad);
  for (const name of readdirSync(dir)) {
    const source = name === 'relay.cite.json' ? 'choir.cite.json' : name;
    copyFileSync(join(dir, source), join(bad, name));
  }
  assert.throws(() => compare(bad), /Saved citation differs/);
});

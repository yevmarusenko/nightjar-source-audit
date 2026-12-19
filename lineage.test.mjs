import assert from 'node:assert/strict';
import test from 'node:test';
import { audit, parseLedger } from './lineage.mjs';

// Brute-force oracles use ordinary sets and no branch pruning or bit masks.
const subsets = names => names.reduce((sets, name) =>
  [...sets, ...sets.map(items => [...items, name])], [[]]);
const sources = ['oak', 'reed', 'ash', 'elm'];
const reports = ['a', 'b', 'c'];
const combinations = subsets(sources);
const required = combinations.slice(1);

test('all 3,375 assignments of three reports to nonempty subsets of four inputs', () => {
  for (const a of required) for (const b of required) for (const c of required) {
    const ledger = new Map([['c', c], ['a', a], ['b', b]]);
    function separate(chosen) {
      const inputs = chosen.flatMap(name => ledger.get(name));
      return new Set(inputs).size === inputs.length;
    }
    function broken(removals) {
      return [a, b, c].every(row => row.some(name => removals.includes(name)));
    }
    const withdrawn = [b[0]];
    const result = audit(reports, ledger, withdrawn);
    assert.equal(result.status, 'complete');
    assert(separate(result.disjoint));
    assert(broken(result.cut));
    assert.equal(result.disjoint.length, Math.max(...subsets(reports).filter(separate).map(x => x.length)));
    assert.equal(result.cut.length, Math.min(...combinations.filter(broken).map(x => x.length)));
    assert.deepEqual(result.survivors, reports.filter(key => !ledger.get(key).includes(b[0])));
  }
});

test('permuting records, inputs and newlines preserves the witnesses', () => {
  const ledger = parseLedger('Records\n\na = oak + reed\nb = ash + reed\nc = oak + ash');
  const shuffled = parseLedger('Records\r\n\r\nc = ash + oak\r\na = reed + oak\r\nb = reed + ash');
  const result = audit(reports, ledger, ['oak', 'ash']);
  assert.deepEqual(audit([...reports].reverse(), shuffled, ['ash', 'oak']), result);
  assert.deepEqual([result.disjoint.length, result.cut.length, result.survivors.length], [1, 2, 0]);
});

test('a missing source record cannot silently become an independent origin', () => {
  assert.deepEqual(audit(reports, new Map([['b', ['oak']]])), { status: 'unresolved', missing: ['a', 'c'] });
  assert.throws(() => audit(['a'], new Map([['a', ['oak']]]), ['ash']), /Unknown/);
  assert.throws(() => audit(['a'], new Map([['b', ['oak']]])), /unexpected/);
  assert.throws(() => audit(['a', 'a'], new Map()), /Duplicate/);
  assert.throws(() => audit([], new Map()), /non-empty/);
  assert.throws(() => parseLedger('Records\n\na = oak\na = ash'), /duplicate/);
  assert.throws(() => parseLedger('Records\n\na = oak + oak'), /Duplicate/);
  assert.throws(() => parseLedger('Records\n\na = oak or ash'), /Invalid/);
  assert.throws(() => parseLedger('Records\n\nmissing'), /Malformed/);
});

test('exact problem size limits apply to both sides', () => {
  const tooMany = Array.from({ length: 17 }, (_, i) => 'a' + i);
  assert.throws(() => audit(tooMany, new Map()), /16 reports/);
  assert.throws(() => audit(['a'], new Map([['a', tooMany]])), /16 origins/);
  const largest = tooMany.slice(0, 16);
  const full = audit(largest, new Map(largest.map(id => [id, [id]])), largest);
  assert.equal(full.cut.length, 16);
  assert.equal(full.disjoint.length, 16);
  assert.deepEqual(full.survivors, []);
});

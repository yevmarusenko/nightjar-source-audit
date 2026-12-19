import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import { compare } from './demo.mjs';
import { grade } from './grade.mjs';

const directory = join(import.meta.dirname, 'evidence');
const task = compare(directory, { task: true });
const reference = compare(directory);

test('agents receive unscored input and may return different optimal witnesses', () => {
  assert(Object.values(task.histories).every(h => h.required && !('status' in h)));
  assert.equal(grade(task, reference).passed, 4);
  const changed = structuredClone(reference);
  changed.histories.weave.disjoint = ['report-library'];
  changed.histories.weave.cut = ['reed', 'oak'];
  changed.histories.weave.survivors.reverse();
  assert.equal(grade(task, changed).passed, 4);
});

test('rejects a transplanted citation, repeated witnesses, a bad cut and false precision', () => {
  const changed = structuredClone(reference);
  const { relay, choir, weave, gap } = changed.histories;
  relay.citations = choir.citations;
  choir.disjoint.fill('report-atlas');
  weave.cut = ['oak', 'oak'];
  gap.survivors = [];
  assert.deepEqual(grade(task, changed).outcomes, {
    relay: 'missing or wrong citation', choir: 'reports share an input',
    weave: 'invalid minimum withdrawal', gap: 'unsupported conclusion'
  });
  assert.equal(grade(task, {}).passed, 0);
});

test('copying the six-source answer with correct citations works in only one history', () => {
  const shortcut = structuredClone(reference);
  for (const history of Object.values(shortcut.histories)) {
    const { citations } = history;
    Object.assign(history, reference.histories.choir, { citations });
  }
  assert.equal(grade(task, shortcut).passed, 1);
});

test('CLI reads piped JSON and returns nonzero for an incomplete answer', () => {
  for (const [reply, passed] of [[reference, 4], [{}, 0]]) {
    const result = spawnSync(process.execPath, [join(import.meta.dirname, 'grade.mjs')], {
      encoding: 'utf8', timeout: 30_000, input: JSON.stringify(reply)
    });
    assert.equal(result.status, passed === 4 ? 0 : 1, result.stderr);
    assert.equal(JSON.parse(result.stdout).passed, passed);
  }
});

test('a contradictory answer or a changed task context cannot score a perfect result', () => {
  const wrong = structuredClone(reference);
  wrong.histories.choir.missing = ['report-diary'];
  wrong.histories.weave.required = {};
  assert.equal(grade(task, wrong).passed, 2);
  assert.equal(grade(task, { ...reference, withdrawn: ['moss'] }).passed, 0);
  assert.equal(grade(task, { ...reference, pack: {} }).passed, 0);
  assert.equal(grade(task, { ...reference, reports: {} }).passed, 0);
  assert.equal(grade(task, { histories: reference.histories }).passed, 4);
});

// Score the evidence that a host gives for its answer. Accept any optimal witnesses.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { text } from 'node:stream/consumers';
import { compare } from './demo.mjs';
import { audit } from './lineage.mjs';

function sameMembers(values, reference) {
  return Array.isArray(values) && values.length === reference.length &&
    reference.every(id => values.includes(id));
}

function check(answer, task, history) {
  const { citations, required } = history;
  if (answer?.citations?.reports !== citations.reports ||
      answer?.citations?.ledger !== citations.ledger) return 'missing or wrong citation';
  const rows = new Map(Object.entries(required));
  const goal = audit(Object.keys(task.reports), rows, task.withdrawn);
  if (answer.status !== goal.status) return 'wrong evidence status';
  if (goal.status === 'unresolved') {
    if (['disjoint', 'cut', 'survivors'].some(k => Object.hasOwn(answer, k))) return 'unsupported conclusion';
    if (!sameMembers(answer.missing, goal.missing)) return 'wrong missing records';
    return 'pass';
  }

  if (Object.hasOwn(answer, 'missing')) return 'unexpected missing records';
  const { disjoint, cut, survivors } = answer;
  if (!Array.isArray(disjoint) || disjoint.length !== goal.disjoint.length ||
      !disjoint.every(id => rows.has(id))) return 'expected a maximum set of reports';
  const inputs = disjoint.flatMap(id => rows.get(id));
  if (new Set(inputs).size !== inputs.length) return 'reports share an input';
  if (!Array.isArray(cut) || cut.length !== goal.cut.length ||
      !Object.values(required).every(row => row.some(id => cut.includes(id)))) return 'invalid minimum withdrawal';
  if (!sameMembers(survivors, goal.survivors)) return 'wrong survivors';
  return 'pass';
}

export function grade(task, response) {
  const outcomes = {};
  const context = ['pack', 'reports', 'withdrawn'].find(key =>
    response != null && Object.hasOwn(response, key) && !isDeepStrictEqual(response[key], task[key]));
  for (const [key, history] of Object.entries(task.histories)) {
    const answer = response?.histories?.[key];
    if (context) outcomes[key] = 'mismatched ' + context;
    else if (answer && Object.hasOwn(answer, 'required') && !isDeepStrictEqual(answer.required, history.required)) {
      outcomes[key] = 'wrong source records';
    } else outcomes[key] = check(answer, task, history);
  }
  const values = Object.values(outcomes);
  return { passed: values.filter(v => v === 'pass').length, total: values.length, outcomes };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const reply = JSON.parse(process.argv[2] ? readFileSync(process.argv[2], 'utf8') : await text(process.stdin));
  const task = compare(join(import.meta.dirname, 'evidence'), { task: true });
  const result = grade(task, reply);
  console.log(JSON.stringify(result, null, 2));
  if (result.passed < result.total) process.exitCode = 1;
}

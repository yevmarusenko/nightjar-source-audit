// Exact, deliberately small evidence exercise. Every source in a row is required.
import assert from 'node:assert/strict';

const id = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function checkNames(values) {
  assert(Array.isArray(values) && values.length > 0, 'Expected a non-empty list');
  assert(values.every(name => typeof name === 'string' && id.test(name)), 'Invalid ID');
  assert.equal(new Set(values).size, values.length, 'Duplicate ID');
}

export function parseLedger(text) {
  const sections = text.trim().split(/\r?\n\r?\n/);
  assert.equal(sections.length, 2, 'Expected a header and one ledger');
  const rows = new Map();
  for (const entry of sections[1].split(/\r?\n/)) {
    const fields = entry.split(' = ');
    assert.equal(fields.length, 2, 'Malformed ledger row');
    const [report, required] = fields;
    assert(id.test(report) && !rows.has(report), 'Invalid or duplicate report');
    const names = required.split(' + ');
    checkNames(names);
    rows.set(report, names);
  }
  return rows;
}

// Two separate questions. Can we choose reports with no shared inputs?
// How few original recordings would have to be withdrawn to break every report?
export function audit(reports, rows, withdrawn = []) {
  checkNames(reports);
  assert(rows instanceof Map && Array.isArray(withdrawn));
  assert(reports.length <= 16, 'At most 16 reports for this exact exercise');
  const names = [...reports].sort();
  for (const [report, sources] of rows) {
    assert(names.includes(report), 'Ledger contains an unexpected report');
    checkNames(sources);
  }
  const missing = names.filter(report => !rows.has(report));
  if (missing.length) return { status: 'unresolved', missing };
  const sources = [...new Set([...rows.values()].flat())].sort();
  assert(sources.length <= 16, 'At most 16 origins for this exact exercise');
  assert(withdrawn.every(name => sources.includes(name)), 'Unknown withdrawal');

  // A bit denotes one original recording, irrespective of outlet count.
  const bit = name => 1 << sources.indexOf(name);
  const mask = list => list.reduce((bits, name) => bits | bit(name), 0);
  const needs = names.map(name => mask(rows.get(name)));
  let disjoint = [];
  function choose(start, taken, used) {
    if (taken.length > disjoint.length) disjoint = taken;
    for (let i = start; i < names.length; i++) {
      if ((used & needs[i]) === 0) choose(i + 1, [...taken, names[i]], used | needs[i]);
    }
  }
  choose(0, [], 0);

  // A cut must contain one input to the first row it hasn't hit.
  const visited = new Set();
  let cut = sources;
  function remove(removed, path) {
    if (path.length >= cut.length || visited.has(removed)) return;
    visited.add(removed);
    const i = needs.findIndex(bits => !(removed & bits));
    if (i < 0) {
      cut = path;
      return;
    }
    for (const s of [...rows.get(names[i])].sort()) remove(removed | bit(s), [...path, s]);
  }
  remove(0, []);
  const losses = mask(withdrawn);
  const survivors = names.filter((_, i) => !(losses & needs[i]));
  return { status: 'complete', disjoint, cut: [...cut].sort(), survivors };
}

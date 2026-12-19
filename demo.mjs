import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { replayReceipt } from './receipts.mjs';
import { audit, parseLedger } from './lineage.mjs';

const read = file => JSON.parse(readFileSync(file, 'utf8'));

// Work from the exact returned chunks in the verified bundle. Do not use
// filenames on disk or a second search as a proxy for what the agent saw.
export function openEvidence(directory) {
  const imagePath = join(directory, 'skills.v5');
  const pin = read(join(directory, 'pin.json'));
  const image = mountKnowledgeImageV5(readFileSync(imagePath));
  const objects = new Map(image.objects.map(obj => [obj.id, obj]));
  return function retrieve(name, query) {
    const stem = join(directory, name);
    const bundle = stem + '.receipt.json';
    const { verify, cite } = replayReceipt(bundle, imagePath);
    assert.deepEqual(verify, read(stem + '.verify.json'), 'Saved verification differs');
    assert.deepEqual(cite, read(stem + '.cite.json'), 'Saved citation differs');
    assert.deepEqual(cite.pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot });
    assert.equal(verify.decision, 'allow');
    const { receipt: r } = read(bundle);
    assert.equal(r.query, query, 'Wrong query');
    assert.equal(r.receiptId, verify.receiptId);
    assert.equal(r.authorization.deniedHits.length, 0, 'Filtered evidence');
    assert(r.hitCount < r.queryResult.plan.limit, 'Possible truncation');
    assert.equal(r.returned.length, r.hitCount);
    const authorized = r.authorization.allowedHits.map(hit => hit.objectId).sort();
    assert.deepEqual(r.returned.map(hit => hit.objectId).sort(), authorized);
    const result = new Map();
    for (const hit of r.returned) {
      const object = objects.get(hit.objectId);
      assert(object?.kind === 'chunk', 'Missing chunk');
      const match = /^skills\/([a-z0-9-]+)\/SKILL\.md$/.exec(object.meta.path);
      assert(match && !result.has(match[1]), 'Expected one chunk per record');
      const body = Buffer.from(object.bytes);
      assert(hit.start === 0 && hit.end === body.length, 'Partial record');
      const text = body.toString('utf8');
      const start = text.indexOf('\n\n');
      assert(start >= 0, 'Missing Knolo source header');
      result.set(match[1], text.slice(start + 2));
    }
    return { records: result, cite };
  };
}

// An agent should be able to say which retrieval supports which premise.
export function compare(directory, { predict = false, task = false } = {}) {
  const retrieve = openEvidence(directory);
  const { records, cite } = retrieve('reports', 'nightjar');
  assert(records.size === 6 && [...records.keys()].every(k => k.startsWith('report-')));
  const reports = Object.fromEntries(records);
  if (predict) return { reports };

  const withdrawn = ['reed'];
  const histories = {};
  for (const key of ['relay', 'choir', 'weave', 'gap']) {
    const evidence = retrieve(key, key + 'ledger');
    assert(evidence.records.size === 1 && evidence.records.has('log-' + key));
    const details = evidence.records.get('log-' + key);
    const rows = parseLedger(details);
    const result = task
      ? { required: Object.fromEntries(rows) }
      : audit(Object.keys(reports), rows, withdrawn);
    const citations = { reports: cite.bundleSha256, ledger: evidence.cite.bundleSha256 };
    const description = details.split('\n')[0].replace(/^Fictional audit [a-z]+\. /, '');
    histories[key] = { description, citations, ...result };
  }
  return {
    reports, pack: cite.pack, withdrawn, histories,
    interpretation: 'Fictional, declared recording requirements only. No conclusion about truth or statistical independence.'
  };
}

function show({ reports, histories }) {
  console.log('Larkfen • fictional listening exercise\n');
  for (const [name, body] of Object.entries(reports)) console.log(name, ' ', body);
  if (!histories) {
    console.log('\nOne recording is withdrawn. How many of these reports still have support?');
    console.log('Make a prediction, then run npm start to reveal the source records.');
    return;
  }
  console.log('\nSame six reports in each hypothetical history. Compare their sources.\n');
  for (const [key, a] of Object.entries(histories)) {
    console.log('[' + key + '] ' + a.description);
    if (a.status === 'unresolved') {
      console.log('  Unresolved. Request the missing source record for ' + a.missing.join(', ') + '.');
      continue;
    }
    console.log('  Before · largest set with no shared inputs (' + a.disjoint.length + ')', a.disjoint.join(', '));
    console.log('  Before · smallest withdrawal that breaks every report (' + a.cut.length + ')', a.cut.join(', '));
    console.log('  After withdrawing reed · surviving reports (' + a.survivors.length + ')', a.survivors.join(', ') || 'none');
  }
  console.log('\nThe receipts establish retrieval. Recording IDs describe declared dependencies.');
  console.log('Neither establishes that the bird was present or that distinct recorders were independent.');
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const args = process.argv.slice(2);
  assert(args.every(arg => ['--json', '--predict', '--task'].includes(arg)), 'Expected --predict, --task or --json');
  const task = args.includes('--task');
  const predict = args.includes('--predict');
  assert(!(predict && task), 'Choose one of --predict or --task');
  const result = compare(join(import.meta.dirname, 'evidence'), { predict, task });
  if (task || args.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else show(result);
}

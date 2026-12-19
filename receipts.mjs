// Build only the supplied public text. The isolated workspace stays out of the export.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { buildBox } from '@knolo/box';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const bin = (pkg, file) => join(import.meta.dirname, 'node_modules', '@knolo', pkg, 'bin', file);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
const env = home => ({ HOME: home, USERPROFILE: home, GROK_HOME: home, TZ: 'UTC' });
const maxHits = 1000; // The default limit of eight can hide legitimate matches.

function entries(map, label) {
  assert(map && typeof map === 'object' && !Array.isArray(map), label + ' must be a map');
  const pairs = Object.entries(map);
  assert(pairs.length, 'Missing ' + label);
  for (const [id, value] of pairs) {
    assert(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id), 'Use lowercase kebab-case IDs');
    assert(typeof value === 'string' && value.trim(), 'Missing text for ' + id);
  }
  return pairs;
}

function cli(home, ...args) {
  const data = execFileSync(process.execPath, [bin('cli', 'knolo.mjs'), 'receipt', ...args], {
    cwd: home, env: env(home), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000
  });
  return JSON.parse(data);
}

// Use only the portable image and bundle, with no original MCP configuration.
export function replayReceipt(bundle, image) {
  const args = [resolve(bundle), '--pack', resolve(image)];
  const cwd = dirname(resolve(image));
  const verify = cli(cwd, 'verify', ...args);
  const cite = cli(cwd, 'cite', ...args);
  assert(verify.ok && verify.integrity === 'record-and-replay');
  assert.equal(cite.version, 'knolo-verified-answer-v1');
  return { verify, cite };
}

export async function generateReceipts({ documents, queries }, destination) {
  const docs = entries(documents, 'documents');
  const questions = entries(queries, 'queries');
  const out = resolve(destination);
  assert(!existsSync(out), 'Choose a fresh output directory');
  const local = join(import.meta.dirname, '.local');
  mkdirSync(local, { recursive: true });
  const home = realpathSync(mkdtempSync(join(local, 'run-')));
  const skills = join(home, 'skills');
  const output = join(home, 'build');
  for (const [id, text] of docs) {
    mkdirSync(join(skills, id), { recursive: true });
    writeFileSync(join(skills, id, 'SKILL.md'), text.replace(/\r\n?/g, '\n'), { flag: 'wx' });
  }
  const { scopes, skipped } = await buildBox({
    output, grokHome: home, agents: ['reader'], agentId: 'reader',
    scopes: { skills: { roots: [skills] }, files: { roots: [] },
              memory: { roots: [] }, transcripts: { roots: [] } }
  });
  assert.deepEqual(skipped, [], 'Knolo skipped a source');
  assert.deepEqual(Object.keys(scopes), ['skills']);
  const { sha256, stateRoot } = scopes.skills;
  const pin = { sha256, stateRoot };
  const image = join(output, 'skills.v5');
  const config = join(home, 'reader.json');
  write(config, { ...read(join(output, 'knolo-mcp-shared.json')), maxHits });

  const client = new Client({ name: 'local-receipt-check', version: '1.0.0' });
  const results = Object.create(null);
  const files = ['skills.v5', 'policy.json', 'pin.json'];
  write(join(output, 'pin.json'), pin);
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [bin('mcp', 'knolo-mcp.mjs'), '--config', config],
      cwd: home, env: env(home)
    }));
    for (const [id, query] of questions) {
      const response = await client.callTool({ name: 'knolo_search', arguments: { query, limit: maxHits } });
      assert(!response.isError, 'Search failed for ' + id);
      const { receipts, hits } = response.structuredContent;
      assert.equal(receipts.length, 1);
      assert(hits.length < maxHits, 'Hit limit reached. Narrow the query before interpreting counts.');
      const { receiptId } = receipts[0];
      const bundle = join(output, id + '.receipt.json');
      cli(home, 'export', receiptId, '--config', config, '--redact', '--out', bundle);
      const { receipt } = read(bundle);
      assert.equal(receipt.query, query);
      assert.equal(receipt.hitCount, hits.length);
      const { verify, cite } = replayReceipt(bundle, image);
      assert(verify.redactedCaller && verify.receiptId === receiptId);
      assert.deepEqual(cite.pack, { byteSha256: sha256, stateRoot });
      write(join(output, id + '.verify.json'), verify);
      write(join(output, id + '.cite.json'), cite);
      files.push(id + '.receipt.json', id + '.verify.json', id + '.cite.json');
      results[id] = { hits, verify, cite };
    }
  } finally {
    await client.close();
  }
  mkdirSync(dirname(out), { recursive: true });
  mkdirSync(out);
  for (const file of files) copyFileSync(join(output, file), join(out, file));
  return { pin, results };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  assert.equal(process.argv.length, 4, 'Usage: node receipts.mjs CORPUS.json OUT_DIR');
  const { pin, results } = await generateReceipts(read(process.argv[2]), process.argv[3]);
  console.log(JSON.stringify({ pin, hits: Object.fromEntries(
    Object.entries(results).map(([id, r]) => [id, r.hits.length])
  ) }, null, 2));
}

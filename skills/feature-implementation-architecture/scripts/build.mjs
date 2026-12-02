import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize, markdown } from './design.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const vendor = path.join(root, 'vendor', 'archify');
const [source, destination, replace] = process.argv.slice(2);
const safeJson = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const stableId = /^[a-z][a-z0-9-]*$/;
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const records = (value, where) => {
  assert.ok(object(value), `${where}: expected keyed object`);
  const entries = Object.entries(value);
  for (const [id] of entries) assert.match(id, stableId, `${where}: invalid stable ID`);
  return entries;
};
const text = (value, where) => assert.ok(typeof value === 'string' && value.trim(), `${where}: expected nonempty text`);
const lookup = (record, id, where) => assert.ok(Object.hasOwn(record, id), `${where}: unknown ID ${id}`);
const keys = (list, where) => {
  assert.ok(Array.isArray(list) && list.length, `${where}: expected nonempty list`);
  const ids = new Set();
  for (const { id } of list) {
    assert.match(id, stableId, `${where}: invalid stable ID`);
    assert.ok(!ids.has(id), `${where}: duplicate ID ${id}`);
    ids.add(id);
  }
  return ids;
};
const proof = (refs, where) => {
  assert.ok(Array.isArray(refs) && refs.length, `${where}: expected source evidence`);
  for (const ref of refs) {
    text(ref, where);
  }
};

function mapSpec(diagram, where) {
  assert.ok(diagram?.diagram_type === 'architecture' && diagram.meta?.quality_profile === 'showcase', `${where}: expected architecture/showcase`);
  assert.ok(!diagram.meta.repository && !diagram.meta.output, `${where}: public links and authored output paths are unsupported`);
  const nodes = keys(diagram.components, `${where}.components`);
  assert.ok(Array.isArray(diagram.connections), `${where}: connections must be explicit (may be empty)`);
  const edges = diagram.connections.length ? keys(diagram.connections, `${where}.connections`) : new Set();
  for (const node of diagram.components) assert.ok(!node.sources && !node.brand, `${where}/${node.id}: use local evidence; no remote brands`);
  for (const edge of diagram.connections) {
    assert.ok(nodes.has(edge.from) && nodes.has(edge.to), `${where}/${edge.id}: missing endpoint`);
    text(edge.label, `${where}/${edge.id}`);
  }
  return { nodes, edges };
}

function fields(fields, where) {
  assert.ok(Array.isArray(fields) && fields.length, `${where}: expected field rows`);
  for (const row of fields) {
    assert.ok(Array.isArray(row) && row.length === 4, `${where}: field row must contain path, type, condition and meaning`);
    row.forEach((value) => text(value, where));
  }
}

function check(document) {
  text(document.title, 'title');
  const { modules, contracts, features } = document;
  keys(features, 'features');
  for (const [id, detail] of records(modules, 'modules')) {
    text(detail.title, id);
    proof(detail.refs, id);
    const { nodes, edges } = mapSpec(detail.diagram, id);
    for (const node of nodes) {
      lookup(detail.symbols, node, id);
      text(detail.symbols[node].signature, `${id}/${node}`);
      text(detail.symbols[node].note, `${id}/${node}`);
      proof(detail.symbols[node].refs, `${id}/${node}`);
    }
    assert.deepEqual(new Set(Object.keys(detail.symbols)), nodes, `${id}: symbol entries must match graph nodes`);
    assert.deepEqual(new Set(Object.keys(detail.calls)), edges, `${id}: call entries must match graph edges`);
    for (const edge of edges) {
      lookup(detail.calls, edge, id);
      text(detail.calls[edge].note, `${id}/${edge}`);
      proof(detail.calls[edge].refs, `${id}/${edge}`);
    }
  }
  for (const [id, contract] of records(contracts, 'contracts')) {
    for (const key of ['title', 'direction', 'operation', 'protocol', 'encoding', 'errors']) text(contract[key], `${id}/${key}`);
    for (const key of ['send', 'receive', 'result']) fields(contract[key], `${id}/${key}`);
    proof(contract.refs, id);
  }
  for (const feature of features) {
    text(feature.title, feature.id);
    text(feature.coverage, feature.id);
    const { nodes, edges } = mapSpec(feature.overview, feature.id);
    assert.deepEqual(new Set(Object.keys(feature.modules)), nodes, `${feature.id}: every overview node needs a module view`);
    assert.deepEqual(new Set(Object.keys(feature.contracts)), edges, `${feature.id}: every overview edge needs a contract view`);
    Object.values(feature.modules).forEach((id) => lookup(modules, id, feature.id));
    Object.values(feature.contracts).forEach((id) => lookup(contracts, id, feature.id));
    lookup(feature.modules, feature.entry.module, feature.id);
    assert.ok(['ui', 'trigger'].includes(feature.entry.kind), `${feature.id}: entry.kind must be ui or trigger`);
    text(feature.entry.title, feature.id);
    keys(feature.entry.steps, `${feature.id}/entry`);
    for (const entry of feature.entry.steps) {
      for (const key of ['action', 'control', 'feedback']) text(entry[key], `${feature.id}/${entry.id}/${key}`);
      proof(entry.refs, `${feature.id}/${entry.id}`);
      if (entry.edge) lookup(feature.contracts, entry.edge, entry.id);
      lookup(modules[feature.modules[feature.entry.module]].symbols, entry.symbol, entry.id);
    }
  }
}

function invoke(script, args, env) {
  const result = spawnSync(process.execPath, [path.join(vendor, script), ...args], {
    encoding: 'utf8', env, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, (result.stderr || result.stdout).trim());
  return result.stdout;
}

function render(diagram, temp, name, receipts) {
  const input = path.join(temp, `${name}.json`);
  const output = path.join(temp, `${name}.html`);
  fs.writeFileSync(input, JSON.stringify(diagram));
  invoke('renderers/architecture/render-architecture.mjs', [input, output], { ...process.env, ARCHIFY_QUALITY_PROFILE: 'showcase' });
  const report = JSON.parse(invoke('scripts/check-render-output.mjs', [output]));
  assert.ok(report.ok && report.checks.length === 9 && report.checks.every((item) => item.ok), `${name}: not a showcase pass`);
  assert.deepEqual(report.composition.summary, { errors: 0, warnings: 0 }, `${name}: composition`);
  receipts.push({ view: name, checks: 9, ...report.composition.summary });
  return fs.readFileSync(output, 'utf8');
}

function build() {
  assert.ok(source && destination && path.extname(destination) === '.html' && (!replace || replace === '--replace'), 'Usage: node build.mjs <design.json> <output.html> [--replace]');
  const input = fs.readFileSync(source);
  const document = normalize(JSON.parse(input.toString('utf8').replace(/^\uFEFF/, '')));
  check(document);
  const output = path.resolve(destination);
  const designOutput = output.slice(0, -5) + '.md';
  for (const file of [output, designOutput]) {
    assert.ok(!fs.existsSync(file) || replace === '--replace', `Output already exists: ${file}; choose another path or explicitly use --replace`);
  }
  const temp = fs.mkdtempSync(path.join(path.dirname(output), '.implementation-architecture-'));
  try {
    const receipts = [];
    const featureViews = document.features.map((feature, index) => render(feature.overview, temp, `feature-${index + 1}`, receipts));
    const moduleViews = Object.fromEntries(Object.entries(document.modules).map(([id, value], index) =>
      [id, render(value.diagram, temp, `module-${index + 1}`, receipts)]));
    const template = fs.readFileSync(path.join(root, 'assets/viewer.html'), 'utf8');
    const styles = fs.readFileSync(path.join(root, 'assets/frame.css'), 'utf8');
    const runtime = fs.readFileSync(path.join(root, 'assets/viewer.js'), 'utf8');
    const designRuntime = fs.readFileSync(path.join(root, 'assets/design.js'), 'utf8');
    const payload = safeJson({ document, featureViews, moduleViews, styles });
    const html = template.replace(/\/\*__(PAYLOAD|RUNTIME)__\*\//g, (_, slot) => slot === 'PAYLOAD' ? payload : `${runtime}\n${designRuntime}\nstart();`);
    const candidate = path.join(temp, 'delivery.html');
    const designCandidate = path.join(temp, 'delivery.md');
    fs.writeFileSync(candidate, html);
    fs.writeFileSync(designCandidate, markdown(document, path.basename(output)));
    fs.renameSync(designCandidate, designOutput);
    fs.renameSync(candidate, output);
    console.log(JSON.stringify({ output, designOutput, specification: { sha256: digest(input), bytes: input.length }, artifact: { sha256: digest(html), bytes: Buffer.byteLength(html) }, validation: receipts, browser: 'not run' }, null, 2));
  } finally {
    for (const entry of fs.readdirSync(temp)) fs.unlinkSync(path.join(temp, entry));
    fs.rmdirSync(temp);
  }
}

try { build(); } catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

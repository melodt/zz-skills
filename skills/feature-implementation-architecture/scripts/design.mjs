import assert from 'node:assert/strict';

const statuses = { reuse:'复用', modify:'拟修改', add:'拟新增', replace:'拟替换', remove:'拟移除', proposed:'建议 · 基线未确认', pending:'待确认' };
const traceKinds = { requirement:'需求', ticket:'工单', acceptance:'验收项', case:'用例' };
const sourceKinds = { code:'源码', spec:'规格', ticket:'工单', design:'设计', test:'测试用例', other:'其它' };
const text = (value, where) => assert.ok(typeof value === 'string' && value.trim(), `${where}: expected text`);
const array = (value, where) => { assert.ok(Array.isArray(value), `${where}: expected array`); return value; };

function index(items, where) {
  const table = new Map();
  for (const item of array(items, where)) {
    assert.ok(typeof item?.id === 'string' && /^[a-z][a-z0-9-]*$/u.test(item.id) && !table.has(item.id), `${where}: invalid or duplicate ID ${item?.id}`);
    text(item.title, `${where}/${item.id}.title`);
    table.set(item.id, item);
  }
  return table;
}

function reference(ref, sources, where) {
  assert.ok(ref && sources.has(ref.source), `${where}: unknown source ${ref?.source}`);
  text(ref.at, `${where}.at`);
  const kind = sources.get(ref.source).kind;
  if (kind === 'code') {
    assert.match(ref.at, /^(?![./\\])[^:\\<>]+:[1-9]\d*(?:-[1-9]\d*)?$/u, `${where}: expected repository-relative path:line`);
    assert.ok(!ref.at.split('/').includes('..'), `${where}: path outside source root`);
  }
  return kind;
}

function anchors(snapshot) {
  if (!snapshot) return new Set();
  const result = new Set(Object.keys(snapshot.contracts).map((edge) => `contract/${edge}`));
  for (const [node, moduleId] of Object.entries(snapshot.modules)) {
    result.add(`module/${node}`);
    for (const symbol of Object.keys(snapshot.moduleViews[moduleId].symbols)) result.add(`symbol/${node}/${symbol}`);
    for (const call of Object.keys(snapshot.moduleViews[moduleId].calls)) result.add(`call/${node}/${call}`);
  }
  for (const step of snapshot.entry.steps) result.add(`step/${step.id}`);
  return result;
}

function validateFeature(feature, sources) {
  const traces = index(feature.traces, `${feature.id}.traces`);
  const items = index(feature.items, `${feature.id}.items`);
  assert.ok(items.size && feature.target, `${feature.id}: target and design items are required`);
  for (const trace of traces.values()) {
    assert.ok(Object.hasOwn(traceKinds, trace.kind), `${feature.id}/${trace.id}: unknown trace kind`);
    text(trace.label, `${feature.id}/${trace.id}.label`);
    reference(trace.ref, sources, `${feature.id}/${trace.id}`);
  }
  const expected = { target:anchors(feature.target), current:anchors(feature.current) };
  const linked = new Set();
  for (const item of items.values()) {
    const location = `${feature.id}/${item.id}`;
    assert.ok(Object.hasOwn(statuses, item.status), `${location}: invalid status`);
    text(item.note, `${location}.note`);
    const counts = {};
    for (const mode of ['target', 'current']) {
      const bindings = array(item[mode] ?? [], `${location}.${mode}`);
      counts[mode] = bindings.length;
      for (const anchor of bindings) assert.ok(expected[mode].delete(anchor), `${location}: unknown or multiply bound ${mode} anchor ${anchor}`);
      const refs = array(item.refs?.[mode] ?? [], `${location}.refs.${mode}`);
      const kinds = refs.map((ref) => reference(ref, sources, location));
      assert.ok(!bindings.length || (kinds.length && (mode !== 'current' || kinds.every((kind) => kind === 'code'))), `${location}: ${mode} lacks suitable evidence`);
    }
    assert.ok(item.status === 'remove' ? counts.current && !counts.target : counts.target, `${location}: missing or invalid snapshot binding`);
    if (['reuse', 'modify', 'replace'].includes(item.status)) assert.ok(counts.current, `${location}: ${item.status} requires current evidence`);
    if (item.status === 'add') assert.ok(feature.current && !counts.current, `${location}: add requires a baseline and no current counterpart`);
    const links = array(item.traces, `${location}.traces`);
    assert.equal(new Set(links).size, links.length, `${location}: duplicate trace`);
    for (const trace of links) {
      assert.ok(traces.has(trace), `${location}: unknown trace ${trace}`);
      linked.add(trace);
    }
  }
  for (const [mode, missing] of Object.entries(expected)) assert.ok(!missing.size, `${feature.id}: missing ${mode} bindings: ${[...missing].join(', ')}`);
  for (const gap of array(feature.gaps, `${feature.id}.gaps`)) {
    text(gap.title, `${feature.id}.gap.title`);
    text(gap.note, `${feature.id}.gap.note`);
    for (const ref of array(gap.refs, `${feature.id}.gap.refs`)) reference(ref, sources, `${feature.id}/${gap.title}`);
  }
  return [...traces.keys()].filter((id) => !linked.has(id));
}

function attachRefs(snapshot, items, sources, mode) {
  const lookup = new Map(items.flatMap((item) => (item[mode] || []).map((anchor) => [anchor, item.refs[mode]])));
  const attach = (record, anchor) => { record.refs = lookup.get(anchor).map(({ source, at }) => `${sources.get(source).title} · ${at}`); };
  for (const [node, id] of Object.entries(snapshot.modules)) {
    const detail = snapshot.moduleViews[id];
    attach(detail, `module/${node}`);
    for (const [symbol, value] of Object.entries(detail.symbols)) attach(value, `symbol/${node}/${symbol}`);
    for (const [call, value] of Object.entries(detail.calls)) attach(value, `call/${node}/${call}`);
  }
  for (const [edge, id] of Object.entries(snapshot.contracts)) attach(snapshot.contractViews[id], `contract/${edge}`);
  for (const step of snapshot.entry.steps) attach(step, `step/${step.id}`);
}

export function normalize(input) {
  assert.equal(input.version, 1, 'Unsupported implementation design version');
  text(input.title, 'title');
  const sources = index(input.sources, 'sources');
  assert.ok(sources.size, 'At least one input source is required');
  for (const [id, source] of sources) {
    assert.ok(Object.hasOwn(sourceKinds, source.kind), `sources/${id}: invalid kind`);
    text(source.locator, `sources/${id}.locator`);
  }
  const design = index(input.features, 'features');
  assert.ok(design.size, 'At least one feature is required');
  const features = [], modules = {}, contracts = {}, groups = [];
  for (const authored of design.values()) {
    const feature = structuredClone(authored);
    const unlinked = validateFeature(feature, sources);
    const group = { id:feature.id, title:feature.title, items:feature.items, traces:feature.traces, gaps:feature.gaps, unlinked, views:{} };
    for (const mode of ['target', 'current']) {
      const snapshot = feature[mode];
      if (!snapshot) continue;
      for (const table of [[snapshot.modules, snapshot.moduleViews], [snapshot.contracts, snapshot.contractViews]]) {
        const ids = Object.values(table[0]);
        assert.equal(new Set(ids).size, ids.length, `${feature.id}/${mode}: each anchor needs its own record`);
        assert.deepEqual(new Set(ids), new Set(Object.keys(table[1])), `${feature.id}/${mode}: unbound or missing view record`);
      }
      attachRefs(snapshot, feature.items, sources, mode);
      const prefix = `view-${features.length + 1}-`;
      const { moduleViews, contractViews, ...view } = snapshot;
      for (const [table, output] of [[moduleViews, modules], [contractViews, contracts]]) {
        for (const [key, value] of Object.entries(table)) {
          assert.match(key, /^[a-z][a-z0-9-]*$/u, `${feature.id}: invalid view ID`);
          output[prefix + key] = value;
        }
      }
      const remap = (table) => Object.fromEntries(Object.entries(table).map(([key, value]) => [key, prefix + value]));
      group.views[mode] = features.length;
      features.push({ ...view, id:prefix + feature.id, title:feature.title, group:groups.length, mode,
        modules:remap(view.modules), contracts:remap(view.contracts) });
    }
    groups.push(group);
  }
  return { title:input.title, features, modules, contracts, groups, sources:Object.fromEntries(sources), statuses, traceKinds, sourceKinds };
}

export function markdown(data, htmlName) {
  const clean = (value) => String(value).replace(/[\u0000-\u001f]/gu,' ').replace(/[\\`*_{}\[\]<>|]/gu, '\\$&');
  const refs = (items) => items?.map((ref) => `${clean(data.sources[ref.source].title)} · ${clean(ref.at)}`).join('；') || '—';
  function describe(group, mode, bindings) {
    const view = data.features[group.views[mode]];
    return bindings?.map((anchor) => {
      const [kind, key, symbol] = anchor.split('/');
      if (kind === 'contract') return data.contracts[view.contracts[key]].title;
      if (kind === 'step') return view.entry.steps.find((step) => step.id === key).action;
      const detail = data.modules[view.modules[key]];
      if (kind === 'symbol') return detail.symbols[symbol].signature;
      if (kind === 'call') return detail.diagram.connections.find((call) => call.id === symbol).label;
      return detail.title;
    }).join('、') || '无对应项';
  }
  const lines = [`# ${clean(data.title)} · 实现架构设计`, '', '状态：设计，未实施、未联调、未执行用例。', '',
    `调用图、详细数据契约及交互见同目录的 ${clean(htmlName)}。`, '', '## 输入与基线'];
  for (const source of Object.values(data.sources)) lines.push(`- **${clean(source.title)}**（${sourceKinds[source.kind]}）：${clean(source.locator)}`);
  for (const group of data.groups) {
    lines.push('', `## ${clean(group.title)}`, '', group.views.current === undefined ? '仅有目标草案；未建立源码现状基线。' : '源码现状与目标设计分开记录。', '', '### 实现决策与追踪');
    for (const item of group.items) {
      const trace = item.traces.map((id) => group.traces.find((entry) => entry.id === id));
      lines.push(`- **${clean(item.title)} · ${statuses[item.status]}**（${item.id}）：${clean(item.note)}`,
        `  - 现状：${clean(describe(group, 'current', item.current))}；依据：${refs(item.refs?.current)}`,
        `  - 目标：${clean(describe(group, 'target', item.target))}；依据：${refs(item.refs?.target)}`,
        `  - 验收追踪：${trace.map((entry) => `${traceKinds[entry.kind]} ${clean(entry.label)}（${refs([entry.ref])}）`).join('；') || '未关联'}`);
    }
    lines.push('', '### 未决和覆盖缺口');
    if (!group.gaps.length && !group.unlinked.length && !group.items.some((item) => !item.traces.length)) lines.push('- 未记录额外缺口。');
    for (const gap of group.gaps) lines.push(`- **${clean(gap.title)}**：${clean(gap.note)}（${refs(gap.refs)}）`);
    for (const id of group.unlinked) lines.push(`- **未关联至图**：${clean(group.traces.find((trace) => trace.id === id).label)}`);
    for (const item of group.items.filter((entry) => !entry.traces.length)) lines.push(`- **未关联文档条目**：${clean(item.title)}（${item.id}）`);
  }
  return `${lines.join('\n')}\n`;
}

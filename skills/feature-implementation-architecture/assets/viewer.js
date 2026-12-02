'use strict';
const byId = (id) => document.getElementById(id);
const { document: data, featureViews, moduleViews, styles } = JSON.parse(byId('data').textContent);
const canvas = byId('canvas');
const moduleCanvas = byId('module-canvas');
const surface = byId('surface');
const details = byId('details');
const tabs = byId('features');
const frames = new Map();
let featureIndex = 0;
let trail = [];
let overviewOpener;
let theme;
let preset;
let entryEdge;
let readerWidth;
const feature = () => data.features[featureIndex];
const entryModule = () => feature().modules[feature().entry.module];

function el(name, content, className) {
  const result = document.createElement(name);
  if (content != null) result.textContent = content;
  if (className) result.className = className;
  return result;
}

function control(label, action) {
  const result = el('button', label);
  result.type = 'button';
  result.addEventListener('click', action);
  return result;
}

function evidence(items) {
  const list = el('ul', null, 'refs');
  for (const item of items) {
    const row = el('li');
    row.append(el('code', item));
    list.append(row);
  }
  return list;
}

function closeFrame(frame) {
  frames.get(frame)?.dispose?.();
  frames.delete(frame);
  frame.onload = null;
}

function setFrame(frame, html, bind, { compact = false } = {}) {
  closeFrame(frame);
  const state = {};
  frames.set(frame, state);
  frame.onload = () => {
    const doc = frame.contentDocument;
    const graph = doc?.querySelector('.diagram-container > svg');
    if (!graph) return;
    frame.onload = null;
    const root = doc.documentElement;
    const style = doc.createElement('style');
    style.textContent = styles;
    doc.head.append(style);
    state.sync = () => {
      if (theme && root.dataset.theme !== theme) frame.contentWindow.Archify.theme.toggle();
      if (preset && root.dataset.preset !== preset) frame.contentWindow.Archify.preset.apply(preset);
      if (frame === moduleCanvas && readerWidth) root.style.setProperty('--fa-feature-width', `${readerWidth}px`);
    };
    const reflect = () => {
      if (frame.inert) return;
      theme = root.dataset.theme;
      preset = root.dataset.preset;
      document.documentElement.dataset.theme = theme;
      const tokens = frame.contentWindow.getComputedStyle(root);
      for (const [outer, inner] of Object.entries({ bg:'bg', panel:'toolbar-menu-bg', line:'toolbar-border', ink:'toolbar-text', muted:'text-muted', accent:'frontend-stroke' })) {
        document.documentElement.style.setProperty(`--${outer}`, tokens.getPropertyValue(`--${inner}`).trim());
      }
      for (const sibling of frames.values()) sibling.sync?.();
    };
    state.sync();
    if (frame === canvas || frame === moduleCanvas) reflect();
    const observer = new MutationObserver(reflect);
    if (frame === canvas || frame === moduleCanvas) observer.observe(root, { attributes:true, attributeFilter:['data-theme', 'data-preset'] });
    const unbind = bind(doc, graph, state);
    state.dispose = () => { observer.disconnect(); unbind?.(); };
  };
  frame.srcdoc = compact ? html.replace('<html ', '<html data-fa-compact ') : html;
}

function graphBindings(graph, select) {
  for (const label of graph.querySelectorAll('g[data-edge-id][data-detail]')) {
    label.setAttribute('tabindex', '0');
    label.setAttribute('role', 'button');
    label.setAttribute('aria-label', label.dataset.edgeLabel || '连线详情');
  }
  const handle = (event) => {
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    if (graph.hasAttribute('data-route-picking')) return;
    const target = event.target.closest?.('[data-node-id], [data-edge-id], [data-relationship-id]');
    if (!target || !graph.contains(target)) return;
    const { nodeId, edgeId, relationshipId } = target.dataset;
    if (select(nodeId, edgeId || relationshipId, target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  graph.addEventListener('click', handle, true);
  graph.addEventListener('keydown', handle, true);
}

function highlight(graph, node, edge) {
  for (const target of graph.querySelectorAll('[data-fa-highlight]')) target.removeAttribute('data-fa-highlight');
  for (const target of graph.querySelectorAll('[data-node-id], [data-edge-id]')) {
    const selected = (node && target.dataset.nodeId === node) || (edge && target.dataset.edgeId === edge);
    if (selected) target.setAttribute('data-fa-highlight', '');
  }
}

function show(view, from) {
  if (!trail.length) overviewOpener = from || document.activeElement;
  trail.push(view);
  render();
}

function openTop(type) {
  if (trail.at(-1)?.type === type) return;
  trail = [];
  show({ type });
}

function showCanvas(frame, visible) {
  frame.setAttribute('aria-hidden', String(!visible));
  frame.inert = !visible;
}

function bindOverview(doc, graph) {
  if (entryEdge) highlight(graph, feature().entry.module, entryEdge);
  graphBindings(graph, (node, edge, target) => {
    if (node && Object.hasOwn(feature().modules, node)) {
      show({ type:'module', id:feature().modules[node], moduleNode:node }, target);
    } else if (edge && Object.hasOwn(feature().contracts, edge)) {
      show({ type:'contract', edge }, target);
    } else return false;
    return true;
  });
  const observer = new ResizeObserver(([entry]) => {
    readerWidth = entry.contentRect.width;
    document.documentElement.style.setProperty('--reader-width', `${readerWidth}px`);
    frames.get(moduleCanvas)?.sync?.();
  });
  observer.observe(graph.closest('.container'));
  decorateOverview(graph);
  return () => observer.disconnect();
}

function bindModule(doc, graph, state, current, compact = false) {
  const item = data.modules[current.id];
  const container = graph.closest('.container');
  doc.documentElement.setAttribute('data-fa-module', '');
  const inspector = el('section', null, 'fa-inspector');
  inspector.setAttribute('aria-label', '选中项详情');
  const summary = el('div');
  const citations = el('div');
  summary.setAttribute('aria-live', 'polite');
  inspector.append(summary, citations);
  graph.closest('.diagram-container').after(inspector);
  const moduleNode = current.moduleNode || Object.keys(feature().modules).find((node) => feature().modules[node] === current.id);
  state.paint = (node, edge) => {
    current.symbol = node;
    current.edge = edge;
    const record = node ? item.symbols[node] : item.calls[edge];
    highlight(graph, node, edge);
    const edgeLabel = edge && item.diagram.connections.find((call) => call.id === edge)?.label;
    summary.replaceChildren(
      el('div', node ? '符号签名' : '调用关系 / 条件', 'fa-caption'),
      el('h2', node ? record.signature : (edgeLabel || '调用边')),
      el('p', record.note),
    );
    citations.replaceChildren(el('div', '依据', 'fa-caption'), evidence(record.refs));
    if (current.id === entryModule()) citations.append(controlForEntry());
    inspector.querySelector('.design-context')?.remove();
    inspector.append(contextFor(`module/${moduleNode}`, node ? `symbol/${moduleNode}/${node}` : `call/${moduleNode}/${edge}`));
  };
  const controlForEntry = () => {
    const button = control(feature().entry.kind === 'ui' ? '查看 UI 操作 →' : '查看触发步骤 →', () => show({ type:'entry' }));
    button.className = 'fa-entry';
    return button;
  };
  graphBindings(graph, (node, edge) => {
    if (node && Object.hasOwn(item.symbols, node)) state.paint(node);
    else if (edge && Object.hasOwn(item.calls, edge)) state.paint(null, edge);
    else return false;
    return true;
  });
  state.paint(current.symbol || (current.edge ? null : item.diagram.components[0].id), current.edge);
  if (!compact) return;
  const frame = doc.defaultView.frameElement;
  const resize = () => {
    const body = doc.defaultView.getComputedStyle(doc.body);
    const height = Math.ceil(container.getBoundingClientRect().height + parseFloat(body.paddingTop) + parseFloat(body.paddingBottom));
    if (height > 100 && frame.style.height !== `${height}px`) frame.style.height = `${height}px`;
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  return () => observer.disconnect();
}

function fieldTable(title, fields) {
  const box = el('section', null, 'box');
  box.append(el('h3', title));
  const table = el('table');
  const head = table.createTHead().insertRow();
  for (const caption of ['字段路径', '类型', '条件', '含义']) {
    const cell = el('th', caption);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const values of fields) {
    const row = body.insertRow();
    values.forEach((value, index) => row.insertCell().append(el(index < 2 ? 'code' : 'span', value)));
  }
  box.append(table);
  return box;
}

function contractCard(edge) {
  const item = data.contracts[feature().contracts[edge]];
  const meta = el('dl', null, 'box contract-top');
  for (const [label, field] of Object.entries({ 方向:'direction', 操作:'operation', 协议:'protocol', 编码:'encoding', 失败:'errors' })) {
    meta.append(el('dt', label), el('dd', item[field]));
  }
  const pair = el('div', null, 'pair');
  pair.append(fieldTable('发起方 · 输入', item.send), fieldTable('接收方 · 输入 / 映射', item.receive));
  details.append(meta, pair, fieldTable('响应 / 结果', item.result), evidence(item.refs), contextFor(`contract/${edge}`));
  return item.title;
}

function storyboard(current) {
  const entry = feature().entry;
  const area = el('div', null, 'story');
  const controls = el('div', null, 'box controls');
  const readout = el('section', null, 'box readout');
  const switches = [];
  const choose = (step, at) => {
    current.step = at;
    switches.forEach((item, index) => item.setAttribute('aria-pressed', String(index === at)));
    const signature = data.modules[entryModule()].symbols[step.symbol].signature;
    readout.replaceChildren(el('h3', step.action), el('p', step.feedback), el('code', signature), evidence(step.refs));
    const actions = el('div', null, 'inline-actions');
    actions.append(control('打开对应函数', () => show({ type:'module', id:entryModule(), symbol:step.symbol })));
    if (step.edge) actions.append(control('打开对应接口', () => show({ type:'contract', edge:step.edge })));
    readout.append(actions, contextFor(`step/${step.id}`));
    entryEdge = step.edge;
    const graph = canvas.contentDocument?.querySelector('.diagram-container > svg');
    if (graph) highlight(graph, feature().entry.module, entryEdge);
  };
  entry.steps.forEach((step, index) => {
    const row = control(`${String(index + 1).padStart(2, '0')} · ${step.control}`, () => choose(step, index));
    row.append(el('span', step.action));
    switches.push(row);
    controls.append(row);
  });
  area.append(controls, readout);
  details.append(area);
  choose(entry.steps[current.step ?? 0], current.step ?? 0);
  byId('detail-context').textContent = entry.kind === 'ui' ? '基于源码的操作示意，不是真实页面截图' : '无界面 · 基于源码的触发步骤';
  return entry.title;
}

function allModules(current) {
  const list = el('div', null, 'all-list');
  const index = el('nav');
  index.setAttribute('aria-label', '模块索引');
  list.append(index);
  const ids = [...new Set(Object.values(feature().modules))];
  byId('detail-context').textContent = `${ids.length} 个模块 · 点击图中的节点或连线查看证据`;
  current.modules ??= new Map();
  for (const id of ids) {
    const item = data.modules[id];
    const frame = el('iframe');
    frame.id = `module-${id}`;
    frame.title = item.title;
    frame.dataset.module = id;
    frame.loading = 'lazy';
    frame.setAttribute('sandbox', moduleCanvas.getAttribute('sandbox'));
    const link = el('a', item.title);
    link.href = `#${frame.id}`;
    link.addEventListener('click', (event) => { event.preventDefault(); frame.scrollIntoView({ block:'start' }); frame.focus({ preventScroll:true }); });
    index.append(link);
    list.append(frame);
    if (!current.modules.has(id)) current.modules.set(id, { id });
    setFrame(frame, moduleViews[id], (doc, graph, state) => bindModule(doc, graph, state, current.modules.get(id), true), { compact:true });
  }
  details.append(list);
  return '全部模块';
}

function render({ restoreFocus = false } = {}) {
  const current = trail.at(-1) || { type:'overview' };
  document.documentElement.dataset.faView = current.type;
  for (const item of details.querySelectorAll('iframe')) closeFrame(item);
  details.replaceChildren();
  showCanvas(canvas, current.type === 'overview');
  showCanvas(moduleCanvas, current.type === 'module');
  surface.hidden = ['overview', 'module'].includes(current.type);
  byId('back').hidden = current.type === 'overview';
  updateDesignNavigation(current);
  for (const id of ['overview', 'entry', 'all', 'contracts']) {
    if (id === current.type || (id === 'contracts' && current.type === 'contract')) byId(id).setAttribute('aria-current', 'page');
    else byId(id).removeAttribute('aria-current');
  }
  if (current.type === 'overview') {
    if (restoreFocus) (overviewOpener?.isConnected ? overviewOpener : byId('overview')).focus({ preventScroll:true });
    return;
  }
  if (current.type === 'module') {
    moduleCanvas.title = `模块调用子图 · ${data.modules[current.id].title}`;
    setFrame(moduleCanvas, moduleViews[current.id], (doc, graph, state) => bindModule(doc, graph, state, current));
    byId('back').focus({ preventScroll:true });
    return;
  }
  surface.scrollTop = 0;
  byId('detail-context').textContent = '';
  let title;
  if (current.type === 'all') title = allModules(current);
  else if (current.type === 'entry') title = storyboard(current);
  else if (current.type === 'contract') title = contractCard(current.edge);
  else if (current.type === 'changes' || current.type === 'traces') title = designPage(current);
  else {
    title = '模块间契约';
    byId('detail-context').textContent = '对照发起方、接收方和响应数据';
    const menu = el('div', null, 'inline-actions');
    for (const [edge, id] of Object.entries(feature().contracts)) menu.append(control(data.contracts[id].title, () => show({ type:'contract', edge })));
    details.append(menu);
  }
  const heading = byId('detail-title');
  heading.textContent = title;
  heading.focus({ preventScroll:true });
}

function switchSnapshot(index, history = []) {
  featureIndex = index;
  trail = history;
  overviewOpener = null;
  entryEdge = null;
  byId('coverage').textContent = (feature().mode === 'target' && group().views.current === undefined ? '无源码基线 · ' : '') + feature().coverage;
  byId('entry').textContent = feature().entry.kind === 'ui' ? 'UI 操作' : '触发步骤';
  byId('contracts').hidden = !Object.keys(feature().contracts).length;
  setFrame(canvas, featureViews[index], bindOverview);
  render();
}

byId('overview').addEventListener('click', () => { trail = []; render(); });
byId('all').addEventListener('click', () => openTop('all'));
byId('entry').addEventListener('click', () => openTop('entry'));
byId('contracts').addEventListener('click', () => openTop('contracts'));
byId('back').addEventListener('click', () => {
  trail.pop();
  if (trail.at(-1)?.type === 'snapshot') switchSnapshot(trail.pop().index, trail);
  else render({ restoreFocus:true });
});

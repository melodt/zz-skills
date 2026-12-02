const group = () => data.groups[feature().group];
const modeLabels = { target:'目标', current:'现状' };

function anchorTitle(mode, anchor) {
  const view = data.features[group().views[mode]];
  const [kind, key, inner] = anchor.split('/');
  if (kind === 'contract') return data.contracts[view.contracts[key]].title;
  if (kind === 'step') return view.entry.steps.find((step) => step.id === key).action;
  const item = data.modules[view.modules[key]];
  if (kind === 'symbol') return item.diagram.components.find((node) => node.id === inner).label;
  if (kind === 'call') return item.diagram.connections.find((edge) => edge.id === inner).label;
  return item.title;
}

function jump(mode, anchor) {
  const at = group().views[mode];
  const view = data.features[at];
  const [kind, key, inner] = anchor.split('/');
  let next;
  if (kind === 'contract') next = { type:'contract', edge:key };
  else if (kind === 'step') next = { type:'entry', step:view.entry.steps.findIndex((step) => step.id === key) };
  else next = { type:'module', id:view.modules[key], moduleNode:key, symbol:kind === 'symbol' ? inner : null, edge:kind === 'call' ? inner : null };
  if (at === featureIndex) show(next);
  else switchSnapshot(at, [...trail, { type:'snapshot', index:featureIndex }, next]);
}

function sourceText(ref) {
  const source = data.sources[ref.source];
  return `${data.sourceKinds[source.kind]} · ${source.title} · ${ref.at}`;
}

function anchorButtons(container, item, modes, className) {
  for (const mode of modes) {
    for (const anchor of item[mode] || []) {
      const button = control(`${modeLabels[mode]} · ${anchorTitle(mode, anchor)}`, () => jump(mode, anchor));
      if (className) button.className = className;
      container.append(button);
    }
  }
}

function contextFor(...anchors) {
  const context = el('section', null, 'design-context');
  context.setAttribute('aria-label', '设计状态与追踪');
  const mode = feature().mode;
  const opposite = mode === 'target' ? 'current' : 'target';
  const related = group().items.filter((item) => item[mode]?.some((anchor) => anchors.includes(anchor)));
  for (const item of related) {
    const row = el('div');
    row.append(el('span', mode === 'target' ? data.statuses[item.status] : `现状对应决策 · ${data.statuses[item.status]}`, 'design-tag'), el('strong', item.title), el('p', item.note));
    const links = el('div', null, 'inline-actions');
    for (const id of item.traces) {
      const trace = group().traces.find((candidate) => candidate.id === id);
      const button = control(`${data.traceKinds[trace.kind]} ${trace.label}`, () => show({ type:'traces', trace:id }));
      button.className = 'fa-entry';
      links.append(button);
    }
    anchorButtons(links, item, [opposite], 'fa-entry');
    if (links.childElementCount) row.append(links);
    context.append(row);
  }
  return context;
}

function decorateOverview(graph) {
  const summary = el('div', null, 'design-overview');
  summary.append(el('span', feature().mode === 'target' ? '模块设计状态' : '对应变更', 'fa-caption'));
  for (const [node, id] of Object.entries(feature().modules)) {
    const anchor = `module/${node}`;
    const item = group().items.find((candidate) => candidate[feature().mode]?.includes(anchor));
    const button = control(`${data.statuses[item.status]} · ${data.modules[id].title}`, () => jump(feature().mode, anchor));
    button.className = 'fa-entry';
    summary.append(button);
  }
  graph.closest('.diagram-container').after(summary);
}

function designPage(current) {
  const bundle = group();
  const list = el('div', null, 'design-list');
  details.append(list);
  if (current.type === 'changes') {
    byId('detail-context').textContent = '按设计项跳到对应的目标和源码现状';
    for (const item of bundle.items) {
      const row = el('article', null, 'box');
      row.append(el('span', data.statuses[item.status], 'design-tag'), el('h3', item.title), el('p', item.note));
      const buttons = el('div', null, 'inline-actions');
      anchorButtons(buttons, item, ['target', 'current']);
      row.append(buttons);
      for (const mode of ['target', 'current']) {
        if (!item.refs?.[mode]?.length) continue;
        row.append(el('p', `${modeLabels[mode]}依据`, 'muted'), evidence(item.refs[mode].map(sourceText)));
      }
      if (!item.traces.length) row.append(el('p', '未关联需求、工单、验收或用例。', 'muted'));
      list.append(row);
    }
    for (const gap of bundle.gaps) {
      const row = el('article', null, 'box');
      row.append(el('h3', gap.title), el('p', gap.note));
      if (gap.refs.length) row.append(evidence(gap.refs.map(sourceText)));
      list.append(row);
    }
    return '变更清单';
  }
  byId('detail-context').textContent = '按编号定位架构路径 · 用例关联不代表执行或通过';
  if (!bundle.traces.length) list.append(el('p', '未提供可追溯的需求、工单、验收或用例。', 'muted'));
  const selected = current.trace ? bundle.traces.filter((trace) => trace.id === current.trace) : bundle.traces;
  if (current.trace) list.append(control('查看全部关联条目', () => show({ type:'traces' })));
  for (const trace of selected) {
    const row = el('article', null, 'box');
    row.append(el('span', data.traceKinds[trace.kind], 'design-tag'), el('h3', `${trace.label} · ${trace.title}`), el('p', sourceText(trace.ref), 'muted'));
    const connected = bundle.items.filter((item) => item.traces.includes(trace.id));
    if (!connected.length) row.append(el('p', '覆盖缺口：未关联至架构路径。', 'muted'));
    for (const item of connected) {
      const buttons = el('div', null, 'inline-actions');
      row.append(el('p', item.title), buttons);
      anchorButtons(buttons, item, ['target', 'current']);
    }
    list.append(row);
  }
  return '需求与用例追踪';
}

function updateDesignNavigation(current) {
  for (const mode of ['target','current']) {
    const button = byId(mode);
    button.disabled = group().views[mode] === undefined;
    button.title = button.disabled ? '未建立源码现状基线' : '';
    button.setAttribute('aria-pressed', String(feature().mode === mode));
  }
  for (const type of ['changes','traces']) {
    if (current.type === type) byId(type).setAttribute('aria-current', 'page');
    else byId(type).removeAttribute('aria-current');
  }
}

function start() {
  document.title = data.title;
  data.groups.forEach((item, index) => { const option = el('option', item.title); option.value = index; tabs.append(option); });
  tabs.hidden = data.groups.length < 2;
  tabs.addEventListener('change', () => switchSnapshot(data.groups[Number(tabs.value)].views.target));
  for (const mode of ['target','current']) byId(mode).addEventListener('click', () => {
    if (feature().mode === mode) { trail = []; render(); }
    else switchSnapshot(group().views[mode]);
  });
  for (const type of ['changes','traces']) byId(type).addEventListener('click', () => openTop(type));
  switchSnapshot(data.groups[0].views.target);
}

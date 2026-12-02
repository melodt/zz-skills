# 实现架构输入 v1

UTF-8 JSON。设计主键和图 ID 用稳定小写 ASCII、数字和连字符；业务文档原编号保持原样。构建命令见 Skill。图字段沿用[基础图结构](bundle.md)，本文件定义包级差异。

```text
{version: 1, title,
 sources: [{id, kind: 'code' | 'spec' | 'ticket' | 'design' | 'test' | 'other', title, locator}],
 features: [{id, title,
   target: snapshot, current?: snapshot,
   items: [{id, title, status, note, target?: [anchor], current?: [anchor],
            refs: {target?: [ref], current?: [ref]}, traces: [traceId]}],
   traces: [{id, kind: 'requirement' | 'ticket' | 'acceptance' | 'case', label, title, ref}],
   gaps: [{title, note, refs: [ref]}]}]}

snapshot = {coverage, overview, modules, contracts, entry, moduleViews, contractViews}
ref = {source: sourceId, at: string}
```

- `snapshot` 使用基础格式单个 `feature` 的图字段（不要重复写 `id` 或 `title`）。`modules`、`contracts` 分别为总览节点/边到详细记录的映射；该视图内的 `moduleViews`、`contractViews` 是完整记录表，一节点或边对应唯一详情记录。允许目标和现状图标识相同或不同。不要在详细记录填写 `refs`，构建器从 `items.refs` 注入。`overview.meta.title`、`moduleViews.*.diagram.meta.title` 应易区分目标和现状。
- anchor 固定为 `module/<总览节点>`、`symbol/<总览节点>/<子图节点>`、`call/<总览节点>/<子图边>`、`contract/<总览边>`、`step/<入口步骤>`。每个视图中的每个锚点必须绑定一次。统一变更可合并多个锚点；依据或状态不同就拆开。使用项级 `note` 记录判断、实现落点及必要的兼容/迁移/回退；图中的签名、字段、注解和步骤是具体内容。
- `status`：`reuse`、`modify`、`replace` 需要两个版本；`add` 要有现状图但无现状对应项；`remove` 仅绑定现状；`proposed` 和 `pending` 需要目标，可无现状。无现状时不要用 `add` 断言查过源码。现状项必须引用 `code` 类型来源。源码 `locator` 注明项目/版本，`at` 用仓库相对路径和行号；其它 `at` 用章节、行号、工单/用例定位等。指向工单外部链接时在工件里保持纯文本。
- `trace.label` 是用户熟悉的原编号或原章节名，`ref` 锚定到文档。`traces` 可以为空，未绑定的条目保持可见。关键路径未覆盖、来源缺失或设计冲突写 `gaps`；冲突的 `note` 写影响、推荐选项和决策点，`refs` 同时列出两边。

运行示例见 [导出设计的输入样例](../examples/preview.feature.json)。输入/生成文件不回写源文档；构建回执只证明结构，浏览器验收单记。构建默认拒绝已有输出；确认两份都是要刷新的生成工件后才追加 `--replace`。

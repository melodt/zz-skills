# 基础图结构（随包复用）

这是旧图格式的图字段参考，不是本 Skill 的命令行输入。先读[设计输入](design-bundle.md)；其中 `snapshot` 复用下面的图字段，`refs` 从结构化设计项注入。

一个 UTF-8 JSON 对象。`features` 是有序数组；`modules` 和 `contracts` 是可复用的 ID 表。图的 ID 使用稳定小写 ASCII 字母、数字和短横线。内容可用项目语言，运行器不解析源语言。

```text
{
  version: 1,
  title: string,
  features: [{id, title, coverage, overview,
              modules: {overviewNodeId: moduleId},
              contracts: {overviewEdgeId: contractId},
              entry: {kind: 'ui' | 'trigger', title, module: overviewNodeId,
                      steps: [{id, control, action, feedback, symbol: moduleNodeId,
                               edge?: overviewEdgeId, refs: [relativePathAndLine]}]}}],
  modules: {moduleId: {title, note?, refs, diagram,
                        symbols: {moduleNodeId: {signature, note, refs}},
                        calls: {moduleEdgeId: {note, refs}}}},
  contracts: {contractId: {title, direction, operation, protocol, encoding, errors,
                            send: [fieldRow], receive: [fieldRow], result: [fieldRow], refs}}
}
```

- `overview` 和 `diagram` 是 Archify `architecture` v1 对象：`meta.title`、`meta.quality_profile: "showcase"`，`components`、`connections`；至少一个节点，连接可为空。节点和边必须有 `id`，边必须有 `label`。按需用 `meta.locale: "zh-CN"`、`boundaries` 和 `cards`。不写 `meta.output`、`meta.repository`、`sources` 或远程品牌；本地证据走 `refs`。总览每节点对一个模块、每条边对一个契约。
- `symbol` 指入口模块子图节点；UI 或触发步骤的 `edge` 只填已证实关联的总览边。模块 `calls.note` 解释调用条件或作用；单节点没有调用时用空对象。共享模块只能复用事实和范围一致的同一详细视图，不能把其它功能分支带进来。
- `fieldRow` 是 `["data.items[].sku", "string", "必填", "映射到接收方 itemCode"]`。区分应用对象、线编码和配置。即使有 `encoding: "未验证"`，也要展示能查证的两侧对象。用 `["—", "不适用", "—", "无返回值"]` 表达真实空结构。
- `refs` 是 `['relative/path.ext:12', 'relative/path.ext:14-20']`。路径相对于约定的项目根；不写绝对路径或敏感内容。

每个图独立通过 Archify 校验后才生成独立 HTML。构建输出含输入和成品摘要；浏览器功能与视觉检查另记，不由构建回执推断。

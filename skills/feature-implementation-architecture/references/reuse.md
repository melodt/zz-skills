# 随包复用

从本仓库的 `feature-architecture` 拷贝其 Archify 原生画布、查看器和构建校验，保留 `vendor/archify/` 下的来源声明、第三方声明和许可证。新增 `design.mjs` / `design.js` 负责输入、模式、变更、追踪和 Markdown；原包不参与构建。升级时先比对本包的入口钩子，再回归原生画布、交互和离线检查；不要混用不同版本的 JS 或模板。

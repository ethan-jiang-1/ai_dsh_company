# AGENTS.md —— rejected/

被否的提案快照，活跃负知识护栏层。规则 = [../README.md](../README.md) §三/§五。

- **格式与入链**：裁决写在 `Status: rejected — <一行原因>`；`## 问题` 开头，`## 提案` 与 `## 备选方案` 必需（建议附 `## 否决理由与证据`、`## 重启条件`、`## 历史出处`）。每篇活跃 `rejected/` **必须挂回所属活 `docs/` 合同或顶层文档**（`notes-supersession` 强制；仅自身/其它 Note/`_backlog/` 均不算）。
- **准入与三类不入库边界**：只在失败提案仍是**可信且有诱惑力的错误**时落本目录。以下三类不入 `rejected/`：① **已落地的移除/禁用决定**（改变了代码/配置且有活 `Owns`/`Pin`）→ 留 `notes/implemented/`；② **已被活跃 `implemented/` Note 完整承载的同题备选** → 留主 owner 的 `## 备选方案`；③ **已被翻案、过时或结论错误的研究长文** → 整篇删除或留 [_backlog/_archive/research/](../../_backlog/_archive/research/README.md)。
- **复活核销闭环**：当新方案满足本件重启条件并落地时，**全量复活** = 吸收独有理由进新 `implemented/` Note 并整篇删本件、同 diff 摘掉活 `docs/` 合同链接（`md-links` 强守）；**局部复活** = 收窄本件适用范围并双方互链。过时、不再可信 → 整篇删除，历史归 git。

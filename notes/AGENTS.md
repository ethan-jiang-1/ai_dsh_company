# AGENTS.md —— Agent Notes 门牌

Agent Note 是唯一 ADR 正本：保留理由、备选、后果与验证指针。规则 = [README](README.md)；查前跑 `pnpm notes:for <path>`，`.rgignore` 已屏蔽 `archived/`。

**新写先过三问**：删后会做更差决定吗？指哪个交付面？挡哪个重开？全过写三边（README §五）。**bug 默认不产 Note**；引归档卡/研究写逻辑 ID（`BUG-NNN` / `settled_issue:` / `research:`），禁直连可剪枝 `_backlog/_archive/`。

**同 diff 做取代与 `rejected/` 复活核销**：搜活跃树 + `notes/rejected/` 树。完整取代 = 吸收理由后删旧文并修入链；部分取代 = 互链。`rejected/` 重启落地时，全量复活 = 并入新 Note 并删旧文同步摘链，局部复活 = 收窄并互链。`archived/` 冻结。处置 = [audit skill](../.agents/skills/notes-consistency-audit/SKILL.md)。

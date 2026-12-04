# AGENTS.md —— Agent Notes 门牌

Agent Note 是唯一 ADR 正本：保留理由、备选、后果与验证指针。规则 = [README](README.md)；查前跑 `pnpm notes:for <path>`，默认 `rg` 已由 `.rgignore` 屏蔽 `archived/`。

**新写 implemented Note 先过三问**：删掉它会让后人做更差决定吗？指向哪个交付面？挡住哪个重开？全过再写 `Owns`/`Pin`/`Supersedes`（README §五）。**bug 默认不产 Note**；提示词面写不变量、不抄文案。

**同 diff 做取代与 `rejected/` 复活核销**：搜活跃树 + `docs/decisions.md` + `notes/rejected/` 目录树。完整取代 = 吸收独有理由后删旧文并修入链；部分取代 = 互链。满足 `rejected/` 重启条件落地时，全量复活 = 吸收理由进新 `implemented/` Note 并删旧 `rejected/` 同步摘合同链，局部复活 = 收窄旧 `rejected/` 范围并互链。`archived/` 永久冻结。处置 = [audit skill](../.agents/skills/notes-consistency-audit/SKILL.md)。

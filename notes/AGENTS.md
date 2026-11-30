# AGENTS.md —— Agent Notes 门牌

Agent Note 是 agent 写的 RFC：保留理由、备选、后果与必需验证。规则唯一家 = [README](README.md)。

**新写 implemented Note 先过三问**：删掉它会不会让下一个 agent 做更差的决定？它指向哪个交付面？
它挡住哪个具体的重开？有一问答不上就不是 Note（证据进 commit / `snapshots/receipts/`）。三问都过，
头部写 `Owns` / `Pin` / `Supersedes`（判据 = README §五）。**bug 默认不产 Note**；提示词面写不变量、不抄文案。

**同 diff 做取代检查**：搜同面 owner；完整取代 = 吸收独有理由后删旧文并修入链，部分取代 = 互链。
`archived/` 是冻结快照：永不编辑，也不当现行权威。判类 = README §二；
处置 = [audit skill](../.agents/skills/notes-consistency-audit/SKILL.md)。

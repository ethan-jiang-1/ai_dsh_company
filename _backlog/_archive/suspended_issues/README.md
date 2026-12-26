# suspended_issues/ · 被用户叫停的问题（L0 豁免池）

只有用户明确叫停、且尚无结论的问题进入这里，永久豁免 GC 剪枝。搁置不是做完或删除；保留上下文与重启条件。agent 不因卡片不活跃而自行搁置。重启要有用户明确的新决定，再迁回 [`../../issues/`](../../issues/README.md) 并恢复索引。已形成结论的延后事项按 backlog 关闭条件处理，不进此处。本页自持本目录索引；归档总枢 = [`../README.md`](../README.md)。

| 问题卡 | 叫停日 | 一句话 |
|---|---|---|
| [2026-12-19-part1-e2e-bug-hunt-plan.md](2026-12-19-part1-e2e-bug-hunt-plan.md) | 2026-12-19 | W1–W2 挖出并修完 `BUG-760..772` 后，用户确认 Part 1 bug 已收口并指示启动 Part 2，暂停剩余找 bug 波次 |
| [2026-12-21-s4-cloud-remote-deployment-certification.md](2026-12-21-s4-cloud-remote-deployment-certification.md) | 2026-12-26 | 明确暂不做本地 Caddy 自签 TLS / 局域网 Tailscale 过渡暴露壳；本地维持 S4-local 7 容器，S4-cloud 上云与 4 项硬认证整体挂起，待真正上线时迁回重启（触发见 [triggers.md](../../triggers.md)） |

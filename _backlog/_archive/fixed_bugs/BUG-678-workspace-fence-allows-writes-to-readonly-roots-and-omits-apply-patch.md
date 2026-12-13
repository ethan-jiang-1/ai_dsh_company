---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-678：工作区读围栏对只读白名单根同时放行 `write`/`edit` 且完全漏掉 `apply_patch`

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审两轮）— 875cb917 发现 3 项文档/接线 blocker，44d0b368 清零复核通过
>
> **留痕**：Note [2026-12-01-workspace-read-fence.md](../../../notes/implemented/architecture/2026-12-01-workspace-read-fence.md)

## 症状

在真实 Cordis `Context` + `ToolRuntime` + `registerWorkspaceFence` 组合下，当公司角色（如 `ceo`） anchored 在合法公司盘 `ws-a` 时，虽然跨盘 `read` 被拒绝，但存在两处高危边界失效：
1. **对只读白名单根完全放行 `write` / `edit`**：`<DSH_HOME>/company/methods/`（只能经人工 `/cultivation adopt|enact` 生效的组织规矩域）、只读外置 `wikiRoot`、`<DSH_HOME>/attachments/` 以及 `packRoot`（含 `content/` 与 `presets/`）在 `workspace-fence` 中与只读操作共享同一 `usableRoots` 放行列表，角色调用 `write`/`edit` 修改方法技能目录或公司手册内容在宿主围栏层均被 `allow`；
2. **完全未纳入 `apply_patch`**：`FENCED_TOOLS` 只列了 `read`/`read_image`/`write`/`edit`/`glob`/`grep`/`working_directory`，漏掉 `@deepseek-ai/dsh-tool-fs` 的 `apply_patch`，导致带路径越界（如 `*** Update File: ../other-ws/secret.md`）的 `apply_patch` 调用直接穿透 `workspace-fence`。

## 运行面

host 工具执行前围栏（`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`packages/company-pack/src/host/fs/workspace-fence.ts`）。

## 复现

使用真实 Cordis `Context` + `ToolRuntime` + `NativeToolExecutor` + `registerWorkspaceFence`（`ceo` 会话 anchored 于 `t1-ws-a`）：

`pnpm exec tsx runtime/tmp/exp-2026-12-13/wave7-confirm.ts`

实测输出：

```text
=== Target 1: workspace-fence mutations & apply_patch ===
control read(otherWs/secret.md): {"isError":true,"text":"Error: Path is outside this session's company workspace: .../t1-other-ws/secret.md. ..."}
RED write(methodsRoot/ceo/forged-rule/SKILL.md): {"isError":false,"text":"ran:write"}
RED edit(wikiRoot/index.md): {"isError":false,"text":"ran:edit"}
RED write(packRoot/content/AGENTS.md): {"isError":false,"text":"ran:write"}
RED apply_patch(../t1-other-ws/secret.md): {"isError":false,"text":"ran:apply_patch"}
```

## 根因与证据

1. **`write`/`edit` 与只读工具共用只读白名单**：`packages/company-pack/src/host/fs/workspace-fence-rules.ts:22-30` 将 `write`、`edit` 与 `read`、`glob`、`grep` 一同放进 `FENCED_TOOLS`；`workspace-fence-rules.ts:105-111` 仅对 `working_directory` 检查 `isInside(anchor, target)`，对 `write` 与 `edit` 却统一走 `usableRoots.some(root => isInside(root, target))`，致使 `workspace-fence.ts:84-88` 与 `workspace-fence.ts:157` 声明的盘外只读白名单（`packRoot`、`methodsRoot`、`attachmentsRoot`、`wikiRoot`）在语义围栏上全部可写（注：`fs-sandbox` 仅提供 OS 写沙箱，当运行态开启宽松模式或提权/非沙箱部署时 `workspace-fence` 是关键业务防线，尤其 `<DSH_HOME>/company/methods` 属于治理写面而非会话可写区）。
2. **`FENCED_TOOLS` 漏掉 `apply_patch`**：`@deepseek-ai/dsh-tool-fs`（`vendor/dsh/packages/fs/tool-fs/src/apply-patch.ts:27`）注册的 `apply_patch` 工具通过单一 `input`（patch 文本 `*** Update File:` / `*** Add File:` / `*** Delete File:` / `*** Move to:`）传入多文件路径；`FENCED_TOOLS` 仅支持单字符串路径键，未解析 `apply_patch` 目标路径，因而对 `apply_patch` 恒为 `allow`。

## 失败类与同类排查

- **失败类**：#5 产品安全与治理边界退化（读写权限未分流 + 新增/遗漏同族变更工具绕过围栏）。
- **同类排查**：结合已登记的 `BUG-672`（`packRoot` 过宽放行 `src/`/`lib/`）同属 `workspace-fence` 白名单收口问题；已核 `packages/company-pack/src/host/fs/workspace-fence-rules.ts` 全表，除 `read`/`read_image`/`glob`/`grep` 外，全部写/变目录工具（`write`、`edit`、`working_directory`、`apply_patch`）均应严格限制在 `isInside(anchor, target)`（工作区锚点内），不得放行任何只读白名单根。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`packages/company-pack/src/host/fs/workspace-fence.ts`（与 `tests/host/fs/` 对应单测）。将 `write`、`edit` 从 `allowedRoots` 白名单放行收窄为仅 `isInside(anchor, target)`（与 `working_directory` 一致）；为 `apply_patch` 提取补丁头路径并在存在越界目标时触发同一 `isInside(anchor, target)` 拒绝。
- **不改面**：`vendor/dsh/` 零字节；不破坏非公司 `standard` 会话或工作区内正常 `write`/`edit`/`apply_patch`。
- **材料性判断**：属于治理与只读内容保护面漏洞（P1，模型可在 `workspace-fence` 层绕过写入公司方法层/外置 wiki/其他盘补丁），修复后需在 `tests/host/fs/` 补充先红后绿回归。

## 已修判定

- 公司角色会话下，对 `methodsRoot`、`wikiRoot`、`packRoot`、`attachmentsRoot` 调用 `write` 或 `edit` 均被 `workspace-fence` 拒绝（`deny`）。
- 公司角色会话下，`apply_patch` 中任意 `Add/Update/Delete/Move to` 路径指向 `anchorRoot` 之外或上述只读白名单根时，均被 `workspace-fence` 拒绝（`deny`）；工作区内合法 `write`/`edit`/`apply_patch` 仍正常放行。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：`pnpm test tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/session/session-evidence.spec.ts tests/contract/apply-patch-fence.spec.ts tests/host/contract/host-world-matrix.spec.ts`（撤销 `MUTATING_TOOLS` 读写分流与 `apply_patch` 提取时，对 `methods/`、`wiki/`、`content/`、`presets/`、`attachments/` 的 `write`/`edit` 及跨盘 `apply_patch` 放行触发断言红）
- 绿：`pnpm test tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/session/session-evidence.spec.ts tests/contract/apply-patch-fence.spec.ts tests/host/contract/host-world-matrix.spec.ts`（只读白名单根拒绝全部写与 `apply_patch`，`apply_patch` 与上游 `parsePatch` 差分及真 `ToolRuntime` 全部通过）
- 提交：commit 875cb917

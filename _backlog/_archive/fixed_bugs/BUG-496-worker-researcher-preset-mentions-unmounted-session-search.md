---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-496：`worker-researcher` preset 系统提示仍引用已卸掉的 `session_search` 能力

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 63ff7e62

## 症状

`BUG-430` 已通过 `cordis.patch.yml` 从公司运行时摘除了 `session_search` 工具，但 [worker-researcher/agent.cordis.yml](../../../packages/company-pack/presets/worker-researcher/agent.cordis.yml#L24-L27) 的提示词与参数/工具引导仍在第 24、27 行指示模型 `search past sessions` 与检索 `session id`，误导子代理反复寻找不存在的会话搜索工具。

## 运行面

`presets`（`packages/company-pack/presets/worker-researcher/agent.cordis.yml`）。

## 复现

```sh
sed -n '15,35p' packages/company-pack/presets/worker-researcher/agent.cordis.yml
```

1. 第 24 行包含 `search past sessions` 指示；第 27 行要求在报告/定位里引用不存在的 `session_search` 工作流/`session id`。
2. 核对 `packages/company-pack/cordis.patch.yml`：`session_search` 已被全局禁用，真实会话内不存在对应工具。

## 根因与证据

`BUG-430` 清理其余角色提示词与 `cordis.patch.yml` 时漏改了 `packages/company-pack/presets/worker-researcher/agent.cordis.yml` 第 24、27 行残留文稿。

## 失败类与同类排查

- 失败类：**preset 提示词与运行时挂载工具清单漂移**。
- 同类排查：同步普查 `presets/**/*.yml`、`presets/**/skills/**/*.md` 是否还存在其他已移除工具名引用。

## 修复方案与范围

- 移除 [worker-researcher/agent.cordis.yml](../../../packages/company-pack/presets/worker-researcher/agent.cordis.yml#L24-L27) 中指向已卸除 `session_search` 能力的残留措辞，并在 `preset` 门禁或单测中覆盖该引用禁令。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/presets/worker-researcher/agent.cordis.yml`
- 红：`worker-researcher` 提示词仍指示 `search past sessions` 与引用 `session id`（已卸除 `session_search`）；运行 `npx vitest run tests/presets/tool-surface-consistency.spec.ts` 中 `BUG-496` 相关断言红
- 绿：清除残留 `search past sessions`/`session id` 措辞并纳入一致性守卫；同一命令 `npx vitest run tests/presets/tool-surface-consistency.spec.ts` 全绿
- 提交：commit 63ff7e62

---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-537：`startWeb()` 默认使用 `web` profile 而非 `company`，导致 4 条 E2E/探针车道在干净 `company` home 上全部失败

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（startWeb 默认对齐 company profile 且 replay 显式 web）

## 症状

在干净的 `--profile company` 安装环境下运行 `delegation.entry.mjs`、`probe.entry.mjs`、`attention-e2e.entry.mjs` 或 `human-loop-e2e.entry.mjs` 时，4 条验证车道全部立即在 `session/create` 报错 `Unknown agent preset: ceo` / `cfo` 并退出码 `1`。

## 运行面

- `tooling` / `checks`：
  - `tools/lib/probe/probe-web.mjs:51-58`
  - `checks/lanes/delegation.entry.mjs:124`
  - `checks/lanes/probe.entry.mjs:177`
  - `checks/lanes/attention-e2e.entry.mjs:55`
  - `checks/lanes/human-loop-e2e.entry.mjs:57`

## 复现

```sh
source tools/dev/env.sh && TMP=$(mktemp -d /tmp/dsh-w2-verify.XXXXXX) && node tools/dev/company.mjs --home "$TMP" --install-only >/dev/null && DSH_HOME="$TMP" node checks/lanes/delegation.entry.mjs
```

实测输出：4 条车道分别报 `Unknown agent preset: ceo`（`delegation` / `probe` / `human-loop-e2e`）或 `Unknown agent preset: cfo`（`attention-e2e`），全部 exit code 1。

## 根因与证据

按 `docs/guides/bootstrap.md` 与 `tools/dev/company.mjs:179`，`dsh-company-pack` 仅装入 `--profile company`。而 `probe-web.mjs:53` 在未传 `profile` 时默认 `['web']` 启动裸 `web` profile；上述 4 条车道调用 `startWeb(...)` 时均未传 `profile: 'company'`（仅在残留旧 `profiles/web` link 的开发机上被掩盖）。

## 失败类与同类排查

- 失败类：**测试启动辅助函数缺省 profile 与产品安装 profile 错位，在脏开发盘被假绿掩盖**。
- 同类排查：其余车道（`client-load`、`preset`、`ui-scene`）已显式传 `profile: 'company'`。

## 修复方案与范围

- `startWeb()` 或上述 4 条车道显式使用 `--profile company`（并在缺失/无显式传参时默认对齐 `'company'`）。
- 零改 `vendor/dsh/`。

## 已修判定

- 在干净 `company`-only 临时 `DSH_HOME` 下，4 条车道均成功挂载 `dsh-company-pack` 创建公司角色会话，不再报 `Unknown agent preset`。

## 修复证据

- 改动面：`tools/lib/probe/probe-web.mjs`、`checks/lanes/delegation.entry.mjs`、`checks/lanes/probe.entry.mjs`、`checks/lanes/attention-e2e.entry.mjs`、`checks/lanes/human-loop-e2e.entry.mjs`、`checks/lanes/replay.e2e.mjs`
- 红：旧版 `startWeb()` 默认使用 `web` profile 导致 4 条公司车道在干净 `company` home 下全部报 `Unknown agent preset`；运行 `npx vitest run tests/session/probe-web.spec.ts tests/repo/structure/dev-entry-guards.spec.ts` 红
- 绿：将 `startWeb()` 默认对齐为 `'company'`、4 条公司车道显式声明 `'company'` 且 `replay.e2e.mjs` 显式保留 `'web'`；同一命令 `npx vitest run tests/session/probe-web.spec.ts tests/repo/structure/dev-entry-guards.spec.ts` 全绿
- 提交：commit 46bc57a1

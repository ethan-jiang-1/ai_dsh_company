---
status: 已修
severity: P1
opened: 2026-12-19
---

# BUG-759：启动口令不在首个可注入面：「启动一下这个插件」先弹三张技术授权卡

> 严重级别：P1（重要）｜发现：2026-12-19｜状态：已修｜授权：用户 2026-12-19「启动脚本有问题…你要调整对啊」｜审查：agent（独立盲审）— bug759-blind-review：BLOCKERS 0；非阻塞建议已回填（2026-12-19）
>
> **留痕**：Note [2026-12-19-startup-trigger-earliest-injectable.md](../../../notes/implemented/bug-fix/2026-12-19-startup-trigger-earliest-injectable.md)

## 症状

用户说「启动一下这个插件」后，agent 在加载 `web-window-ops` 之前做了 3 次 `plugin_manager` 摸底：`list_plugins` 两次、`list_bundles` 一次。每次被 DSH 转成 `approval/asked`（reason：escalate sandbox to danger-full-access）——用户看到三张英文技术授权卡，随后全部 allowed-once。这违反 P4 零授权弹窗铁律，也和 12-16「零审批启动（硬）」的意图相反。

## 运行面

tooling/流程入口：根 `AGENTS.md` 的启动口令、`.agents/skills/web-window-ops/SKILL.md` 的 description、`tests/tools/window-contract.spec.ts` 的文本守卫、`checks/gates/doc-budget.ts` 的 AGENTS 字节上限。

## 复现

修复前的缺口可用文本守卫命令复现（临时删掉 AGENTS.md 或 skill description 的「启动一下这个插件」触发词 → 断言红）：

```sh
pnpm test tests/tools/window-contract.spec.ts
```

原始会话证据：`/Users/bowhead/.dsh/sessions/--Users-bowhead-ai_dsh_company--/session-b13b3df2-52c8-4eb4-a43a-6fe641e9ea2c/session.v4.jsonl.zstd` 的 `approval/asked` seq 25（list_plugins）、29（list_bundles）、37（list_plugins offset=25）。

## 根因与证据

- 证据：session 事件 `approval/asked` ×3，`toolName` 全为 `plugin_manager`；对应 tool call 是 `list_plugins` / `list_bundles` / `list_plugins`。三条 `approval/decided` 都是 allowed-once。
- 证据：turn 1 step 1 选了 `skill(dsh-doc)`（其 description 含 “enable … a DSH plugin”），从未加载 `web-window-ops`。当时 catalog 里的 `web-window-ops` description 只有「Use when starting the web observation window…」，没有「启动一下这个插件」触发词——所以「启动一下这个插件」没有命中它。
- 12-16 的 2c970bb1 已把「零审批启动（硬）：第一个有效动作 = 那条 bash」写进 skill 正文，但根 `AGENTS.md` 没有触发词，skill description 也没有。口令只住在要靠对目录摘要才加载的正文里，**落点晚了一层**；agent 没读过 skill 就做了摸底。
- 对照 `notes:for AGENTS.md` / window-contract 的既有守卫：旧守卫只断言 skill 正文含 `plugin_manager` 禁令与 agents 含 `web-window-ops`，不要求触发词出现在 AGENTS.md 或 description——所以缺口可以带绿通过。

## 失败类与同类排查

- 失败类：13（产品 Agent 行为决策与副作用合规——不该弹的技术授权）＋ 12（文档 / 指针契约——线索没住进首个可注入面）。
- 同类排查：`web-window-ops` 正文已有的零审批条款与 demo-scenes 的「零审批」线都在，缺的是触发词的可发现面；其它 skill description 没有「启动一下这个插件」约定，不抢此触发词。`plugin_manager` 的审批行为在 `vendor/dsh/` 上游（8 个 action 都弹），不动也不建议改。

## 修复方案与范围

- `AGENTS.md` 顶部新「启动口令（零审批）」块：把触发词、第一动作 `source tools/dev/env.sh && pnpm window --detach`、重启 `--restart --detach`、禁先调 `plugin_manager` / `cordis_inspect` / `orient` / `dsh-doc`、禁 `sandbox_permissions`、交付行与首屏写进每会话必读面。
- `.agents/skills/web-window-ops/SKILL.md` 的 description 加同一触发词与「零审批」。
- `tests/tools/window-contract.spec.ts` 把断言扩到 description 与 AGENTS.md 的触发词，标题认领 BUG-759。
- `checks/gates/doc-budget.ts` 把 `AGENTS.md` 上限 7680→8192B（先压后提额；论证住 Note）。
- **不改**：`pnpm window` 逻辑、vendor/dsh、用户 profile 配置。
- **材料性**：P1，触 P4 常设指令与 docs / contract 面 → 用户 2026-12-19 明确口令授权「你要调整对啊」。留痕用 Note。

## 已修判定

同一命令 `pnpm test tests/tools/window-contract.spec.ts` 下：临时删 AGENTS.md 或 skill description 的「启动一下这个插件」→ 红；接回 → 绿。`AGENTS.md` 顶部与 skill description 都含触发词/零审批；`pnpm verify` 绿（含 doc-budget 新上限）。

## 修复证据

- 改动面：`AGENTS.md`、`.agents/skills/web-window-ops/SKILL.md`、`docs/guides/demo-scenes.md`、`tests/tools/window-contract.spec.ts`、`checks/gates/doc-budget.ts`、`tests/BUG-COVERAGE.generated.md`、`snapshots/replay/company-vp-eng-prd-gate/replay/session.v4.jsonl`
- 红：临时删掉 AGENTS.md / skill description 的触发词后 `pnpm test tests/tools/window-contract.spec.ts` → 1 failed / 10 passed（`expect(text).toContain('启动一下这个插件')` 断言红）
- 绿：接回触发词后 `pnpm test tests/tools/window-contract.spec.ts` → 1 file / 11 tests passed
- 提交：commit 08c04aaebe64

---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-425：取证手册教角色用 `bash`+`curl`，把「看一眼网页」变成 danger-full-access 审批卡

> 严重级别：P1（重要）｜发现：2026-12-01｜状态：已修（`5b26cbbc`）｜审查：agent（独立只读盲审）— 首轮 4 阻断（手册漏回 `browser-use` 工具通道 / 守卫 helper 与 import 缺失 / Note `Owns` 与卡面矛盾 / 断言声称面与实现不一致）全部修毕，修后 `verify`/`test`/`typecheck`/`lint`/`preset.entry` 复跑绿｜留痕：[Note](../../../notes/implemented/process/2026-12-01-network-never-via-bash.md)（该决定另立常设规则 = `docs/policy.md` P4 第 4 条）
>
> **留痕**：Note [`2026-12-01-network-never-via-bash`](../../../notes/implemented/process/2026-12-01-network-never-via-bash.md)——preset 收敛 `8668655b` + 规则条与内容面守卫 `5b26cbbc`。

## 症状

用户在做尽调动议时被一张张审批卡打断。卡面原文（用户 2026-12-01 转述）：

> 允许本次操作使用 danger-full-access 权限：能力探针：确认本机 shell 出网是否可用，以决定尽调任务是否需要外部事实通道。
> `curl -s -o /dev/null -w '%{http_code}\n' -m 12 https://www.cnipa.gov.cn/ ; curl … https://www.baidu.com/`

用户判定：「这种破烂事儿，不许问我要权利」「要权限就是破坏交互体验」「显性化，把 bug 爆出来」。
影响面：任何需要外部事实的动议（尽调、竞品、行情）——每个回合都可能再来一张；反复批准会把「点同意」训成肌肉记忆，真正的危险操作失去提示价值。

## 运行面

- **preset / skills**（我们的）：`presets/ceo/skills/*` 教「先打能力探针（一次 `web_search` + 一次 `bash curl`）」，并断言「shell 出网不受限」；6 个 preset 注释复述同一句。
- **environment**（本机）：`sandbox-exec` 不可用 → DSH fail-closed → **每条** `bash` 都要 `danger-full-access` 审批（不只网络命令）。
- **vendor**（上游，不改）：`packages/sandbox/sandbox/src/escalation.ts` 只在 `requestedMode === effectiveMode` 时放行，其余一律问审批。

## 复现

前置（本机实测，2026-12-01）：

```sh
/usr/bin/sandbox-exec -p '(version 1)(allow default)' /usr/bin/true   # → sandbox_apply: Operation not permitted，exit 71
```

步骤：在 `workspace-write` 档位的会话里，按 `chairing-staff-meeting` 第 2 步执行「能力探针」——一次 `web_search` + 一次 `bash curl <url>`。

观察：`curl` 落进 `approveEscalation` → 前端弹 `danger-full-access` 审批卡；本机因沙箱后端不可用，连 `echo hi` 也一样弹。
同一机制的另一条实证（本仓会话日志，读也升级）：`escalate sandbox to danger-full-access: plugin_manager {"action":"list_plugins"…}`。

## 根因与证据

1. **内容面（已确认）**：2026-10-10 的取证一轮跑在**无沙箱开发环境**里，`curl` 直取 200；这条「一次环境实测」被写成产品事实——「shell 出网不受限（curl+UA 直取 200 实证）」，进了 3 个 CEO skill 与 6 个 preset 注释。
2. **机制面（已确认，vendor 只读）**：`workspace-write` 下 `bash` 触网 / 越界写不属于沙箱内动作，只能升到 `danger-full-access`；升级非严格更宽即报错，因此审批是唯一出口。
3. **环境面（已确认）**：本机 `sandbox-exec` 返回 71，DSH fail-closed，把「没有围栏」翻译成「每条命令都问」——同一台机器上批准后执行的其实也是无围栏命令，卡片是仪式而非保护。
4. **消费者（已确认）**：审批文案由 `tool-bash` 的 escalation 生成，模型写的 description 被当作理由展示；角色越「照手册办事」，用户被弹得越多。

## 失败类与同类排查

- 失败类 = 「把一次环境实测当成产品事实」（同类：`fact-finding-playbook` 的 DoH/`--resolve`、`assembling-the-team` 的能力清单、6 个 preset 注释）。
- 扫了什么：`packages/company-pack/**` 里 `web_fetch|DNS 拦截|shell 出网|curl` 共 28 处；17 处属断言/指令 → 3 个 skill + 6 个 preset 注释已改；`content/AGENTS.md:34` 复核后保留（原文已含 "never bypass sandbox or permission denials"）。
- 同类另一面：`plugin_manager` 连 `list_*` 都升级（上游行为，已记 [Note](../../notes/implemented/process/2026-11-30-plugin-inventory-read-path.md)），不在本卡修。
- 不扫：vendor 全量机制（上游面），以及本机其他 DSH 实例。

## 修复方案与范围

- **内容面**（已落，`8668655b`）：通道 1 = `web_search` + `web_fetch`；删除「`bash curl` 首选」「shell 出网不受限」「能力探针（bash curl）」；`web_fetch` 被 DNS 拦 = 通道关闭 → 记缺口、依赖任务标 `pending-sources`、交人决定；DoH/`--resolve` 仅在人明确开通道后可用。
- **常设规则**（`docs/policy.md` P4 第 4 条「零审批纪律」，**未提交**）：会弹授权的动作默认不做，先找免审批通道；没有就停下来说「这条路要授权」；反复弹授权 = 严重设计失误。
- **环境面**（部署态，不在本仓代码内）：档位由运行者显式选择（会话 `/permission danger-full-access`，或在启动时给 `DSH_PERMISSION_MODE=danger-full-access`）；本卡不要求用户为了修 bug 去敲命令。
- **明确不改**：`vendor/` 一字节不动；上游 escalation 语义与 `plugin_manager` 审批不属本仓。
- **材料性**：触碰 preset 公开行为与常设指令 → 材料性；授权 = 用户 2026-12-01「你要约束住他」「报 bug 要爆出来」。

## 已修判定

1. `packages/company-pack/**` 内不再出现「shell 出网不受限」「能力探针（bash curl）」一类断言（grep 为 0）；
2. `pnpm test tests/presets` 与 `node checks/lanes/preset.entry.mjs` 绿（改动面门禁）；
3. 角色取证路径上不再产生 `bash` 网络调用——判据 = 会话日志里不再新增 `escalate sandbox to danger-full-access … curl` 事件（人工复核，因为本仓不自建模型行为评测）；
4. `pnpm verify` 绿。

## 修复证据

- 改动面：`tests/presets/network-channel.spec.ts` · `docs/policy.md`
- 红：还原 `8668655b^` 的 9 份 preset 正文后 `pnpm test tests/presets` 失败（`network-channel.spec.ts` 三条断言全红：命中 `shell egress is not restricted` / `does not block shell egress` / `不挡 shell 出网` 共 8 处，首通道标题 = `bash curl direct (preferred)`）。
- 绿：接回现行正文后 `pnpm test tests/presets` 通过（14 files / 142 passed；`pnpm typecheck` / `pnpm lint` 绿）。
- 提交：commit 5b26cbbc
- 旁证：`node checks/lanes/preset.entry.mjs` 实跑 `preset-smoke: ALL PASS（6 个角色 + 5 个非角色 preset）`；`pnpm verify` 全绿（判定 #4）。

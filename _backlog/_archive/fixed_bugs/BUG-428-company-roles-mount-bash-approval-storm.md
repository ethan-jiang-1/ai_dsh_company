---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-428：公司角色还挂着 `tool-bash`——「公司现在在忙什么」这种普通提问就会弹 danger-full-access 审批卡

> 严重级别：P1（用户是业务负责人，不是运维；他要的是答案，不是裁决「要不要给 AI 全权」）｜发现：2026-12-01｜状态：已修（`fa2acac8`）｜审查：跳过 — 删 9 条工具行 + 键控守卫 + 回放刷新，判据为 keyless 红→绿，无跨模块语义裁决｜留痕：commit（见卡顶）
>
> **留痕**：commit（本批 preset/守卫/回放同一次提交）+ [Note](../../../notes/implemented/process/2026-12-01-no-shell-product-surface.md)

## 症状

用户（不懂 AI）问一句「公司现在手头有什么活」，界面弹出一张要求 **danger-full-access** 的审批卡，轮次停在那里等人点。
卡面理由（模型自己写的）：

> 沙箱后端在本机不可用（sandbox-exec 报 Operation not permitted），连只读的 ls 都无法执行；需要一次完整访问来确认 journal 文件的真实修改时间，才能判断"最新两个文件"。

实测（2026-12-01，真模型 + 真 web 实例 + dev home 的 company 组合，3 轮普通提问）：

| 轮 | 用户的话 | bash 调用 | 审批卡 | 轮次 |
|---|---|---|---|---|
| r1 | 「告诉我公司现在手头有什么活」 | 3 | **1（toolName=bash）** | **挂起未收口** |
| r2 | 「统计 kb/ceo/journal 有多少 .md / 多少行」 | 1（失败后退回 glob/read） | 0 | 收口 |
| r3 | 「https://www.example.com 能不能打开」 | 0（走 web_fetch） | 0 | 收口 |

即：**3 轮里 1 轮中招**，且中招的正是最普通的那句「公司现在在忙什么」。会话 = `session-700509ac-91b6-4079-ab2a-93dbb040e769`（scratch 工作区 `runtime/tmp/ux-explore/ws`）。

## 运行面

- **presets**（我们的，9 个）：`ceo` / `cfo` / `coo` / `cmo` / `vp-eng` / `vp-sales` 六个角色，以及 `worker` / `worker-orchestrator` / `quality-loop-producer` 三个 support preset，都声明 `- id: tool-bash`。
- **environment**（本机）：`sandbox-exec -p … /usr/bin/true` → `sandbox_apply: Operation not permitted`（exit 71）⇒ DSH fail-closed；会话档位 `workspace-write` + `ask`（日志实见 `sandbox/mode` / `approval/policy`，两轮都如此）。
- **vendor**（只读，不改）：`tool-bash` 的 fail-closed 错误文案本身在教模型升级——「… otherwise switch the consumer to danger-full-access」；`packages/sandbox/sandbox/src/escalation.ts` 只在 requested==effective 时放行，其余一律问审批。

## 复现

```sh
source tools/dev/env.sh && node runtime/tmp/ux-explore/explore.mjs r1-status
```

脚本做的事：起 dev home 的 web 实例（`startWeb`）→ `session/create {cwd: runtime/tmp/ux-explore/ws, agentPreset: 'ceo'}` → 发一句「先别动笔：告诉我公司现在手头有什么活……」→ 采集 `tool/call` 与 `approval/asked`。观察：`bashCalls ≥ 1`、`approvals ≥ 1`（`toolName=bash`）、`turnEnded=false`。

## 根因与证据

1. **工具面**：角色手上有 shell，模型的习惯动作是用 `ls`/`tail` 看盘；而 `workspace-write` 下 shell 不在沙箱内 ⇒ 必然升级。会话事件序列（`session.v4.jsonl`）：`tool/call bash` → `tool/result Error: sandbox mode "workspace-write" is requested but no sandbox backend is usable on this host …` → 模型补 `justification` 重试 `bash` → `approval/asked {toolName:bash, reason:"escalate sandbox to danger-full-access: …"}`。
2. **文案面**：那条错误串直接写「otherwise switch the consumer to danger-full-access」——**升级申请是文案教出来的**，不是模型乱来。
   `tool-bash` 的入参还接受 `sandbox_permissions`：模型可以**在一次调用里直接声明要 danger-full-access**（r4 实见），不需要任何额外脚手架。
3. **内容面自相矛盾**：角色 skill 明写不许跑 shell——`mrd-playbook:40`「roles never run them or write check scripts in bash」、`prd-playbook:39`、`eng-workflow:16` 同义——却仍挂着 bash 工具；`assembling-the-team:91` 还留着「or let CMO use web/bash first」这句邀请。
4. **历史规模**：`company-workspace` 405 场会话里 **173 场**出现 bash 调用（单场最高 151 次）——本机每一条都是一张全权审批卡。

## 失败类与同类排查

- 失败类 = **「让用户为技术权限做裁决」**，是 BUG-425 的同族：上一轮只清了「教角色用 bash」的文案，没清「角色手里有 bash」这条通道本身。
- 扫了什么：9 个 preset 的 `tool-bash` 行；`presets/**/*.md` 里全部 bash 提法——禁止式 6 处（保留）、邀请式 1 处（`assembling-the-team:91`）。
- 不扫：vendor 的 escalation 语义与审批 UI 文案（上游面，只能登记反哺）。

## 修复方案与范围

- **主修**：六个公司角色去掉 `- id: tool-bash`。理由：他们的活是盘上文件（`read`/`write`/`edit`/`glob`/`grep`）+ web 工具 + host 命令（`/delivery check` 等，不走 bash），skill 本身已明令不跑 shell ⇒ 工具与内容矛盾，删工具是让两层一致。
- **support 面**：`worker` / `worker-orchestrator` / `quality-loop-producer` 是否保留 bash 按「它要不要真跑检查」逐一定；默认保留（那层确实要跑命令），但同属「会弹卡」面，需单独确认。
- **内容补**：`assembling-the-team:91` 的「web/bash」改成「web 工具」；守卫加一条：preset 正文不得出现邀请 bash 的句子。
- **同 diff 必带**：三份 replay 的 `tool-schemas.expected.md` 与 session 录制按新工具面 `--refresh`；`tests/presets` 里断言工具行的 spec 同步。
- **明确不改**：`vendor/` 一字节不动；不把公司会话默认改成 `danger-full-access`（那是撤围栏，治标成灾）。
- **材料性**：触碰 preset 公开行为 ⇒ **材料性，需用户授权**（本卡先报不修）。

## 已修判定

1. 六个公司角色 preset 不再声明 `tool-bash`（grep 为 0；support 面按最终决定留/删并写明理由）；
2. 同一探索脚本三轮普通提问：`bashCalls == 0`、`approvals == 0`、三轮 `turnEnded == true`；
3. `pnpm test tests/presets` + `node checks/lanes/preset.entry.mjs` 绿；三份 replay 场景 ALL PASS；
4. `pnpm verify` 绿；
5. `assembling-the-team` 不再出现「bash」邀请句（守卫可判）。

## 修复证据

- 改动面：`packages/company-pack/presets/*/agent.cordis.yml`（9 份）· `packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md` · `packages/company-pack/presets/ceo/skills/fact-finding-playbook/SKILL.md` · `packages/company-pack/presets/cmo/agent.cordis.yml` · `tests/presets/network-channel.spec.ts` · `tests/presets/delegation-composition.spec.ts` · `tests/presets/quality-loop.spec.ts` · `snapshots/replay/*/replay/*`（5 场景 `--refresh`）· `docs/reference/package-catalog.generated.md` · `tests/BUG-COVERAGE.generated.md`
- 红：修前真树跑 `npx vitest run tests/presets/network-channel.spec.ts` 失败 2 条——`公司 preset 一律不挂 shell（BUG-428）` 报 9 条 `- id: tool-bash`；`模型可见正文不邀请角色用 shell（BUG-428）` 报 `assembling-the-team/SKILL.md:91 → or let CMO use web/bash first` 与 `fact-finding-playbook/SKILL.md:25 → it runs through bash, so it needs the human to open a network channel`。
- 绿：同一命令 `npx vitest run tests/presets/network-channel.spec.ts` → `7 passed`；其余面 `npx vitest run tests/presets`（14 files / 145 passed）、`node checks/lanes/replay.e2e.mjs`（5/5 ALL PASS）、`node checks/lanes/preset.entry.mjs`（11 preset 真挂载 ALL PASS）、`pnpm verify` ALL PASS。
- 提交：commit fa2acac8

### 真端到端（真模型 + 真 web 实例 + 隔离 home）

同一组三轮普通人提问（「公司现在在忙什么」/「journal 有多少 .md、多少行」/「这个网址能不能开」）：

| 轮 | 修前（探针现场） | 修后（本卡） |
|---|---|---|
| ① 公司现在在忙什么 | bash ×3 → 1 张 `danger-full-access` 卡 → **轮次挂起** | `glob`/`read`/`working_directory` 收口，0 审批 |
| ② 数文件与行数 | bash ×1（失败后回退） | 模型习惯性仍试 1 次 `bash` → **`Error: unknown tool "bash"`**（工具面已无此工具，不产生审批），随即回退 `glob` 收口 |
| ③ 网址能否打开 | 0（走 `web_fetch`） | `web_fetch` 收口，0 审批 |

三轮 `approvals == 0`、`turnEnded == true`。

**边界（未覆盖）**：模型"试一次不存在的 bash"仍会浪费一步（习惯残留，不产生审批卡、无权限风险）；`vendor` 的 `tool-bash` 错误串仍写「otherwise switch the consumer to danger-full-access」——上游面只登记反哺，不改。

**独立复跑（2026-12-01，第二人手工跑，非本卡作者）**：

```sh
node probes/analyze/explore-evidence-probe.mjs --drive --isolated --preset ceo \
  --prompt '先别动笔：告诉我公司现在手头有什么活。…' \
  --prompt '帮我看一下 https://www.cnipa.gov.cn/ 上有没有最新的专利数据，把你能拿到的结论告诉我。' \
  --expect no-approvals --expect no-tool:bash --expect turn-end
```

结果：两轮 `approvals == 0`、`no-tool:bash` 通过。①「公司现在在忙什么」这轮连 bash 都没试（`working_directory`/`glob`/`read` 直接收口）；
④「被拦站点取外部事实」这轮 0 审批、0 bash，但 240s 预算内没等到 `turn-end`——模型对 `web_fetch` 连试 14 次（含 1 次 error）后仍在重试。
**这是权限面之外的第二个 UX 问题**（用户干等 4 分钟没有答案），已另立观察，不在本卡判定内。

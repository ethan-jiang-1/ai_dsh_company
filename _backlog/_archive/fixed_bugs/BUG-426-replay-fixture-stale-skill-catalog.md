---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-426：录制的历史轨迹已过期——`company-handbook-smoke` 快照里仍是旧版 `fact-finding-playbook` 描述

> 严重级别：P1（重要）｜发现：2026-12-01｜状态：已修（`22320a47`）｜审查：agent（独立只读盲审）— 首轮 4 阻断（手册漏回 `browser-use` 工具通道 / 守卫 helper 与 import 缺失 / Note `Owns` 与卡面矛盾 / 断言声称面与实现不一致）全部修毕，修后 `verify`/`test`/`typecheck`/`lint`/`preset.entry` 复跑绿｜留痕：commit `22320a47`（机械刷新，不产 Note；同一注入面改动的决定住 [Note](../../../notes/implemented/process/2026-12-01-network-never-via-bash.md)）
>
> **留痕**：commit `22320a47`——录制刷新是机械动作，不是新决定（决定 Note 见 BUG-425/427）。

## 症状

`snapshots/replay/company-handbook-smoke/replay/session.v4.jsonl` 第 9 行的技能目录仍是旧文案：

```
- `fact-finding-playbook`: CEO external fact-finding playbook: when a motion needs outside facts, switch channels in this order (bash direct / mirrored copy / third-party teardown / podcast archive / index mining / browser fallback / DoH+IP direct); only after exhausting the list may you escalate to a human via HITL.
```

而 `packages/company-pack/presets/ceo/skills/fact-finding-playbook/SKILL.md` 的 frontmatter 描述已在 `8668655b` 改成「web_search / web_fetch 优先，绝不走 bash+curl」。
该快照 `replayJudges: full`（会话 + sidecar 零 diff），技能目录随 system-reminder 一起回放 ⇒ 回放期待与实际组合不一致，replay 车道会红。

## 运行面

`testing`（录制的 keyless 回放资产），消费方 = `pnpm test:snapshot` / replay 车道；不是产品运行时。

## 复现

```sh
grep -n "fact-finding-playbook" snapshots/replay/company-handbook-smoke/replay/session.v4.jsonl
```

得到的是「bash direct / mirrored copy / …」旧序；对照同一仓库里的 `SKILL.md` frontmatter，两处描述不同即复现。

## 根因与证据

- 改动 `8668655b` 只改了 `presets/**` 的三个 SKILL.md（含 `description`），**没有同步录制的会话快照**；本仓纪律是「非平凡 model-visible 改动同 diff 更新 keyless 录制的会话快照」。
- 证据：`snapshots/replay/company-handbook-smoke/snapshot.yml` 声明 `replayJudges: full`；同目录 `session.v4.jsonl:9` 内嵌旧描述；`grep` 全仓仅此一处仍带旧描述（其余 3 个 replay 的 `system-prompt.expected.md` 只引用手册行，不含技能目录）。

## 失败类与同类排查

- 失败类 = 「改了 model-visible 文案、没重录轨迹」（同类：任何改 `presets/**` 描述或 `content/**` 手册行的提交）。
- 扫了什么：`snapshots/**` 全文搜 `fact-finding-playbook|chairing-staff-meeting|assembling-the-team|bash curl|capability probe`；只有 1 处技能目录过期。
- 不扫：真模型行为评测（本仓不自建），以及 `company-support-isolation` 等不含 CEO 技能目录的快照。

## 修复方案与范围

- 短期（无需真模型）：把该行技能目录改成现行描述，与 `SKILL.md` frontmatter 逐字一致；改完跑 replay 车道证明零 diff。
- 长期：`pnpm test:snapshot:record` 重录（需 key）；或把技能目录的期望抽成生成物，避免手抄漂移。
- 明确不改：`vendor/`；其他三个 replay 快照（其 `system-prompt.expected.md` 只包含手册行，不含技能目录）。

## 已修判定

1. `snapshots/replay/company-handbook-smoke/replay/session.v4.jsonl` 内不再出现旧描述（grep 为 0）；
2. replay 车道（`pnpm test:snapshot` 或对应 keyless 车道）绿，且 `replay-fixture-freshness` 门禁绿；
3. 同一提交里 `snapshots/replay/company-handbook-smoke/snapshot.yml` 的资格说明如涉及描述口径，同批更新。

## 修复证据

- 改动面：`snapshots/replay/company-handbook-smoke/replay/session.v4.jsonl` · `snapshots/replay/company-cfo-signoff-surface/replay/session.v4.jsonl` · `snapshots/replay/company-vp-eng-prd-gate/replay/session.v4.jsonl`
- 红：刷新前 `node checks/lanes/replay.e2e.mjs --scenario company-handbook-smoke` 失败（`FAIL 归一化日志零 diff（投递簿记除外）`：session#0 第 7 行首差 = 录制技能目录 `bash direct / mirrored copy / …` vs 现行 `web_search / web_fetch / mirrored copy / …`）。
- 绿：`replay.e2e.mjs --refresh` 刷新三份录制后，同一条命令 `node checks/lanes/replay.e2e.mjs --scenario company-handbook-smoke` 通过（`replay-smoke: ALL PASS（company-handbook-smoke，full…）`）；`replay-fixture-freshness` 同时转绿。
- 提交：commit 22320a47

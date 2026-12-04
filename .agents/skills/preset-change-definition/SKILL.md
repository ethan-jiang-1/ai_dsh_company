---
name: preset-change-definition
description: Use when changing persona or skill copy under packages/company-pack/presets/, or any preset or bundle composition line, to run the definition of done for that change — keyless preset specs, the real-mount preset smoke, same-diff behavior scenarios when judgment criteria moved, and the end-of-run harvest questions — before claiming the change is done.
---

# Preset 改动的完成定义

适用：改 `packages/company-pack/presets/**`（persona/skills 文案）或 preset/bundle 组合行。
改动面 → 最小证据的映射 = [tests/README](../../../tests/README.md)；分层判据唯一家 = [docs/testing.md](../../../docs/testing.md)。

## 步骤

1. **keyless 回归**：`pnpm test tests/presets`。
2. **真挂载冒烟**：`source tools/dev/env.sh && node checks/lanes/preset.entry.mjs`——触发条件、前置与成本见[脚本头注](../../../checks/lanes/preset.entry.mjs)；挂载失败为什么只有它能在上线前抓住 = 同处头注。
3. **行为判据面改动**（改变"模型被要求做什么/判据怎么落"）→ 同 diff 必带回放场景，涉及真模型行为评估或规则代谢时同时加载 [agent-eval-definition](../agent-eval-definition/SKILL.md)；与纯措辞润色的分流判据 = [tests/README「改动面 → 最窄检查」persona/skill 行](../../../tests/README.md)（行级映射单家；§2 只留政策）。
4. **收尾收割三问**：清单唯一家 = [dev-loop §5](../../../docs/guides/dev-loop.md#5-记录与收尾)；三问全「无」也是合法答案，如实记。

## 判据

- **绝对铁律：`vendor/dsh/` 零字节改动**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)：严禁改动上游 preset/插件源码，仅人类显性指令可经 `sync-dsh.mjs` 与上游同步）。
- 挂载成功 ≠ 行为对 ≠ 已获批——四不等式各需独立观察，前一条绿不豁免后一条 = [dev-loop §2](../../../docs/guides/dev-loop.md#2-执行链从授权到有证据交接)。
- 只报告实跑过的命令；证据纪律（假绿黑名单 / prove-it-red）唯一家 = [docs/testing.md §3](../../../docs/testing.md#3-证据纪律dsh-教义的本仓投影)。

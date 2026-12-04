---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-520：`quality-loop` 与 `quality-loop-producer` 技能仍命令运行 `node ... verdict-hash.mjs` 与 shell 动态测试，但全公司 preset 已摘除 `tool-bash`（`BUG-428`）

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 63ff7e62

## 症状

`BUG-428`（2026-12-01）已从所有公司角色与 `quality-loop-producer` / `quality-loop-verifier` preset 彻底摘除 `@deepseek-ai/dsh-tool-bash`（目前全仓 `presets/` 无一挂载 shell 工具），但以下三个质量闭环技能文件仍把 shell 执行当成唯一合法路径：
1. [quality-loop/SKILL.md:85-93](../../../packages/company-pack/presets/_shared/skills/quality-loop/SKILL.md#L85-L93)（**Hashing goes through the tool, never by hand**）：强令调用 `node <company-content>/../presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs --fix ...` 与 `--check` 计算并回填 `verdict-r<N>.md` 的 `body-sha256` 头部（且同时严禁手算）。
2. [content/methods/quality-loop-producer/vv-plan/SKILL.md:49](../../../packages/company-pack/content/methods/quality-loop-producer/vv-plan/SKILL.md#L49)：`Run dynamic evidence yourself and deliver raw output with the plan; the verifier has no bash`。
3. [content/methods/quality-loop-producer/system-architecture/SKILL.md:53](../../../packages/company-pack/content/methods/quality-loop-producer/system-architecture/SKILL.md#L53)：`Run dynamic evidence (tests/simulation/samples) yourself and deliver raw output with the artifact`。

结果：`vp-eng` 与 `quality-loop-producer` 被要求在无 bash 工具的会话里执行本地脚本和动态命令测试，要么在循环中报错空转，要么被迫伪造 `body-sha256`/命令输出导致审计 `body-modified` 判红。

## 运行面

`presets` / `content`（`presets/_shared/skills/quality-loop/SKILL.md`、`content/methods/quality-loop-producer/*/SKILL.md`）。

## 复现

```sh
sed -n '85,94p' packages/company-pack/presets/_shared/skills/quality-loop/SKILL.md
grep -rn "tool-bash" packages/company-pack/presets/
```

核对 `presets/vp-eng/agent.cordis.yml:139-143` 与 `presets/quality-loop-producer/agent.cordis.yml:49-59`：全预设仅挂载 `read`/`write`/`edit`/`glob`/`grep`/`read_image`/`tool-web`/`browser-use`，没有任何 bash/shell 工具，与上述三个技能的强制命令指令直接冲突。

## 根因与证据

`BUG-428` 摘除所有 preset 的 `tool-bash` 后，遗漏更新 `quality-loop` 与 `quality-loop-producer` 技能文稿及 verdict hash 回填机制（需改由原生 tool / host hook 自动写 hash，或给出不依赖 bash 的可落地产物约束）。

## 失败类与同类排查

- 失败类：**技能指令要求使用已被 `BUG-428` 下线的 `tool-bash`**。
- 同类排查：连同 `BUG-496`（`worker-researcher` 引用已摘除的 `session_search`），建议建立 gate 自动扫除 `presets/` 与 `content/` 中失效工具指令。

## 修复方案与范围

- 将 `verdict-hash` 校验/生成收口到无 shell 的宿主工具或闭环自动化中，并改写 `quality-loop` 与 `quality-loop-producer` 两份方法技能中的动态证据与 bash 命令要求，使指令完全匹配实际挂载的工具集。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/verdict-hash-tool.ts`、`packages/company-pack/src/lib/docs/verdict-hash.ts`、`packages/company-pack/src/host/delegation/tool-diet.ts`、`packages/company-pack/presets/_shared/skills/quality-loop/SKILL.md`、`packages/company-pack/content/methods/quality-loop-producer/vv-plan/SKILL.md`、`packages/company-pack/content/methods/quality-loop-producer/system-architecture/SKILL.md`
- 红：全 preset 卸除 `tool-bash` 后技能仍强令执行 `verdict-hash.mjs` 与 shell 动态测试；运行 `npx vitest run tests/tools/quality-loop.spec.ts tests/host/delegation/compliance-guards.spec.ts` 中 `BUG-520` 相关断言红
- 绿：注册无 shell 宿主工具 `quality_loop_verdict_hash` 仅开放给 `vp-eng`/`ceo`，并重写三份技能剔除 bash 指令；同一命令 `npx vitest run tests/tools/quality-loop.spec.ts tests/host/delegation/compliance-guards.spec.ts` 全绿
- 提交：commit 63ff7e62

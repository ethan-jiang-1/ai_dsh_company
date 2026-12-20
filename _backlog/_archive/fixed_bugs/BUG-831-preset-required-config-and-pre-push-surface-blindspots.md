---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-831：`preset-required-config` 漏检 11 插件与 5 support preset，且 `pre-push` 跳过 `tools/`/`checks/` 的 `typecheck` 与属主单测

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审，0 blocker）
>
> **留痕**：Note [2026-12-20-preset-worker-isolation-and-gate-blindspots.md](../../../notes/implemented/bug-fix/2026-12-20-preset-worker-isolation-and-gate-blindspots.md)

## 症状
两条防回归防线存在系统性盲区：
1. **`checks/gates/preset-required-config.ts` 漏检大面积配置错误**：正则不认 `export interface Config extends ...`，丢掉 11 个上游插件（含关键的 `@deepseek-ai/dsh-tool-subagent`）；只扫 6 个高管角色，完全跳过 5 个 support preset 与 `cordis.patch.yml`；把多行 persona 文本误 parse 成 config key（如 `ceo` 解析出 `Tone`/`Veto`）；且跳过完全没写 `config:` 的必填行；
2. **`pre-push` 对 `tools/` 与 `checks/` 失明**：修改 `tools/deploy/hub-entry.ts`、`tools/deploy/compose.yaml` 或 `checks/gates/presets.ts` 时，`planPrePush` **从未调度 `typecheck`**（尽管 `tsconfig.scripts.json` 包含两者），也只跑 `entry-import-graph.spec.ts`，完全跳过 `deploy-assets.spec.ts`、`hub-backup.spec.ts` 与 `team.spec.ts`。

## 运行面
`tooling`（`checks/gates/preset-required-config.ts`、`tools/lib/core/asset-lanes.ts`、`tsconfig.scripts.json`）。

## 复现
HEAD `79963262` 动态实跑（`planPrePush`；`preset-required-config` 为源码核对实证）：
```sh
node --import tsx/esm -e "
import { planPrePush } from './tools/lib/core/asset-lanes.ts'
console.log({
  hubEntry: planPrePush(['tools/deploy/hub-entry.ts']),
  compose: planPrePush(['tools/deploy/compose.yaml']),
  gateFile: planPrePush(['checks/gates/presets.ts']),
})
"
```
实跑输出：
```text
{
  hubEntry: {
    docsOnly: false,
    steps: [ 'lint', 'dup', 'smoke:fast', 'test:checks', 'test:spec' ],
    relatedFiles: [],
    targetedSpecs: [ 'tests/repo/structure/entry-import-graph.spec.ts' ]
  },
  compose: {
    docsOnly: false,
    steps: [ 'lint', 'dup', 'smoke:fast', 'test:checks', 'test:spec' ],
    relatedFiles: [],
    targetedSpecs: [ 'tests/repo/structure/entry-import-graph.spec.ts' ]
  },
  gateFile: {
    docsOnly: false,
    steps: [ 'lint', 'dup', 'smoke:fast', 'test:checks', 'test:spec' ],
    relatedFiles: [],
    targetedSpecs: [ 'tests/repo/structure/entry-import-graph.spec.ts' ]
  }
}
```

## 根因与证据
- `checks/gates/preset-required-config.ts:27, 42, 65-75`：`:27` 正则未支持 `extends`；`:42` 仅遍历 `roles`；`:68-72` 简易行正则误吞多行 YAML 标量文本；`:75` 遇 `!sawConfig` 直接 `continue`。
- `tools/lib/core/asset-lanes.ts:634-657`（配合 `tsconfig.scripts.json:19-25` 与 `checks/gates/surface-coverage.ts:44-53`）：`checks/` 与 `tools/` 分支未把 `typecheck` 加入 `stepSet`，且 `relatedFiles.add(path)` 仅限 `checks/lib/` 与 `tools/lib/`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#12`（门禁与负例完整性）与 `#10`（preset/部署面验证覆盖）。
- 同类排查：`preset-required-config` 未入 `tests/checks/gates-negative.test.ts`；`surface-coverage` 只检查规则声明与 `planPrePush` 一致，不检查是否真的覆盖了 `typecheck` 与属主 spec。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：① `preset-required-config` 改用真 YAML 解析器（不再手搓行正则），展开 `Config extends ...` 继承必填字段，覆盖全部高管 + support preset + `cordis.patch.yml` 及缺失 `config:` 的必填插件，并入负例测试；② `asset-lanes.ts` 对 `tools/**/*.ts` / `checks/**/*.ts` 调度 `typecheck`，并为 `tools/deploy/*`、`tools/dev/*` 映射对应属主 spec。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（内部质量门禁与 pre-push 分派精度问题，不改变运行时契约）；按用户本轮指令只报不修。

## 已修判定
- 删掉 `tool-subagent` 的 `provider:` 或 support preset 的必填项时 `preset-required-config` 真红；
- `planPrePush(['tools/deploy/hub-entry.ts'])` / `['checks/gates/presets.ts']` 包含 `typecheck`，且 `tools/deploy/*` 命中 `tests/tools/deploy-assets.spec.ts`；补齐单测。

## 修复证据

- 改动面：`checks/gates/preset-required-config.ts`
- 改动面：`tools/lib/core/asset-lanes.ts`
- 红：修复前 preset-required-config 手写正则漏检 extends/support preset/缺 config:，planPrePush 跳过 tools/ 与 checks/ 的 typecheck 与属主 spec（对应 `pnpm test tests/repo/budget/asset-lanes.spec.ts` 失败）。
- 绿：修复后 切真 YAML + splitTopLevelCommas + Schemastery 默认值过滤并补齐 pre-push 分派后通过（同一 `pnpm test tests/repo/budget/asset-lanes.spec.ts` 通过）。
- 提交：commit 967ded4083b4e0c50d925b839183fcd22846402d

---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-911：classifyDockerImpact 的 full globs 漏掉容器入口的直接依赖（team.ts / repository-layout.ts）——改它们不触发 docker 验证

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 055aefea9dfc6d1069694faea126f5b939ad7769

## 症状
`DOCKER_FULL_SURFACE_GLOBS` 只列 `tools/deploy/*` 与少数 root 文件，但容器入口 `tools/deploy/hub-entry.ts:12` / `node-entry.ts:23-24` 直接 import `tools/lib/dev/team.ts` 与 `tools/lib/core/repository-layout.ts`（`verify-docker.ts:15` 也 import repository-layout）。`classifyDockerImpact(['tools/lib/dev/team.ts'])` → tier none；改这两个文件不会触发 docker 验证/pre-push 提醒。

> 复核定级（2026-12-21）：容器入口直接依赖改动不触发 docker 验证（CI path filter 盲区）→ 门禁假绿（第二轮口径 gate 盲区 = P1）。

## 运行面
`tooling`（`tools/lib/dev/docker-verify.ts:30-55`；`checks/pre-push-surfaces.ts:172`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { classifyDockerImpact } from './tools/lib/dev/docker-verify.ts'
for (const p of ['tools/deploy/team.ts', 'tools/lib/dev/team.ts', 'tools/lib/core/repository-layout.ts']) {
  console.log(p, classifyDockerImpact([p]).tier)
}
EOF
```
实跑输出：
```text
tools/deploy/team.ts none
tools/lib/dev/team.ts none
tools/lib/core/repository-layout.ts none
```

## 根因与证据
- `tools/lib/dev/docker-verify.ts:30-55`：`DOCKER_FULL_SURFACE_GLOBS` 未含 `tools/lib/dev/team.ts`、`tools/lib/core/repository-layout.ts`。
- 直接依赖：`tools/deploy/hub-entry.ts:12`（team.ts）、`tools/deploy/node-entry.ts:23-24`（team.ts + repository-layout.ts）、`tools/deploy/verify-docker.ts:15`（repository-layout.ts）。
- 调用点：`checks/pre-push-surfaces.ts:172` 的 dockerImpact 提醒，以及 docker-smoke workflow 的 path filter。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12`（文档 / 生成物）与 `#2`（门禁）。

- 同类排查：同类的直接依赖还有 `verify-sandbox.ts`、`prepare-env.ts`（本轮未逐一证实是否被容器入口 import，留作复核）。属第二轮 plan §6 末 P2 候选，本轮实跑确认前两项。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：把容器入口的直接依赖纳入 full globs（或从入口 import 图自动派生）；补「改 team.ts → tier full」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现两行返回 `full`；无关文件仍 none。

## 修复证据

- 改动面：`tools/lib/dev/docker-verify.ts`、`tests/tools/docker-verify.spec.ts`
- 红：修复前 `pnpm test tests/tools/docker-verify.spec.ts` 的 BUG-911 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/tools/docker-verify.spec.ts` 通过（绿）。
- 提交：commit 055aefea9dfc6d1069694faea126f5b939ad7769

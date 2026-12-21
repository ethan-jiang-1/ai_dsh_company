---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-867：仓级门禁与工具盲区——`vendor-pin`、负例留证、`replay`、分层、`fix-evidence`、`pre-push` 与探针

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
除已单立 P0 卡的 `tracked-secrets`（`BUG-848`）、`preset-required-config`（`BUG-849`）与评测校验器（`BUG-850`）外，全仓其余守卫与探针仍存在 8 处系统性盲区：
1. **`vendor-pin.ts`**：不校验父仓 gitlink SHA（`HEAD:vendor/dsh` 与索引），且 `.gitmodules` 仅做无锚子串 `includes` 校验（易被 `https://evil.example/deepseek-ai/deepseek-harness.git` 或注释绕过）；
2. **`guard-red-record.ts`**：只扫 `.spec.ts`、只认 `describe|it` 且每行非贪婪只取首个 `BUG-`——实测 HEAD 扫描 `886` 条 vs `bug-coverage` `951` 条（**65 条绕过，其中 16 条当前即缺 `// 负例留证`**）；
3. **`replay.e2e.ts` / `replay-logic.ts`**：`WALL_MS` 超时静默 `break`（`--refresh` 下可覆写金样），`judgeReplaySessions([], expected, 'full')` 返 `[]`（空/缺会话放行）；
4. **`fix-evidence.ts`**：`pnpm exec` 与 `pnpm <script>` 跳过目标路径存在性与面范围校验；
5. **`src-layering.ts`**：漏裸 Node 内建名（如 `'fs'`）、漏 `./x/../../../../lib/outside.ts`（`new URL` 截断）、漏 `.js`/无后缀客户端循环引用；
6. **`company-static-audit.ts` & `company-root-carriers.ts`**：R5 漏模板字面量 `` fetch(`/api/sessions/${id}`) `` 与动态 `import('node:fs')`；`company-root-carriers` 漏局部变量路径与 `createWriteStream`/`openSync`/`copyFileSync` 等写 API；
7. **`asset-lanes.ts` / `pre-push-surfaces.ts`（`BUG-831` 遗漏）**：`probes/**/*.ts` 漏 `typecheck`、`tests/checks/**/*.test.ts` 漏 `typecheck` 与 `lint`，且跳过 `.spec.tsx`；
8. **`diagnose-probe.ts:455-457`**：字符串 `+` 优先级高于 `&&` / `?:`，带名子代理输出丢掉 `- who (id) [meta]` 前缀，无名子代理输出空串。

## 运行面
`tooling` / `checks` / `probes`（见下文根因文件清单）。

## 复现
动态实跑 `judgeReplaySessions`、`importProblem`、`findClientImportCycles` 与 `planPrePush`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { judgeReplaySessions } from './checks/lib/replay-logic.ts'
import { importProblem, findClientImportCycles } from './checks/lib/src-layering.ts'
import { planPrePush } from './tools/lib/core/asset-lanes.ts'
console.log({
  replayEmpty: judgeReplaySessions([], [[{ type: 'turn/end' }]], 'full'),
  bareFs: importProblem({ fromLayer: 'client', relativePath: 'client/a.ts', specifier: 'fs' }),
  traversal: importProblem({ fromLayer: 'host', relativePath: 'host/a.ts', specifier: './x/../../../../lib/outside.ts' }),
  jsCycle: findClientImportCycles(['a/x.ts', 'a/y.ts'], [{ from: 'a/x.ts', to: 'a/y.js' }, { from: 'a/y.ts', to: 'a/x.js' }]),
  probeSteps: planPrePush(['probes/analyze/diagnose-probe.ts']).steps,
  checkTestSteps: planPrePush(['tests/checks/fix-evidence.test.ts']).steps,
})
EOF
```
实跑结果：`replayEmpty: []`、`bareFs: null`、`traversal: null`、`jsCycle: []`、`probeSteps: ['lint', 'test:spec']`（缺 `typecheck`）、`checkTestSteps: ['test:checks']`（缺 `typecheck` 与 `lint`）。另 HEAD 实测 `guard-red-record` 漏检 65 条（16 条无 `// 负例留证`）。

## 根因与证据
- `checks/gates/vendor-pin.ts:127-147`（对照 `.githooks/pre-commit:55-64`）。
- `checks/gates/guard-red-record.ts`（L30,53）（对照 `tools/lib/repo/bug-coverage.ts`（L139,152））。
- `checks/lanes/replay.e2e.ts`（L368-392,487-494） 与 `checks/lib/replay-logic.ts:112-144`。
- `checks/gates/fix-evidence.ts:106-113`。
- `checks/lib/src-layering.ts`（L54-56,124-131,174-184） 与 `checks/gates/src-layering.ts:68-74`。
- `checks/lib/company-static-audit.ts:1310-1356` 与 `checks/gates/company-root-carriers.ts`（L85-88,155-161）。
- `tools/lib/core/asset-lanes.ts`（L598-607,680-686） 与 `checks/pre-push-surfaces.ts:261`。
- `probes/analyze/diagnose-probe.ts:455-457`（并存 `checks/gates/preset-row-deps.ts`（L79,112-125,159） 与 `checks/gates/presets.ts`（L44,54） 同类松散匹配）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12`（门禁 / 静态检查契约）与 `#5`（replay 组装转录校验）。
- 同类排查：均为 `BUG-831` 及前序提交未覆盖到的同类“门禁自检漏网”盲区。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：逐项补齐上述 8 处门禁与工具的严格判定（gitlink SHA 与 `.gitmodules` 精确解析、复用 `bug-coverage` 扫描口径并补齐现存 16 条红灯留证、`replay` 超时失败且校对会话数量、`fix-evidence` 解析 `pnpm exec` 目标路径、`src-layering` 接 `module.isBuiltin()` / `posix.normalize` / 后缀归一、R5 扫模板字面量与动态导入、`asset-lanes` 补 `typecheck`/`lint`/`.spec.tsx`、修复 `diagnose-probe.ts` 运算符优先级括号）。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（削弱 `vendor` 最高宪章、负例留证、分层、证据校验与 `pre-push` 拦截效力）。

## 已修判定
- 上述复现脚本中全部 6 项输出转为严格拒绝或包含完整检查步（`replayEmpty` 报错、`bareFs` 与 `traversal` 非 `null`、`jsCycle` 报环、`probeSteps` 含 `typecheck`、`checkTestSteps` 含 `typecheck` 与 `lint`）；
- `guard-red-record` 与 `bug-coverage` 扫描总数对齐且 0 缺留证；`vendor-pin` 在篡改索引 gitlink SHA 或 `.gitmodules` URL 时必转红。

## 修复证据

- 改动面：`checks/gates/vendor-pin.ts`、`checks/gates/guard-red-record.ts`、`checks/lib/replay-logic.ts`、`checks/lanes/replay.e2e.ts`、`checks/gates/fix-evidence.ts`、`checks/lib/src-layering.ts`、`checks/lib/company-static-audit.ts`、`checks/gates/company-root-carriers.ts`、`tools/lib/core/asset-lanes.ts`、`checks/pre-push-surfaces.ts`、`probes/analyze/diagnose-probe.ts`
- 红：删除本轮修复/回归断言时，`pnpm test:checks tests/checks/gates-negative.test.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test:checks tests/checks/gates-negative.test.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153

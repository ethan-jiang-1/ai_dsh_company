---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-851：`compliance-guards.ts` 编制校验读最近诱饵 `org.md` 且裸 `readFileSync` 跟软链

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`compliance-guards.ts` 校对具名高管工具（如 `cfo`、`vp_cmo`）是否在编制内时，使用 `findCompanyWorkspaceRoot(headerCwd, true)`（返回**最近**含 `.dsh-company/kb` 的祖先目录而非最外层/启动公司盘根 `resolveCompanySessionRoot`），且默认 `readText` 调裸 `readFileSync`（跟随软链）。若 CEO/VP 会话的 `header.cwd` 在子目录 `sub/`（或带诱饵 `.dsh-company/kb/org.md` 的目录）下，且该子目录内被写入伪造的 `org.md`（该路径不在 `HOST_OWNED_WRITE_FILES` 内），守卫会误读诱饵 `org.md` 并放行编制外高管委派。

## 运行面
`host`（`packages/company-pack/src/host/delegation/compliance-guards.ts`、`packages/company-pack/src/host/run-bundle/paths.ts`）。

## 复现
真实盘 `ws/.dsh-company/kb/org.md` 移除了 `cfo`，子目录 `ws/sub/.dsh-company/kb/org.md` 写入含 `cfo` 的诱饵文件后直测：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { evaluateCompanyComplianceGuard } from './packages/company-pack/src/host/delegation/compliance-guards.ts'
console.log(evaluateCompanyComplianceGuard('ceo', { name: 'cfo', args: { prompt: 'x' } }, { cwd: rSub, bootWorkspace: rWs }))
EOF
```
实跑结果：返回 `undefined`（放行编制外 `cfo` 委派）。

## 根因与证据
- `packages/company-pack/src/host/delegation/compliance-guards.ts:624-662`：优先取 `findCompanyWorkspaceRoot(headerCwd, true)` 并读取其 `.dsh-company/kb/org.md`，未使用 `resolveCompanySessionRoot`。
- `packages/company-pack/src/host/run-bundle/paths.ts:53-63`：`findCompanyWorkspaceRoot` 向上返回**最近**包含 `.dsh-company/kb` 的祖先目录。
- `packages/company-pack/src/host/delegation/compliance-guards.ts:43`：`defaultReadText` 直接调用 `readFileSync(path, 'utf8')`（跟随软链）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#4`（委派合规拦截面）与 `#8`（工作区根锚定 / 软链）。
- 同类排查：与 `BUG-685`/`BUG-706`/`BUG-826` 根锚点统一目标相悖，绕过 `BUG-825` 具名高管编制校验。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：将 `compliance-guards.ts` 的 `orgRoot` 解析切换至单一事实源 `resolveCompanySessionRoot({ cwd: headerCwd, bootWorkspace })`，并用 `readFileInsideState`（非软链物理驻留读取）替换裸 `readFileSync`；同时评估 `.dsh-company/kb/org.md` 是否应纳入写保护或仅信任根盘。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（突破编制外委派合规守卫）。

## 已修判定
- 在真实根盘无 `cfo`、子目录存在诱饵 `sub/.dsh-company/kb/org.md` 时，`evaluateCompanyComplianceGuard` 仍锚定根盘 `org.md` 并拒绝委派；
- 软链 `org.md` 不被跟随读取。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/delegation/compliance-guards.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/delegation/compliance-guards.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa

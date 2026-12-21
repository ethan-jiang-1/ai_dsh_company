---
status: 已修
severity: P2
opened: 2026-12-21
---
# BUG-912：StartupOptionsWatch.sync 在 workspace 变得不可同步时直接 return null，不 forget 已布的 watcher（dispose 前泄漏）

> 严重级别：P2（次要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 072224e6c4b48ea33db0b83ed06687cb52044fd1

## 症状
`StartupOptionsWatch.sync(workspace)` 的两个早退（`this.disposed || !hasSyncableCompanyRoot(workspace)` 与 `targetWorkspaceWriteBlockReason(workspace) !== null`）都直接 `return null`，不调用 `this.forget(workspace)`。workspace 先可同步（已布 2 个 watcher）→ 之后 `.dsh-company` 被删 / bundle 变 corrupt / 更高版本 → 再 sync 不再重布也不关旧 watcher（`armed` 里仍留着句柄）。只有 `dispose()` 或同 workspace 的 `forget` 才关。

## 运行面
`host`（`packages/company-pack/src/host/startup/startup-watch.ts:116-118`、`:96-118`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { StartupOptionsWatch } from './packages/company-pack/src/host/startup/startup-watch.ts'
import { writeStartupSettings } from './packages/company-pack/src/host/startup/startup-store.ts'
import { EMPTY_STARTUP_SETTINGS } from './packages/company-pack/src/lib/startup/startup-settings.ts'
const root = mkdtempSync(join(tmpdir(), 'lead-watch-'))
mkdirSync(join(root, '.dsh-company'), { recursive: true }); mkdirSync(join(root, 'wiki'), { recursive: true })
writeFileSync(join(root, 'wiki', 'index.md'), '# i\n')
writeStartupSettings(root, { ...EMPTY_STARTUP_SETTINGS, wiki: 'wiki', updatedAt: '2026-12-21T00:00:00.000Z' })
let opens = 0, closes = 0
const watch = new StartupOptionsWatch({ port: { watch() { opens += 1; return { close() { closes += 1 } } } } })
watch.sync(root); console.log('after sync: opens=', opens, 'closes=', closes)
rmSync(join(root, '.dsh-company'), { recursive: true, force: true })
console.log('unsyncable sync ->', watch.sync(root), 'opens=', opens, 'closes=', closes)
watch.dispose(); console.log('after dispose: closes=', closes)
rmSync(root, { recursive: true, force: true })
EOF
```
实跑输出：
```text
after sync: opens= 2 closes= 0
unsyncable sync -> null opens= 2 closes= 0
after dispose: closes= 2
```

## 根因与证据
- `packages/company-pack/src/host/startup/startup-watch.ts:116-118`：`if (this.disposed || !hasSyncableCompanyRoot(workspace)) return null` 与 `if (targetWorkspaceWriteBlockReason(workspace) !== null) return null` 都没有 `this.forget(workspace)`。
- `forget()`（`:143-149`）才会 `closeArmed` 并 `armed.delete`；`dispose()`（`:152-157`）是唯一兜底。
- 只在同一次 `rearm`（`:160-162`）里有 `this.forget(workspace)`，早退到不了。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#2`（服务 / 生命周期 / 泄漏）与 `#11`（性能敏感）。

- 同类排查：属第二轮 plan §6 末 P2 候选，本轮实跑确认。其它 `armed` 生命周期入口：`rearm`、`forget`、`dispose`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：早退前 `this.forget(workspace)`（写闸态下的 watcher 不该继续盯）；补「可同步 → 不可同步 → close 被调用」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否（资源生命周期修复型）**。

## 已修判定
- 上述复现 unsyncable sync 后 closes 由 0 变 2；再次可同步时能重新布哨。

## 修复证据

- 改动面：`packages/company-pack/src/host/startup/startup-watch.ts`、`tests/host/startup/startup-watch.spec.ts`
- 红：修复前 `pnpm test tests/host/startup/startup-watch.spec.ts` 的 BUG-912 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/startup/startup-watch.spec.ts` 通过（绿）。
- 提交：commit 072224e6c4b48ea33db0b83ed06687cb52044fd1

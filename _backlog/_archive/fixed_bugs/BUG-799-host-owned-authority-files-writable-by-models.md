---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-799：5 个 host 权威状态文件未纳入 `HOST_OWNED_WRITE_FILES`，模型可直接覆写

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch A 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-host-security-boundary-and-root-anchor-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-host-security-boundary-and-root-anchor-hardening.md)

## 症状
模型通过 `write`/`edit`/`apply_patch` 可直接改写以下 5 个应由 host 独占的权威 JSON 文件：
1. `.dsh-company/collaboration-notice-outbox.json`（伪造待重发 Hub 通知 / 注入 4xx 毒丸）
2. `.dsh-company/collaboration-inbox.json`（篡改 `lastNoticeSeq` / `seenNoticeIds` / 四桶待办与签核）
3. `.dsh-company/collaboration-pulse.json`（篡改公司脉搏快照）
4. `.dsh-company/kb/deliverables-presented.json`（绕过 `prd-gate` 直接把未校验交付物标为 `presented`）
5. `.dsh-company/startup-options.json`（篡改启动选项）

## 运行面
`host`（`packages/company-pack/src/host/fs/workspace-fence-rules.ts` 的 `HOST_OWNED_WRITE_FILES` 与路径清单 `run-bundle-paths.ts`）。

## 复现
HEAD `79963262` 动态实跑：
```sh
node --import tsx/esm -e "
import { fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
const files = [
  '.dsh-company/collaboration-notice-outbox.json',
  '.dsh-company/collaboration-inbox.json',
  '.dsh-company/collaboration-pulse.json',
  '.dsh-company/kb/deliverables-presented.json',
  '.dsh-company/startup-options.json',
]
console.log(files.map(p => ({ path: p, verdict: fenceVerdict({ anchorRoot: '/ws', cwd: '/ws', allowedRoots: [], denyWhenUnanchored: false, tool: 'write', args: { file_path: p, content: '{}' } }).verdict })))
"
```
实跑输出：
```text
[
  { path: '.dsh-company/collaboration-notice-outbox.json', verdict: 'allow' },
  { path: '.dsh-company/collaboration-inbox.json', verdict: 'allow' },
  { path: '.dsh-company/collaboration-pulse.json', verdict: 'allow' },
  { path: '.dsh-company/kb/deliverables-presented.json', verdict: 'allow' },
  { path: '.dsh-company/startup-options.json', verdict: 'allow' }
]
```

## 根因与证据
- `packages/company-pack/src/host/fs/workspace-fence-rules.ts:61-79`：`HOST_OWNED_WRITE_FILES` 与下方正则仅列举了 `bundle.json`、`startup.json`、`collaboration.json`、`kb/deliverables-index.json`，漏掉了后来新增的 5 个 host 权威文件。
- 文件定义分布：`run-bundle-paths.ts:10-35`、`hub-notice-outbox.ts:21`、`hub-duty.ts:116-143`（与 `collaboration-inbox-store.ts`、`presented-ledger.ts` 等消费点对应）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（持久化契约）与 `#13`（Agent 行为合规 / 写保护）。
- 同类排查：建议以 `RUN_BUNDLE_PATHS` 为唯一事实源做属性/集合对账，排查未来新增的 host 独占 JSON（例如 `.dsh-company/cultivation/.pending-revoke.json` 与导出目录亦需一并审查）；现有 `tests/host/fs/workspace-fence.spec.ts` 只枚举旧 4 文件。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：将上述 5 个文件（以及后续核查到的其他 host 独占元数据文件）并入 `HOST_OWNED_WRITE_FILES` 与对应正则，同时结合 [BUG-802](BUG-802-mkdir-directory-squatting-bypasses-mrd-and-host-locks.md) 封闭 `<protected>/x` 目录占位；优先从 `RUN_BUNDLE_PATHS` 常量派生保护集合，避免第二事实源。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（写保护权威边界缺口）。

## 已修判定
- 上述 5 个文件（含绝对路径、相对路径及子路径占位变体）在 `write`/`edit`/`apply_patch` 下均返回 `deny`；
- 宿主自身经 `writeCompanyAtomic` 的写入路径不受影响；补齐针对 `RUN_BUNDLE_PATHS` 全量 host 权威文件的守卫断言。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`
- 红：修复前同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 对应 BUG 回归断言为红（旧 HOST_OWNED_WRITE_FILES 漏掉 5 个权威 JSON 与 .pending-revoke.json）。
- 绿：修复后同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 通过（从 RUN_BUNDLE_PATHS 派生全量权威文件并补齐 outbox 与 .pending-revoke.json 后全部返回 deny）。
- 提交：commit c0f42685d7e4adb604a5c34029ae7702610c0a52

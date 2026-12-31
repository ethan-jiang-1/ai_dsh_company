---
status: 已结
opened: 2026-12-31
---

# 推敲：公司与红线页极窄 CAS 就地直改与零会话直读（P1 · Host 写面切片）

> 立卡：2026-12-31 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent (Standards+Spec)
>
> **结论/去向**：note — [2026-12-31-company-guardrails-collaboration-ux.md](../../../notes/implemented/feature/2026-12-31-company-guardrails-collaboration-ux.md)（与 P0 共属同一架构决定；`carrier-registry.ts` 已登记全部新写入口）

**问题与期望结果：** 在 [P0 切片](2026-12-31-company-guardrails-ux-p0.md) 解决信息分层与交互去噪后，仍有两处触及 Host 层的体验缺口：① 零会话时进入「公司与红线」页会吃闭门羹（`12-30` D4 留下的空态拦截），老板未开会无法先配置公司资料；② 修改公司名/业务简介或常规单行数字红线仍需跳转到高管对话，缺少 3 秒页内直改闭环。期望：补齐 Host 按 `workspacePath` 只读能力，并提供极窄、带 CAS 并发守卫的原位直改（绝不造通用 Markdown AST 编辑器）。

**当前情况：** 已按红蓝对抗边界（[对抗实录](../research/charter-and-guardrails-ia/2026-12-31-red-blue-debate.md)）落地 Host `/company-charter` RPC（`ctx.inject(['connection', 'webServer'], ...)`，owner + 公司盘白名单）与 Client 行内直改闭环：
1. **零会话直读**：Host 提供 `read` 端点，共享 `CHARTER_READ_LIMIT` / `POLICY_LINES_READ_LIMIT`，零会话进入「公司与红线」立即可阅可改。
2. **`company.md` 标量原位直改**：`patchCompanyIdentityScalars` 仅替换顶层标量（`company` / `productType` / `timeZone`，保存自动清 `sample: true`），逐字节保留正文与注释，失败 fail-closed。
3. **`policy-lines.md` 单行 CAS 直改**：`patchPolicyLineCas` 强校验原行加粗标签与 `input.label` 一致、执行 verbatim `expectedRawLine` CAS 比对与单行+全文双回环校验；多行嵌套细则安全退化。
4. **写面合规**：全部经 `writeCompanyAtomic(..., { lang: 'en' })` 单一写入口落盘并登记 `checks/lib/carrier-registry.ts`，Client 捕获传输异常并按错误码双语本地化。

**未决问题：** 无。

**下一步：** 随本轮收口同变更归档。

## 范围与排除项

- **范围**：Host `/company-charter` RPC（`read` / `patch-identity` / `patch-policy`）、`lib/company/charter-edit.ts` 极窄 CAS 补丁、`carrier-registry.ts` 登记、Client `register-s3-ux.ts` 桥接与行内编辑表单（`zh` + `en`）。
- **排除项**：严禁造通用 Markdown AST 双向编辑器；严禁引入分布式写锁（已否决于 `notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md`）；严禁改 `vendor/dsh/`。

## What 契约

- **Current -> Desired**：零会话访问「公司与红线」吃闭门羹、常规改数只能跳对话 → 零会话可直读并页内原位编辑公司标量与单行红线（带 CAS 并发守卫与多行复杂条款退化）。
- **失败路径 User Stories**：① 非 owner 或未登记/非公司目录访问 RPC → `company/forbidden` / `company/workspace-not-allowed` 拒绝；② 并发编辑导致 `expectedRawLine` 不匹配 → `company/stale-cas` 拒绝覆写并提示刷新；③ 复杂多行条款或跨标签伪造 → `company/complex-clause` / `company/invalid-input` 拒绝；④ 传输异常/断连 → 表单自动解锁并展示双语错误提示；⑤ symlink 越界或写闸开启 → `writeCompanyAtomic` fail-closed 保护外部字节不变且 EN 无中文泄漏。
- **Schema / 硬不变量**：全部写盘必经 `writeCompanyAtomic` 并入 `carrier-registry.ts`；Host RPC 必等 `['connection', 'webServer']` 且 `dispose` 清理；`vendor/dsh/` 零改动。
- **预约定公开 Seam**：`tests/lib/company/charter-edit.spec.ts` + `tests/host/run-bundle/charter-rpc.spec.ts` + `tests/client/ux/company-hq-full-screen-ux.spec.ts`（抓解析/伪造/超长回环/Cordis 启动序/symlink/写闸/零会话 UI/传输异常解锁；耗时 <15s）。
- **Out of Scope**：通用 Markdown AST 编辑器、多行复杂条款页内编辑、分布式写锁、`vendor/dsh/` 改动。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm test tests/lib/company/charter-edit.spec.ts` | 标量替换保留正文注释与清 sample；单行 CAS 冲突/跨标签伪造/多行条款/超 24 条回环均准确判定 | 放宽标签校验或去掉 `detectComplexPolicyLabels` 即红 |
| `pnpm test tests/host/run-bundle/charter-rpc.spec.ts` | 真实 Cordis 组合等待 `['connection', 'webServer']` 并正确 dispose；拦截非 owner、非公司盘、symlink、写闸与损坏 `bundle.json` 且错误零 CJK | 漏 `webServer` 依赖或绕过 `writeCompanyAtomic` 即红 |
| `pnpm test tests/client/ux/company-hq-full-screen-ux.spec.ts` | 零会话经 RPC 渲染公司与红线；行内改名与 CAS 改红线调对参数；传输异常解锁表单并报双语错 | 去掉 `try/finally` 或恢复零会话拦截即红 |
| `pnpm verify` | `company-root-carriers`（`knownGap 0`）、`src-layering`、`gate-wiring` 等全绿 | 漏登记 `carrier-registry.ts` 或跨域引用即红 |

## 关闭条件

- 全部验收标准真红→真绿、独立双轴盲审 `BLOCKER=0`、implemented Note 落盘后同变更归档至 `_archive/settled_issues/`。

## 落地证据

- 改了哪些系统面（路径）：`packages/company-pack/src/lib/company/charter-edit.ts`、`packages/company-pack/src/host/run-bundle/charter-rpc.ts`、`packages/company-pack/src/index.ts`、`packages/company-pack/src/client/ux/{register-s3-ux.ts,company-hq.tsx,hq-governance-sections.tsx,hq-loaders.ts,hq-state.ts}`、`checks/lib/carrier-registry.ts`、`packages/company-pack/src/host/README.md`、`docs/contracts/client-ui.md`。
- 实跑命令与结果：`pnpm test tests/lib/company/charter-edit.spec.ts tests/host/run-bundle/charter-rpc.spec.ts tests/client/ux/company-hq-full-screen-ux.spec.ts` 全绿、`pnpm verify` 全绿、Standards+Spec 双轴盲审均为 `BLOCKER=0`。

---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-548：`company-motion://` / `company-role://` 资源失败态冻结旧语言报错文案，活体切换 `zh ↔ en` 不更新

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 373a1240
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
当 `company-motion://` 或 `company-role://` 资源进入失败态（例如 `notFound` 或 `unreadable`）时，若用户在设置中不刷新页面直接热切换界面语言（`中文 ↔ English`），页签标题已切换为英文（`Motion dossier`），但正文仍冻结显示旧语言的报错文案（`"未找到对应的动议卷宗。"` 或 `"当前会话无法读取成品索引与动议台账，请检查工作区状态。"`）。

影响面：`client`（`MotionDossierTab`、`RoleProfileTab`、活体双语切换）。

## 运行面
`client`（`packages/company-pack/src/client/ux/company-resources.tsx`）。

## 复现
使用真实 DSH `createClientTest`（`WEB_PROFILE_BUNDLES + dsh-company-pack`）与 `ResourceRegistry` / `MotionDossierTab`：

```sh
pnpm vitest run tests/client/ux/company-resources.spec.ts
```

复现步骤（在真实 `createClientTest` 上已红证验证）：
1. `locale.setLocale('zh')`，订阅 `resources.source('dsh-resource://company-motion/session/s-missing/non-existent-slug')` → `snap.status === 'failed'`，`snap.failure.message === '未找到对应的动议卷宗。'`。
2. 渲染 `MotionDossierTab`（`locale.bind('company')`）→ 页面呈现 `'未找到对应的动议卷宗。'`。
3. 调用 `locale.setLocale('en')` 并以更新后的 `t = locale.bind('company')` 重渲染 `MotionDossierTab` → `host.textContent` 仍冻结为 `'未找到对应的动议卷宗。'`（而非 `'The motion dossier could not be found.'`）。

## 根因与证据
1. `packages/company-pack/src/client/ux/company-resources.tsx:611` 在资源 `open()` 闭包内绑定 `const t = ctx.locale.bind(COMPANY_NS)`，并在第 **623、633、699、733** 行将翻译后的静态字符串写入 `makeResourceFailure(t('resource.motion.notFound' | 'resource.motion.unreadable' | 'resource.role.notFound'))`。
2. 上游 DSH `ResourceRegistry.consume`（`vendor/dsh/packages/client/resources/src/client/resources.ts:200-209`）按 pinned stream 缓存 `frame.error`，不会在 `locale/change` 时重新调用 `open()`。
3. `MotionDossierTab`（`company-resources.tsx:229`）直接渲染 `{snap.failure?.message ?? t('resource.motion.notFound')}`，导致冻结的旧语言 `snap.failure.message` 遮蔽响应式 `t(...)`。同文件 `partialWarnings`（`49-63` 行）已采用 `ResourceWarningToken` 解决此问题，但 `snap.failure` 遗漏。

## 失败类与同类排查
- 失败类：#9 Client UI / 活体双语响应性（`tests/failure-classes.md`）。
- 同类排查：`company-resources.tsx:733`（`company-role` 资源同样把 `t('resource.role.notFound')` 写死进 `makeResourceFailure`）。

## 修复方案与范围
- 让 `makeResourceFailure` 携带或直接以可识别的 `CompanyKey`（如 `code` / `resource.motion.notFound` / `resource.motion.unreadable` / `resource.role.notFound`）作为错误标识，在 `MotionDossierTab` / `RoleProfileTab` 渲染层通过实时 `t(...)` 翻译。
- 在 `tests/client/ux/company-resources.spec.ts` 新增 `locale.setLocale('en')` 热切换失败态回归断言。
- 不改 `vendor/dsh/`。

## 已修判定
`MotionDossierTab` 在 `notFound` / `unreadable` 失败态下从中文热切至英文（或反之）后，无需重载页面，错误提示正文立即同步更新为目标语言。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-resources.tsx`
- 红：`pnpm test tests/client/ux/company-resources.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ux/company-resources.spec.ts`（修复后同命令实跑通过）
- 提交：commit 373a1240

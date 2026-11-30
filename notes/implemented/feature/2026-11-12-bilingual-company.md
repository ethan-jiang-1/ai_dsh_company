# Agent Note: 插件中英文双语（默认中文启动）

Status: implemented

> Owns: `packages/company-pack/src/client/locales.ts`
> Pin: `tests/client/i18n/locales.spec.ts`
> Supersedes: 无

> （2026-11-12 批准并完成表达层双语落地；2026-11-30 从 `notes/proposed/` 毕业）
> 批准：用户 2026-11-12「按流程推动落地」
> 上游：[问题卡](../../../_backlog/_archive/settled_issues/2026-11-12-bilingual-company.md) · [研究题](../../../_backlog/_archive/research/bilingual-company/README.md)

> 关联：内部产品层英文 canonical 方向由 [内部全英文 canonical Note](../architecture/2026-11-12-internal-english-canonical.md) 承接；首波表达层角色 pilot 记录见 [实施 Note](2026-11-12-i18n-expression-role-pilot.md)。

## 决定

1. **单一语言开关与默认中文**：以 DSH `locale.preference` 为唯一语言源，经 [cordis.patch.yml](../../../packages/company-pack/cordis.patch.yml) 的 `locale.config.preference: zh` 设为默认中文；用户显式切换偏好优先，支持 Settings → General 实时切换。
2. **表达层双语（zh/en）**：客户端经 DSH `ctx.locale.register` 注册 typed `company` 命名空间字典（[locales.ts](../../../packages/company-pack/src/client/locales.ts)）与按组件树隔离的培养语言 Context（[cultivation-copy.ts](../../../packages/company-pack/src/client/cultivation/cultivation-copy.ts)），角色显示名走表达层 `roles.*` 映射（[roles.ts](../../../packages/company-pack/src/client/roles.ts)）。
3. **Host 工作语言与双语回执**：Host 通过 [company-language.ts](../../../packages/company-pack/src/host/language/company-language.ts) 读取 `settings.describe()` 的 `locale.preference`（默认 `zh`，监听实时变更），经 [language-policy.ts](../../../packages/company-pack/src/host/prompt/language-policy.ts) 注入动态工作语言指令，命令回执/错误、签字提示与诊断摘要输出中英双语。
4. **机械护栏**：以 [company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) R2（`no-literal-cjk-or-punct`）和 [.agents/skills/company-ui-change-definition/SKILL.md](../../../.agents/skills/company-ui-change-definition/SKILL.md) 锁定「`src/client/**` 字典外零硬编码中文、全量 UI 变更同 diff 带 zh+en」；内部代码注释、日志与开发者文档（I2/I3）经用户 2026-11-12 裁定排除，不做全量迁移。

## 备选方案

- **在插件内自建独立语言设置键**：与 DSH Settings 语言开关分叉，制造双份偏好；复用 `locale.preference` 保持单一事实源。
- **把 `content/` 与 `presets/` 复制成中英双份（旧 Phase B 构想）**：双份内容长期必然漂移；改由 [内部全英文 canonical Note](../architecture/2026-11-12-internal-english-canonical.md) 收敛为内部英文单份 + 表达层双语。
- **另建独立门禁文件 `client-copy.mjs`**：在已有 AST 审计框架外重复造轮子；现行规则统一并入 [company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) R2（随 `pnpm lint` 强制执行）。

## 后果与现行载体

- 客户端全部可见文案、页签、总部视图、培养面板与签字卡支持 `zh`/`en` 实时切换，无模块级全局语言状态；英文模式下由 `assertEnglishUiClean` 守卫零 CJK 泄漏。
- 现行载体：[locales.ts](../../../packages/company-pack/src/client/locales.ts)、[roles.ts](../../../packages/company-pack/src/client/roles.ts)、[cultivation-copy.ts](../../../packages/company-pack/src/client/cultivation/cultivation-copy.ts)、[company-language.ts](../../../packages/company-pack/src/host/language/company-language.ts)、[language-policy.ts](../../../packages/company-pack/src/host/prompt/language-policy.ts)、[company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs)。

## 验证

- 客户端双语与实时切语：`tests/client/i18n/locales.spec.ts`、`tests/client/i18n/default-locale-runtime.spec.ts`、`tests/client/tabs/company-tab-registration.spec.ts`、`tests/client/company-slot-interactions.spec.ts`、`tests/client/ux/company-hq.spec.ts`（`en` 全量渲染零中文泄漏）。
- Host 语言与命令回执：`tests/host/commands/command-language.spec.ts`、`tests/host/commands/signoff-language.spec.ts`、`tests/host/run-bundle/write-gate.spec.ts`。
- 静态门禁负控：`tests/tools/company-static-audit.spec.ts`（R2 拦截 `src/client` 字典外硬编码中文与 `.join('；')`），随 `pnpm lint` 与 `pnpm test` 常态运行。

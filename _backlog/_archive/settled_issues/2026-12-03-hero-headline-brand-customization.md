---
status: 已结
opened: 2026-12-03
---

# 推敲：零改 `vendor/dsh/` 定制空白新会话 Hero 标题（绕过「探索未至之境 预览版」）

> 立卡：2026-12-03 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（`e0e083b5-986f-4ca7-a80f-eb3a974a8a06` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **结论/去向**：note — [Hero 标题公司化定制 Note](../../../notes/implemented/feature/2026-12-03-hero-headline-brand-customization.md)

**问题与期望结果：** 启动 Dream Team company pack Web 观察窗后，空白新会话中央 Hero 区域除左侧品牌徽标外，标题与角标仍固定显示 DSH 原生文案 `探索未至之境` + `预览版`（英文 `Into the Unknown` + `Preview`）。在**严禁改动 `vendor/dsh/` 一字节**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）的前提下，实施零改上游的绕行方案，将 Hero 标题区统一为与公司/产品身份同源的定制标题并移除上游「预览版」角标。
**当前情况：** 已完成 `vendor/dsh/`（`dsh-v0.2.1-rc.5` @ `b830ec95`）与本仓客户端守卫穷举调研；用户已明确授权（2026-12-03）：由 owner 裁定路线与文案口径并按流程推进落地、端到端验证通过后再 commit。
**已裁定决定（owner 拍板）：**
1. **采用绕法 1**：`DreamTeamHeroMark` Fragment + `styles.ts` 纯 CSS `span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) + span { display: none }` 邻接隐藏（零改 `vendor/dsh/`、零 `MutationObserver`、零哈希类名依赖、完全 HMR 可逆）；同步在 Note 中保留向上游建议 `conversation.hero.brand.name` 槽位的长期反哺记录。
2. **主标题与角标口径**：复用既有多公司身份单源 `identityStore.productName || t('brand.name')`（与侧栏 `DreamTeamBrandName` 同源：支持 `.dsh-company/kb/company.md` `productName` 覆写，出厂默认 `zh`=`DSH 梦之队` / `en`=`DSH Dream Team`）；**完全移除上游「预览版 / Preview」角标**，保持 `[34px 六边形徽标] [主标题]` 居中克制观感。
**下一步：** 按 TDD 红→绿推进实现、构建客户端包、跑全套门禁/单测/真浏览器 `ui-scene` + `cdp-probe` + 活观察窗端到端自测，经独立只读子代理盲审清零后同步 Note、归档本卡并提交。

---

## 范围与排除项

- **纳入范围**：
  - 空白新会话 Hero 标题区（[`Brand.tsx`](../../../packages/company-pack/src/client/ui/Brand.tsx)、[`client/index.ts`](../../../packages/company-pack/src/client/index.ts)、[`styles.ts`](../../../packages/company-pack/src/client/ui/styles.ts)）。
  - 回归测试与真实浏览器守卫（[`brand.spec.ts`](../../../tests/client/ui/brand.spec.ts)、[`client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts)、[`cdp-probe.mjs`](../../../probes/browser-visual/cdp-probe.mjs)）及现行文档（[`client-ui.md`](../../../docs/contracts/client-ui.md)）。
- **明确排除项**：
  - **绝对禁止改动 `vendor/dsh/` 任何文件**（受 `.githooks/pre-commit` 与 `vendor-pin` / `vendor-clean` 门禁强守）。
  - 不改动侧栏品牌（`sidebar.brand.mark` / `sidebar.brand.name`）与会话区既有交互逻辑。

---

## 为什么常规扩展口走不通（上游事实基线）

经核对 `vendor/dsh/`（`dsh-v0.2.1-rc.5`）源码：
- **缺品牌名槽位**：[`EmptyHero.tsx`](../../../vendor/dsh/packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx#L137-L157) 只在 `<div className={css.headline}>` 的第一个 `<span>`（`css.fishHitbox`）里渲染了 `conversation.hero.brand.mark`（本仓已占为 [`DreamTeamHeroMark`](../../../packages/company-pack/src/client/ui/Brand.tsx#L52-L66)），紧邻的第二个 `<span>`（`css.titleGroup`）直接硬编码渲染 `{t('hero.headline')}` + `{t('hero.preview')}`，未声明 `conversation.hero.brand.name`（对比 [`SidebarRoot.tsx`](../../../vendor/dsh/packages/client/ui-sidebar/src/client/SidebarRoot.tsx#L282) 声明了双槽）。
- **字典与工厂均单占锁定**：[`LocaleRuntime.register`](../../../vendor/dsh/packages/client/locale/src/client/index.ts#L400-L437) 对同 `(namespace, locale)` 二次注册直接抛错；[`slots.registerFactory`](../../../vendor/dsh/packages/client/ui-slots/src/index.ts#L1021-L1041) 拒绝重复注册 `conversation.content`；[`ui-conversation/package.json`](../../../vendor/dsh/packages/client/ui-conversation/package.json#L16-L28) 未导出内部骨架组件，且 [`apply.ts`](../../../vendor/dsh/packages/client/ui-conversation/src/client/apply.ts#L65-L73) 的 `Config` 无 Hero 文案字段。

---

## 零改 `vendor/dsh/` 绕行方案对比

### 绕法 1：利用 `conversation.hero.brand.mark` Fragment + 纯 CSS `:has()` 邻接隐藏（已选）

1. **React 侧（纯声明式）**：在 [`client/index.ts`](../../../packages/company-pack/src/client/index.ts#L411-L416) 为 `conversation.hero.brand.mark` 注入 `identityStore`（复用既有 `locale: COMPANY_NS` 提供的 `t`），让 `DreamTeamHeroMark` 返回 React Fragment：
   - 第 1 个元素保持原徽标 `<span className="wk-hero-brand-mark ..." data-company-hero-brand="">`；
   - 第 2 个元素渲染自有 `<span className="wk-hero-title-group" data-company-hero-title="">{identity.productName || translate('brand.name')}</span>`。
2. **CSS 侧（零依赖上游哈希类名）**：在 [`styles.ts`](../../../packages/company-pack/src/client/ui/styles.ts#L392-L417) 仅锚定官方 `[data-slot='conversation.hero.brand.mark']` 与自有 `[data-company-hero-brand]`：
   - `span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) + span { display: none; }` 隐藏上游 `探索未至之境 预览版`（同时退出无障碍树）；
   - `span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand])` 设为 `max-width: 100%; flex-wrap: wrap; justify-content: center; column-gap: 10px; row-gap: 12px;` 保持桌面居中与窄屏折行。

### 绕法 2 & 3（备选比较）

- **绕法 2（运行期猴补丁劫持 `ctx.locale`）**：依赖 `LocaleRuntime` 私有字段与加载时序，且无法消去 `<span className={css.previewBadge}>` 自带边框圆点，仍需 CSS 隐藏——弃用。
- **绕法 3（向 `vendor/dsh` 反哺 `conversation.hero.brand.name` 槽位）**：长期结构解，记录入 Note 作为上游升 pin 后的迁移方向。

---

## 事实与读者

- **事实（新增/修改）**：Hero 定制主标题展示（`[data-company-hero-title]`，随 `companyIdentityStore` 与 `company` `zh`/`en` 字典切换）及上游 `titleGroup` 邻接隐藏规则。
- **唯一入口**：`packages/company-pack/src/client/ui/Brand.tsx`（`DreamTeamHeroMark`）+ `packages/company-pack/src/client/ui/styles.ts`（`span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand])` 规则）。
- **读载体 / 写载体**：只读消费现有 `companyIdentityStore`（经 `remote.workspaceFiles` 读 `.dsh-company/kb/company.md`）与 `LocaleRuntime`（`company` `zh`/`en` 字典）；零新增写载体或持久状态。
- **环境坏法**：
  - **生命周期**：HMR 卸载时 `conversation.hero.brand.mark` 槽与 `styles.ts` `<style>` 同步移除，自动恢复上游原生 `HeroFish + 探索未至之境 预览版`。
  - **内容 / 来源**：无会话或 `company.md` 无 YAML `productName` 时，回退 `company` 字典 `brand.name`（zh/en），不阻塞 Hero 渲染。
  - **上游升级漂移**：若未来 `vendor/dsh` 升 pin 改变 `EmptyHero.tsx` `.headline` 兄弟结构，由 `cdp-probe --audit-layout` Hero 检查立即报红。

## 抽象度

- 换公司要改吗？→ 不会（走 `companyIdentityStore` + `company` 字典兜底，换部署公司只改运行盘 `company.md`）。
- 换产品类型要改吗？→ 不会（Hero 品牌标题正交于产品类型）。
- 换做法要改吗？→ 不会（工作方法住 `content/methods/` 与技能层，不耦合首屏品牌 Chrome）。
- 只有机制本身变才改吗？→ 是（仅当上游开放 `conversation.hero.brand.name` 时移除本仓 CSS 邻接隐藏并迁入官方槽）。
- 第二消费者：侧栏品牌 `DreamTeamBrandName` 已消费同一套 `companyIdentityStore` + `t('brand.name')`（双消费者同源）。
- 搬家成本：极低（仅 `Brand.tsx`、`client/index.ts`、`styles.ts` 3 个文件，上游出新槽后分钟级迁移）。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `git diff --name-only vendor/dsh && git -C vendor/dsh status --porcelain` | 均为空，`vendor/dsh/` 零字节改动 | 任一输出非空或 `.githooks/pre-commit` 拦下 |
| `npx vitest run tests/client/ui/brand.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-composition.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts` | `DreamTeamHeroMark` 在 zh/en 与多公司 fixture 下渲染 `data-company-hero-title` 且不含 `探索未至之境`/`预览版`；`styles.ts` 含 `span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) + span` `display: none` 规则；`dispose()` 后槽与样式清零且邻居 built-in 仍在 | 缺 `data-company-hero-title`、缺 CSS 邻接隐藏规则、或 HMR 残留 |
| `node tools/dev/build-client.mjs && pnpm typecheck && pnpm lint && pnpm dup` | 客户端构建、全部 tsconfig、oxlint、static-audit、jscpd 全部 exit 0 | 类型错、字面中文、CSS 违规或构建失败 |
| `source tools/dev/env.sh && pnpm verify && pnpm test && pnpm smoke:surface` | 结构门禁全绿、全量 Vitest 回归绿、受影响面真入口（`client-load`/`ui-scene` 等）全绿 | 任一门禁或 spec 或真入口红 |
| `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --expected --audit-layout && node checks/lanes/ui-scene.entry.mjs --isolated --lang en --audit-layout` | zh/en 真 Chromium 渲染 Hero 无 `探索未至之境` / `Into the Unknown` / `预览版` 残留，且 `[data-company-hero-title]` 可见、多视口零溢出零折断 | 上游标语仍可见、Hero 标题缺失或几何溢框 |
| `source tools/dev/env.sh && pnpm window --restart` + `node probes/browser-visual/cdp-probe.mjs <READY_URL> --audit-layout` + `node probes/analyze/explore-evidence-probe.mjs --drive --isolated --prompt "用一句话自报角色与职责"` | 活观察窗启动并复用、真实浏览器 Hero/HQ/右栏全绿 0 console error、真实 CEO 会话端到端收口 | 观察窗未就绪、页面报错、或 CEO 会话被拦截/未收口 |

## 落地证据

- **改了哪些系统面（路径）**：
  - [`packages/company-pack/src/client/ui/Brand.tsx`](../../../packages/company-pack/src/client/ui/Brand.tsx)（抽取共享 `useBrandLabel`；`DreamTeamHeroMark` 返回图标 + `[data-company-hero-title]` Fragment）
  - [`packages/company-pack/src/client/index.ts`](../../../packages/company-pack/src/client/index.ts)（`conversation.hero.brand.mark` 注入 `identityStore`）
  - [`packages/company-pack/src/client/ui/styles.ts`](../../../packages/company-pack/src/client/ui/styles.ts)（`span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand])` 换行与 `+ span { display: none }` 规则）
  - [`tests/client/ui/brand.spec.ts`](../../../tests/client/ui/brand.spec.ts)、[`tests/client/ui/client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts)、[`tests/client/company-client-composition.spec.ts`](../../../tests/client/company-client-composition.spec.ts)、[`tests/client/company-client-lifecycle-and-surface.spec.ts`](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)、[`tests/BUG-COVERAGE.generated.md`](../../../tests/BUG-COVERAGE.generated.md)
  - [`probes/browser-visual/cdp-probe.mjs`](../../../probes/browser-visual/cdp-probe.mjs)（新增 `heroTitleBroken` / `upstreamHeroLeaked` 及 `phase === 'hero'` 非空前置断言）
  - [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)、[`packages/company-pack/src/README.md`](../../../packages/company-pack/src/README.md)、[`notes/implemented/feature/2026-12-03-hero-headline-brand-customization.md`](../../../notes/implemented/feature/2026-12-03-hero-headline-brand-customization.md)
- **实跑命令与结果**：
  - `git diff --name-only vendor/dsh && git -C vendor/dsh status --porcelain` → 均为空（`vendor/dsh/` 零改动）
  - `node tools/dev/build-client.mjs && pnpm typecheck && pnpm lint && pnpm dup` → exit 0
  - `source tools/dev/env.sh && pnpm test && pnpm smoke:surface` → 全部通过（含 `tests/client`、`tests/repo/budget/bug-coverage.spec.ts`、`client-load`/`preset`/`replay`）
  - `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --expected --audit-layout && node checks/lanes/ui-scene.entry.mjs --isolated --lang en --audit-layout` → `zh`/`en` 双语全绿（`heroTitleBroken=false`、`upstreamHeroLeaked=false`）
  - `source tools/dev/env.sh && pnpm window` + `node probes/browser-visual/cdp-probe.mjs <READY_URL> --audit-layout` + Playwright 活页面核验 + `node probes/analyze/explore-evidence-probe.mjs --drive --isolated --prompt "用一句话自报角色与职责"` → 全部 PASS

---

## 关闭条件

- 上述全部 `## 验收标准` 在真实源码、真实客户端包与真实 Chromium 中全绿；
- 独立只读 `research` 子代理盲审返回 `APPROVE`（0 blocker）；
- 完成 `notes/implemented/feature/2026-12-03-hero-headline-brand-customization.md`、更新 `docs/contracts/client-ui.md`，并将本卡翻为 `已结` 后 `git mv` 归档至 `_backlog/_archive/settled_issues/`。

# Agent Note: 零改 vendor/dsh 下利用槽位 Fragment 与 CSS 邻接隐藏定制空白新会话 Hero 标题

Status: implemented

> Owns: `packages/company-pack/src/client/ui/Brand.tsx#DreamTeamHeroMark`
> Pin: `tests/client/ui/brand.spec.ts`
> Supersedes: 无

> （2026-12-03）；关联已结问题卡 = [`2026-12-03-hero-headline-brand-customization.md`](../../../_backlog/_archive/settled_issues/2026-12-03-hero-headline-brand-customization.md)；两轮独立只读盲审 `APPROVE`（0 blocker）；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。

## 问题

`vendor/dsh`（历史基线 `dsh-v0.2.1-rc.5` 起）的空白新会话组件 [`EmptyHero.tsx`](../../../vendor/dsh/packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx#L137-L157) 只声明了图标槽位 `conversation.hero.brand.mark`，其右侧的标题与角标 `<span className={css.titleGroup}>`（显示「探索未至之境 预览版」/ `Into the Unknown Preview`）直接硬编码在组件内部，未提供 `conversation.hero.brand.name` 槽位；同时 `LocaleRuntime.register` 禁止同 `(namespace, locale)` 二次覆盖、`slots.registerFactory` 禁止重复注册 `conversation.content`、`ui-conversation` 未导出内部骨架组件。在**严禁改动 `vendor/dsh/` 一字节**的铁律下，仍需将空白新会话 Hero 标题统一为公司定制品牌标题并移除上游「预览版」角标。

## 决定

采用「**槽位 Fragment + 官方 `[data-slot]` 样式缝 CSS `:has()` 邻接隐藏**」方案，在 [`packages/company-pack/src/client/`](../../../packages/company-pack/src/client/index.ts#L411-L416) 内完成零入侵定制：

1. **同源身份渲染**：[`client/index.ts`](../../../packages/company-pack/src/client/index.ts#L411-L416) 为 `conversation.hero.brand.mark` 注入 `identityStore`（已有 `locale: COMPANY_NS`）；[`Brand.tsx`](../../../packages/company-pack/src/client/ui/Brand.tsx) 抽取共享 `useBrandLabel` hook，使 `DreamTeamHeroMark` 与 `DreamTeamBrandName` 同源消费 `identity.productName || t('brand.name')`，在 React Fragment 中保留 `[data-company-hero-brand]` 徽标并在其后直接渲染 `<span className="wk-hero-title-group" data-company-hero-title="">`（不渲染上游「预览版」角标）。
2. **纯 CSS 邻接隐藏上游标语**：[`global.css`](../../../packages/company-pack/src/client/ui/global.css)（原 `ui/styles.ts`）利用 `ui-renderer` 暴露的稳定官方样式缝 `[data-slot='conversation.hero.brand.mark']`（见 [`scoped-slots.tsx`](../../../vendor/dsh/packages/client/ui-renderer/src/client/scoped-slots.tsx#L1089-L1096)）与我方自有标记 `[data-company-hero-brand]`，以 `span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) + span { display: none; }` 隐藏紧邻的上游 `titleGroup` 兄弟元素（同时从无障碍树移除），并在父容器补齐居中与窄屏换行规则。
3. **真浏览器不漏防线**：[`cdp-probe.mjs`](../../../probes/browser-visual/cdp-probe.mjs) 在 `--audit-layout` Hero 阶段新增 `heroTitleBroken` 与 `upstreamHeroLeaked` 实时断言，确保未来 `vendor/dsh` 升 pin 若调整 `EmptyHero.tsx` 结构时立即报红。

## 备选方案

- **运行期猴补丁劫持 `ctx.locale` / `conversation` 字典**：依赖 `LocaleRuntime` 私有字段与加载时序，且 `HeroShell.module.css` 中 `.previewBadge` 自带边框与内边距，即使文本置空仍会残留空心圆点胶囊，仍需 CSS 隐藏，维护性更差。
- **通过 `main.conversation` 高优先级槽影子替换整块会话壳**：`ui-conversation` 未导出 `ConversationContent`、`HeroShell`、`InputBar` 等内部组件，且 `EmptyHero` 嵌于单占 `conversation.content` 工厂内，相当于重写并叉分整个 `ui-conversation`。
- **仅向上游 `vendor/dsh` 反哺 `conversation.hero.brand.name` 并等待升 pin**：方向正确，但短期无法交付体验；保留为后续上游升 pin 时的长期收敛目标（届时可移除本仓 CSS 邻接隐藏规则并直挂官方槽）。

## 后果

- **收益**：`vendor/dsh/` 严格零改动；零 JS `MutationObserver` 或命令式 DOM 篡改；零依赖上游编译期哈希类名；完全 HMR 可逆（卸载 `company-pack` 即自动恢复原生鲸鱼与「探索未至之境 预览版」）；与侧栏品牌共享 `companyIdentityStore` 及 `zh`/`en` 双语切换。
- **代价与升级耦合**：依赖上游 `EmptyHero.tsx` 的 `.headline` 保持「`fishHitbox` 紧跟 `titleGroup`」两子元素相邻结构（已由 `cdp-probe.mjs --audit-layout` 守卫）；且鼠标悬停自定义标题文本时仍处于 `.fishHitbox` 触发区内，会带动 `.wk-hero-brand-mark` 轻量悬停摆动。

## 验证

- [`tests/client/ui/brand.spec.ts`](../../../tests/client/ui/brand.spec.ts)：验证 `DreamTeamHeroMark` 渲染 `data-company-hero-title`、遵循 `zh`/`en` 与部署身份覆写、缺省安全回退且不含上游标语；还原为仅返回图标即红。
- [`tests/client/ui/client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts)：验证 `styles.ts` 存在 `span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) + span` `display: none`、换行与 `.wk-hero-title-group` 规则；删除对应 CSS 规则即红。
- [`tests/client/company-client-composition.spec.ts`](../../../tests/client/company-client-composition.spec.ts) 与 [`tests/client/company-client-lifecycle-and-surface.spec.ts`](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)：验证真 `bootClient` 注册注入与 `dispose()` 卸载零残留。
- [`checks/lanes/ui-scene.entry.mjs`](../../../checks/lanes/ui-scene.entry.mjs)（`--isolated --expected --audit-layout` 与 `--isolated --lang en --audit-layout`）及 [`probes/browser-visual/cdp-probe.mjs`](../../../probes/browser-visual/cdp-probe.mjs)：真 Chromium 多视口双主题实测 `heroTitleBroken=false`、`upstreamHeroLeaked=false`（若漏掉 `[data-slot='conversation.hero.brand.mark']` 中间层，本检查已实证捕获 `upstreamHeroLeaked` 红灯）。

import { isRoleId } from '../../lib/shared/role-copy.ts'

/**
 * 本包 client 面的样式表：每次挂载注入自有 `<style>`，随 fiber dispose 移除。
 *
 * 为什么不是 CSS Modules（条目 ① S0 决定，2026-09-23）：本包 client 半的 tsdown 配置是手抄的
 * 关键产物契约（banner/footer/externals），**没有** vendor 那套 lightningcss 的 `x.module.css`
 * 流水线；接上它要复刻 vendor 的 CSS 插件链（`packages/client/tsdown.client.ts:502-557`），
 * 收益不抵风险。样式量增长到确需作用域隔离时再回头接。
 *
 * 纪律：颜色一律走平台令牌 `--dsw-*`（`vendor/dsh/docs/web-styling.md:11,17-18` 禁 feature 包写字面颜色）；
 * 动效复用 `--ds-ease-in-out` / `--ds-transition-duration[-fast|-slow]`，并给
 * `prefers-reduced-motion: reduce` 回退（官方惯例，vendor 内 28 个样式表已这么做）。
 */

/** 本包 client 面的样式：S1 视图类名、S2 皮肤类名、S3 动效 keyframes 都加在这里。 */
const CSS = `
:root {
  /* company view layout knobs (package-private; colors use --dsw-* tokens) */
  --wk-board-column-min: 13rem;
  --wk-row-gap: 0.35rem;
}

/* 侧栏会话行首的角色标记（角色身份 UX · B 段）：
   品牌色小标记 + 单字母——每个会话行一眼可辨"这扇门是谁"。
   ⚠ 尺寸由**座位**定，不由审美定：座位是 16px 格，且是 list 座位（与 12px 的计划任务
   时钟图标同格共存），故标记按 12px 设计 —— 3 字药丸（32.45px）实测左溢 8.22px /
   右溢 8.23px：左溢把标记推出行框（窄窗被容器切字）、右溢吃掉 4px 标题间隙压到
   标题首字盒上（2026-10-13 修，真 DOM 判据 = cdp-probe.mjs --audit-layout 的 sidebar-role-mark 守卫；
   守卫 = tests/client/ui/client-css.spec.ts「座位上限」）。
   颜色纪律见下方「角色色调」块（只用平台令牌；feature 包不写字面色）。 */
.wk-role-badge {
  flex: none;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  height: 12px;
  padding: 0;
  font-size: 0.625rem;
  font-weight: 500;
  line-height: 1;
  border-radius: var(--dsw-radius-xs);
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-label-primary-inverted);
  user-select: none;
}

/* 角色色调（2026-10-13 从"五角色同一品牌色"放开为**多色**；2026-11-05 加 CMO 为第六色）：
   **两个通道**——上面的字母管"是谁"，底下的颜色管"一眼扫过是谁"（12px 的字母在侧栏快速
   扫读时面积太小，底色是更大的色块；CEO 也是唯一用 adaptive 品牌色的一格，与 C 段窗口色条同源）。
   颜色纪律：只用平台令牌。CEO = **adaptive** 的 --dsw-alias-* 对（浅主题近黑底/白字，
   深主题自动反转，实测对比 18.9 / 18.1）；其余五色 = **static** 色相（固定值，两主题同一观感），
   字色按"该底色上对比度更高的那一侧"选：blue-600 + 白 5.17 / green-500 + 黑 9.22 /
   amber-500 + 黑 9.78 / red-600 + 黑 4.67 / deepseek-600 + 白 5.4（全 ≥ WCAG AA 4.5）。
   真判据（六底色互异 + 逐色对比度 ≥ 4.5）= sidebar-role-mark-probe 的 G6（读真 computed 值现算）。 */
.wk-role-badge[data-wk-role='cfo'] {
  background: var(--dsw-static-blue-600);
  color: var(--dsw-static-neutral-00);
}
.wk-role-badge[data-wk-role='coo'] {
  background: var(--dsw-static-green-500);
  color: var(--dsw-static-neutral-1000);
}
.wk-role-badge[data-wk-role='vp-eng'] {
  background: var(--dsw-static-amber-500);
  color: var(--dsw-static-neutral-1000);
}
.wk-role-badge[data-wk-role='vp-sales'] {
  background: var(--dsw-static-red-600);
  color: var(--dsw-static-neutral-1000);
}
.wk-role-badge[data-wk-role='cmo'] {
  background: var(--dsw-static-deepseek-600);
  color: var(--dsw-static-neutral-00);
}
.wk-role-badge[data-wk-role][data-company-signal='initiative'] {
  box-shadow: 0 0 0 1.5px var(--dsw-alias-state-business-primary);
}
.wk-role-badge[data-wk-role][data-company-signal='delivered'] {
  box-shadow: 0 0 0 1.5px var(--dsw-alias-state-success-primary);
}
/* 侧栏行首组织进展信号（12px 严格落入 16px 座位，纯平台令牌；双主题混向主文本墨色保 >=3.0:1 对比，BUG-440） */
.wk-session-signal {
  background: transparent;
}
.wk-session-signal[data-company-signal='initiative'] {
  color: var(--dsw-alias-state-business-primary);
  color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 72%, var(--dsw-alias-label-primary));
}
.wk-session-signal[data-company-signal='delivered'] {
  color: var(--dsw-alias-state-success-primary);
  color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 65%, var(--dsw-alias-label-primary));
}

/* 整窗角色色条（角色身份 UX · C 段）：当前会话有角色时，窗口最顶出现一条品牌色细带
   ——并排多窗时"哪扇是公司门"一眼可辨（角色区分靠窗口标题的【角色】前缀；
   每角色不同色需上游分类色板，见提案开放问题 2）。 */
:root[data-wk-role] body::before {
  content: '';
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  z-index: 900;
  background: var(--dsw-alias-brand-primary);
  pointer-events: none;
}

/* 仅供屏幕阅读器的文本（列头/状态的可访问名） */
.wk-visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

/* ── 公司整页视图（条目 ① S1）：颜色一律 --dsw-* 令牌，尺寸用字面量 ── */
.wk-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  /* 落在会话内容列内（Chat 同款几何）。铺满整列会压到内容列两侧的 .widthHandle 抓取条——
     实测（2026-09-23）：左拖柄占 455→495，正好盖住第四个页签，真实用户点不动。 */
  width: min(100%, var(--dsh-chat-content-width, 100%));
  margin: 0 auto;
}
.wk-view-tabs {
  display: flex;
  gap: 4px;
  padding: 8px 12px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
.wk-tab {
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  padding: 6px 10px;
  border-radius: var(--dsw-radius-sm);
  cursor: pointer;
  font-size: 13px;
}
@media (hover: hover) { .wk-tab:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.wk-tab[aria-selected='true'] {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.wk-view-body { flex: 1; min-height: 0; overflow: auto; padding: 12px; }
.wk-meta { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.wk-error { color: var(--dsw-alias-state-error-primary); font-size: 13px; }
.wk-section-title { font-size: 13px; font-weight: 500; margin: 14px 0 6px; }

/* 看板 */
.wk-board { display: flex; gap: 12px; align-items: flex-start; }
.wk-hub-body .wk-board { flex-direction: column; align-items: stretch; gap: 10px; }
.wk-column {
  flex: 1 1 0;
  min-width: var(--wk-board-column-min);
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  padding: 8px;
}
.wk-hub-body .wk-column {
  flex: 0 0 auto;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
}
.wk-column-head { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 13px; }
.wk-column-count { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.wk-card {
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  padding: 8px;
  margin-bottom: 8px;
}
.wk-card-subject { font-size: 13px; line-height: 1.45; word-break: break-word; }
.wk-card-foot { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 6px; }
.wk-card-id { color: var(--dsw-alias-label-secondary); font-size: 11px; font-variant-numeric: tabular-nums; }

/* 在场 + 动态 */
.wk-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
.wk-row-name { flex: 0 0 11rem; display: flex; align-items: center; gap: 6px; font-size: 13px; }
.wk-row-summary {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: flex-start;
  gap: 6px;
}
.wk-row-task {
  flex: 1;
  min-width: 0;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.4;
}
/* 所有摘要行都吃两行边界（行高稳定）；只有展开态解除——是否给「全文」入口由组件量出的溢出决定。 */
.wk-row-summary.is-expanded .wk-row-task {
  display: block;
  overflow: visible;
}
.wk-ledger-list .wk-row { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; }
.wk-ledger-list .wk-row-name,
.wk-ledger-list .wk-row-status { min-width: 0; overflow-wrap: anywhere; }
.wk-ledger-list .wk-row-summary { width: 100%; }
.wk-ledger-list .wk-row-task { overflow-wrap: anywhere; }

/* 成品目录（2026-10-19）：摘要 2 行 + 四列；窄视口单列堆叠。 */
.wk-catalog-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 6px; }
.wk-catalog-refresh { margin-left: auto; }
.wk-empty-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.wk-catalog-filters { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 8px; }
.wk-catalog-foot { margin-top: 10px; }
.wk-catalog-foot code { font-size: 11px; }
.wk-deliverable-list .wk-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas: "head action" "summary summary";
  align-items: start;
  gap: 2px 8px;
}
.wk-deliverable-list .wk-row-name { grid-area: head; flex: none; min-width: 0; flex-wrap: wrap; align-items: baseline; }
.wk-deliverable-slug { min-width: 0; overflow-wrap: anywhere; }
.wk-deliverable-meta { flex: 1 0 100%; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.wk-deliverable-list .wk-row-summary { grid-area: summary; width: 100%; min-width: 0; }
.wk-deliverable-open { grid-area: action; justify-self: end; align-self: start; }
.wk-activity { margin: 4px 0 0; padding-left: 18px; color: var(--dsw-alias-label-secondary); font-size: 12px; overflow-wrap: anywhere; }
.wk-activity li { margin: 2px 0; }

/* 用量 */
.wk-usage-total { font-size: 20px; font-variant-numeric: tabular-nums; }
.wk-usage-row { margin: 8px 0; max-width: 32rem; }
.wk-usage-head { display: flex; justify-content: space-between; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.wk-bar { height: 6px; border-radius: 3px; background: var(--dsw-alias-bg-module-platform); overflow: hidden; margin-top: 4px; }
.wk-bar-fill { height: 100%; background: var(--dsw-alias-state-business-primary); }

/* DAG */
/* 画布自适应栏宽（2026-09-28 两轮试用反馈）：缩放走**组件内联的 transform: scale()**
   （company-panels.tsx 按容器实测宽算系数，0.75 触底后内盒超宽由容器横向滚动接管）。
   ⚠ 不用 CSS 宽度缩放（max-width:100%）：Safari/WebKit 里 foreignObject 内的 HTML 不跟
   SVG 的 CSS 宽度缩放走——卡片和线缩了、节点文字留在原位堆向左上角（用户实测事故）。 */
.wk-dag-svg { display: block; }
/* 依赖图节点卡：纯 SVG 内容（2026-09-28 第三轮定稿，foreignObject 已移除——
   Safari/WebKit 下 HTML 不跟 SVG 缩放、文字堆左上角）。文字 fill 走令牌。 */
.wk-dag-node-title { font-size: 11px; fill: var(--dsw-alias-label-primary); }
.wk-dag-owner-pill { fill: var(--dsw-alias-bg-module-platform); }
.wk-dag-owner { font-size: 10px; fill: var(--dsw-alias-label-secondary); }
.wk-dag-dot[data-status='completed'] { fill: var(--dsw-alias-state-success-primary); }
.wk-dag-dot[data-status='in_progress'] { fill: var(--dsw-alias-state-business-primary); }
.wk-dag-dot[data-status='pending'] { fill: var(--dsw-alias-state-idle-primary); }
.wk-dag-wait {
  font-size: 10px;
  fill: var(--dsw-alias-state-warn-primary);
  fill: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 65%, var(--dsw-alias-label-primary));
}
.wk-dag-ready {
  font-size: 10px;
  fill: var(--dsw-alias-state-success-primary);
  fill: color-mix(in srgb, var(--dsw-alias-state-success-primary) 65%, var(--dsw-alias-label-primary));
}
.wk-dag-progress { font-size: 10px; fill: var(--dsw-alias-state-business-primary); }
.wk-dag-done { font-size: 10px; fill: var(--dsw-alias-label-secondary); }
/* 状态化：进行中 = 主色描边；完成 = 整卡降透明度（依赖图一眼看出"卡在哪一拨"）。
   ⚠ 降透明度**不能写在 .wk-node 自己身上**：它带入场动画（animation: wk-node-in … both，
   关键帧动 opacity 0→1），而 CSS 级联里 **animation 声明高于普通作者声明** ⇒ 动画结束态的
   opacity:1 会把这里的 0.55 吃掉（与 2026-09-25 transform 覆盖定位同类的坑，已实测两次）。
   故一律落在**不被动画的子元素**上。 */
.wk-node[data-status='in_progress'] .wk-dag-card { stroke: var(--dsw-alias-state-business-primary); stroke-width: 1.5; }
.wk-node[data-status='completed'] .wk-dag-card,
.wk-node[data-status='completed'] .wk-dag-node { opacity: 0.55; }

/* 委派流程（DagTab 体内；只读树）。类名与委派卡 .wk-delegation 分开，避免吃卡片色带。 */
.wk-delegation-flow { margin-top: 10px; border-top: 0.5px solid var(--dsw-alias-border-l2); padding-top: 8px; }
.wk-delegation-flow-head { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; margin-bottom: 6px; }
.wk-delegation-flow-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
.wk-delegation-flow-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 12px; }
.wk-delegation-flow-branch { position: relative; flex: none; width: 14px; height: 1.4em; }
.wk-delegation-flow-branch::before {
  content: ''; position: absolute; left: 6px; top: 0; bottom: 50%;
  border-left: 0.5px solid var(--dsw-alias-border-l2);
}
.wk-delegation-flow-branch[data-last='true']::after {
  content: ''; position: absolute; left: 6px; top: 50%; width: 8px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
.wk-delegation-flow-label { font-weight: 500; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.wk-delegation-flow-depth { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }

/* ── S2 皮肤：旧组件（委派卡 / 任务板弹窗 / 驾驶舱行）令牌化 ── */

/* 委派工具卡：左边色带表状态（绿=已交稿 / 红=失败 / 黄=中止 / 中性=进行中） */
.wk-delegation {
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-left: 3px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  padding: 8px 10px;
  margin: 4px 0;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.5;
}
.wk-team-quiet-row {
  margin: 2px 0;
}
.wk-delegation[data-state='dispatched'] { border-left-color: var(--dsw-alias-state-business-primary); }
.wk-delegation[data-state='ok'] { border-left-color: var(--dsw-alias-state-success-primary); }
.wk-delegation[data-state='error'] { border-left-color: var(--dsw-alias-state-error-primary); }
.wk-delegation[data-state='stopped'] { border-left-color: var(--dsw-alias-state-warn-primary); }
.wk-delegation-head { display: flex; align-items: center; gap: 8px; }
.wk-delegation-trigger { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; flex: 1 1 0; min-width: 0; }
.wk-delegation-trigger[role='button'],
.wk-delegation-head[role='button'] { cursor: pointer; }
.wk-delegation-role { min-width: 0; overflow-wrap: anywhere; font-weight: 500; }
.wk-delegation-state { flex: none; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.wk-delegation-title { min-width: 0; overflow-wrap: anywhere; font-weight: 500; margin-top: 4px; }
.wk-delegation-pre {
  min-width: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  margin: 4px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.wk-delegation-result {
  white-space: pre-wrap;
  margin: 2px 0 0;
  max-height: 18rem;
  overflow: auto;
  font-size: 12px;
}
.wk-delegation-actions { margin-top: 6px; }

/* 任务板表格列表 */
.wk-task-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wk-task-list-head,
.wk-task-row {
  display: grid;
  grid-template-columns: minmax(10rem, 1.6fr) minmax(7rem, 1fr) auto auto;
  align-items: start;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--dsw-radius-sm);
}
.wk-task-list-head {
  font-size: 11px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}
.wk-task-row {
  font-size: 12.5px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
@media (hover: hover) {
  .wk-task-row:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.wk-task-cell {
  min-width: 0;
  word-break: break-word;
}
.wk-task-cell[data-col='status'],
.wk-task-cell[data-col='owner'] {
  white-space: nowrap;
}
.wk-pane-compact {
  padding: 6px 12px 10px;
}
.wk-diag-details {
  margin-top: 10px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}
.wk-diag-details > summary {
  cursor: pointer;
  user-select: none;
}
.wk-diag-details > .wk-meta {
  margin-top: 4px;
  line-height: 1.5;
}
.wk-info-hint {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: help;
}
.wk-hero-brand-mark,
.wk-sidebar-brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
[data-slot='sidebar.brand.name'] {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}
.wk-sidebar-brand-name {
  display: block;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 零改 vendor/dsh/ 替换 EmptyHero 原生标语：利用 [data-slot='conversation.hero.brand.mark'] 官方样式缝与
   .headline 下 fishHitbox + titleGroup 兄弟结构，仅锚定自有 [data-company-hero-brand]，卸载时随 <style> 移除自动退回原生标语。 */
span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) {
  max-width: 100%;
  flex-wrap: wrap;
  justify-content: center;
  column-gap: 10px;
  row-gap: 12px;
}
span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) + span {
  display: none;
}
.wk-hero-title-group {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  overflow-wrap: anywhere;
  text-align: center;
}
.wk-deps { display: inline-flex; flex-wrap: wrap; gap: 2px 8px; }
.wk-dep { display: inline-flex; align-items: baseline; gap: 3px; min-width: 0; }
.wk-dep-owner { flex: none; }
.wk-dep-sep { color: var(--dsw-alias-label-secondary); }
.wk-dep-subject {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
  max-width: 14rem;
}
.wk-dep-missing {
  color: var(--dsw-alias-state-warn-primary);
  color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 65%, var(--dsw-alias-label-primary));
}
.wk-cell-id { color: var(--dsw-alias-label-secondary); font-size: 12px; font-variant-numeric: tabular-nums; margin-right: 4px; }

/* 右栏驾驶舱（Company 页签）：在场板 + 动态流 */
.wk-pane { padding: 8px 12px; font-size: 13px; line-height: 1.5; text-align: left; color: var(--dsw-alias-label-primary); }
/* 内容区横向滚动（UX 走查 2026-09-28）：窄浮窗（最小 220px 钳制）下任务板表格横向溢出、
   overflow:visible 会把内容裁到够不着——滚动而不是裁切。 */
.wk-pane-body { overflow-x: auto; }
.wk-pane-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: nowrap; }
.wk-pane-head > strong { flex: none; white-space: nowrap; }
.wk-pane-head .wk-meta { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wk-pane-head > button { flex: none; white-space: nowrap; }
.wk-list { display: grid; gap: 4px; }

/* 培养 GUI 行动面（2026-10-17 S2–S5）：创作入口 / 治理按钮 / 判断材料 / 后果说明 */
/* 培养行 = 堆叠块：名字/正文/按钮各占整行（窄列会把「我的纠正」挤成一字一行——2026-10-18 夹具实测）。 */
.wk-cultivation-list .wk-row { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; row-gap: 4px; }
.wk-cultivation-list .wk-row-name { flex: none; flex-wrap: wrap; min-width: 0; overflow-wrap: anywhere; }
.wk-cultivation-list .wk-row-task { width: 100%; overflow-wrap: anywhere; }
.wk-cultivation-main-entry { display: grid; justify-items: start; gap: 8px; }
.wk-cultivation-main-entry > strong { font-size: 15px; }
.wk-cultivation-compose-form { display: grid; gap: 8px; }
.wk-cultivation-roles { display: flex; flex-wrap: wrap; gap: 6px; }
.wk-cultivation-body-input,
.wk-cultivation-reason {
  font: inherit;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  padding: 6px 8px;
}
.wk-cultivation-body-input { width: 100%; box-sizing: border-box; resize: vertical; font-size: 12px; line-height: 1.5; }
.wk-cultivation-reason { flex: 1; min-width: 12rem; font-size: 12px; }
.wk-cultivation-body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.5;
  border-left: 2px solid var(--dsw-alias-border-l2);
  padding-left: 8px;
}
.wk-cultivation-role-hint { color: var(--dsw-alias-label-secondary); }
.wk-cultivation-preview {
  display: grid;
  gap: 4px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  padding: 8px 10px;
  background: var(--dsw-alias-bg-layer-1);
  min-width: 0;
}
.wk-cultivation-preview-row {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 8px;
  align-items: baseline;
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.wk-cultivation-verification-history { display: grid; gap: 6px; }
.wk-cultivation-observation {
  display: grid;
  gap: 2px;
  border-left: 2px solid var(--dsw-alias-border-l2);
  padding-left: 8px;
}
.wk-cultivation-observation-head { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.wk-cultivation-observation-evidence {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.wk-cultivation-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.wk-cultivation-teammate { border-left: 2px solid var(--dsw-alias-state-warn-primary); padding-left: 8px; }
.wk-cultivation-context { display: grid; gap: 6px; }
.wk-cultivation-context-head { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }
.wk-cultivation-context-card {
  display: grid; gap: 4px; padding: 6px 8px; border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); min-width: 0;
}
.wk-cultivation-context-card-head { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
.wk-cultivation-context-excerpt { font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.wk-cultivation-context-picker {
  display: grid; gap: 6px; padding: 8px; border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm); max-height: 280px; overflow: auto;
}
.wk-cultivation-context-picker-head { display: grid; gap: 4px; }
.wk-cultivation-context-list { display: grid; gap: 2px; }
.wk-cultivation-context-option {
  display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; justify-content: space-between;
  width: 100%; padding: 4px 6px; border: 0; border-radius: var(--dsw-radius-xs); background: transparent;
  color: inherit; font: inherit; text-align: left; cursor: pointer;
}
@media (hover: hover) { .wk-cultivation-context-option:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.wk-cultivation-context-option:focus-visible { background: var(--dsw-alias-interactive-bg-hover); outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.wk-cultivation-context-privacy { font-size: 11px; }

.wk-cultivation-reject { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.wk-cultivation-outcome {
  color: var(--dsw-alias-state-success-primary);
  color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 65%, var(--dsw-alias-label-primary));
}
.wk-cultivation-problem {
  color: var(--dsw-alias-state-warn-primary);
  color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 65%, var(--dsw-alias-label-primary));
}
.wk-cultivation-consequence { display: block; width: 100%; }
.wk-tag-wrap {
  white-space: normal;
  overflow-wrap: anywhere;
  max-width: 100%;
  height: auto;
  line-height: 1.35;
  padding-top: 2px;
  padding-bottom: 2px;
  text-align: left;
}
.wk-cultivation-field { display: grid; gap: 2px; }
.wk-cultivation-hint { margin: 0; }
.wk-cultivation-commands { margin-top: 6px; }
.wk-cultivation-commands > summary { cursor: pointer; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.wk-row-head { color: var(--dsw-alias-label-secondary); font-size: 12px; border-bottom: 0; }
.wk-row-head > span { white-space: nowrap; }
.wk-presence-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 0 4px;
}
.wk-presence-head-cols {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 8px;
}
.wk-presence-head-cols .wk-row-name { flex: 1 1 auto; min-width: 0; }
.wk-row-status { flex: 0 0 auto; }
.wk-row-wrap { display: flex; align-items: center; gap: 6px; width: 100%; min-width: 0; }
.wk-row-button {
  border: 0.5px solid transparent;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  flex: 1 1 0;
  min-width: 0;
}
.wk-presence-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas: "name status" "task task";
  align-items: center;
  gap: 4px 8px;
  padding: 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
.wk-presence-row .wk-row-name {
  grid-area: name;
  flex: none;
  min-width: 0;
  overflow: hidden;
}
.wk-presence-name-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.wk-presence-row .wk-row-status { grid-area: status; justify-self: end; }
.wk-presence-row .wk-row-task { grid-area: task; }
.wk-row-aside-cell {
  flex: 0 0 auto;
  min-width: 6.5rem;
  display: inline-flex;
  justify-content: flex-end;
  align-items: center;
  white-space: nowrap;
}
.wk-row-wrap [data-presence-aside] {
  flex: 0 0 auto;
  white-space: nowrap;
}
@media (hover: hover) {
  .wk-row-button:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    border-color: var(--dsw-alias-border-l1);
  }
}
.wk-activity-block { border-top: 0.5px solid var(--dsw-alias-border-l1); margin-top: 8px; padding-top: 6px; }

/* ── S3 动效层（零依赖：纯 CSS keyframes；令牌复用 --ds-*，reduced-motion 在末尾统一关） ── */

/* DAG 边：done = 画出来（pathLength=1 归一化，所以 dashoffset 1→0 与真实长度无关）；
   未就绪 = 虚线流动（提示"还在等"） */
@keyframes wk-edge-draw {
  from { stroke-dashoffset: 1; }
  to { stroke-dashoffset: 0; }
}
@keyframes wk-edge-flow {
  from { stroke-dashoffset: 0; }
  to { stroke-dashoffset: -0.05; }
}
/* 节点入场 */
@keyframes wk-node-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
/* 动态流新条目从左侧滑入 */
@keyframes wk-slide-in {
  from { opacity: 0; transform: translateX(-6px); }
  to { opacity: 1; transform: translateX(0); }
}
.wk-edge { animation: wk-edge-draw var(--ds-transition-duration-slow) var(--ds-ease-in-out) both; }
.wk-edge[data-done='false'] { animation: wk-edge-flow 1.2s linear infinite; }
.wk-node { animation: wk-node-in var(--ds-transition-duration) var(--ds-ease-in-out) both; }
/* 只有最新的那条动（列表倒序 ⇒ :first-child 就是新条目；key 稳定 ⇒ 旧条目不会重放动画） */
.wk-activity li:first-child { animation: wk-slide-in var(--ds-transition-duration) var(--ds-ease-in-out) both; }

/* ── 视觉打磨（条目 ③）：空态/加载态统一 + 内联样式收口 ── */

/* 空态 / 加载态：一处定义（StateNote 组件用），避免各面板各写各的 */
.wk-empty { opacity: 0.75; }
.wk-loading { opacity: 0.75; font-style: normal; }

/* 行内小间距（原为内联 style 字面量，收进类里便于统一调） */
.wk-mt-xs { margin-top: 0.2rem; }
.wk-mt-sm { margin-top: 0.4rem; }
.wk-mb-xs { margin-bottom: 0.3rem; }

/* DAG 边：颜色进 CSS（原内联），并修对比度——
   ① 待办边：原 border-l3 在浅色下只有 1.47（几乎看不见）⇒ 换 label-tertiary（3.71 / 8.54 ✓）
   ② 已走通边：success-primary 深浅同值（green-500），浅色下仅 2.28 ⇒ 用 color-mix 把它混向标签墨色
      （浅色变深、深色变亮，两主题同时达标：4.14 / 9.93 ✓）；color-mix 不支持时回退到原令牌 */
.wk-edge { fill: none; stroke: var(--dsw-alias-label-tertiary); stroke-width: 1.5; }
.wk-edge[data-done='true'] {
  stroke: var(--dsw-alias-state-success-primary);
  stroke: color-mix(in srgb, var(--dsw-alias-state-success-primary) 70%, var(--dsw-alias-label-primary));
  stroke-dasharray: 1;
}
.wk-edge[data-done='false'] { stroke-dasharray: 0.02 0.015; }
/* 箭头尖：**双 marker 显式上色**（不用 SVG2 context-stroke——Chrome 124+ / Firefox 支持，
   Safari 无信号；不支持时 marker 会 fallback 成黑，深色主题下箭头直接消失）。 */
.wk-arrow-tip-wait { fill: var(--dsw-alias-label-tertiary); }
/* 第二行 fill 是 color-mix 的渐进增强：不支持时回退到上一行令牌（同 .wk-edge[data-done] 的写法）。 */
.wk-arrow-tip-done {
  fill: var(--dsw-alias-state-success-primary);
  fill: color-mix(in srgb, var(--dsw-alias-state-success-primary) 70%, var(--dsw-alias-label-primary));
}

@media (prefers-reduced-motion: reduce) {
  /* 动效层统一关闭（官方惯例：28 个 vendor 样式表都这么做）。
     注意选择器要逐个点名——.wk-motion 只是给未来新元素预留的开关。 */
  .wk-motion,
  .wk-edge,
  .wk-edge[data-done='false'],
  .wk-node,
  .wk-activity li:first-child {
    transition: none !important;
    animation: none !important;
  }
}

/* ── 公司页签标题（icon × 语义色向，RFC 2026-09-27；tab-icons.tsx 消费）─────────
   色 = 方向（琥珀注意 / 蓝执行 / 紫机制 / 绿人心），icon = 面板身份；族内主/次两档。
   颜色一律平台**静态色相族**令牌——跨浅/深主题稳定的识别色；alias 墨色层在暗色下
   退化为墨/白，不能当识别色（RFC §色令牌）。只给 icon 上色，文字保持默认前景。 */
.wk-tab-title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.wk-tab-icon {
  display: inline-flex;
  align-items: center;
  flex: none;
}
.wk-tab-title svg {
  flex: none;
}
.wk-tone-attention { color: var(--dsw-static-amber-500); }    /* 待办：注意·要人（橙·中） */
.wk-tone-burn      { color: var(--dsw-static-amber-400); }    /* 用量：注意·消耗（橙·亮） */
.wk-tone-overview  { color: var(--dsw-static-blue-600); }     /* 看板：执行·总览（正蓝锚点） */
.wk-tone-work      { color: var(--dsw-static-blue-800); }     /* 任务板：执行·工作台（藏青——与看板深浅分明） */
.wk-tone-structure { color: var(--dsw-static-deepseek-400); } /* 依赖图：机制·结构（淡紫蓝——与正蓝拉开明度） */
.wk-tone-archive   { color: var(--dsw-static-amber-600); }    /* 台账：账（赭色——移出蓝系，账本皮革色） */
.wk-tone-people    { color: var(--dsw-static-green-500); }    /* 在场：人·在线 */
.wk-tone-growth    { color: var(--dsw-static-green-400); }    /* 培养：人·成长 */

/* 2026-09-27 配色微调（用户走查：四蓝一片分不清）：蓝系 4→3 且拉开明度
   （正 blue-600 / 淡紫 deepseek-400 / 藏青 blue-800），台账移出蓝系换 amber-600。
   口诀更新：琥珀喊你和记账（三档橙），三蓝干活分深浅，绿色是人。
   ⚠ 深底注意：blue-800 rgb(30,64,175) 饱和蓝暗底可见；deepseek-800 以下禁用（暗底隐身）。 */

/* guide 条目旧声明已整合到 L960+ 卡片规则；此处补充命令范围提示样式（BUG-398 / BUG-441 窄视口防溢）。 */
.wk-command-scope-hint {
  display: inline-block;
  max-width: 100%;
  min-width: 0;
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 0 4px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 28px;
  white-space: nowrap;
}
.wk-deliverable-row[data-highlighted='true'] {
  background: var(--dsw-alias-interactive-bg-active);
}

/* ── 培养视图（去 DOM/CSS hack 化：原生工坊卡 + 总部内嵌会话） ─────────────────── */
.wk-cult-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  width: 100%;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
}
.wk-cult-view-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
.wk-cult-view-eyebrow { color: var(--dsw-alias-label-secondary); font-size: 10px; letter-spacing: .12em; text-transform: uppercase; }
.wk-cult-view-title { font-size: 18px; font-weight: 500; margin-top: 3px; }
.wk-cult-view-sub { color: var(--dsw-alias-label-secondary); font-size: 12px; margin-top: 3px; }
.wk-cult-overview {
  border: 0.5px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  border-radius: var(--dsw-radius-sm);
  padding: 6px 10px;
  font-size: 11px;
  cursor: pointer;
  white-space: nowrap;
}
@media (hover: hover) { .wk-cult-overview:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); } }
.wk-cult-resize {
  position: relative;
  z-index: 2;
  cursor: col-resize;
  touch-action: none;
  background: transparent;
}
.wk-cult-resize::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 2px;
  width: 1px;
  background: var(--dsw-alias-border-l1);
}
@media (hover: hover) {
  .wk-cult-resize:hover::after {
    left: 2px;
    width: 2px;
    background: var(--dsw-alias-brand-primary);
  }
}
.wk-cult-resize:focus-visible::after {
  left: 2px;
  width: 2px;
  background: var(--dsw-alias-brand-primary);
}
.wk-cult-resize:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -1px; }
.wk-cult-view-split.dragging { cursor: col-resize; user-select: none; }
.wk-cult-view-split.dragging .wk-cult-resize::after { width: 2px; background: var(--dsw-alias-brand-primary); }

.wk-cult-view-split {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 6px var(--wk-cult-chat-width, 390px);
  flex: 1;
  min-height: 0;
}
.wk-cult-view-board { min-height: 0; overflow: auto; padding: 14px 18px 24px; }
.wk-cult-workshop-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 10px;
  padding: 20px;
  background: var(--dsw-alias-bg-layer-1);
}
.wk-cult-workshop-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-cult-workshop-hint {
  margin: 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.5;
}
/* 堆叠（BUG-315）：容器放不下 BOARD_MIN + CHAT_MIN + 分界条时上下排，而不是把两侧压到下限以下。
   两栏模式下右栏宽度仍由 --wk-cult-chat-width 给（splitLayout 已经 clamp 过）。 */
.wk-cult-view-split[data-stacked='true'] {
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) 6px var(--wk-cult-chat-height, 260px);
}
.wk-cult-view-split[data-stacked='true'] .wk-cult-resize { cursor: row-resize; }
.wk-cult-view-split[data-stacked='true'] .wk-cult-resize::after {
  top: 2px;
  bottom: auto;
  left: 0;
  right: 0;
  width: auto;
  height: 1px;
}
@media (hover: hover) {
  .wk-cult-view-split[data-stacked='true'] .wk-cult-resize:hover::after {
    top: 2px;
    width: auto;
    height: 2px;
  }
}
.wk-cult-view-split[data-stacked='true'] .wk-cult-resize:focus-visible::after,
.wk-cult-view-split[data-stacked='true'].dragging .wk-cult-resize::after {
  top: 2px;
  width: auto;
  height: 2px;
}
.wk-cult-view-split[data-stacked='true'].dragging { cursor: row-resize; }
@media (max-width: 1180px) {
  .wk-cult-view-split:not([data-stacked='true']) { grid-template-columns: minmax(0, 1fr) 6px min(var(--wk-cult-chat-width, 320px), 45%); }
}

/* ── 项目策略（2026-11-12）：composer 入口按钮 + 右栏面板 ─────────────────────────
   按钮是「会说话的状态」，不是齿轮：字号与相邻控件同档（12px），只给状态色一点暗示
   （有覆盖时用品牌色描边），不抢注意力。 */
.wk-strategy-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  min-width: 0;
  flex: 0 1 auto;
  overflow: hidden;
  max-width: 220px;
}
@media (hover: hover) { .wk-strategy-button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); } }
.wk-strategy-button[data-overridden='true'] {
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-label-primary);
}
.wk-strategy-button-glyph { display: inline-flex; flex: none; }
.wk-strategy-button-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.wk-strategy-panel { max-width: 560px; display: flex; flex-direction: column; gap: 14px; padding: 4px 2px 12px; }
.wk-strategy-heading { margin: 0 0 2px; font-size: 14px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.wk-strategy-sub { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; }
.wk-strategy-empty, .wk-strategy-error {
  margin: 0; font-size: 11.5px; line-height: 1.5; padding: 6px 8px; border-radius: var(--dsw-radius-sm);
}
.wk-strategy-error {
  color: var(--dsw-alias-state-error-primary);
  background: var(--dsw-alias-bg-module-platform);
  border-left: 2px solid var(--dsw-alias-state-error-primary);
}
.wk-strategy-empty { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); }
.wk-strategy-row { display: flex; flex-direction: column; gap: 5px; }
.wk-strategy-row-label { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.wk-strategy-row-control { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.wk-strategy-row-control > :first-child { flex: 1 1 0; min-width: 0; }
.wk-strategy-row-control > .wk-strategy-input { flex: 1 1 140px; min-width: 0; }
.wk-strategy-meta-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.wk-strategy-select, .wk-strategy-input {
  width: 100%; box-sizing: border-box; flex: 1; min-width: 0; height: 34px; padding: 0 9px;
  border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
}
.wk-strategy-select {
  display: inline-flex; align-items: center; justify-content: space-between; gap: 8px;
}
.wk-strategy-select-value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wk-strategy-select-caret { color: var(--dsw-alias-label-secondary); flex: none; }
.wk-strategy-select:disabled,
.wk-strategy-input:disabled,
.wk-strategy-input:has(input:disabled) { opacity: .6; }
.wk-strategy-auto-tag {
  flex: none; font-size: 10px; color: var(--dsw-alias-label-secondary);
  border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); padding: 2px 7px;
}
.wk-strategy-clear {
  flex: none; border: 0; background: none; padding: 0;
  color: var(--dsw-alias-label-secondary); font-size: 11px; cursor: pointer; text-decoration: underline;
}
.wk-strategy-row-warning {
  font-size: 10.5px;
  color: var(--dsw-alias-state-warn-primary);
  color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 65%, var(--dsw-alias-label-primary));
}
.wk-strategy-hint { margin: 0; font-size: 10.5px; color: var(--dsw-alias-label-secondary); line-height: 1.5; }
.wk-strategy-reset {
  align-self: flex-start; margin-top: 2px; border: 0; background: none; padding: 0;
  color: var(--dsw-alias-label-secondary); font-size: 11.5px; cursor: pointer; text-decoration: underline;
}
.wk-strategy-reset:disabled { opacity: .5; cursor: default; }

/* ── Wave S1 原生扩展槽样式（web-styling：0.5px 边框，字重 <= 500，纯 --dsw-alias-*） ── */
.wk-motion-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  white-space: nowrap;
}
.wk-ux-header-badge, .wk-ux-footer-action, .wk-composer-status, .wk-ux-action-wrap, .wk-doc-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  white-space: nowrap;
}
.wk-doc-actions {
  flex-wrap: wrap;
}
.wk-ux-header-badge button,
.wk-ux-footer-action button,
.wk-composer-status > *,
.wk-ux-action-wrap button,
.wk-doc-actions button {
  flex-shrink: 0;
  white-space: nowrap;
}
.wk-cmd-card, .wk-signoff-tool, .wk-signoff-composer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
}
.wk-signoff-composer,
.wk-signoff-tool[data-state='running'] {
  border-color: var(--dsw-alias-state-warn-primary);
  border-left: 3px solid var(--dsw-alias-state-warn-primary);
}
.wk-signoff-composer {
  box-sizing: border-box;
  width: min(var(--dsh-chat-content-width, 100%), calc(100% - 2 * (var(--dsh-composer-side-clearance, 0px) + 16px)));
  margin: 8px auto 12px;
}
.wk-signoff-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: var(--dsh-composer-text-max-height, 260px);
  overflow-y: auto;
}
.wk-signoff-composer:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.wk-cmd-card-head, .wk-signoff-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.wk-cmd-card-title, .wk-signoff-title {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-cmd-card-summary, .wk-signoff-value {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 12px;
  color: var(--dsw-alias-label-primary);
  line-height: 1.5;
}
.wk-cmd-card-list {
  min-width: 0;
  overflow-wrap: anywhere;
  margin: 0;
  padding-left: 18px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.5;
}
.wk-cmd-card-raw {
  margin: 0;
  padding: 8px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  white-space: pre-wrap;
  word-break: break-word;
}
.wk-cmd-card-actions, .wk-signoff-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
.wk-signoff-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
}
.wk-signoff-label {
  flex: none;
  font-size: 11px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}
.wk-signoff-details {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wk-signoff-details-toggle {
  cursor: pointer;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  user-select: none;
}
.wk-signoff-detail, .wk-signoff-note, .wk-signoff-hint {
  margin: 0;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.5;
}
.wk-signoff-detail {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.wk-signoff-note {
  min-width: 0;
  overflow-wrap: anywhere;
}
.wk-tab:focus-visible,
.wk-row-button:focus-visible,
.wk-row-link:focus-visible,
.wk-guide-entry:focus-visible,
.wk-guide-tool:focus-visible,
.wk-guide-deliverable-row:focus-visible,
.wk-ops-draft-row:focus-visible,
.wk-ops-details-summary:focus-visible,
.wk-decision-option-btn:focus-visible,
.wk-decision-custom-input:focus-visible,
.wk-strategy-button:focus-visible,
.wk-strategy-clear:focus-visible,
.wk-strategy-reset:focus-visible,
.wk-cult-overview:focus-visible,
.wk-delegation-trigger[role='button']:focus-visible,
.wk-delegation-head[role='button']:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.wk-signoff-error {
  margin: 0;
  font-size: 11.5px;
  color: var(--dsw-alias-state-error-primary);
}
.wk-hub-pane {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.wk-hub-bar {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  max-width: 100%;
  min-width: 0;
  padding: 6px 10px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.wk-tablist-scroll {
  max-width: 100%;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: thin;
}
.wk-hub-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}
.wk-guide-hub {
  display: flex;
  flex-direction: column;
  gap: 14px;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  box-sizing: border-box;
  padding: 16px;
}
.wk-resource-pane > *,
.wk-guide-hub > * {
  flex-shrink: 0;
}
.wk-guide-header {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wk-guide-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-guide-subtitle {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.5;
}
.wk-guide-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.wk-guide-section-title {
  font-size: 11px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}
[data-sidebar-right-guide] > :has([data-company-guide-entry-hidden]) {
  display: none;
}
.wk-guide-grid {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.wk-guide-entry {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 12px 14px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-xl);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) {
  .wk-guide-entry:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.wk-guide-entry-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--dsw-alias-label-secondary);
}
.wk-guide-entry-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.wk-guide-entry-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-guide-entry-desc {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.4;
}
.wk-guide-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
}
.wk-guide-actions-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}
.wk-guide-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.wk-guide-tool {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
@media (hover: hover) {
  .wk-guide-tool:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}
.wk-hq-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  min-width: 0;
  max-width: 100%;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
}
.wk-hq-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
  max-width: 100%;
  padding: 14px 20px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.wk-hq-header-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 200px;
}
.wk-hq-title {
  margin: 0;
  font-size: 15px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-hq-subtitle {
  margin: 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.wk-hq-header-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
}
.wk-hq-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 16px 20px;
}
.wk-hq-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  gap: 14px;
}
.wk-hq-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 14px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
}
.wk-hq-card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.wk-hq-card-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-hq-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wk-hq-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  padding: 6px 8px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
}
.wk-hq-row > :not(.wk-hq-row-label) {
  flex: none;
  white-space: nowrap;
}
.wk-hq-row-label {
  flex: 1 1 0;
  min-width: 0;
  font-size: 12.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wk-hq-empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 16px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.wk-hq-cultivation-split {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(320px, 0.85fr);
  align-items: start;
  gap: 14px;
  min-height: 420px;
  height: auto;
}
.wk-hq-cultivation-board, .wk-hq-cultivation-chat {
  min-width: 0;
  min-height: 0;
  overflow: auto;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  padding: 12px;
}
.wk-hq-cultivation-chat {
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  height: calc(100vh - 140px);
  min-height: 360px;
  overflow: hidden;
}
.wk-hq-cultivation-chat > :last-child {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
/* BUG-545 & BUG-613：空白培养会话没有 .viewArea，滚动列里只剩 composer 座；用子座 margin-top: auto
   压到底部（禁止 justify-content: flex-end，否则多轮消息溢出时顶部历史会掉进 scrollTop < 0 不可滚区）。 */
.wk-hq-cultivation-chat [data-conversation-scroll] > [data-conversation-region='composer'] {
  margin-top: auto;
}
.wk-hq-role-switcher {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
}
.wk-hq-role-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.wk-hq-readonly-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  margin-bottom: 8px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-left: 3px solid var(--dsw-alias-state-warn-primary);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-base);
}
.wk-hq-cultivation-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
  min-height: 300px;
  height: auto;
  padding: 28px 24px;
  box-sizing: border-box;
}
.wk-hq-cultivation-empty .wk-hq-subtitle {
  max-width: 320px;
  line-height: 1.55;
}
.wk-cultivation-journal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.wk-cultivation-journal-controls {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.wk-cultivation-source {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  row-gap: 2px;
  column-gap: 4px;
  min-width: 0;
  max-width: 100%;
}
.wk-cultivation-source > span:first-child {
  flex: none;
  white-space: nowrap;
}
.wk-cultivation-source > :nth-child(2) {
  min-width: 0;
  max-width: 100%;
}
.wk-cultivation-source-note {
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
@media (max-width: 820px) {
  .wk-hq-header {
    padding: 10px 12px;
    gap: 8px;
  }
  .wk-hq-body {
    padding: 12px;
  }
  .wk-hub-bar [role="tab"],
  .wk-hq-header-actions [role="tab"] {
    padding: 0 10px;
    font-size: 12px;
  }
  .wk-hq-cultivation-split {
    grid-template-columns: minmax(0, 1fr);
    height: auto;
    min-height: 0;
  }
  .wk-hq-cultivation-chat {
    position: static;
    max-height: none;
    min-height: 320px;
  }
}
.wk-turn-tail {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
  max-width: 100%;
  container-type: inline-size;
  margin-top: 10px;
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
}
.wk-turn-tail-main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1 1 220px;
}
.wk-turn-tail-tile {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-brand-primary);
}
.wk-turn-tail-tile[data-milestone-tone="signoff"] {
  color: var(--dsw-alias-state-warn-primary);
}
.wk-turn-tail-tile[data-milestone-tone="deliverable"] {
  color: var(--dsw-alias-state-success-primary);
}
.wk-turn-tail-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.wk-turn-tail-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  line-height: 1.35;
}
.wk-turn-tail-meta {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}
.wk-turn-tail-meta [data-tone='info'] {
  color: color-mix(in srgb, var(--dsw-alias-brand-primary) 70%, var(--dsw-alias-label-primary));
}
.wk-turn-tail-actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  max-width: 100%;
}
.wk-turn-tail-actions button {
  white-space: nowrap;
  flex-shrink: 0;
}
@container (max-width: 280px) {
  .wk-turn-tail-tile {
    display: none;
  }
  .wk-turn-tail-main {
    flex-basis: 100%;
  }
  .wk-turn-tail-actions {
    width: 100%;
  }
}
.wk-role-chip-wrap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  vertical-align: baseline;
}
.wk-role-chip-wrap::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background: var(--wk-chip-accent, var(--dsw-alias-brand-primary));
  flex: none;
}
.wk-role-chip-wrap[data-role="ceo"] { --wk-chip-accent: var(--dsw-alias-brand-primary); }
.wk-role-chip-wrap[data-role="vp-eng"] { --wk-chip-accent: var(--dsw-static-amber-500); }
.wk-role-chip-wrap[data-role="vp-sales"] { --wk-chip-accent: var(--dsw-static-red-600); }
.wk-role-chip-wrap[data-role="coo"] { --wk-chip-accent: var(--dsw-static-green-500); }
.wk-role-chip-wrap[data-role="cfo"] { --wk-chip-accent: var(--dsw-static-blue-600); }
.wk-role-chip-wrap[data-role="cmo"] { --wk-chip-accent: var(--dsw-static-deepseek-600); }
.wk-req-chip-wrap {
  display: inline-flex;
  align-items: center;
  vertical-align: baseline;
}
.wk-resource-pane {
  display: flex;
  flex-direction: column;
  gap: 14px;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  box-sizing: border-box;
  padding: 14px 16px;
  color: var(--dsw-alias-label-primary);
}
.wk-resource-header {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
.wk-resource-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}
[data-company-resource="role"] .wk-resource-title-row {
  justify-content: flex-start;
}
.wk-resource-title {
  margin: 0;
  font-size: 15px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-resource-badges {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}
.wk-resource-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}
.wk-resource-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wk-resource-summary {
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: var(--dsw-alias-label-secondary);
}
.wk-resource-drafts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.wk-resource-draft-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.wk-role-motions {
  gap: 6px;
}
.wk-role-motion-row {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  padding: 8px 10px;
  border-color: var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.wk-role-motion-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.wk-role-motion-head > .wk-meta {
  flex: none;
  white-space: nowrap;
}
.wk-role-motion-slug {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
  min-width: 0;
}
.wk-resource-preview {
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
}
.wk-resource-preview [data-markdown-variant='compact'],
.wk-hover-preview [data-markdown-variant='compact'] {
  color: var(--dsw-alias-label-primary);
}
.wk-role-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-brand-primary);
  font-size: 12px;
  font-weight: 500;
  flex: none;
}
.wk-role-avatar[data-role='ceo'] {
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-label-primary-inverted);
}
.wk-role-avatar[data-role='cfo'] {
  background: var(--dsw-static-blue-600);
  color: var(--dsw-static-neutral-00);
}
.wk-role-avatar[data-role='coo'] {
  background: var(--dsw-static-green-500);
  color: var(--dsw-static-neutral-1000);
}
.wk-role-avatar[data-role='vp-eng'] {
  background: var(--dsw-static-amber-500);
  color: var(--dsw-static-neutral-1000);
}
.wk-role-avatar[data-role='vp-sales'] {
  background: var(--dsw-static-red-600);
  color: var(--dsw-static-neutral-1000);
}
.wk-role-avatar[data-role='cmo'] {
  background: var(--dsw-static-deepseek-600);
  color: var(--dsw-static-neutral-00);
}
.wk-session-pulse {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 8px;
  padding: 4px 0;
  font-size: 12px;
  color: var(--dsw-static-neutral-00);
}
.wk-session-pulse .wk-role-badge[data-wk-role='ceo'] {
  background: var(--dsw-static-neutral-00);
  color: var(--dsw-static-neutral-bluish-1000);
}
.wk-session-pulse .wk-session-pulse-tag-outline[data-tone='outline'] {
  color: var(--dsw-static-neutral-bluish-300);
  border-color: var(--dsw-static-neutral-bluish-600);
}
.wk-session-pulse [data-tone='info'] {
  color: var(--dsw-static-deepseek-300);
  background: color-mix(in srgb, var(--dsw-static-deepseek-400) 16%, transparent);
}
.wk-session-pulse-id {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.wk-session-pulse-role {
  font-weight: 500;
  color: var(--dsw-static-neutral-00);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wk-session-pulse-tags {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  flex: 0 1 auto;
}
.wk-search-bar {
  width: 100%;
  margin: 6px 0 8px;
}
.wk-search-bar > *,
.wk-search-bar input {
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}
.wk-row-link {
  background: transparent;
  border: 0;
  padding: 0;
  font: inherit;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  text-align: left;
}
@media (hover: hover) {
  .wk-row-link:hover {
    color: var(--dsw-alias-brand-primary);
    text-decoration: underline;
  }
}
.wk-hover-preview {
  max-width: 280px;
  max-height: 260px;
  overflow: auto;
  overflow-wrap: anywhere;
  font-size: 12px;
  line-height: 1.5;
}
.wk-delegation-flow-row[data-clickable="true"] {
  cursor: pointer;
  border-radius: var(--dsw-radius-sm);
  padding: 3px 6px;
}
@media (hover: hover) {
  .wk-delegation-flow-row[data-clickable="true"]:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.wk-delegation-flow-row[data-selected="true"] {
  background: var(--dsw-alias-interactive-bg-active);
  outline: 1px solid var(--dsw-alias-border-l2);
}
.wk-delegation-flow-row[data-clickable="true"]:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.wk-node[data-task-id] {
  cursor: pointer;
}
.wk-node[data-task-id]:focus-visible .wk-dag-card {
  stroke: var(--dsw-alias-brand-primary);
  stroke-width: 2;
}
/* 依赖链高亮淡化：同完成态降透明（L255），必须落在不被 wk-node-in 动画的子元素上，
   否则 animation-fill-mode: both 终态 opacity:1 会覆盖普通作者声明。 */
.wk-node[data-dimmed='true'] .wk-dag-card,
.wk-node[data-dimmed='true'] .wk-dag-node {
  opacity: 0.28;
}
.wk-edge[data-dimmed='true'] {
  stroke-opacity: 0.28;
}
.wk-resource-checks {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.wk-resource-check-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.wk-resource-check-result {
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}
.wk-node[data-selected="true"] .wk-dag-card {
  stroke: var(--dsw-alias-brand-primary);
  stroke-width: 1.5;
}
.wk-edge[data-highlighted="true"] {
  stroke-width: 2;
}
.wk-dag-detail-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
}
.wk-dag-detail-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
:root[data-platform="darwin"] .wk-hq-header {
  padding-top: calc(14px + var(--dsh-frame-top-clearance, 0px));
}
.wk-hq-header-inner {
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.wk-hq-container {
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
}
.wk-hq-overview-stack,
.wk-hq-archive-stack {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.wk-hq-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.wk-hq-section-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.wk-hq-section-title {
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-hq-exec-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.wk-hq-exec-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
  min-width: 0;
}
.wk-hq-exec-head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.wk-hq-exec-id {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
}
.wk-hq-exec-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wk-hq-exec-charter {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
  flex: 1 1 auto;
}
.wk-hq-exec-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.wk-hq-starters-details {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.wk-hq-starters-summary {
  cursor: pointer;
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}
.wk-hq-starter-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.wk-hq-starter-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
  min-width: 0;
}
.wk-hq-starter-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-hq-starter-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
  flex: 1 1 auto;
}
.wk-hq-starter-foot {
  display: flex;
  justify-content: flex-start;
  padding-top: 2px;
}
@media (max-width: 980px) {
  .wk-hq-exec-grid,
  .wk-hq-starter-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 620px) {
  .wk-hq-exec-grid,
  .wk-hq-starter-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
/* BUG-551：多实例探活横幅从贴顶内联样式迁入令牌化浮层——不再遮挡侧栏开关/品牌栏/顶栏，
   前景用 label-primary 保证浅色与深色下均 >= 4.5:1，pointer-events: none 让它不可能拦截点击。 */
#dsh-instance-guard-banner {
  position: fixed;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  z-index: 900;
  box-sizing: border-box;
  max-width: min(560px, calc(100vw - 32px));
  padding: 8px 14px;
  border: 0.5px solid var(--dsw-alias-state-warn-primary);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
  pointer-events: none;
}

/* BUG-570 & BUG-614：侧栏树接入 roving tabindex 后的焦点环与仅键盘模态下的行动作显形。
   必须受 html[data-input-modality='keyboard'] 门控并同步隐藏 _rowResting，
   否则鼠标点击会话行时 _rowActions 与置顶图钉/时间戳重影。 */
[data-company-kbd-tree] [role='treeitem']:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -2px;
  border-radius: var(--dsw-radius-xs);
}
html[data-input-modality='keyboard'] [data-company-kbd-tree] [role='treeitem']:focus-within [class*='_rowActions'] {
  display: inline-flex;
}
html[data-input-modality='keyboard'] [data-company-kbd-tree] [role='treeitem']:focus-within [class*='_rowResting'] {
  display: none;
}

/* BUG-586：0.2.2 ui-settings-general 已重写为 4-child CSS Grid 并自带 <=767px 响应式导航，退役 0.2.1 遗留的 BUG-571 覆写。 */

/* 精选公司角色选择器（ui-slots priority: -1 遮蔽接管 conversation.hero.agentPreset / header / settings） */
.wk-preset-menu-anchor {
  min-width: 54px;
  max-width: 100%;
}
.wk-preset-seat {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: min(100%, 260px);
  min-height: 28px;
  padding: 0 8px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}
@media (hover: hover) {
  .wk-preset-seat:not(:disabled):hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.wk-preset-seat[aria-expanded='true'] {
  background: var(--dsw-alias-interactive-bg-hover);
}
.wk-preset-seat:disabled {
  cursor: default;
  color: var(--dsw-alias-label-dimmed);
}
.wk-preset-seat-icon {
  flex: none;
  color: var(--dsw-alias-label-primary);
}
.wk-preset-seat-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wk-preset-seat-chevron {
  flex: none;
  color: var(--dsw-alias-label-caption);
}
.wk-preset-menu-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  max-width: 300px;
}
.wk-preset-menu-item-head {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.wk-preset-menu-item-name {
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.wk-preset-menu-item-desc {
  font-size: 12px;
  line-height: 16px;
  color: var(--dsw-alias-label-caption);
  white-space: normal;
  overflow-wrap: anywhere;
}
.wk-preset-header-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 200px;
  height: 22px;
  padding: 0 4px 0 0;
  border-radius: var(--dsw-radius-xs);
  background: var(--dsw-alias-interactive-bg-hover);
  font-size: 12px;
  line-height: 22px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wk-preset-header-icon {
  flex: none;
  opacity: 0.7;
}
.wk-preset-header-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
@container (max-width: 540px) {
  .wk-preset-header-label {
    padding: 0 4px;
  }
  .wk-preset-header-text {
    display: none;
  }
}
.wk-preset-settings {
  display: grid;
  gap: 12px;
  min-width: 0;
  container-type: inline-size;
}
.wk-preset-settings-title {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-preset-settings-intro {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.wk-preset-settings-error {
  margin: 0;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-state-error-primary);
  border-radius: var(--dsw-radius-sm);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
  overflow-wrap: anywhere;
}
.wk-preset-settings-empty {
  margin: 0;
  font-size: 13px;
  color: var(--dsw-alias-label-secondary);
}
.wk-preset-settings-list {
  display: grid;
  gap: 8px;
  list-style: none;
  margin: 0;
  padding: 0;
  min-width: 0;
}
.wk-preset-settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  min-width: 0;
}
.wk-preset-settings-row.is-default {
  border-color: var(--dsw-alias-brand-primary);
}
.wk-preset-settings-meta {
  display: grid;
  gap: 4px;
  flex: 1 1 auto;
  min-width: 0;
}
.wk-preset-settings-head {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.wk-preset-settings-name {
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.wk-preset-settings-desc {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.wk-preset-settings-group {
  margin-top: 4px;
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.wk-preset-settings-action {
  flex: none;
}
@container (max-width: 420px) {
  .wk-preset-settings-row {
    flex-direction: column;
    align-items: stretch;
  }
  .wk-preset-settings-action {
    align-self: flex-start;
  }
}
@media (max-width: 640px) {
  .wk-preset-settings-row {
    flex-direction: column;
    align-items: stretch;
  }
  .wk-preset-settings-action {
    align-self: flex-start;
  }
}

/* V6.5 Slice 2：1 行委派事件胶囊、互斥 32px 会审丝带、今日案头与单一纵轴本案现场 */
.wk-flex-spacer {
  flex: 1 1 auto;
  min-width: 0;
}
.wk-role-badge-xs {
  width: 14px;
  height: 14px;
  font-size: 9px;
  line-height: 14px;
}
.wk-delegation-capsule {
  padding: 5px 10px;
  border-width: 0.5px;
  border-radius: var(--dsw-radius-md);
}
.wk-delegation-capsule .wk-delegation-head {
  min-height: 24px;
  gap: 6px;
}
.wk-delegation-capsule .wk-delegation-trigger {
  min-width: 0;
  gap: 6px;
  flex-wrap: nowrap;
}
.wk-delegation-inline-title {
  min-width: 0;
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 400;
  color: var(--dsw-alias-label-secondary);
}
.wk-delegation-duration {
  flex: none;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
}
.wk-delegation-body {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.wk-huddle-ribbon {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  box-sizing: border-box;
  width: calc(100% - 2 * var(--dsh-composer-side-clearance, 0px));
  max-width: min(var(--dsh-composer-card-max-width, var(--dsh-chat-content-width, 760px)), calc(100% - 2 * var(--dsh-composer-side-clearance, 0px)));
  margin: 0 auto;
  min-height: 32px;
  padding: 4px 10px;
  border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
  min-width: 0;
}
.wk-huddle-main {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
}
.wk-huddle-label {
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wk-huddle-elapsed {
  flex: none;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
}

.wk-guide-callout,
.wk-guide-day0 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
}
.wk-guide-day0-text {
  flex: 1 1 160px;
  min-width: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.wk-guide-deliverables {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wk-guide-deliverable-row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  padding: 7px 10px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) {
  .wk-guide-deliverable-row:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.wk-guide-deliverable-slug {
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.wk-guide-deliverable-summary {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.wk-guide-footer {
  margin-top: auto;
  padding-top: 8px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
.wk-guide-tool-muted {
  color: var(--dsw-alias-label-secondary);
  font-weight: 400;
}

.wk-ops-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex: none;
  padding: 10px 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
}
.wk-ops-head-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.wk-ops-title {
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
}
.wk-ops-status-line {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
}
.wk-ops-elapsed {
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
}
.wk-ops-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 10px 12px 16px;
}
.wk-ops-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.wk-ops-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.wk-ops-section-title {
  margin: 0;
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.wk-ops-seat-list,
.wk-ops-draft-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wk-ops-seat-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  min-width: 0;
}
.wk-ops-seat-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.wk-ops-seat-identity {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.wk-ops-seat-name {
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.wk-ops-seat-mode {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
.wk-ops-seat-task {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.wk-ops-seat-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}
.wk-ops-draft-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  text-align: left;
  cursor: pointer;
  min-width: 0;
}
@media (hover: hover) {
  .wk-ops-draft-row:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.wk-ops-draft-name {
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wk-ops-draft-slug {
  flex: none;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  max-width: 45%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wk-ops-details {
  border-top: 0.5px solid var(--dsw-alias-border-l2);
  padding-top: 8px;
}
.wk-ops-details-summary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  list-style: none;
}
.wk-ops-details-summary::before {
  content: '\\25B8';
  font-size: 10px;
  line-height: 1;
  transition: transform 0.15s ease;
}
details[open] > .wk-ops-details-summary::before {
  transform: rotate(90deg);
}
.wk-ops-details-summary::-webkit-details-marker {
  display: none;
}
.wk-ops-draft-item {
  display: flex;
  min-width: 0;
}
.wk-ops-draft-item > .wk-ops-draft-row {
  width: 100%;
}
.wk-ops-details-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 10px;
}
.wk-ops-dag-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* V6.5 Slice 3：董事会双闸决策桌、红线标尺、缺料恢复、阅卷溯源与紧凑回合尾 */
.wk-decision-desk {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: calc(100% - 2 * var(--dsh-composer-side-clearance, 0px));
  max-width: min(var(--dsh-composer-card-max-width, var(--dsh-chat-content-width, 760px)), calc(100% - 2 * var(--dsh-composer-side-clearance, 0px)));
  max-height: min(68vh, 520px);
  overflow: hidden;
  box-sizing: border-box;
  margin: 6px auto 12px;
  padding: 12px 14px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
}
.wk-decision-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  overflow-y: auto;
  flex: 1 1 auto;
}
.wk-decision-desk-minimized,
.wk-signoff-composer-minimized {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 12px;
  max-height: none;
}
.wk-decision-mini-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1 1 auto;
}
.wk-decision-mini-title {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wk-decision-mini-draft {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.wk-decision-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.wk-decision-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}
.wk-decision-head-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
}
.wk-decision-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-decision-question {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.5;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.wk-decision-metrics,
.wk-signoff-ruler {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-base);
}
.wk-decision-metric-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.wk-decision-metric-label,
.wk-signoff-ruler-label {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}
.wk-decision-metric-actual,
.wk-signoff-ruler-actual {
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
.wk-decision-stances {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(176px, 1fr));
  gap: 8px;
}
.wk-decision-stance-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-base);
}
.wk-decision-stance-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}
.wk-decision-stance-role {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-role-chip-mini {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 18px;
  padding: 0 5px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-xs);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 10px;
  font-weight: 500;
}
.wk-role-chip-mini[data-role='ceo'] {
  background: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-layer-1);
  border-color: transparent;
}
.wk-role-chip-mini[data-role='cfo'] {
  background: var(--dsw-static-blue-600);
  color: var(--dsw-static-neutral-00);
  border-color: transparent;
}
.wk-role-chip-mini[data-role='coo'] {
  background: var(--dsw-static-green-500);
  color: var(--dsw-static-neutral-1000);
  border-color: transparent;
}
.wk-role-chip-mini[data-role='vp-eng'] {
  background: var(--dsw-static-amber-500);
  color: var(--dsw-static-neutral-1000);
  border-color: transparent;
}
.wk-role-chip-mini[data-role='vp-sales'] {
  background: var(--dsw-static-red-600);
  color: var(--dsw-static-neutral-1000);
  border-color: transparent;
}
.wk-role-chip-mini[data-role='cmo'] {
  background: var(--dsw-static-deepseek-600);
  color: var(--dsw-static-neutral-00);
  border-color: transparent;
}
.wk-decision-stance-summary {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.wk-decision-notes {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.wk-decision-options {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wk-decision-option-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) {
  .wk-decision-option-btn:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.wk-decision-option-btn[data-selected='true'] {
  border-color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.wk-decision-option-label {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-decision-option-desc {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.4;
}
.wk-decision-custom-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wk-decision-custom-label {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}
.wk-decision-custom-input {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 7px 9px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.45;
  resize: vertical;
}
.wk-decision-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.wk-decision-stepper {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.wk-decision-hint {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}
.wk-tabular {
  font-variant-numeric: tabular-nums;
}
.wk-recovery-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
}
.wk-recovery-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.wk-recovery-title {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-recovery-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
  color: var(--dsw-alias-label-secondary);
}
.wk-recovery-list {
  margin: 0;
  padding-left: 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wk-recovery-item {
  font-size: 12px;
  color: var(--dsw-alias-label-primary);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.wk-recovery-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.wk-dossier-exec-summary {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-base);
}
.wk-dossier-check-list {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wk-dossier-check-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
}
.wk-dossier-check-name {
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-dossier-citations,
.wk-dossier-switcher {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.wk-dossier-citation-highlight {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-base);
}
.wk-dossier-citation-excerpt {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-family: inherit;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-primary);
}
.wk-dossier-tech-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
}
.wk-turn-tail-compact {
  padding: 6px 10px;
  gap: 8px;
  border-radius: var(--dsw-radius-md);
}
.wk-turn-tail-compact-copy {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}

/* ── V6.5 Slice 4 · 董事长早报总部 HQ、底牌红线与原位一句话立规矩 ── */
.wk-hq-header-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.wk-hq-workspace-pill {
  padding: 2px 8px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-base);
}
.wk-hq-day0-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 12px 14px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-base);
}
.wk-hq-day0-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1 1 280px;
}
.wk-hq-day0-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.wk-hq-day0-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.wk-hq-exec-tags {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.wk-hq-charter-stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.wk-hq-kv-list {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wk-hq-kv-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  font-size: 13px;
}
.wk-hq-kv-row dt {
  color: var(--dsw-alias-label-secondary);
  font-weight: 400;
  flex-shrink: 0;
}
.wk-hq-kv-row dd {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
  text-align: right;
  overflow-wrap: anywhere;
}
.wk-hq-card-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}
.wk-hq-policy-list {
  list-style: none;
  margin: 4px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wk-hq-policy-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-base);
  font-size: 12.5px;
  line-height: 1.45;
}
.wk-hq-policy-label {
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-hq-policy-detail {
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.wk-hq-rule-entry {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wk-hq-rule-verify-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-base);
}
.wk-hq-rule-verify-form > :first-child {
  flex: 1 1 140px;
  min-width: 0;
}
[role='dialog'].wk-coaching-modal {
  max-height: 100%;
  display: flex;
  flex-direction: column;
}
[role='dialog'].wk-coaching-modal .wk-coaching-modal-content {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
.wk-coaching-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.wk-coaching-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wk-coaching-label {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wk-coaching-detail-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wk-coaching-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  flex-wrap: wrap;
}
.wk-coaching-footer-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 红区外挂登记（V6.5 Slice 1 + BUG-587，详见 docs/contracts/client-ui.md §3）：
 * ① 隐藏公司会话底部 ContextMeter token 占比环；
 * ② 隐藏 ModelSelect 按钮外置英文思考力度尾标（点击展开后的二级「模型/思考力度」选单保持完整可用）。
 * 作用域严格收窄到单个公司会话面板 [data-conversation-content]，绝不经 :root[data-wk-role] 泄漏到分屏 standard 会话。
 * 退役条件：上游为 ContextMeter 与 ModelSelect.triggerEffort 提供官方配置开关或槽位遮蔽。 */
[data-conversation-content][data-company-role] [data-composer-dock] > span:has(> button[aria-haspopup='dialog']),
[data-conversation-content]:has([data-company-preset-seat] [data-wk-role]) [data-composer-dock] > span:has(> button[aria-haspopup='dialog']) {
  display: none;
}
[data-conversation-content][data-company-role] [data-composer-card] button[aria-haspopup='menu'] > span[class*='_triggerEffort'],
[data-conversation-content]:has([data-company-preset-seat] [data-wk-role]) [data-composer-card] button[aria-haspopup='menu'] > span[class*='_triggerEffort'] {
  display: none;
}
`

/**
 * 将单个会话面板 `[data-conversation-content][data-conversation-session]` 与公司角色绑定（BUG-587），
 * 取代全局 `:root[data-wk-role]`，避免分屏中的非公司 `standard` 会话被公司级 CSS 误伤。
 */
export function syncConversationPaneRole(
  sessionId: string,
  role: string | null | undefined,
  doc: Document | undefined = typeof document === 'undefined' ? undefined : document,
): void {
  if (!doc || sessionId === '') return
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-conversation-content][data-conversation-session]'))) {
    if (el.getAttribute('data-conversation-session') !== sessionId) continue
    if (typeof role === 'string' && isRoleId(role)) {
      el.dataset.companyRole = role
    } else {
      delete el.dataset.companyRole
    }
  }
}

/** 清理全部会话面板上的 `data-company-role` 标记（插件卸载/HMR dispose 时调用）。 */
export function clearConversationPaneRoles(
  doc: Document | undefined = typeof document === 'undefined' ? undefined : document,
): void {
  if (doc === undefined) return
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-conversation-content][data-company-role]'))) {
    delete el.dataset.companyRole
  }
}


/**
 * 注入本次挂载拥有的样式表；非浏览器环境返回空清理函数。
 * @returns 只移除本次注入节点的 disposer，交由 ctx.effect 管理。
 */
export function installStyles(): () => void {
  if (typeof document === 'undefined') return () => {}
  const style = document.createElement('style')
  style.dataset.companyPack = 'styles'
  style.textContent = CSS
  document.head.append(style)
  return () => { style.remove() }
}


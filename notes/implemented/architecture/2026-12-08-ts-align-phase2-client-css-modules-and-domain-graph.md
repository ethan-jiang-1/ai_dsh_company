# Agent Note: Client CSS Modules（lightningcss）与 Layer 0 域分层零环收口

Status: implemented

> Owns: `packages/company-pack/src/client/contract/global-style-mount.ts#installGlobalStyles`
> Pin: `checks/gates/src-layering.mjs`
> Supersedes: 无

## 问题

阶段 2 改造前，[client-ui.md](../../../docs/contracts/client-ui.md) 下的前端代码存在两项结构债务：
1. 原 `src/client/ui/styles.ts` 单体膨胀至 3,374 行，将全局宿主选择器与 20 余组组件样式混在 JS 字符串中手写注入，`tsdown.config.ts` 未接入 `*.module.css` 与 `data-plugin` 统一样式卸载生命周期，且 `tools/lib/core/client-bundle.mjs` 构建指纹仅扫描 `.ts`/`.tsx` 而漏掉 `.css`；
2. `src/client/` 下 9 个平级域存在 151 条跨兄弟域引用与 10 对双向导入环（以临时白名单冻结），各域组件、数据钩子与注册表高度耦合。

## 决定

在零修改 `vendor/dsh/` 前提下，将 `src/client/` 收敛为与 DSH 上游一致的三层结构与 CSS Modules 构建管线：
1. **CSS Modules + 全局边界**：[tsdown.config.ts](../../../packages/company-pack/tsdown.config.ts) 在 client 构建半启用 `lightningcss`（`cssModules: { pattern: '[hash]_[local]' }`、`sourcemap: false` 防 BUG-220），为全部注入 `<style>` 打上 `data-plugin="dsh-company-pack"` 与 `data-plugin-css` 供 `entry-lifecycle.ts` `removeOwnedStyles` 热卸载；[client-bundle.mjs](../../../tools/lib/core/client-bundle.mjs) 将 `.css` 纳入构建 SHA-256 指纹。
2. **Layer 0 契约下沉 + 跨域清零**：抽离 `src/client/contract/` 作为 Layer 0 共享基座（纯接口、`cx` 合并器、`RoleBadge`/`PanelFrame`/`tab-icons`、`global-style-mount`、`pane-role`、`scoped-store`、`workshop-sessions` 等横切原语，同时吸收 `read-limits.ts`/`team-tool-keys.ts` 与原 `data/`、`presence/` 共享模块；跨端纯逻辑仍留在 `src/lib/`）；`cultivation/`、`preset-picker/`、`startup/`、`tabs/`、`ui/`、`ux/`、`wiring/` 等 7 个互斥业务域仅依赖 `contract/` 与 `src/lib/`，跨兄弟域调度通过回调/句柄由 Layer 2 `src/client/index.ts` 装配，清零全部 151 条跨域边与 10 对双向环并永久删空 `src-layering` 豁免表。
3. **样式拆解**：全局宿主选择器、`:root`、`@keyframes` 与防泄漏规则迁至 [global.css](../../../packages/company-pack/src/client/ui/global.css)，由 `global-style-mount.ts` 安装并同步保留 `data-company-pack="styles"` 与 `data-plugin="dsh-company-pack"`；组件私有 `.wk-*` 类拆入 29 份域级 `*.module.css` 并改由 `cx(s['wk-...'])` 引用；删除单体 `styles.ts` 与 `company-static-audit.mjs` 的 `styles.ts` 特判（历史 Note [2026-11-26-dsh-native-ux-upgrade](2026-11-26-dsh-native-ux-upgrade.md) 与 [2026-12-03-hero-headline-brand-customization](../feature/2026-12-03-hero-headline-brand-customization.md) 同 diff 更新样式指针）。

## 备选方案

- **仅靠规则继续维护 `ui/styles.ts` 字符串拼接**：无法获得 `lightningcss` 作用域隔离、`*.module.css` 静态可追溯性与热重装清理保障，也无法剪断对 `ui/` 的集中耦合，予以否决。
- **CSS Modules 改用纯粹短哈希类名（去掉 `_[local]`）**：会直接破坏 [browser-audit.mjs](../../../tools/lib/probe/browser-audit.mjs) 与布局审计脚本通过 `[class*="wk-"]` 泛化扫查对比度/溢出的机制（注意 `[hash]_[local]` 下划线需用 `/(?:^|[\s_])wk-/` 匹配而非 `\bwk-`），予以否决。
- **启用 CSS/JS `sourcemap: true`**：违背 BUG-220 产物约束，会在发包物带入 `.map` 文件，予以否决。

## 后果

- **买到**：`src/client/` 跨兄弟域依赖与环依赖永久清零并受硬门禁锁定；样式作用域隔离、HMR 卸载完备，且改动任何 `.css` 未重编即被构建指纹守卫拦住。
- **付出**：维护浏览器审计探针与 DOM 查询测试时，须通过对应 `*.module.css` 映射或 `[class*="wk-..."]`（加下划线词界正则）匹配类名前缀，不可硬编码裸 `.wk-*` 类选择器。

## 验证

- **域分层与禁环守卫**：`checks/gates/src-layering.mjs`（实测向任意 `src/client/` 业务域加入跨兄弟域 `import` 或两文件互导环即阻断）。
- **CSS 指纹与打包产物**：`tools/lib/core/client-bundle.mjs`（由 `checks/lanes/client-load.entry.mjs` 与 `checks/lanes/ui-scene.entry.mjs` 消费）及 `tests/tools/client-bundle.spec.ts`（改动任意 `.css` 而未重跑 `node tools/dev/build-client.mjs` 即报 `stale`；`lib/` 无 `.map`）。
- **样式生命周期、CSS 不变量与热卸载**：`tests/client/contract/global-style-mount.spec.ts`、`tests/client/ui/style-lifecycle.spec.ts`（直接运行 `packages/company-pack/tsdown.config.ts` 的 3 枚 CSS 内联插件并调用 `vendor/dsh/packages/client/modules/src/client/entry-lifecycle.ts` `removeOwnedStyles('dsh-company-pack')`）、`tests/client/ui/client-css.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts` 与 `checks/lanes/client-load.entry.mjs`（真浏览器验证 `style[data-plugin="dsh-company-pack"]`；移除 `data-plugin` 标或破坏 `removeOwnedStyles` / CSS 规则即红）。
- **浏览器双主题对比度与真挂载**：`tests/tools/browser-audit.spec.ts` 与隔离态 `checks/lanes/ui-scene.entry.mjs`（覆盖 `[hash]_[local]` 下 `[data-tone]` 对比度、`--audit-layout --slash-check` 及 `--seeded` 纵滚与双语开关）。

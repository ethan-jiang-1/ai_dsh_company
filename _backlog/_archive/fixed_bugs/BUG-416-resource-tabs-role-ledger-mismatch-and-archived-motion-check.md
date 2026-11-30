---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-416：高管档案漏全部「全员六人」动议、倒取最老 8 条且跨工作区串台；动议卷宗检核对归档与带前缀 `dir` 必误报失败

> 严重级别：P1（核心资源协议数据失真与功能必败：实盘约 40% 全员动议在高管档案中凭空消失、列表永显最老 8 条且切换工作区复用旧缓存导致点开 404；动议卷宗对归档动议与带根前缀目录点检核必报假错）｜发现：2026-11-28｜状态：已修（`1a73a218`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **高管档案（`RoleProfileTab` / `company-role://`）四重数据失真**：
   - 台账实盘按 `ledger-participation` 门禁将全员参与动议记作 `全员六人` / `全员五人`，但高管档案仅按 `roleId` 子串匹配，**6 位高管全部丢失所有全员动议**（实盘 84 行中约 21 行全员动议消失）；
   - 台账新动议追加在文件末尾，`RoleProfileTab` 直接 `.slice(0, 8)` 而未倒序，**「近期参与动议」永远只展示最早的 8 条历史动议**；
   - 资源 URI `dsh-resource://company-role/<roleId>` 不含 `sessionId` / 工作区且 `keepMounted: true` 长期 pin：在工作区 A 打开过 `@ceo` 后切工作区 B 再开 `@ceo`，直接复用工作区 A 的陈旧快照，点击动议以工作区 B 的 `sessionId` 去查工作区 A 的 slug 必报「未找到对应的动议卷宗」；
   - 异步读取台账期间（`snap.status === 'loading'`）先错误闪出「当前工作区暂无该角色的动议记录」。
2. **动议卷宗（`MotionDossierTab` / `company-motion://`）规范检核假失败与空卡**：
   - 已归档动议（`root === '.dsh-company/deliverables-archive'`）仍暴露 `/req` / `/prd` / `/delivery` 检核按钮，点击后 Host `resolveDeliverablePath` 只查活跃目录 `.dsh-company/deliverables/<slug>`，必误报缺文件或查错同名活跃目录；
   - 当 `catEntry.dir` 带根前缀（如 `.dsh-company/deliverables/2026-11-28-foo`）时原样传给 `checkDir`，撞上 `deliverable-path.ts:16` 单段正则 `SLUG` 必报非法目录名；
   - `commands.execute` 返回 `ok: true, value: undefined` 时显示无原因文本的空黄色「待补齐」结果卡。

## 运行面

- **面 = client**：
  - [company-resources.tsx](../../../packages/company-pack/src/client/ux/company-resources.tsx#L108-L118,L181-L192,L236-L266,L354,L400-L402,L518-L535,L601-L608,L636,L654-L711)
  - 对照 Host 契约：[deliverable-path.ts](../../../packages/company-pack/src/host/commands/deliverable-path.ts#L16,L33-L44)

## 复现

```sh
pnpm test tests/client/ux/company-resources.spec.ts
```

实盘台账 `company-workspace/.dsh-company/kb/motion-ledger.md` 中全员动议记为 `全员六人`/`全员五人` 且按时间正序追加；上游 `vendor/dsh/packages/client/resources/src/client/resources.ts:158-168` 按 URI 缓存并复用 pin 住的资源。

## 根因与证据

1. [company-resources.tsx](../../../packages/company-pack/src/client/ux/company-resources.tsx#L676-L682)：`row.roles.replace(/[-_\s]/g, '').toLowerCase().includes(token)` 既未识别 `全员` / `all` 参与标记，又对正序数组直接 `.slice(0, 8)`（应取最新 8 条倒序）；`companyRoleAddress(roleId)` 未绑定 `sessionId`（或未随会话/工作区刷新）；第 400 行未判断 `snap.status === 'loading'`。
2. [company-resources.tsx](../../../packages/company-pack/src/client/ux/company-resources.tsx#L636)：将未剥根前缀的 `catEntry.dir` 赋给 `data.dir`，且未将 `archived: boolean` 透传至 `MotionDossierTab` 以禁用/提示归档动议不适用活跃目录检核；[L529-L530](../../../packages/company-pack/src/client/ux/company-resources.tsx#L529-L530) 命令未命中时返回空串 `text: ''`。

## 失败类与同类排查

- **失败类**：资源地址缺少工作区维度引起跨盘缓存串台；列表匹配/排序与真实台账格式合同脱节；前端调用 Host 命令未对齐路径参数约束。
- **同类排查**：检查同文件 `company-motion://` URI 已带 `session/<sid>/<slug>`（无跨盘串台），仅 `company-role://` 缺失会话维度。

## 已修判定

- `RoleProfileTab` 识别 `全员`（`全员六人`/`全员五人`/`all`）参与行、按最新倒序取最近 8 条、在 URI 中带入会话/工作区作用域（兼容旧无 sessionId 格式回落）并正确渲染 `loading` 态；
- `MotionDossierTab` 将 `dir` 规范化为单段目录名供 `/req`/`/prd`/`/delivery` 检核、对归档动议禁用活跃目录检核并给出可读说明、对命令未命中/空回执展示本地化不可用说明；
- 在 `tests/client/ux/company-resources.spec.ts` 补齐全部场景先红后绿回归。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-resources.tsx` · `packages/company-pack/src/client/ux/register-s3-ux.ts` · `packages/company-pack/src/client/ux/company-user-text.tsx` · `packages/company-pack/src/client/index.ts` · `packages/company-pack/src/client/locales.ts` · `tests/client/ux/company-resources.spec.ts`
- 红：`pnpm -s exec vitest run tests/client/ux/company-resources.spec.ts` 失败（`company-role://` 不带会话作用域且漏匹配「全员」并只取最老 8 条、`loading` 态误闪空态、`archived` 动议可点活跃目录检核、`dir` 未剥根前缀、空回执缺说明）。
- 绿：`pnpm -s exec vitest run tests/client/ux/company-resources.spec.ts` 6/6 通过，`pnpm typecheck` / `pnpm lint` / `pnpm dup` 均通过。
- 提交：commit 1a73a218

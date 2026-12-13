# Agent Note: 界内 host/人所有的权威文件不由模型写，派生索引读面必须对账

Status: implemented

> Owns: `packages/company-pack/src/host/ledger/catalog-state.ts#readCatalogState`
> Pin: `tests/host/fs/workspace-fence.spec.ts`
> Supersedes: 无

> （2026-12-14）

## 问题

工作区围栏此前只判「界内/界外」，不区分界内文件归谁。四类后果在 2026-12-14 巡检中同时成立
（BUG-695/696/697/698）：

1. 角色写工作区根 `AGENTS.md`/`CLAUDE.md`：vendor `agent-instructions` 把它当持久 baseline 注入
   后续会话（自注入提示词，可诱导读凭据/越权）；
2. 角色写 `.dsh-company/overrides/AGENTS.md`：`readHandbook` 把它注入**全部**公司角色的 system prompt
   （跨角色持久注入）；
3. 角色写 `.dsh-company/startup.json` 的 `wiki`：围栏把它加进只读白名单，指向另一块公司盘即可读
   其 `.dsh-company/` 全树（读白名单由模型可写配置解除）；
4. 角色伪造 `.dsh-company/kb/deliverables-index.json` 的 `presented: true`：HQ/交付页按索引显示
   未呈递甚至不存在的成品为已呈递。

数据模型把 `overrides/` 与 `startup.json` 标为「人写」，把成品索引标为「派生、可删可重建」，但
没有机械面兑现——围栏的界内判据把它们与普通交付草稿一视同仁。

## 决定

1. **写面拒绝**：公司角色的 `write`/`edit`/`apply_patch` 落在 `anchor` 内的下列路径一律 deny：
   根 `AGENTS.md`/`CLAUDE.md`、`.dsh-company/overrides/**`、`.dsh-company/startup.json`、
   `.dsh-company/kb/deliverables-index.json`。人类编辑（外部编辑器）与 `/company-settings` 是唯一
   写通道；角色的普通工作区文件与 `.dsh-company/deliverables/**` 不受影响。
2. **读面对账**：`readCatalogState` 把 `presented: true` 与盘上 final.md 对账，文件不存在/不可读时
   规范化为 `null`（坏形状不冒充已呈递）；`presented: false` 与账本语义不变。
3. **跨盘只读仍受限**：即使外置 wiki 根是合法白名单，读取目标路径里出现 `.dsh-company` 段且不在
   本会话 anchor 内时一律 deny（不借 wiki 读别的公司盘）。

## 备选方案

- **给权威文件加「人写」来源标记/审批**：无法追溯历史文件（存量盘里已被模型写过的字节没有标记），
  且角色没有 shell 通道能产生可信标记，否。
- **只改读面（读时忽略覆盖/伪造）**：文件仍是模型可写，重启后 `readHandbook` 仍会把注入读回来，
  治标不治本，否。
- **把审计权威整体搬到 home 账本、客户端改走 RPC**：客户端当前直接读静态索引文本，改 RPC 面是
  一次更大的产品变更；本轮先用「写面拒绝 + 读面存在性对账」闭环，账本/RPC 收敛留作后续，否。
- **禁止工具参数里的冗余键**：DSH 工具参数是开放对象根（vendor schema），本包改不了；只能让守卫
  读全候选（见合规守卫 Note），否。

## 后果

- 买到：模型不能再用写工具制造持久提示注入、放宽自己的读白名单或伪造审计状态；派生索引不再被
  当成权威。
- 付出：角色改这些文件会被明确拒绝，需要人或 `/company-settings` 操作；这是产品授权面的收紧。
- 未覆盖：**已经**落在盘上的恶意 override / AGENTS.md 不会被自动清除——写面只防止再生成；存量
  注入需要人清理（本 Note 点名，不假装已清零）。成品索引仍是静态派生缓存：宿主在 boot/audit/present
  重建，运行中遗留/人工伪造的 `presented` 值可能显示到下一次重建；模型写已被围栏拒绝。
  `bundle.json` 已按 host 身份清单纳入写拒绝（复核补口），不在「模型可写」例外里。

## 验证

- 钉住它的检查：`tests/host/fs/workspace-fence.spec.ts`（四类权威文件写拒绝、`apply_patch` 同拒、
  present 只呈递本盘、wiki 跨盘 `.dsh-company` 读拒绝）· `tests/host/ledger/catalog.spec.ts`
  （伪造 `presented: true` 无 final.md 时读面降级）· `tests/host/prompt/handbook.spec.ts`
  （override 仍按人写文件注入，只是角色写不进去）。
- 红形态：把 `hostOwnedWorkspaceWrite` 从 `fenceVerdict` 摘掉，或让 `readCatalogState` 跳过
  final.md 对账，上述 spec 的写拒绝/伪造索引用例即红。

# Agent Note: 公司与红线的读—改—写往返契约

Status: implemented

> Owns: `packages/company-pack/src/lib/company/charter-docs.ts#extractPolicyDetailRaw`
> Pin: `tests/lib/company/charter-edit.spec.ts`
> Supersedes: 无

> 2026-12-31；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。

## 问题

12-31 走查发现同一条 `policy-lines.md` 原文的只读投影、编辑初值与写回不等价：只读把 `request_signoff` 收回成「高管双签」，编辑框却回吐 raw token；更严重的是 `line.detail` 是已去掉 `**` 的投影，走一遍「编辑 → 保存」会把 `**30%**` 的加粗永久抹掉，不改值也会。身份编辑还只发非空字段（时区无法清空、产品类型无「未设置」选项），而 `company.md` 的样例退场后，`formatCharterBodyForDisplay` 只在 `isSample=true` 才藏空骨架，导致「业务简介」露出 `公司身份（部署配置——出厂样例）`。证据见 research:ui-e2e-adjustment-audit 的 C2/C7/C8/C9。

## 决定

1. **编辑原片段，不拿投影回写**：新增 `extractPolicyDetailRaw(rawLine)` 取顶格单行红线的原文 detail（保留 `**`、反引号）；`HqCharterAndPolicyCards` 的 `policyDetailDraft` 初值改取它。`sanitizePolicyDetail` 只服务只读展示，CAS 仍以 `expectedRawLine` 为唯一身份。`hq.policy.casHint` 明说正在改原文说明。
2. **清空是显式 patch**：`submitCompanyEdit` 对比原字段，只在用户改动时发送该字段，空串传 `''`（后端 `patchCompanyIdentityScalars` 已支持）；产品类型菜单补「未设置」项，选中映射回 `''`。
3. **正文去骨架只看形状**：`formatCharterBodyForDisplay(bodyMarkdown)` 去掉 `isSample` 参数——只有标题、没有业务正文时，无论样本标记如何都返回空串（真实有 prose 的正文照常显示）。
4. **测试钉住往返**：不改保存与原行逐字节相同；改数字保留 `**`；清空时区/业务形态发送空串；样例退场后的空骨架不展示。

## 备选方案

- 继续编辑 `line.detail`，保存时用正则把 Markdown 加回来：只能遮一个测试样例，无法保住原文里任意合法强调/反引号，且会再次出现投影漂移。
- 把整份 `policy-lines.md` 换成 AST 编辑器：破坏既有 CAS 极窄写面与注释/排版保真，不在本轮。
- 在样例退场时直接重写 `company.md` 正文/删骨架：会改写用户文件正文，改成展示条件更窄且可逆。

## 后果

- 买到：编辑—保存—重载闭环可逆；读态仍不暴露内部词，编辑态明确是原文。
- 付出：编辑时用户会看到 raw `request_signoff`/Markdown 标记（已由 `casHint` 明示；读态不变）；`formatCharterBodyForDisplay` 的内部签名少了一个参数，外部调用需跟着改。

## 验证

- [`tests/lib/company/charter-docs.spec.ts`](../../../tests/lib/company/charter-docs.spec.ts)：`extractPolicyDetailRaw`、非样本空骨架；[`tests/lib/company/charter-edit.spec.ts`](../../../tests/lib/company/charter-edit.spec.ts)：原片段不改保存逐字节相同。
- [`tests/client/ux/company-hq-full-screen-ux.spec.ts`](../../../tests/client/ux/company-hq-full-screen-ux.spec.ts)：编辑框初值含 `**30%**`、清空时区与业务形态发送 `''`。
- 真窗复验：`edit value "项目毛利 < **30%** → …（走 \`request_signoff\`）。"`，`hint has raw true`；`pnpm verify` 的 `notes-format` / `backlog-liveness` 失败会拦文档或卡片的形状缺口。

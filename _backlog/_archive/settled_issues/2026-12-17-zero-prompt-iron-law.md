---
status: 已结
opened: 2026-12-17
---

# 推敲：零授权弹窗铁律——启动期与运行期默认不向用户要技术授权

> 状态：已结（2026-12-17） ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（无历史上下文独立盲审 PASS；首轮 3 blocker → 修平后复审 PASS）
>
> **结论/去向**：note — [2026-12-17-zero-prompt-iron-law](../../../notes/implemented/process/2026-12-17-zero-prompt-iron-law.md)

**问题与期望结果：** 用户令（2026-12-17）：插件启动与运行态过程中避免向用户弹授权卡——用户是业务负责人不是运维，英文权限卡一弹就慌；开发期维护会话也时不时撞到同类升级。期望：把散在各面的「零审批」碎片升格为一条命名的原则级铁律，写清三分边界（安装/启动/运行）、极端例外的合法形态、违例语义与棘轮，并由既有机械守卫钉住。owner 细节裁定权已获用户授权（「你是这个项目的owner，你来决定吧」）；其中「极端情况容许要授权」由 owner 落成**人知情例外**，防止例外变漏洞。

**当前情况：**

- 已有碎片（recon 2026-12-17）：[policy §P4](../../../docs/policy.md#p4-工具态与越界写入) 条4「零审批纪律」= 开发态纪律；条5「用户不裁决技术权限」= 产品面一句；Note [network-never-via-bash](../../../notes/implemented/process/2026-12-01-network-never-via-bash.md)（bash 触网 = danger-full-access 申请）与 [no-shell-product-surface](../../../notes/implemented/process/2026-12-01-no-shell-product-surface.md)（9 preset 不挂 `tool-bash`，Pin `tests/presets/network-channel.spec.ts`）；Note [plugin-inventory-read-path](../../../notes/implemented/process/2026-11-30-plugin-inventory-read-path.md)（`plugin_manager` 全 action 要审批，读走免审批通道）；P4 条1–3 重定向与 [demo-scenes](../../../docs/guides/demo-scenes.md) 零审批。角色可见文案已有两条对应规则（`content/AGENTS.md` 的 Evidence capability boundary 与 never ask the human to grant a technical permission）。
- **业务审批 ≠ 技术权限审批**：`request_signoff` / Inbox（[human-interface](../../../packages/company-pack/content/generic/human-interface.md)、`src/host/commands/signoff-tool.ts`、`src/client/ux/signoff-card.tsx`）是产品功能——业务签字走中文、有上下文、可拒绝、fail-closed 的产品化通道。铁律约束的是技术权限卡；这正是「极端情况容许要授权」的产品承载：极端情况的合法出口 = Inbox 请示/HITL，不是裸沙箱卡。
- 立卡时缺口：无总纲（各面各自为政，新面准入无判据）；极端例外形态未明文化（易被当漏洞）；违例语义（计划外弹卡 = 缺陷，材料性按 P1-B 判）未立。以上由本次落地闭合（见 `## 落地证据`）。

**未决问题：** 无——例外口径已裁（人知情两形态）。

**下一步：** 无（已落地归档；按 Note 与 §P4 执行）。

## 范围与排除项

- 不改 `vendor/dsh/`（P0）；不自建权限层/账号体系（[rejected](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)，方向一致：只消费 DSH 既有沙箱/审批语义）。
- 不动业务审批产品面（signoff/Inbox 的语义与实现不在本律约束内，也不在本卡改动面内）。
- 不新增 gate：产品面守卫 = 既有 `tests/presets/network-channel.spec.ts`（挂载 + 文案闭集）；开发面守卫 = P4 既有重定向纪律 + `DSH_ALLOW_UNCONFINED_DEV` 显式逃生门（人显式定档位）。
- 不改安装手册：安装期授权 = 用户在 Plugins 页主动操作，属合法形态②，已有文档承载。

## 已知与未决

- 历史 ADR 与否决边界核对（所属域合同挂链 + `pnpm notes:for docs/policy.md`（P4 相关 owner = 条4/条5 两篇 Note；本卡新增 §P4 owns-exact 总纲 Note，引两篇旧 Note 为分则依据、不取代）+ `notes/rejected/` 树（5 篇，仅权限层一条相关且不冲突））：
- [unprovable] 模型是否真的不再触发审批：无 keyless 判据，只能看线上 `approval/asked` 事件（同 network-never-via-bash 未覆盖轴）。

## 方案与取舍

- **选：升格 policy §P4 总纲**（常设禁令的家 = 政策层；顶层 5 文件封闭；合同层装现在时语义不装禁令；只改 preset 文案则各面继续漂移、新面无准入判据）。总纲三点：默认零弹窗（含三分边界）+ 极端例外两合法形态 + 棘轮与违例语义；条1–5 降为手段与分则，不复述。
- 配套：`doc-budget` 提额 15232→16384B（处置次序审计：① policy 各节均已有自己的 Note 与 Pin、无低层可迁；② 总纲压两轮后仍不足 5% headroom；③ 提额，论证住 Note「后果」）。
- 备选输掉：新顶层文档（违反顶层封闭）；新合同页（层错：禁令住政策层）；新 gate（无新复发形状，违反 P2 准入；Pin 已覆盖产品面）。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm verify` | `doc-taxonomy`/`md-links`/`doc-budget`/`notes-supersession` 绿：P4 总纲块挂链可解析、新 Note `Owns` 生效、policy.md 字节在预算内 | 总纲断链 / policy 超预算 / Note 缺失或锚不符 → 对应 gate 红 |
| `pnpm test tests/presets` | `network-channel.spec.ts` 绿：9 preset 零 `tool-bash` + 禁止语境文案闭集不变 | 把 `tool-bash` 声明加回任一 preset（红配方 = spec 头注 ⑥/⑦ 负例留证）→ 同命令红 |
| `pnpm test tests/tools/window-contract.spec.ts` | 启动观察窗零审批文档口径守卫绿 | 删掉 skill/AGENTS/demo-scenes 的零审批断言点 → 同命令红 |
| `pnpm notes:for docs/policy.md` | 输出含新 Note 的 `implemented/owns-exact` 行且指向 §P4 | Note 缺失或锚不符 → 输出无该行 |

## 落地证据

- 改了哪些系统面（路径）：`docs/policy.md`（§P4 总纲块）、`notes/implemented/process/2026-12-17-zero-prompt-iron-law.md`（新增）、`checks/gates/doc-budget.ts`（policy.md 预算提额）、本卡 + `issues/README.md` 清单行。
- 实跑命令与结果：
  - `pnpm verify` — `verify: ALL PASS`（首跑红两点已修：`backlog-liveness` 落地证据回填实跑命令；`doc-budget` 多轮红（15444B 超上限 → 压缩两轮 15227B headroom<5%）→ 总纲压骨架 + 处置次序③提额 15232→16384B（论证住 Note）；`dist-freshness` 为既有发版前警告，与本卡无关）。
  - `pnpm test tests/presets` — 17 files / 178 tests passed。
  - `pnpm test tests/tools/window-contract.spec.ts` — passed。
  - `pnpm notes:for docs/policy.md` — 新 Note 以 `implemented/owns-exact` 挂 §P4。

## 抽象度

- 换公司要改吗？不会——铁律由 DSH workspace-write 沙箱语义决定，与公司/行业无关（换公司测试：删「梦之队/尽调」词，骨架成立）。
- 换产品类型要改吗？不会——铁律由 DSH 沙箱/审批语义决定，不随业务软件/硬件软件等产品类型变化。
- 换做法要改吗？免审批工具集合等事实清单可能随 DSH pin 演进，但住产品面与 Note；铁律本体不变（换方法测试：删 CEO skill 名与 Inbox 部件名，总纲成立）。
- 只有机制本身变才改吗？是——上游沙箱/审批机制语义变化是唯一改因。
- 第二消费者：开发态 agent（条4 分则）与产品 preset 面（条5 分则）是同一铁律的两个消费者；装在本仓模式上的第二家公司直接继承。
- 搬家成本：文本便宜，但属常设禁令 → 政策层即它该变的层。

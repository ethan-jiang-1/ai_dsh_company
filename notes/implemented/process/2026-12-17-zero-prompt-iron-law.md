# Agent Note: 零授权弹窗铁律——启动期与运行期默认不向用户要技术授权

Status: implemented

> Owns: `docs/policy.md#p4-工具态与越界写入`
> Pin: tests/presets/network-channel.spec.ts
> Supersedes: 无

> （2026-12-17）

> 关联：分则依据 = [网络取证不走 bash](2026-12-01-network-never-via-bash.md) · [公司产品面不挂 shell](2026-12-01-no-shell-product-surface.md) · [plugin_manager 只作变更入口](2026-11-30-plugin-inventory-read-path.md)；业务审批产品面 = [human-interface](../../../packages/company-pack/content/generic/human-interface.md)；推敲卡 = `settled_issue:2026-12-17-zero-prompt-iron-law`。

## 问题

用户令（2026-12-17）：插件启动与运行态过程中不时向用户弹英文授权卡——业务用户是产品的主角不是运维，一卡就慌；开发期维护会话也反复撞到同类升级。对策此前是散点：P4 条4（开发态零审批纪律）、条5（产品面一句）、两篇 2026-12-01 Note（bash 网络 / 不挂 shell）、plugin-inventory 读路径——没有一条覆盖「启动 + 运行态」的总纲；极端例外的合法形态、违例语义与棘轮均无家，新面准入只能靠各人记性。

## 决定

policy §P4 立**总纲「零授权弹窗铁律」**，原条1–5 降为手段与分则（4 = 开发态纪律，5 = 产品面纪律）。总纲三条：

1. **默认零弹窗**：启动期与运行期一切路径只在会话 workspace / 仓库重定向区内活动——外部状态以重定向消灭（条1–3），外部事实走免审批工具通道，公司角色不挂审批型工具；安装期授权 = 用户在安装/设置步骤的主动操作，属合法例外。
2. **约束对象 = 技术权限审批**（sandbox 升级 / 工具授权卡）；业务审批（签字、问询等人裁决，`request_signoff` / Inbox）是产品功能，不在本律内——业务审批就是「极端情况要授权」的产品承载：中文、有上下文、可拒绝、fail-closed。
3. **极端例外仅两种合法形态**：① 角色停手并以业务语言请示「做什么、要什么权限、为什么」，由人决定（HITL/Inbox）；② 人主动操作。禁止无上下文的半路弹卡。**棘轮**：每次计划外（非人主动发起）的技术授权弹窗都是设计欠账，按缺陷登记并评估降级；同类复发 = 设计失误。

新面准入判据随总纲立起来：「这个动作会不会弹技术权限卡」——会 = 默认不做，先找免审批通道或产品化请示通道。

## 备选方案

- **新顶层文档 / 新合同页**：顶层 5 文件封闭；禁令的家是政策层，合同层只装现在时语义——层错。
- **新开 gate 扫启动链/组合面**：无新复发形状——产品面已有 Pin（network-channel.spec 的挂载与文案闭集），开发面已有重定向纪律与 env.sh 显式开关；新增检查违反 P2「具体复发」准入。
- **连业务审批一起禁**：混淆「技术权限卡」与「业务签字」——后者是产品功能（`request_signoff` / Inbox），禁掉等于阉割双签与问询产品面。
- **安装期也消灭授权**：装插件 = 用户主动操作（Plugins 页/`plugin add`），天然是形态②；强行消灭要动上游审批设计（P0 禁区）且把「知情同意」也一并丢掉。

## 后果

- **买到**：一条可引用的总纲——三分边界（安装合法 / 启动运行零弹窗 / 极端人知情例外）、违例语义（计划外技术授权卡 = 缺陷，材料性按 §P1-B 判）、新面准入判据有了唯一家；开发态与产品态在同一节对齐，不再各面漂移。
- **付出**：总纲与条4/条5 存在表述重叠——接受；条4/条5 仍是细则唯一家（免审批通道清单、逃生门），总纲不复述细则。
- **不变**：`request_signoff` / Inbox 行为；`DSH_ALLOW_UNCONFINED_DEV` 显式逃生门（开发态、人显式定档位）；两篇 2026-12-01 Note 的细则地位。
- **预算提额（doc-budget 处置次序③）**：①搬——policy 各节（P0/P1/P5/P6 等）均已有自己的 Note 与 Pin、政策层是其唯一家，无可迁移低层；②压——总纲压过两轮（删细节留骨架）仍触 5% headroom 红线；③提额——`checks/gates/doc-budget.ts` 的 policy.md 上限 15232→16384B。红/绿原话见 `## 验证`。

## 归位

- 为什么这层：常设禁令 → 政策层总纲；细则留条4/条5，产品通道事实留 pack 文案与合同，各处只链接不复述。
- 什么会逼它搬家：无——上游沙箱/审批机制语义变化时改的是总纲内容不是层。
- 被排除的更低层：preset 角色文案（已有「never ask the human to grant a technical permission」一条，不再复述总纲，避免双家）。

## 未覆盖轴

- [unprovable] 模型是否真的不再触发审批：无 keyless 判据，只能看线上 `approval/asked` 事件（同 network-never-via-bash）。
- [covered] 产品面工具面：9 个 preset 零 `tool-bash` + 模型可见正文禁止邀请 shell（Pin = `tests/presets/network-channel.spec.ts`）；启动观察窗的零审批文档口径（`tests/tools/window-contract.spec.ts`）。
- [uncovered] 非-bash 审批型工具挂载（如 `plugin_manager`）与运行期审批事件的机制级判据：无 keyless 守卫；新增审批面靠 P4 分则与盲审。

## 验证

- `pnpm verify`：`doc-taxonomy`/`md-links`/`doc-budget`/`notes-supersession` 绿；红样 = 总纲块断链、policy 超预算或本 Note `Owns` 锚不符。
- `pnpm test tests/presets`：`network-channel.spec.ts` 绿；红样 = 任一 preset 加回 `tool-bash` 声明（spec 头注负例留证）。
- `pnpm notes:for docs/policy.md`：本 Note 以 `implemented/owns-exact` 挂 §P4。
- `pnpm test tests/tools/window-contract.spec.ts`：启动观察窗零审批文档口径守卫绿；红样 = 删掉 skill/AGENTS/demo-scenes 的零审批断言点（如 `--restart --detach`、`sandbox_permissions`）→ 同命令红。
- `doc-budget`（提额留证 2026-12-17）：红样 = `FAIL doc-budget: docs/policy.md 15444B 超上限 15232B（先搬内容到该去的家，再压；不直接提额）`；压两轮仍红（headroom <5%）→ 处置次序③提额（见 `## 后果`）→ 同命令转绿。

---
topic: Owner 自我质询：为什么连我们自己的初版建议也会掉进第 9 波防线陷阱，以及长期正确的最终裁决
intent: 以项目 Owner 视角对初版 4 方向建议逐条反问证伪，砍掉会制造新维护债或表演性合规的方案，锁定真正长期复利的工程取舍与 3 张独立 Risk Issue 边界
---

# Owner 自我质询与最终裁决：砍掉第 9 波防线幻觉，锁定长期正确的解

> 配合阅读：[历史取证](2026-12-23-historical-defenses-and-bug-hunt-forensics.md) · [pstack FAQ 04 消化矩阵](2026-12-23-pstack-04-digestion-and-adoption-matrix.md)。本稿站在长期维护者与项目 Owner 立场，直接质疑并修剪我们上一轮自己给出的初版方案。

## 1. 根问题再反问：为什么「再加一轮防线」本身就是陷阱？

前 8 波防线（`12-03` → `12-05` W1–W3 → `12-05` UI → `12-09` 债务天花板 → `12-14` Harness 升级 → `12-21` 首提质量 → `12-23` 门禁结构化解析）已经把静态审计堆到 3,185 行、结构门禁堆到 58 道（9,510 行）、治理散文堆到 158 KB、单测堆到 4,700+ 条；但 Round 4–7 依然抓出 **`207` 张缺陷卡**，且 P0 沿 **`0 → 3 → 4 → 12`** 攀升。

继续反问自己：**真正驱动这个数字的两台发动机到底是什么？**

1. **引擎 1 · 存量复杂度熵（代码与防线自身都在产 bug）**：`packages/company-pack/src/` 已有 ~66–70k LOC（285 个文件），叠加 `checks/` 与 `tools/`，全仓接近 100k LOC，内含 4 套手写解析器、自研分布式文件同步、31 个直连 `node:fs` 永久白名单文件与 233 处旧双轨兼容。更刺眼的事实是**防线自身正在产 bug**：`12-21` 刚落地的 R5 凭据规则次日就在 R4 爆出 4 个 P1（`BUG-926..929`）；R7 的 `70` 张卡中有 **`13` 张（含 `4` 个 P0：`BUG-1111..1114`）就长在 `checks/` 自己身上**。
2. **引擎 2 · 单上下文高频注入**：R7 强制全量独立盲审在 `8` 个修复批里拦下 **`37` 个 blocker（`4.6`/批）**。这说明单上下文 Agent 每次多文件修改天然会注入 4–5 个 P0/P1 隐患；R6 跳过盲审的 `B8–B11` 只是把这批隐患直接放进了主干。

**核心判断**：再走「给歪地基加 1,000 行自定义正则/AST 启发式规则 + 再维护一张规则文档表」的第 9 波老路，只会把防线本身变成下一个 bug 源。长期唯一正确的路径只有三条：
- **减熵（L1）**：删手写解析器、删重复契约、烧空永久白名单、清死双轨兼容、用 `ReadonlyMap` 从数据结构层消灭原型链漏洞；
- **封死单上下文注入（流程硬闸）**：把独立盲审变成不可跳过 + 升级为实跑破壁（`interrogate`），并在 `2-strike` / 多波热区强制解除最小补丁保守约束；
- **低维护通用元测试（L3）**：用一套参数化门禁反常元探针 + `vendor/dsh` 差分对拍 + 3 组零依赖定向 PBT 替代逐点打地鼠。

---

## 2. 被我亲手否决（砍掉）的 4 个初版建议

| 初版建议 | 为什么长期有害（自我证伪） | 长期正确的替代裁决 |
|---|---|---|
| **① 在 `checks/lib/company-static-audit.ts`（已 3,185L）里新增「禁普通对象 `in`/下标/`Object.assign`」与「第二套 FS 调用」复杂 AST 启发式规则** | `vendor/dsh/tsconfig.base.json` 早已开启 `strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`；原型链问题本质是把外部字符串键放进了 `Record<string, V>`。手写通用 AST 启发式极易误报或漏报（重演 `12-21` R5 凭据门次日破 4 洞），而第二套 FS 规则与既有的 `R5:host-direct-fs` 重叠 | **L1 换数据结构 + 烧空既有白名单**：外部查找表改 `ReadonlyMap` / null-prototype 辅助；把 `hostDirectFsAllowlist` 从 31 烧到仅剩 ≤3 个内核 I/O 模块，让既有 `R5:host-direct-fs` 直接生效。`company-static-audit.ts` 只做零误报的净收紧（删掉 R3 对 `as never` 的 `null/undefined` 例外、修 `R5:raw-slot-register` 过期路径、开 `--strict-surplus`、收紧 `tests/repo/budget/debt-ceiling.spec.ts` 松弛） |
| **② 给白名单与 138 处 `intentional-fallback:` 贴日历到期日（`expires: YYYY-MM-DD`）** | 在单维护者 + AI 协作仓里，日历到期日只会在无关提交时突然爆红，最终退化为「顺手把日期往后挪两个月」的表演性合规 | **直接烧空存量白名单 + `--strict-surplus` 锁死增量**；对 `R4` 新增/改动代码中的 `catch` 降级要求显式错误码谓词（如 `isEnoent`，直接根治 `BUG-947`/`BUG-964` 误吞 `EACCES`/`ELOOP`），不靠日历日期 |
| **③ 新建一份常驻手工维护的《规则 ↔ 强制器对照表》独立文档 & 立刻大改 30 道簿记门禁** | 仓内已有 158 KB 治理散文 + `tests/failure-classes.md`，再加一份常驻表只会制造新的同步债；现有 30 道簿记门禁 12 秒全跑完，当前并非 bug 源头，花数周重构 ROI 极低 | 只执行「编码一条即删一条重复散文（`no-prose` 步骤 1–2）」，不新增常驻规则文档；58 门保持封顶不增，仅在顺手触碰时合并冗余簿记门禁 |
| **④ 现在就重造 L4 异厂商自动 A/B 盲评裁判平台 + 三臂 `no-prose` 盲测消融** | R2–R7 实证 `100%` 缺陷在确定性 L1–L3；而现有 2,600+ 行 L4 评测底座已休眠 19 天且 `2026-12-04` 跑出 `0/3`。继续往休眠底座叠异厂商裁判/消融，只会制造更大的沉没资产 | 把 L4 压缩为极瘦独立小卡：**去考场词净化 + 修 2 个坏 oracle + 2 条负向控制 + 接通 `--baseline` + 1 次人工在场活基线**，仅在改 `presets/`、换模型或升 DSH pin 时按需触发 |

---

## 3. Owner 最终拍板：3 张正交 Risk Issue 与推进顺序

按 `_backlog/issues/README.md` 的尺寸规则——触发条件、爆炸半径、验收口径与关闭条件各不相同的事项必须拆开独立关闭（而不是塞进一张永远关不掉的巨型伞卡）：

| 顺位 | 优先级 | 问题卡 | 边界与价值 | 成本与触发 |
|---:|---|---|---|---|
| **1** | **P0** | [2026-12-23-risk-deterministic-bug-escape-and-fix-bite-prevention.md](../../_archive/settled_issues/2026-12-23-risk-deterministic-bug-escape-and-fix-bite-prevention.md) | 立刻截断单上下文注入（不可跳过实跑破壁盲审）、纠正双轨归因与 2-strike 熔断、零膨胀 L2 收紧、参数化门禁元探针 + 真实布局/上游差分 + 3 组零依赖定向 PBT | 100% keyless、零 API 费、不动生产架构大骨架；**最先落地** |
| **2** | **P1** | [2026-12-23-risk-l1-structural-subtraction-and-legacy-deletion.md](../../_archive/settled_issues/2026-12-23-risk-l1-structural-subtraction-and-legacy-deletion.md) | 物理减熵（4 独立切片）：清手写解析器/重复 `DeliverablesCatalog`/裸 `.dsh-company`/原型链字典 → 烧空三大白名单（31 FS / 11 冻结头 / 34 裸槽） → 删 pre-1.0 死双轨兼容 → 按状态机拆深 `cultivation.ts` 与 `company-hq.tsx` | 爆炸半径较高，逐切片独立提交 + 破壁盲审 + `pnpm smoke:surface` |
| **3** | **P2** | [2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md](../../_archive/settled_issues/2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md) | 仅做 L4 极瘦止血：修 Dec 4 误伤 oracle、去考场词净化、2 条负向控制、接通 `--baseline` 并跑通 1 次人工在场 `dsh-v0.3.0-rc.4` 活基线 | 需人工在场与 ~$1–3 模型预算；拒绝过度建平台 |

**统一红线（三张卡共同遵守）**：严守 `docs/policy.md` §P0（`vendor/dsh/` 零字节改动）、§P2（不破 `MAX_GATES = 58`）、§P3（所有自动化与评测硬设上限）及全部 6 份 `notes/rejected/` 护栏（尤其不把 diff-mutation 塞进 `pre-push`、不建平行 ADR 索引、不让 `reflect` 运行时自改公司技能）。

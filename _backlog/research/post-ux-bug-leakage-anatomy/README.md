---
status: 已定性
opened: 2026-12-05
---

# UI/UX 重塑后高密度缺陷逃逸的深层解剖与防线重构

> 问题：在已经建设 72 个结构门禁、307 份 keyless spec、20 条冒烟车道、TS AST 静态审计（R1–R5）、`pre-push` 增量覆盖与前道面板通用契约 `generator` 的前提下，为何近期（尤其是 11-28 与 12-04 两轮 UI/UX 大改之后）仍通过探索式测试与源码深审集中暴露出 144 张缺陷卡（`BUG-400`–`BUG-543`，其中 12-04～05 两天即达 112 张），且逃逸率停留在 `51.6 bugs/100 commits` 毫无拐点？哪里该深刻反思，今后怎么做长期收益最高？
> 消费者：用户 2026-12-05 直接委托的专题深度调研；下游三张 `/goal` 就绪执行卡（Wave 1–3）均已立项。
> 产出的卡：[Wave 1（已结归档：真 `SlotRenderer` + 真浏览器 CI + Doc-as-Test）](../../_archive/settled_issues/2026-12-05-defense-wave1-true-renderer-browser-ci-and-doc-as-test.md) · [Wave 2（已结归档：真实 DSH 契约工厂 + R3/R4/R5 适应度函数 + Top 6 热点迁真）](../../_archive/settled_issues/2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md) · [Wave 3（六维正交世界矩阵 + 客户端单一作用域缝 + 双引擎探索与北极星度量）](../../issues/2026-12-05-defense-wave3-six-dim-world-matrix-and-dual-engine-loop.md)
> 结论：逃逸率不降的根因不是「测试数量不够」，而是**防线形态与真实失败面结构性错配**：① 68.1% 的结构门禁在守仓库/文档/流程簿记，产品运行时契约几乎无结构闸；② 禁掉 `vi.mock` 与 `as any` 后，测试侧演化出 1,126 处类型逃逸（`657 as never` + `304 as unknown as` + `165 Record<string, unknown>`），形成「自洽幻觉替身」掩盖了 26+ 个与 `vendor/dsh` 真实字段/事件/API 错配的 P0/P1 缺陷；③ 刚落地的面板 `generator` 自己绕过了真实 `SlotRenderer` 并反转了 `{...kit, ...injected}` 优先级，亲手掩盖 `BUG-483`；④ 业务实现与测试均基于「单工作区 × 主会话 × 公司角色 × 静止 preset/cwd」的单世界假设，导致 6 大正交维度（非公司 `standard` / 次工作区 / 子代理与 `fork` / 运行期热切换 / 物理路径 symlink+cd / 真浏览器 CSS 级联）反复跨波次爆雷；⑤ 真浏览器 `ui-scene` 车道在 `pre-push`/`ci.yml`/`fresh-clone.yml` 中实际运行次数为 **0**，导致 4 条车道静默腐烂且 12 个 CSS/对比度/窄屏缺陷直入主干；⑥ 单提交 +3,300～6,500 行的大爆炸 UI 变更叠加上千行神文件，催生了 16+ 次「修一引三」的连锁回归。今后不应再堆砌门禁数或历史 `BUG-nnn` 瘢痕单测，而应转向**五项高杠杆工程重构**：① 消灭「自洽幻觉替身」（接通 DSH 真实契约类型 + `SlotRenderer` 真渲染 + 禁止测试对 `vendor/dsh` 契约做无类型 `as never`）；② 把 6 大正交边界维度升级为强制「世界矩阵夹具」与单一架构缝（而非逐文件补 `if`）；③ 让真浏览器几何/对比度/斜杠车道进入自动化热路径并给车道自身装心跳；④ 限制 UI/UX 变更批量并建立「先契约矩阵、后实现、收口必跑结构化探索走查单」的交付节奏；⑤ 用「探索逃逸率 / 跨波次复发率 / 假替身逃逸计数」替代虚荣的门禁总数与行覆盖率。

> **性质声明**：本题全部材料为**只读实证研究与架构反思材料，未修改任何产品代码、测试、配置或门禁**。文中所有计数、路径与行号均来自 2026-12-05 当前工作树与 Git 历史的实盘提取。

## 一句话摘要

1. **反直觉的核心事实**：近期 `BUG-400`–`BUG-543` 共 144 张缺陷卡（含 3 张 P0、109 张 P1、32 张 P2）中，**141/144（97.9%）最终只需毫秒–秒级 keyless `vitest` 即可红→绿复现**；30 天与 14 天合并后逃逸率几乎纹丝不动（`51.16` → `51.58 bugs/100 commits`），且 Client UI 占比从 31.8% 飙升至 **51.0%**。说明缺的不是更重的 E2E 或更多文档门禁，而是**让 keyless 测试真正触达真实 DSH 契约与正交边界维度，同时让薄真浏览器车道真正跑起来**。
2. **七大根因浓缩为一句话**：我们建了一座守卫「仓库整洁度与历史旧伤」的坚固堡垒（49/72 个门禁守簿记、430 个事后 `BUG-nnn` 回归测试），却在「与 `vendor/dsh` 的实时运行时边界」「多维环境正交状态」「真实 CSS 级联与浏览器交互」三个主战场上用**无类型假对象 + 单世界夹具 + 永不自动运行的浏览器车道**放空城。
3. **今后长期收益最高的方向**：**停建簿记型门禁、停写逐点补丁式 `example` 单测**，将投入集中到 5 个复利杠杆——**真实 DSH 契约消费与真渲染器（打死假 mock）**、**单一架构缝收敛（锚点路径 / `injectEachAgent` / 作用域隔离）**、**六维正交世界矩阵生成器**、**`ui-scene` 进入自动 CI 闭环**、以及**小批量 + 契约先行 + 结构化探索走查**的 UI/UX 研发纪律。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-05-recent-git-and-bug-corpus-anatomy.md](2026-12-05-recent-git-and-bug-corpus-anatomy.md) | 实证解剖：Git 演进时间线、144 张近期缺陷卡（`BUG-400`–`BUG-543`）定量分布、11 条跨波次复发链、Top 热点文件与「修一引三」连锁证据 | 2026-12-05 |
| [2026-12-05-why-existing-gates-and-tests-missed.md](2026-12-05-why-existing-gates-and-tests-missed.md) | 防线穿透审计：逐项解剖 72 门禁、307 Spec、面板 `generator`、工具一致守卫、TS 静态审计与 CI 车道为何全部漏放（含源码级铁证） | 2026-12-05 |
| [2026-12-05-future-engineering-and-testing-architecture.md](2026-12-05-future-engineering-and-testing-architecture.md) | 战术落地路线：五项重构的分阶段顺序、反过度工程停止条件与关键取舍 | 2026-12-05 |
| [2026-12-05-owner-strategic-rethink-long-term.md](2026-12-05-owner-strategic-rethink-long-term.md) | Owner 长期战略反思：仓库 5.2× 非产品权重账本、AI 时代 Goodhart/失忆/盲画规律、平台边界红黄绿三区制度、资产结构再平衡与双引擎质量飞轮 | 2026-12-05 |

## 与既有研究的关系（不重复造轮子）

- 前序预防研究 [quality-prevention](../../_archive/research/quality-prevention/README.md)（11-20）与 [bug-prevention-and-discovery](../../_archive/research/bug-prevention-and-discovery/README.md)（11-23）已解决了 `content` 合同族、TS AST 静态审计（R1–R5）与解析器 Fuzz；11-29 完成了 DSH 原生测试底座重构，12-03 落地了前道防逃逸三件套（面板 `generator` / 工具面一致 / `pre-push` 增量覆盖）。
- **本研究的增量价值**：首次在**上述全部防线都已就位且全绿**的真实背景下，复盘 11-28～12-05 新爆发的 144 张缺陷卡，回答「**为什么我们认为已经装好的防线仍然失守**」，并定位出此前研究尚未触及的深层盲区（自洽幻觉替身、绕壳 `generator`、六维正交世界缺失、真浏览器车道 0 次自动运行、大爆炸 UI 变更与神文件耦联）。

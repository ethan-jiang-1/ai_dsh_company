---
topic: 第六轮全仓找 bug 计划与实跑记录——RE-51 / RE-31 深化 × 第五轮回归与未扫深水区
intent: 记录第六轮只读 6 路侦察策略、实跑红证汇总、64 张 BUG-999..1062 根因聚类与后续长期测试防线建议（只报不修）
---

# 第六轮找 bug 计划与实跑记录（2026-12-23）

> 基线 HEAD：`a4c901fe`（第五轮 52 张 `BUG-947..998` 已归档；立卡前 `Next BUG ID = 999`，立卡后 `Next BUG ID = 1063`）。
> 约束：**只报不修**，零 `src/` / `tests/` / `checks/` / `tools/` 改动。

## 1. 武器与策略升级（RE-51 + RE-31）

1. **第五轮修复回归与相邻调用点审计（RE-31 Ch.01/07）**：专查 `BUG-949/951/959/962/975/978/981/985..987/995/997/998` 的不完整修复、新回归与同类遗漏，并核对 `vendor/dsh` 真实事件形状。
2. **门禁元漏洞与反常探针（RE-51 Ch.05）**：审计 `tracked-secrets`、`src-layering`、`fix-evidence`、`preset-required-config`、`ci-security-gates/*`、`vendor-pin`。
3. **双解析分裂与往返不对称（RE-51 Ch.03 / RE-31 Ch.02）**：审计 `signoff`、`yaml-scalar`、`parseMeta`、`prd-check` vs `requirements-check`、`rotate-seats`、Client→Host 命令拼接。
4. **原型链与代数边界（RE-31 Ch.03）**：全仓扫普通对象 `in` / 动态下标、`Object.assign(__proto__)`、`NaN`/`-1`、驱逐不变量、UTF-16 代理对与日期合法性。
5. **并发锁 / 跨 epoch / 非原子升级（RE-31 Ch.04/05）**：审计 `lease.ts`、`rotate-seats.ts`、`hub-store.ts`、`hub-duty.ts`、`notice-router.ts`、`bundle-manifest.ts`、`workspace-doors.ts`、`subagent-retry.ts`。

## 2. 六路只读侦察分工

| 路 | 覆盖域 | 产出重点 |
|---|---|---|
| Scout 1 | `host/commands`, `host/workspace`, `host/run-bundle`, `host/ledger`, `host/logging` | lease TOCTOU、bundle 无回滚、signoff 绑定、symlink、write-gate 绕过 |
| Scout 2 | `packages/company-pack/src/lib/*` | 6 处原型链漏洞、收件箱驱逐、委派树重复、YAML/Meta/PRD 分裂、`NaN`/代理对 |
| Scout 3 | `host/delegation`, `host/company-node`, `host/hub`, `host/cultivation` |水位污染、epoch 残留、先唤醒后落盘、`canonicalJson`、`compliance-guards`、孤儿子会话 |
| Scout 4 | `packages/company-pack/src/client/*` | `BUG-959/985..987/898/829` 遗漏、注入、截断误报、跨盘泄漏、吞拒绝 |
| Scout 5 | `checks/gates`, `checks/lib/ci-security-gates`, `tools/lib/*` | `tracked-secrets`/`src-layering`/`fix-evidence`/`g-b1..b3` 绕过、`rotate-seats`、`zstd` |
| Scout 6 | 跨层组合 + `vendor/dsh` seam + 第五轮 B1–B10 diff 回归 | `BUG-997` 回归、`BUG-981` × DSH seam、`BUG-949/962/975/987/995/998` 遗漏 |

## 3. 根因聚类与建议修复批次（待授权，暂不执行）

| 批 | 卡号范围 | 共同根因 | 建议优先级 |
|---|---|---|---:|
| B1 · 安全门禁与写围栏 | BUG-999, 1002, 1053..1059, 1062 | 正则/扫描器 bypass、`lastIndexOf` 回归、fail-open | 1 |
| B2 · 锁 / 丢数据 / 原子升级 | BUG-1000, 1001, 1014..1016, 1023..1031, 1060 | TOCTOU、驱逐不变量、水位污染、先写后验/无回滚 | 1 |
| B3 · 审批 / 委派 / DSH seam | BUG-1003..1010, 1017..1022 | `run-start` 无 `callId`、授权绑定、归一化分裂、竞态 | 1 |
| B4 · 原型链唯一原语 + Lib 解析 | BUG-1032..1043 | 普通对象 `in`/下标/`Object.assign`、双解析分裂 | 2 |
| B5 · Client 状态机 / 注入 / 运维 | BUG-1011..1013, 1044..1052, 1061 | 控制字符/穿越注入、跨作用域清锁、吞拒绝、引用泄漏 | 2 |

## 4. 建议沉淀的长期测试防线

1. 安全门禁元探针套件（RE-51 Gate 05）：覆盖反引号、UTF-16/NUL 前缀、`../../client/`、正则 `/*`、单引号/相对重定向、`sh -ec`、userinfo 欺骗、非对象 JSONL。
2. 原型链禁用静态规则：收敛普通对象动态 `in` / 下标访问至 `Object.hasOwn` / `Map` / `Object.create(null)`。
3. 往返 PBT（`fast-check`）：`signoffReason↔parseSignoffReason`、`yamlScalarOrProblem`、`parseCompanyMotionAddress`。
4. 有状态并发 / 跨 epoch PBT：`HubStore` + 水位、`boundCollaborationInbox`、`company-session-pulse`、`lease.ts` 双进程竞争。

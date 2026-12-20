---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-816：`tracked-secrets` 与 `security-scan` 对仓内真实凭据名、未加引号 `.env` 与非 `content/` 私钥完全失明

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审，0 blocker）
>
> **留痕**：Note [2026-12-20-preset-worker-isolation-and-gate-blindspots.md](../../../notes/implemented/bug-fix/2026-12-20-preset-worker-isolation-and-gate-blindspots.md)

## 症状
仓库两条密钥防泄露门禁在面对真实凭据格式时全部静默放行：
1. `checks/lib/tracked-secrets.ts` 的正则前置 `(?:^|[^a-z0-9_])` 且强制带引号，导致全部带前缀/后缀的真实变量名（`DEEPSEEK_API_KEY`、`DSH_HUB_ADMIN_TOKEN`、`DSH_HUB_TOKEN_*`、`COMPANY_HUB_TOKEN`、`COMPANY_NODE_TOKEN`、`const hubToken = ...`、`const adminToken = ...`）即便带引号也零命中，无引号的 `.env`/YAML 赋值也零命中；
2. `checks/gates/security-scan.ts` 只扫描 `packages/company-pack/content/`，把仓库其余部分交给 `tracked-secrets.ts`，但后者完全没有 `sk-...`、`Bearer ...`、`-----BEGIN ... PRIVATE KEY-----` 规则；
3. `checks/lib/ci-security-gates/g-a2-secret-scan.ts:75-79` 存在同样的 `(?:^|[^a-z0-9_])` 前缀盲区。

## 运行面
`tooling`（`checks/lib/tracked-secrets.ts`、`checks/gates/security-scan.ts`、`checks/lib/ci-security-gates/g-a2-secret-scan.ts`）。

## 复现
HEAD `79963262` 动态实跑（动态拼接假串避开密钥门禁字面量）：
```sh
node --import tsx/esm -e "
import { findSecretAssignments } from './checks/lib/tracked-secrets.ts'
const s = [
  'DEEPSEEK_API_KEY=\"sk-' + 'a'.repeat(24) + '\"',
  'DSH_HUB_ADMIN_TOKEN=\"' + 'b'.repeat(32) + '\"',
  'DSH_HUB_TOKEN_CEO=\"' + 'c'.repeat(32) + '\"',
  'COMPANY_HUB_TOKEN=\"' + 'd'.repeat(32) + '\"',
  'const hubToken = \"' + 'e'.repeat(32) + '\"',
].join('\n')
console.log(findSecretAssignments(s))
"
```
实跑输出：
```text
[]
```

## 根因与证据
- `checks/lib/tracked-secrets.ts:9-13`：边界 `(?:^|[^a-z0-9_])` 排除了含 `_` 或 camelCase 前缀的真实环境变量/变量名；引号组 `(['"])...\2` 强制要求引号，漏掉 `.env` 与 YAML 裸值；无 API key 前缀、Bearer token 与 PEM 私钥规则。
- `checks/gates/security-scan.ts:43`：`SCAN_REL = 'packages/company-pack/content'`，仅扫手册内容目录。
- `checks/lib/ci-security-gates/g-a2-secret-scan.ts:75-79`：同样使用 `(?:^|[^a-z0-9_])` 边界。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#12`（静态门禁有效性 / 负例自证）。
- 同类排查：现有负例测试仅用裸 `const TOKEN = '...'`，从未用真实环境变量名（`DEEPSEEK_API_KEY`/`DSH_HUB_*`/`COMPANY_*`）、无引号 `.env` 或仓内非 `content/` 私钥验证门禁真红。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：按 `gate-change-definition` 原则修复唯一共享扫描规则（匹配 `*_API_KEY`/`*_TOKEN`/`*Token`/`*_SECRET` 等前后缀标识 + 允许无引号 `.env`/YAML 值 + 并入 `sk-`/PEM 私钥模式，同步保留既有占位符白名单避免误报），修复 `g-a2-secret-scan.ts` 同构正则，并在 `tests/checks/` 补全真红→真绿负例测试。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（真实凭据提交可穿透 `pnpm verify` 进入仓库历史）。

## 已修判定
- 上述 5 种真实凭据格式、无引号 `.env`/YAML 赋值及非 `content/` PEM 私钥均触发门禁真红；
- 既有占位示例与全仓现存 tracked 文件保持绿灯（无大规模假阳性）；负例测试覆盖全部分支。

## 修复证据

- 改动面：`checks/lib/tracked-secrets.ts`
- 改动面：`checks/gates/tracked-secrets.ts`
- 改动面：`checks/lib/ci-security-gates/g-a2-secret-scan.ts`
- 改动面：`checks/lib/ci-security-gates/MANIFEST.json`
- 红：修复前 旧正则漏检带前后缀/camelCase 变量、无引号 .env/YAML/JSON、特殊字符、JWT、高熵调用实参与非 content/ PEM 私钥（对应 `pnpm test tests/repo/security/tracked-secrets.spec.ts` 失败）。
- 绿：修复后 tracked-secrets 与 g-a2-secret-scan 扩面并收紧占位/变量/调用豁免（MANIFEST 34/34 对齐）后通过（同一 `pnpm test tests/repo/security/tracked-secrets.spec.ts` 通过）。
- 提交：commit 967ded4083b4e0c50d925b839183fcd22846402d

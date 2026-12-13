---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-710：frontmatter 重复 `status:` 键：`reject` 回执成功但记录仍 open（可再采纳），同一记录可采纳两次、check 反报孤儿

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

记录 frontmatter 含两行 `status: open`（手工编辑/合并产生）时：`/cultivation reject <id> :: reason` 返回 success，盘上仍是 `status:open` + `reason`；随后 `adopt <id> as dup-a` 与 `as dup-b` 均 success，方法层出现两个目录；`check` 反报「方法无本 workspace 记录 dup-a/dup-b」（把正常记录报成孤儿）。

## 运行面

host/cultivation（storage 的 `updateRecord`/`parseRecord`/`check`）。

## 复现

```sh
./node_modules/.bin/tsx runtime/tmp/e2e-2026-12-14/cultivation-hunt/repro.ts
```

关键输出（§3）：reject success 但 status open；两次 adopt success；check 报孤儿。

## 根因与证据

1. `cultivation-storage.ts:303` 的 `updateRecord` 只改**第一处**匹配的 `status:` 行。
2. `cultivation-record.ts:179` 的读模型用 `Map` 后值覆盖前者；写/读对同一记录不一致。
3. `cultivation.ts:1024/1061/1207` 的 adopt/reject/check 都基于其中一个模型。
4. 坏形状由手工编辑/合并产生，无需攻击工具。

## 失败类与同类排查

- **失败类**：#1 记录读写模型不一致；#13 重复采纳/回执与磁盘矛盾。
- **同类排查**：`parseRecord` 对其他重复键（targetRole/status）同样后值覆盖；`reject` 的“已留档”文案在只写首行时也不成立（P2）。

## 修复方案与范围

- **改动面**：`cultivation-record.ts`：解析时拒绝重复 frontmatter 键（或统一最后值）；`updateRecord` 按解析后的模型重写完整 frontmatter；adopt 用 CAS 的解析结果判重；check 以记录为准。
- **不改面**：正常单键记录；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 同一记录双重采纳/拒绝无效。

## 已修判定

- 重复 `status:` 的记录被 parse 拒绝或规范化为唯一；reject 后记录为 rejected；第二次 adopt 报“已采纳”；check 不再把正常方法当孤儿。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-storage.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：把本卡的迁移 symlink/slug 文法/重复键收敛/归档跳过/跨角色 check 任一处退回 → 该 spec 对应断言红 → `pnpm test tests/host/cultivation/cultivation-regressions.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/cultivation/cultivation-regressions.spec.ts` 全绿
- 提交：commit 2704e0a0

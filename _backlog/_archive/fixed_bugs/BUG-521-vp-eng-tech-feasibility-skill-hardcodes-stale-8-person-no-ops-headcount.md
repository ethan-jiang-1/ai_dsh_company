---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-521：`vp-eng` 技能 `tech-feasibility-review` 硬编码过时的「8 人团队、无专职运维」，与 16 人 + 2 SRE 的 `CHARTER.md`/`org.md` 自相矛盾

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 63ff7e62

## 症状

[tech-feasibility-review/SKILL.md:11](../../../packages/company-pack/presets/vp-eng/skills/tech-feasibility-review/SKILL.md#L11) 在只读技能提示中硬编码规模断言：
`- Feasibility: judge against the stack facts in .dsh-company/kb/vp-eng/CHARTER.md — can our 8-person team, with no dedicated operations, carry it?`

但现行工厂章程（[content/charters/vp-eng.md:4-6](../../../packages/company-pack/content/charters/vp-eng.md#L4-L6)）与单源组织表（`content/state/org.md:44-54, 70`）明确记载：**研发线共 16 人，且设 2 名专职 SRE（`Engineering line has 16 people ... SRE 2 people run infrastructure`）**。同时 `content/AGENTS.md:10-12` 规定编制与人数唯一事实源在 `.dsh-company/kb/org.md`、禁止他处复述人数。该技能的错误硬编码误导 `vp-eng` 在可行性评审时按虚构的「8 人无运维」条件否决合理技术方案。

## 运行面

`presets`（`packages/company-pack/presets/vp-eng/skills/tech-feasibility-review/SKILL.md`）。

## 复现

```sh
sed -n '10,13p' packages/company-pack/presets/vp-eng/skills/tech-feasibility-review/SKILL.md
sed -n '4,8p' packages/company-pack/content/charters/vp-eng.md
```

两处文稿数字（`8-person team, with no dedicated operations` vs `Engineering line has 16 people ... SRE 2 people run infrastructure`）直接冲突。

## 根因与证据

早期团队规模设想在调整到 16 人 + 2 SRE 与单源 `org.md` 原则时未同步清理 [tech-feasibility-review/SKILL.md:11](../../../packages/company-pack/presets/vp-eng/skills/tech-feasibility-review/SKILL.md#L11) 中的具体人数复述。

## 失败类与同类排查

- 失败类：**静态技能复述过时组织规模数值，违反 `org.md` 单一事实源约束**。
- 同类排查：`content-single-home` 门禁目前只扫 `content/` 而不扫 `presets/*/skills/`，漏掉了技能正文中硬编码的人数冲突。

## 修复方案与范围

- 移除 [tech-feasibility-review/SKILL.md:11](../../../packages/company-pack/presets/vp-eng/skills/tech-feasibility-review/SKILL.md#L11) 中的 `"our 8-person team, with no dedicated operations"`，改为统一以 `.dsh-company/kb/org.md` 与 `CHARTER.md` 中的当前编制为准。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/presets/vp-eng/skills/tech-feasibility-review/SKILL.md`
- 红：`tech-feasibility-review/SKILL.md` 硬编码过期「8 人无运维」与 `org.md` 16 人 + 2 SRE 冲突；运行 `npx vitest run tests/presets/presets.spec.ts` 中 `BUG-521` 相关断言红
- 绿：删去硬编码数字并改为以 `.dsh-company/kb/org.md` 当前编制为准；同一命令 `npx vitest run tests/presets/presets.spec.ts` 全绿
- 提交：commit 63ff7e62

---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1136：`roster-consistency` 用正则取首处匹配 → canonical 清单被注释遮蔽时新增角色静默漏检

> 严重级别：P1（门禁假绿）｜发现：2026-12-24｜状态：已修（51bfd98449ef6e6368d1545f49b4c46284794e1f）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 51bfd984）— PASS（blocker 0；独立盲审后追加非阻断加固并通过测试）
>
> **留痕**：commit 51bfd98449ef6e6368d1545f49b4c46284794e1f
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`roster-consistency` 用 `/COMPANY_ROLES\s*=\s*\[([^\]]+)\]/` 在整份源码里取**第一处**匹配作为 canonical 名册。只要 `bootstrap.ts` 里真实数组上方出现一行形如 `COMPANY_ROLES = [...]` 的注释（该文件通篇是解释性注释，引用名册是自然写法），门禁就拿注释里的旧名册当 canonical：此后给真实数组新增角色，8 份清单仍彼此相等 → 门禁 PASS，署名 / journal / 参与统计随新角色静默归零——正是该门禁要防的漂移。

## 运行面
checks/gates（roster-consistency）

## 复现
```sh
node --import tsx/esm -e "
const re = /COMPANY_ROLES\s*=\s*\[([^\]]+)\]/
const text = '// 历史说明：COMPANY_ROLES = [\'ceo\',\'cfo\']\nconst COMPANY_ROLES = [\'ceo\',\'cfo\',\'new-role\'] as const\n'
const m = re.exec(text)
console.log('first match (canonical) =', m?.[1])
console.log('real array has new-role:', /COMPANY_ROLES\s*=\s*\[[^\]]*new-role/.test(text))"
# 实测输出：
# first match (canonical) = 'ceo','cfo'
# real array has new-role: true
```
端到端（临时根，8 份清单照抄实树，只改 `bootstrap.ts`）实测：baseline `OK roster-consistency（8 份角色清单一致：ceo/cfo/cmo/coo/vp-eng/vp-sales）`；注释遮蔽 + 真实数组新增 `new-role` 后仍 `OK …（8 份角色清单一致：ceo/cfo/cmo/coo/vp-eng/vp-sales）`。

## 根因与证据
`checks/gates/roster-consistency.ts:12-30` 的 8 条 `SPECS` 全是无 `g` 标志的正则，`exec` 取首处匹配；`:44-48` 直接 `spec.re.exec(readFileSync(path,'utf8'))`，不区分注释 / 字符串 / 真实声明；`([^\]]+)` 还会在第一个 `]` 处截断（内层数组或字符串里的 `]` 会提前结束）。

## 失败类与同类排查
门禁假绿 / 判据读源码字面量（[failure classes](../../../tests/failure-classes.md)）。同类：其它用正则抽源码结构的门禁与探针（`checks/gates/company-skeleton.ts`、`tools/lib/probe/company-tab-catalog.ts`、`checks/gates/replay-scene-liveness.ts` 的 `replayEligible` 读取）。

## 修复方案与范围

实际落地（commit 51bfd98449ef6e6368d1545f49b4c46284794e1f）：改用 TS AST 定位顶层真实变量数组字面量，剥离 as const，拒绝重复声明/展开/非字符串元素，空 canonical fail-closed。


## 已修判定
真实 `COMPANY_ROLES` 数组与其它 7 份清单不一致时门禁必须 FAIL，无论源码注释里是否出现同名字面量。

## 修复证据

- 改动面：`checks/gates/roster-consistency.ts`、`tests/checks/gates-negative.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1136 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts` 实测非零退出（注释遮蔽 COMPANY_ROLES 且真实数组删 cmo 时仍 OK 假绿）
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts` 实测通过（gates-negative.test.ts 全绿（含新 AST 遮蔽负例））
- 提交：commit 51bfd98449ef6e6368d1545f49b4c46284794e1f

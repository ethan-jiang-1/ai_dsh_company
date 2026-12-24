---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1157：`sanitizeHostPath` 的前视断言让 ANSI 彩色 / `-` 前缀 / 词字符前缀的宿主绝对路径完全漏脱敏

> 严重级别：P1（宿主用户名泄露进模型上下文）｜发现：2026-12-24｜状态：已修（3434a11349b5499142aeed700449d8fb8217549d）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 3434a113）— PASS（blocker 0；首轮 4 blocker 修复于 3434a113 复核清零；主修复 1449b2db）
>
> **留痕**：commit 3434a11349b5499142aeed700449d8fb8217549d
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`POSIX_HOST_PATH_RE` 的 `(?<![A-Za-z0-9_.\-/])` 前视断言把「前面紧跟字母 / 数字 / 下划线 / 点 / 减号 / 斜杠」的宿主路径整条放过。ANSI SGR 颜色前缀正好以 `m` 结尾（`\e[1;31m`、`\e[0m`），所以任何彩色 bash 输出里的宿主路径 100% 漏；`ls --color` 还会造成部分脱敏（停在 `;`，留下 `34mbowhead`）。实测 22 条真实语料 12 条泄露，用户名直接进模型上下文——而这正是该模块唯一存在的理由。

## 运行面
lib/shared（path-sanitize）→ host/fs（tool-output-sanitizer）→ 模型可见工具输出

## 复现
```sh
node --import tsx/esm -e "
import { sanitizeHostPath } from './packages/company-pack/src/lib/shared/path-sanitize.ts'
for (const s of ['\u001b[1;31m/Users/bowhead/secret.md\u001b[0m', '-/Users/bowhead/secret.md', '2/Users/bowhead/secret.md', 'path/Users/bowhead/secret.md', '../Users/bowhead/secret.md']) console.log(JSON.stringify({ in: s, out: sanitizeHostPath(s) }))"
# 实测输出（全部原样返回 = 泄露）：
# {"in":"\u001b[1;31m/Users/bowhead/secret.md\u001b[0m","out":"\u001b[1;31m/Users/bowhead/secret.md\u001b[0m"}
# {"in":"-/Users/bowhead/secret.md","out":"-/Users/bowhead/secret.md"}
# {"in":"2/Users/bowhead/secret.md","out":"2/Users/bowhead/secret.md"}
# {"in":"path/Users/bowhead/secret.md","out":"path/Users/bowhead/secret.md"}
# {"in":"../Users/bowhead/secret.md","out":"../Users/bowhead/secret.md"}
```

## 根因与证据
`packages/company-pack/src/lib/shared/path-sanitize.ts:72-75`：`${URL_SHIELD}|(?:(?<=file:\/\/)|(?<![A-Za-z0-9_.\-/]))\/${HOST_ROOTS}\/[^${REDACT_STOP_CLASS}]+`——负向前视过宽；`REDACT_STOP_CLASS` 含 `;` 造成半脱敏；`HOST_ROOTS`（`:45`）不含 `/opt` `/usr` `/srv` `/mnt` `/var/lib` `/var/log`，`//Users//` 双斜杠、UNC `\\server\share`、JSON 转义斜杠 `\/Users\/` 也全部泄露（53 例语料 27 例泄露）。

## 失败类与同类排查
信息泄露 / 守卫与执行器解释分裂（[failure classes](../../../tests/failure-classes.md)）。与 BUG-1098（`sanitizeJsonValue` 键名漏脱敏）不同——那条修 JSON 键名，本条是纯文本 content block 的正则前视。同模块：BUG-1158（凭据面零脱敏）。

## 修复方案与范围

实际落地（commit 3434a11349b5499142aeed700449d8fb8217549d）：POSIX_HOST_PATH_RE 去掉过宽负向前视改 URL_SHIELD + file:// 分支，STOP_CLASS 加控制字符、分号移出停止类，HOST_ROOTS 补 /opt /usr /srv /var/log /var/lib；JSON 转义 \/ 命中宿主根时整段归一为正斜杠；新增 UNC_HOST_PATH_RE 覆盖 \\server\share、\\?\C:\、\\?\UNC\；cleanShieldedUrl 脱 URL userinfo 并用纯词 redacted@ 保持 URL 后续路径仍受 shield。


## 已修判定
上述 5 类输入与 `/opt` `/usr` `/var/log` / UNC / JSON 转义形态在 `sanitizeHostPath` 后均不含宿主路径。

## 修复证据

- 改动面：`packages/company-pack/src/lib/shared/path-sanitize.ts`、`tests/lib/shared/path-sanitize.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1157 的回归测试）运行 `pnpm exec vitest run tests/lib/shared/path-sanitize.spec.ts` 实测非零退出（ANSI 前缀/diff -/词字符/JSON 转义斜杠/UNC 形态的宿主路径漏脱敏，URL userinfo 原样保留）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/lib/shared/path-sanitize.spec.ts` 实测通过（path-sanitize.spec.ts 全绿（含 JSON 转义与 UNC 新增用例））
- 提交：commit 3434a11349b5499142aeed700449d8fb8217549d

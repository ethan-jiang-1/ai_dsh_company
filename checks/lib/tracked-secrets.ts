// 纯逻辑：从一段文本里找「硬编码的凭据赋值」——补 tracked-token 只认 URL 查询串的形状缺口。
//
// 为什么：BUG-013 的真实形状是 `const TOKEN = '...'`（不是 `?token=`），BUG-816 补齐带前后缀环境变量名、
// camelCase（`DEEPSEEK_API_KEY` / `DSH_HUB_ADMIN_TOKEN` / `hubToken` / `hubToken_foo_bar` / `my_hubToken`）、
// 无引号 `.env`/YAML/JSON/flow-map 赋值、`Authorization: Bearer ...`、已知令牌前缀
// （`sk-`/`AKIA`/`ghp_`/`github_pat_`/`xox*-`/`AIza`）与仓内非 `content/` 的 PEM 私钥头。
// 动态取值（`token: url.searchParams.get('token')`）与安全 `${VAR}` / `${VAR:?msg}` 不命中；已知占位串显式放行（值不回传）。
const KEY_CORE = '(?:secret|token|password|passwd|api[_-]?key|access[_-]?key|private[_-]?key|credential)'
const ROLE_SUFFIX = '(?:-(?:ceo|cfo|cmo|coo|vp-eng|vp-sales|eng|sales|admin|hub|node|live|backup))'
const KEY_PART = '(?:(?:[A-Za-z0-9_]+[_-])?'
  + KEY_CORE + '(?:_[A-Za-z0-9_]+)?' + ROLE_SUFFIX + '?'
  + '|(?:[A-Za-z0-9_]*_)?[a-z][A-Za-z0-9]*(?:Secret|Token|Password|Passwd|ApiKey|AccessKey|PrivateKey|Credential)'
  + '(?:_[A-Za-z0-9_]+|[0-9]+|Env|Prod|Dev|Test|Staging|Local|Hub|Node|Admin|Auth|Api|Key|Val|Value|Str|Hex|Ceo|Cfo|Cmo|Coo|Sales|Eng|Live|Backup)?)'
const TYPE_ANNOTATION = '(?:\\s*\\??\\s*:\\s*[A-Za-z_][A-Za-z0-9_<>\\[\\]|.\\s]*)?'
const ASSIGN_SEP = `${TYPE_ANNOTATION}\\s*[:=]\\s*`
const QUOTED_ASSIGN_RE = new RegExp(
  `(?:^|[^A-Za-z0-9_])["']?(${KEY_PART})["']?${ASSIGN_SEP}`
  + '(?:(?:[!A-Za-z_][A-Za-z0-9_.?\\s]*(?:\\([^()\\n]*\\)|\\[(?:\'[^\'\\n]+\'|"[^"\\n]+")\\])?'
  + '(?:\\s*(?:===?|!==?)\\s*(?:\'[^\'\\n]*\'|"[^"\\n]*"|[A-Za-z0-9_.]+))?'
  + '\\s*(?:\\|\\||\\?\\?|\\?)\\s*(?:(?:\'[^\'\\n]*\'|"[^"\\n]*")\\s*:\\s*)?))?'
  + '(?:\'([^\'\\n]{16,})\'|"([^"\\n]{16,})"|`((?:(?!\\$\\{)[^`\\n\\s]){16,})`)',
  'gi',
)
const UNQUOTED_ASSIGN_RE = new RegExp(
  `(?:^|[\\s,{;'"\\-])["']?(${KEY_PART})["']?${ASSIGN_SEP}([^\\s'"\`][^\\s]*)`,
  'gi',
)
const BLOCK_SCALAR_HEADER_RE = new RegExp(
  `^\\s*["']?(${KEY_PART})["']?\\s*:\\s*[|>][0-9+-]*(?:\\s+#.*)?\\s*$`,
  'i',
)
const BEARER_RE = /\bBearer\s+([A-Za-z0-9+/=_.-]{20,})/g
const BASIC_AUTH_RE = /\bBasic\s+([A-Za-z0-9+/=]{20,})/g
const COOKIE_SECRET_RE = /\bCookie:\s*[^=;\n]*\b(dsh-(?:auth|remote)-[^=;\s]+)=([^;\s]{20,})/gi
const PRIV_KEY_RE = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/
const KNOWN_PREFIX_RES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bAKIA[0-9A-Z]{16}\b/g, 'AWS-ACCESS-KEY-ID'],
  [/\bghp_[A-Za-z0-9]{36}\b/g, 'GITHUB-PAT-CLASSIC'],
  [/\bgithub_pat_[A-Za-z0-9_]{22,}\b/g, 'GITHUB-PAT-FINE'],
  [/\bsk-[A-Za-z0-9_-]{20,}\b/g, 'API-KEY-PREFIX'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, 'SLACK-TOKEN'],
  [/\bAIza[0-9A-Za-z\-_]{35}\b/g, 'GOOGLE-API-KEY'],
]
const PH_WORD = '(?:replace|with|your|set|insert|enter|paste|example|placeholder|ambient|changeme|me|only'
  + '|token|secret|key|api|hub|node|admin|password|value|here|ceo|cfo|cmo)'
const ANGLE_PLACEHOLDER_RE = new RegExp(`^<${PH_WORD}(?:[-_]${PH_WORD}){0,3}>$`, 'i')
const WORD_PLACEHOLDER_RE = new RegExp(
  `^(?:(?:example[-_])?placeholder(?:[-_]${PH_WORD}){0,3}(?:[-_]\\d{1,4})?`
  + `|ambient(?:[-_]${PH_WORD}){0,2}[-_]placeholder`
  + `|(?:your|replace[-_]?me|changeme)(?:[-_]${PH_WORD}){0,3})$`,
  'i',
)
const QUOTED_VAR_SUB_RE = /^\$\{([A-Z]+(?:_[A-Z]+)*)(?::(-|\?[^}\n]*))?\}$/
const UNQUOTED_VAR_SUB_RE = /^\$\{([A-Z]+(?:_[A-Z]+)*)(?::(-|\?[^}\n]*))?\}(?:'?,?|[,;}]|\s+(?:#\s.*)?)$/
const HASH_DOC_PLACEHOLDER_RE = /^body-sha256=<[^\x00-\x7f]+>$/
const SHORT_LIT_PROP_RE = /^(?:'[^']{0,15}'|"[^"]{0,15}")\.[a-zA-Z_][a-zA-Z0-9_]*$/
const SAFE_CALL_TRAIL_RE = new RegExp(
  '^(?:\\s*\\?\\?\\s*(?:\'\'|""|undefined|null))?'
  + '(?:[\\s,;}\\])\'"]*(?:\\.(?:toEqual|toBe)\\(\\[\\]\\))?$|,\\s*[a-zA-Z_][a-zA-Z0-9_]*\\s*:)',
)
const DOTTED_REF_RE = /^[a-z][A-Za-z0-9_]*(?:\.[a-z][A-Za-z0-9_]*)+$/
const ENV_NAME_KEY_RE = /(?:_ENV|Env)$/
const ENV_NAME_VALUE_RE = /^[A-Z]+(?:_[A-Z]+)+$/
const REGEX_KEY_RE = /(?:_RE|_REGEX|_PATTERN|Regex|Pattern)$/
const REGEX_META_RE = /[\^$*+?\[\]()|\\]/
const SAFE_PROCESS_ENV_RE = /^process\.env\[(?:'([A-Z]+(?:_[A-Z]+)+)'|"([A-Z]+(?:_[A-Z]+)+)"|([a-zA-Z_][a-zA-Z0-9_.]*))\]$/
const HIGH_ENT_TOKEN_RE = /[A-Za-z0-9+/=_\-!@#$%^&*]{16,}/g
const ALNUM_RUN_RE = /[A-Za-z0-9_-]{16,}/g
const VAR_MSG_TOKEN_RE = HIGH_ENT_TOKEN_RE
const JS_DECL_PREFIX_RE = /\b(?:const|let|var)\s+$/

/** 仓库里合法的测试占位串（不是凭据）。新增占位串必须同时加到这里并在测试里说明。 */
const ALLOWED_VALUES = new Set([
  'never-render-this-placeholder',
  '0123456789abcdefghijABCDEFGHIJ',
  '0123456789abcdefghij',
  'OTHER_COMPANY_LEDGER',
])

export interface SecretAssignmentHit {
  line: number
  key: string
  valueLength: number
  entropy: number
}

function entropy(value: string): number {
  const counts = new Map<string, number>()
  for (const char of value) counts.set(char, (counts.get(char) ?? 0) + 1)
  let result = 0
  for (const count of counts.values()) {
    const p = count / value.length
    result -= p * Math.log2(p)
  }
  return result
}

function isBenignDottedRef(value: string): boolean {
  if (!DOTTED_REF_RE.test(value)) return false
  return value.split('.').every(seg => seg.length < 16 || entropy(seg) < 3.5)
}

function isSafeProcessEnv(value: string): boolean {
  const match = SAFE_PROCESS_ENV_RE.exec(value)
  if (match === null) return false
  const bare = match[3]
  if (bare === undefined) return true
  if (ENV_NAME_VALUE_RE.test(bare) || isBenignDottedRef(bare)) return true
  return bare.length < 16 || entropy(bare) < 3.5
}

function isSafeVarSubstitution(text: string, allowUnquotedTail: boolean): boolean {
  const match = (allowUnquotedTail ? UNQUOTED_VAR_SUB_RE : QUOTED_VAR_SUB_RE).exec(text)
  if (match === null) return false
  const modifier = match[2]
  if (modifier !== undefined && modifier.startsWith('?')) {
    VAR_MSG_TOKEN_RE.lastIndex = 0
    for (const tokenMatch of modifier.slice(1).matchAll(VAR_MSG_TOKEN_RE)) {
      const token = tokenMatch[0]
      if (!ENV_NAME_VALUE_RE.test(token) && entropy(token) >= 3.5) return false
    }
  }
  return true
}

function isSkippableValue(value: string, tail?: string): boolean {
  return ALLOWED_VALUES.has(value)
    || ANGLE_PLACEHOLDER_RE.test(value)
    || WORD_PLACEHOLDER_RE.test(value)
    || HASH_DOC_PLACEHOLDER_RE.test(value)
    || isSafeVarSubstitution(value, false)
    || (tail !== undefined && isSafeVarSubstitution(tail, true))
}

function isBenignRegexLiteral(value: string): boolean {
  const match = /^\/(.+)\/[a-z]*$/.exec(value)
  if (match?.[1] === undefined) return false
  const inner = match[1]
  if (!REGEX_META_RE.test(inner)) return false
  ALNUM_RUN_RE.lastIndex = 0
  for (const run of inner.matchAll(ALNUM_RUN_RE)) {
    if (entropy(run[0]) >= 3.5) return false
  }
  return true
}

function hasHighEntropyCallArg(argText: string): boolean {
  const args = argText.split(',').map(part => part.trim()).filter(part => part !== '')
  for (const rawArg of args) {
    const unquoted = (
      (rawArg.startsWith("'") && rawArg.endsWith("'"))
      || (rawArg.startsWith('"') && rawArg.endsWith('"'))
    )
      ? rawArg.slice(1, -1)
      : rawArg
    if (isBenignRegexLiteral(unquoted) || ENV_NAME_VALUE_RE.test(unquoted) || isBenignDottedRef(unquoted)) continue
    if (SHORT_LIT_PROP_RE.test(unquoted)) continue
    if (unquoted.length >= 16 && entropy(unquoted) >= 3.5) return true
    HIGH_ENT_TOKEN_RE.lastIndex = 0
    for (const chunk of unquoted.matchAll(HIGH_ENT_TOKEN_RE)) {
      if (!ENV_NAME_VALUE_RE.test(chunk[0]) && !isBenignDottedRef(chunk[0]) && entropy(chunk[0]) >= 3.5) return true
    }
  }
  return false
}

function isSafeCallExpression(tail: string): boolean {
  const s = tail.trim()
  const head = /^[a-zA-Z_][a-zA-Z0-9_?.]*\(/.exec(s)
  if (head === null) return false
  let i = head[0].length - 1
  let depth = 0
  let spanStart = -1
  let quote: string | undefined
  while (i < s.length) {
    const ch = s[i]
    if (quote !== undefined) {
      if (ch === '\\') { i += 2; continue }
      if (ch === quote) quote = undefined
      i += 1
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      i += 1
      continue
    }
    if (ch === '(') {
      if (depth === 0) spanStart = i + 1
      depth += 1
    } else if (ch === ')') {
      depth -= 1
      if (depth === 0) {
        if (hasHighEntropyCallArg(s.slice(spanStart, i))) return false
        const rest = s.slice(i + 1)
        if (SAFE_CALL_TRAIL_RE.test(rest)) return true
        const next = /^\??\.[a-zA-Z_][a-zA-Z0-9_]*\(/.exec(rest)
        if (next === null) return false
        spanStart = i + 1 + next[0].length
        i = spanStart
        depth = 1
        continue
      }
    }
    i += 1
  }
  return false
}

function isBenignKeyValue(key: string, value: string): boolean {
  if (ENV_NAME_KEY_RE.test(key) && ENV_NAME_VALUE_RE.test(value)) return true
  if (REGEX_KEY_RE.test(key) && isBenignRegexLiteral(value)) return true
  return false
}

/**
 * 找文本中的硬编码凭据赋值、已知令牌前缀、高熵 Bearer 与 PEM 私钥头。
 * @param text - 文件全文。
 */
export function findSecretAssignments(text: string): readonly SecretAssignmentHit[] {
  const hits: SecretAssignmentHit[] = []
  const lines = text.split('\n')
  for (let index = 0; index < lines.length; index++) {
    const line = String(lines[index])
    const lineNo = index + 1
    if (PRIV_KEY_RE.test(line)) {
      hits.push({ line: lineNo, key: 'private-key', valueLength: line.trim().length, entropy: 0 })
      continue
    }
    let matched = false
    for (const [prefixRe, label] of KNOWN_PREFIX_RES) {
      prefixRe.lastIndex = 0
      const prefixMatch = prefixRe.exec(line)
      if (prefixMatch !== null && !ALLOWED_VALUES.has(prefixMatch[0])) {
        hits.push({ line: lineNo, key: label, valueLength: prefixMatch[0].length, entropy: entropy(prefixMatch[0]) })
        matched = true
        break
      }
    }
    if (matched) continue
    const blockHeader = BLOCK_SCALAR_HEADER_RE.exec(line)
    if (blockHeader !== null) {
      // BUG-874 / BUG-1002：块标量可带显式缩进指示符（|2）与行尾注释；跳过空行、# 注释与短前导行，按首个高熵内容行判定。
      const headerIndent = line.search(/\S/)
      for (let probe = index + 1; probe < lines.length; probe += 1) {
        const rawCandidate = lines[probe] ?? ''
        const trimmed = rawCandidate.trim()
        if (trimmed === '') continue
        // Check dedent BEFORE skipping `#` comments so a Markdown heading at lower indent terminates the scalar (BUG-1002).
        if (headerIndent >= 0 && rawCandidate.search(/\S/) <= headerIndent) break
        if (trimmed.startsWith('#')) continue
        const candidate = trimmed.replace(/^['"]|['"]$/gu, '')
        if (candidate.length >= 16 && !isSkippableValue(candidate) && !isBenignKeyValue(String(blockHeader[1]), candidate)) {
          const score = entropy(candidate)
          if (score >= 3.5) {
            hits.push({ line: probe + 1, key: String(blockHeader[1]), valueLength: candidate.length, entropy: score })
            matched = true
            break
          }
        }
      }
      if (matched) continue
    }
    BEARER_RE.lastIndex = 0
    let bearerScanned = false
    for (const bearerMatch of line.matchAll(BEARER_RE)) {
      const value = String(bearerMatch[1])
      const score = entropy(value)
      if (!isSkippableValue(value) && score >= 3.5) {
        hits.push({ line: lineNo, key: 'Bearer', valueLength: value.length, entropy: score })
        bearerScanned = true
        break
      }
    }
    if (bearerScanned) continue
    let authScanned = false
    for (const authRe of [BASIC_AUTH_RE]) {
      authRe.lastIndex = 0
      for (const authMatch of line.matchAll(authRe)) {
        const value = String(authMatch[1])
        if (!isSkippableValue(value) && entropy(value) >= 3.5) {
          hits.push({ line: lineNo, key: 'Basic', valueLength: value.length, entropy: entropy(value) })
          authScanned = true
          break
        }
      }
    }
    if (authScanned) continue
    COOKIE_SECRET_RE.lastIndex = 0
    for (const cookieMatch of line.matchAll(COOKIE_SECRET_RE)) {
      const value = String(cookieMatch[2])
      if (!isSkippableValue(value) && entropy(value) >= 3.5) {
        hits.push({ line: lineNo, key: String(cookieMatch[1]), valueLength: value.length, entropy: entropy(value) })
        authScanned = true
        break
      }
    }
    if (authScanned) continue
    QUOTED_ASSIGN_RE.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = QUOTED_ASSIGN_RE.exec(line)) !== null) {
      const key = String(match[1])
      const value = match[2] ?? match[3] ?? match[4] ?? ''
      if (value.length < 16 || isSkippableValue(value) || isBenignKeyValue(key, value)) continue
      const score = entropy(value)
      if (score < 3.5) continue
      hits.push({ line: lineNo, key, valueLength: value.length, entropy: score })
      matched = true
      break
    }
    if (matched) continue
    UNQUOTED_ASSIGN_RE.lastIndex = 0
    while ((match = UNQUOTED_ASSIGN_RE.exec(line)) !== null) {
      const key = String(match[1])
      const rawValue = String(match[2])
      const valueStart = match.index + match[0].length - rawValue.length
      const keyStart = match.index + match[0].indexOf(key)
      if (JS_DECL_PREFIX_RE.test(line.slice(0, keyStart))) {
        UNQUOTED_ASSIGN_RE.lastIndex = valueStart
        continue
      }
      const value = rawValue.replace(/[,;\}"']+$/, '')
      const tail = line.slice(valueStart)
      if (value.length < 16 || isBenignDottedRef(value) || isSkippableValue(value, tail) || isBenignKeyValue(key, value)) {
        UNQUOTED_ASSIGN_RE.lastIndex = valueStart
        continue
      }
      if (isSafeProcessEnv(value) || isSafeCallExpression(tail)) {
        UNQUOTED_ASSIGN_RE.lastIndex = valueStart
        continue
      }
      const score = entropy(value)
      if (score >= 3.5) {
        hits.push({ line: lineNo, key, valueLength: value.length, entropy: score })
        break
      }
      UNQUOTED_ASSIGN_RE.lastIndex = valueStart
    }
  }
  return hits
}

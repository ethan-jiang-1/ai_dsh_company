import { describe, expect, it } from 'vitest'
import { findSecretAssignments } from '../../../checks/lib/tracked-secrets.ts'

// 2026-10-25：补 BUG-013 的形状缺口——tracked-token 只认 `?token=`，不认 `const TOKEN = '...'`。
// 负例留证 2026-10-25：把本 spec 的实现退化成只认 URL 形状（BUG-013 回归）→ `pnpm test` 红；
// 还原纯逻辑 → 绿。真实 tracked 面的红/绿由 checks/gates/tracked-secrets.ts 在 verify 里跑。
// 样本用拼接构造：避免把高熵字面量写进 tracked 源（否则 tracked-secrets 会按设计把自己人判红）。
const SAMPLE = ['Q7mN2pR8', 'sT4vW9xY', '3zA6bC1d', 'E5fG0hJk'].join('')

describe('tracked-secrets（硬编码凭据赋值）', () => {
  it('命中 const TOKEN = <高熵字面量>', () => {
    const hits = findSecretAssignments(`const TOKEN = '${SAMPLE}'`)
    expect(hits).toHaveLength(1)
    expect(hits[0]?.key).toBe('TOKEN')
    expect(hits[0]?.line).toBe(1)
  })

  it('命中 api_key: "..." 等键名变体', () => {
    expect(findSecretAssignments(`api_key: "${SAMPLE}"`)).toHaveLength(1)
  })

  it('不命中动态取值（BUG-013 修复前的误报形状）', () => {
    expect(findSecretAssignments("token: url.searchParams.get('token')")).toEqual([])
  })

  it('不命中已知测试占位串与短值', () => {
    expect(findSecretAssignments("secret = 'never-render-this-placeholder'")).toEqual([])
    expect(findSecretAssignments("token = 'short'")).toEqual([])
  })

  it('不命中含插值的模板字面量；命中静态无插值模板字面量（BUG-1002）', () => {
    expect(findSecretAssignments('token = `${prefix}-${suffix}`')).toEqual([])
    expect(findSecretAssignments(`token = \`${SAMPLE}\``)).toHaveLength(1)
  })

  // 负例留证 2026-12-20：BUG-816 —— 真实环境变量前缀、camelCase、无引号 .env/YAML、Bearer 与非 content/ PEM 私钥全部漏检（红）。
  it('BUG-816：命中带前后缀环境变量、camelCase、无引号 .env/YAML、Bearer 与 PEM 私钥', () => {
    const skSample = ['sk-', 'a1B2c3D4e5F6g7H8i9J0k1L2'].join('')
    const lowEntSk = ['sk-', 'a'.repeat(24)].join('')
    const hexA = ['01234567', '89abcdef', 'fedcba98', '76543210'].join('')
    const hexB = ['a1b2c3d4', 'e5f60718', '293a4b5c', '6d7e8f90'].join('')
    const pemHeader = ['-----BEGIN ', 'RSA PRIVATE KEY-----'].join('')
    const dsKey = ['DEEPSEEK', 'API', 'KEY'].join('_')
    const eq = (k: string, v: string): string => `${k}=${v}`
    const lines = [
      `${dsKey}="${skSample}"`,
      `${dsKey}="${lowEntSk}"`,
      `DSH_HUB_ADMIN_TOKEN="${hexA}"`,
      `DSH_HUB_TOKEN_CEO="${hexB}"`,
      `COMPANY_HUB_TOKEN="${hexA}"`,
      `COMPANY_NODE_TOKEN="${hexB}"`,
      `const hubToken = "${hexA}"`,
      `const adminToken = "${hexB}"`,
      `${dsKey}=${skSample}`,
      `export DSH_HUB_ADMIN_TOKEN=${hexA}`,
      `DSH_HUB_TOKEN_CFO: ${hexB}`,
      `Authorization: Bearer ${hexA}`,
      pemHeader,
      // BLOCKER 1: _ENV/_PATTERN keys with real high-entropy values must NOT be exempted.
      `export const DSH_HUB_TOKEN_ENV = "${hexA}"`,
      `COMPANY_HUB_TOKEN_ENV=${hexA}`,
      `hubTokenEnv: ${hexB}`,
      `API_KEY_PATTERN="${hexA}"`,
      // BLOCKER 2: substrings like fake/sample/xxxxx inside real secrets must NOT suppress detection.
      `DSH_HUB_ADMIN_TOKEN="${hexA}fake"`,
      `Authorization: Bearer sample${hexA}`,
      ['sk-', 'AbCdEf1234567890xxxxx123'].join(''),
      `DSH_HUB_TOKEN_CEO=${hexA}xxxxx`,
      // BLOCKER 3: JSON quoted keys, YAML list env, special chars, inline env, camelCase suffix.
      `{"DSH_HUB_ADMIN_TOKEN": "${hexA}"}`,
      `  - DSH_HUB_ADMIN_TOKEN=${hexA}`,
      `  - "DSH_HUB_ADMIN_TOKEN=${hexA}"`,
      `"DSH_HUB_ADMIN_TOKEN": ${hexA}`,
      `'DSH_HUB_ADMIN_TOKEN': ${hexA}`,
      `DSH_HUB_ADMIN_TOKEN=${hexA},`,
      `DSH_HUB_ADMIN_TOKEN=${hexA};`,
      `{DSH_HUB_ADMIN_TOKEN: ${hexA}}`,
      eq('DB_PASSWORD', `abc,def${hexA}`),
      eq('DB_PASSWORD', `abc#def${hexA}`),
      eq('DSH_HUB_ADMIN_TOKEN', `Abc!123@${hexA}`),
      `env DSH_HUB_ADMIN_TOKEN=${hexA} node app.js`,
      `env FOO="a b" DSH_HUB_ADMIN_TOKEN=${hexA} node app.js`,
      `  - DSH_HUB_TOKEN_CEO=short DSH_HUB_ADMIN_TOKEN=${hexA}`,
      `const hubTokenProd = "${hexA}"`,
      `const hubToken_prod = "${hexA}"`,
      // R2 BLOCKER 2: secrets wrapped in <...>, ${...}, prefixes, or bogus code-expr must NOT be exempted.
      eq('DSH_HUB_ADMIN_TOKEN', `"<${hexA}>"`),
      eq('DSH_HUB_ADMIN_TOKEN', `"\${${hexA}}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `\${a}${hexA}`),
      eq('DSH_HUB_ADMIN_TOKEN', `"placeholder-${hexA}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `"your-${hexA}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `"changeme-${hexA}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `"replace_me_${hexA}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `"example-x-placeholder-${hexA}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `"ambient-${hexA}-placeholder"`),
      eq('DSH_HUB_ADMIN_TOKEN', `body-sha256=${hexA}`),
      eq('DSH_HUB_ADMIN_TOKEN', `readEnvValue(${hexA}`),
      eq('DSH_HUB_TOKEN_ENV', ['A1B2C3D4', 'E5F6G7H8', 'I9J0K1L2', 'M3N4O5P6'].join('')),
      eq('API_KEY_PATTERN', `"/${hexA}/i"`),
      // R3 BLOCKER 1: reversed/multi-key/flow-map/semicolon/comma/env-i assignments & camelCase variants.
      `${eq('DSH_HUB_TOKEN_CEO', hexA)} DSH_HUB_ADMIN_TOKEN=short`,
      `${eq('DSH_HUB_TOKEN_CEO', hexA)} DSH_HUB_ADMIN_TOKEN=\${A}`,
      `{FOO: bar, DSH_HUB_ADMIN_TOKEN: ${hexA}}`,
      `{"a": 1, "DSH_HUB_ADMIN_TOKEN": ${hexA}}`,
      `  - { a: 1, DSH_HUB_ADMIN_TOKEN: ${hexA} }`,
      `const x = 1; ${eq('DSH_HUB_ADMIN_TOKEN', hexA)}`,
      `export FOO=1 ; ${eq('DSH_HUB_ADMIN_TOKEN', hexA)}`,
      `DSH_HUB_TOKEN_CEO=\${A},${eq('DSH_HUB_ADMIN_TOKEN', hexA)}`,
      `env -i ${eq('DSH_HUB_ADMIN_TOKEN', hexA)} node app.js`,
      `const hubToken_ceo = "${hexA}"`,
      `const hubToken_foo_bar = "${hexA}"`,
      `const hubToken2 = "${hexA}"`,
      `const my_hubToken = "${hexA}"`,
      // R3 BLOCKER 2: fallback :-/:=/+, trailing after ${VAR}, high-entropy call args, alpha tails, non-hex regex, digit env.
      eq('DSH_HUB_ADMIN_TOKEN', `\${DSH_HUB_ADMIN_TOKEN:-${hexA}}`),
      eq('DSH_HUB_ADMIN_TOKEN', `"\${DSH_HUB_ADMIN_TOKEN:-${hexA}}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `"\${DSH_HUB_ADMIN_TOKEN:=${hexA}}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `"\${DSH_HUB_ADMIN_TOKEN:+${hexA}}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `"\${DSH_HUB_ADMIN_TOKEN} ${hexA}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `"\${DSH_HUB_ADMIN_TOKEN},${hexA}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `"\${${['A1B2C3D4', 'E5F6G7H8', 'I9J0K1L2', 'M3N4O5P6'].join('')}}"`),
      eq('DSH_HUB_ADMIN_TOKEN', `readEnvValue(${SAMPLE})`),
      eq('DB_PASSWORD', `MyPass(${hexA})`),
      eq('DB_PASSWORD', `Abc(${hexA}!@#)`),
      eq('DSH_HUB_ADMIN_TOKEN', `Buffer.from("${hexA}")`),
      `token = atob("${SAMPLE}")`,
      eq('DSH_HUB_ADMIN_TOKEN', `process.env[${hexA}]`),
      eq('DSH_HUB_ADMIN_TOKEN', `process.env[${hexB}]`),
      eq('DSH_HUB_ADMIN_TOKEN', `process.env[${SAMPLE}]`),
      // R4 blockers: .toEqual/.toBe call tails & unquoted JWT / high-entropy dotted values + skipped-prefix rewind.
      eq('DSH_HUB_ADMIN_TOKEN', `getToken().toEqual("${hexA}")`),
      eq('DSH_HUB_ADMIN_TOKEN', `getToken().toBe("${hexA}")`),
      eq('DSH_HUB_ADMIN_TOKEN', `getToken().toEqual({ a: "${hexA}" })`),
      eq('DSH_HUB_ADMIN_TOKEN', ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'c2VjcmV0dG9rZW4xMjM0'].join('.')),
      `DSH_HUB_ADMIN_TOKEN: ${['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'c2VjcmV0dG9rZW4xMjM0'].join('.')}`,
      eq('DSH_HUB_ADMIN_TOKEN', `readEnvValue("${['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'c2VjcmV0dG9rZW4xMjM0'].join('.')}")`),
      `const hubToken = a,${eq('DSH_HUB_ADMIN_TOKEN', hexA)}`,
      `${eq('DSH_HUB_TOKEN_CEO', 'a'.repeat(120))},${eq('DSH_HUB_ADMIN_TOKEN', hexA)}`,
      eq('DSH_HUB_ADMIN_TOKEN', '"${A:?AbCdEf12!@#gHiJkL34$%^mNoPqR56}"'),
      eq('API_KEY_PATTERN', '"/^a1B2c3D4e5F6g7-H8i9J0k1L2m3N4$/i"'),
      eq('DSH_HUB_ADMIN_TOKEN', '"your-AbCdEfGhIjKlMnOpQrStUvWxYzAbCdEf"'),
      eq('DSH_HUB_ADMIN_TOKEN', '"<token-AbCdEfGhIjKlMnOpQrStUvWx>"'),
      eq('API_KEY_PATTERN', `/${SAMPLE}/i`),
      eq('DSH_HUB_TOKEN_ENV', `"SECRET_${['9F8E7D6C', '5B4A3210'].join('')}"`),
      // Remaining known prefixes.
      ['AKIA', '1234567890ABCDEF'].join(''),
      ['ghp_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join(''),
      ['github_pat_', 'a1B2c3D4e5F6g7H8i9J0k1L2'].join(''),
      ['xoxb-', '1234567890-abcdef'].join(''),
      ['AIza', 'SyA1B2C3D4E5F6G7H8I9J0K1L2M3N4O5P6Q'].join(''),
    ]
    for (const line of lines) {
      expect(findSecretAssignments(line).length, `应命中：${line.slice(0, 28)}`).toBeGreaterThanOrEqual(1)
    }
  })

  it('BUG-816：不误报占位符、计数/正则标识与点号属性链', () => {
    const safe = [
      'const HASH_TOKEN_RE = /body-sha256=\\S+/u',
      'const tokens = measurement.totalTokens',
      'const tokenLen = row.tokenLength',
      'export const COMPANY_HUB_TOKEN_ENV = \'COMPANY_HUB_TOKEN\'',
      'DSH_HUB_TOKEN_CEO=<replace-with-token>',
      'DSH_HUB_ADMIN_TOKEN=${DSH_HUB_ADMIN_TOKEN}',
      'DSH_HUB_ADMIN_TOKEN: ${DSH_HUB_ADMIN_TOKEN:?set DSH_HUB_ADMIN_TOKEN in the env file}',
      'hubToken: someService.auth.tokenValue',
      `${['DEEPSEEK', 'API', 'KEY'].join('_')}=example-placeholder-value-1234`,
    ]
    for (const line of safe) {
      expect(findSecretAssignments(line), `不应误报：${line}`).toEqual([])
    }
  })
})


// 负例留证 2026-12-21：BUG-848 —— 新扫描仍漏 TS 类型注解、角色驼峰后缀、YAML 块标量、多 Bearer、Basic/Cookie。
describe('BUG-848：新增凭据形状不被漏扫', () => {
  it('BUG-848：typed/camelRole/YAML block/Bearer/Basic/Cookie 均命中', () => {
    const v = 'Ab9xK2mQ7pR4tY8w' + 'Zn3L5vC6bN1sD0fG'
    const lines = [
      `const hubToken: string = "${v}"`,
      `const hubTokenCeo = "${v}"`,
      `SERVICE_API_KEY: |\n  ${v}`,
      `Authorization: Bearer example-placeholder-value-1234 ; Authorization: Bearer ${v}`,
      `Authorization: Basic ${Buffer.from(`user:${v}`).toString('base64')}`,
      `Cookie: dsh-auth-x-abc=${v}`,
    ]
    for (const line of lines) {
      expect(findSecretAssignments(line).length, line.split('\n')[0]?.slice(0, 24)).toBeGreaterThanOrEqual(1)
    }
  })
})

// 负例留证 2026-12-23：BUG-1002 —— 静态反引号模板串、env/process.env 回退、三元右侧字面量、YAML 块标量注释与 PGP PRIVATE KEY BLOCK 均漏检。
describe('BUG-1002：反引号/回退/三元/YAML 块注释/PGP 私钥不漏扫', () => {
  it('BUG-1002：六类绕过写法全部命中且动态插值模板不误报', () => {
    const v = SAMPLE
    const pgp = ['-----BEGIN ', 'PGP PRIVATE KEY BLOCK-----'].join('')
    const hits = [
      `const apiKey = \`${v}\``,
      `const token = env.foo || '${v}'`,
      `const token = process.env['MY_TOKEN'] || '${v}'`,
      `const token = getEnv('TOKEN') || '${v}'`,
      `const token = env.FOO?.bar || '${v}'`,
      `const apiKey = cond ? '${v}' : ''`,
      `const apiKey = cond ? '' : '${v}'`,
      `const apiKey = !isProd ? '${v}' : ''`,
      `const apiKey = mode === 'prod' ? '${v}' : ''`,
      `token: |\n  # comment line here\n  ${v}\n`,
      pgp,
    ]
    for (const sample of hits) {
      expect(findSecretAssignments(sample).length, sample.slice(0, 32)).toBeGreaterThanOrEqual(1)
    }
    expect(findSecretAssignments('const apiKey = `${env.API_KEY}`')).toEqual([])
    expect(findSecretAssignments('const token = env.foo || process.env.BACKUP_TOKEN')).toEqual([])
    expect(findSecretAssignments(`token: |\n# heading\n  ${v}\n`)).toEqual([])
  })
})
// 负例留证 2026-12-23：BUG-874 —— tracked-secrets 漏扫 YAML block scalar 变体（|2、空首行、行尾注释）。
describe('BUG-874：YAML block scalar 变体不漏扫', () => {
  it('BUG-874：|2、空首行、行尾注释三种块标量均命中', () => {
    const v = SAMPLE
    for (const text of [
      `API_TOKEN: |2\n  ${v}\n`,
      `API_TOKEN: |\n\n  ${v}\n`,
      `API_TOKEN: | # secret\n  ${v}\n`,
    ]) {
      expect(findSecretAssignments(text).length, text.split('\n')[0]).toBeGreaterThanOrEqual(1)
    }
  })
})

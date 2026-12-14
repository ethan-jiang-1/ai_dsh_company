import { existsSync, globSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  isCordisGroupEntry,
  loadCordisYaml,
  presetDefinitions,
} from '../../../../vendor/dsh/scripts/cordis-yaml.ts'
import {
  exclusivePlaneRowIds,
  metadataExpressionErrors,
} from '../../../../vendor/dsh/scripts/verify-cordis-config.ts'
import {
  scanSlotFiles,
  slotDeclarations,
  slotRegistrations,
} from '../../../../vendor/dsh/scripts/slot-walk.ts'
import {
  EXPERIMENTAL_BUNDLES,
  EXTENSION_BUNDLES,
  OPTIONAL_BUNDLES,
  PROFILE_TEMPLATES,
  PROTECTED_PLUGINS,
} from '../../../../vendor/dsh/packages/util/official-bundles/src/index.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

interface PackageManifestLike {
  dsh?: {
    bundle?: { patch?: string[] }
    client?: { inject?: string[] }
  }
}

function readJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(resolve(ROOT, relPath), 'utf8')) as T
}

function asArray(val: unknown): unknown[] {
  return Array.isArray(val) ? val : []
}

function collectMetadataViolations(
  entry: unknown,
  file: string,
  path: string,
  out: string[],
): void {
  if (typeof entry !== 'object' || entry === null) return
  const rec = entry as Record<string, unknown>
  for (const err of metadataExpressionErrors(rec, path)) {
    out.push(`${file}${err}`)
  }
  if (isCordisGroupEntry(rec)) {
    rec.config.forEach((child, idx) => {
      collectMetadataViolations(child, file, `${path}.config[${String(idx)}]`, out)
    })
  }
  if (typeof rec.config === 'object' && rec.config !== null) {
    const cfg = rec.config as Record<string, unknown>
    if (Array.isArray(cfg.plugins)) {
      cfg.plugins.forEach((child, idx) => {
        collectMetadataViolations(child, file, `${path}.config.plugins[${String(idx)}]`, out)
      })
    }
  }
  if (Array.isArray(rec.insert)) {
    rec.insert.forEach((child, idx) => {
      collectMetadataViolations(child, file, `${path}.insert[${String(idx)}]`, out)
    })
  }
}

function runCordisConfigAudit(): void {
  const t0 = performance.now()
  const baseFile = 'vendor/dsh/packages/bundle/base/cordis.patch.yml'
  const webAppFile = 'vendor/dsh/packages/bundle/web-app/cordis.patch.yml'
  const companyManifest = readJson<PackageManifestLike>('packages/company-pack/package.json')
  const companyPatchFiles = (companyManifest.dsh?.bundle?.patch ?? []).map(
    rel => `packages/company-pack/${rel.replace(/^\.\//, '')}`,
  )

  const allHostLayers = [baseFile, webAppFile, ...companyPatchFiles]
  const disabledHostRows = new Set<string>()
  const activeCandidateRows = new Set<string>()
  const metadataErrors: string[] = []

  for (const rel of allHostLayers) {
    const entries = asArray(loadCordisYaml(readFileSync(resolve(ROOT, rel), 'utf8')))
    entries.forEach((entry, idx) => {
      collectMetadataViolations(entry, rel, `[${String(idx)}]`, metadataErrors)
      if (typeof entry === 'object' && entry !== null) {
        const rec = entry as Record<string, unknown>
        if (rec.disabled === true && typeof rec.id === 'string') {
          disabledHostRows.add(rec.id)
        }
      }
    })
    for (const id of exclusivePlaneRowIds(entries)) {
      activeCandidateRows.add(id)
    }
  }
  const activeHostRows = new Set(
    [...activeCandidateRows].filter(id => !disabledHostRows.has(id)),
  )

  const planeCollisions: string[] = []
  const missingCompaction: string[] = []
  const playwrightWithoutTimeout: string[] = []
  const presetDetails: string[] = []

  for (const rel of companyPatchFiles) {
    const entries = asArray(loadCordisYaml(readFileSync(resolve(ROOT, rel), 'utf8')))
    for (const def of presetDefinitions(entries)) {
      const presetRows = exclusivePlaneRowIds(def.plugins)
      const dupes = [...presetRows].filter(id => activeHostRows.has(id))
      for (const id of dupes) {
        planeCollisions.push(`${rel}#${def.id}: row "${id}" active on both host and preset planes`)
      }
      const yamlText = readFileSync(resolve(ROOT, rel), 'utf8')
      const hasCompaction = yamlText.includes('@deepseek-ai/dsh-compaction-basic')
      const hasPruner = yamlText.includes('@deepseek-ai/dsh-compaction-tool-result-pruner')
      if (!hasCompaction || !hasPruner) {
        missingCompaction.push(
          `${def.id} (${rel}): compaction-basic=${String(hasCompaction)}, tool-result-pruner=${String(hasPruner)}`,
        )
      }
      if (yamlText.includes('browser-use-playwright-mcp') && !yamlText.includes('toolCallTimeoutMs')) {
        playwrightWithoutTimeout.push(`${def.id} (${rel})`)
      }
      presetDetails.push(`${def.id}:rows=${String(presetRows.size)}`)
    }
  }

  const ms = (performance.now() - t0).toFixed(1)
  console.log(`\n=== EXP-1A: Cordis Preset Plane Separation & Metadata Audit (${ms}ms) ===`)
  console.log(`Checked host/preset layers (${String(allHostLayers.length)} files): ${presetDetails.join(', ')}`)
  console.log(`metadataExpressionErrors count=${String(metadataErrors.length)}`)
  for (const err of metadataErrors) console.log(`  META_ERR: ${err}`)
  console.log(`planeCollisions count=${String(planeCollisions.length)}`)
  for (const col of planeCollisions) console.log(`  PLANE_COLLISION: ${col}`)
  console.log(`missingCompactionOrPruner count=${String(missingCompaction.length)}`)
  for (const item of missingCompaction) console.log(`  MISSING_COMPACTION: ${item}`)
  console.log(`playwrightMissingToolCallTimeoutMs count=${String(playwrightWithoutTimeout.length)}`)
  for (const item of playwrightWithoutTimeout) console.log(`  MISSING_MCP_TIMEOUT: ${item}`)
}

function runSlotWalkAudit(): void {
  const t0 = performance.now()
  const vendorFiles = scanSlotFiles(ROOT, ['vendor/dsh/packages/**/src/**/*.{ts,tsx}'])
  const companyFiles = scanSlotFiles(ROOT, ['packages/company-pack/src/**/*.{ts,tsx}'])
  const declaredKeys = new Set<string>()
  const vendorDeclByKey = new Map<string, string>()

  for (const file of [...vendorFiles, ...companyFiles]) {
    for (const decl of slotDeclarations(file)) {
      declaredKeys.add(decl.key)
      vendorDeclByKey.set(decl.key, decl.kind)
    }
  }

  const companyRegs = companyFiles.flatMap(file => slotRegistrations(file))
  const undeclaredRegs = companyRegs.filter(reg => !declaredKeys.has(reg.key))
  const uniqueKeys = [...new Set(companyRegs.map(r => r.key))].sort()
  const ms = (performance.now() - t0).toFixed(1)

  console.log(`\n=== EXP-1B: slot-walk Client AST Audit (${ms}ms) ===`)
  console.log(`Declared SlotMap keys across vendor+company: ${String(declaredKeys.size)}`)
  console.log(`Company slotRegistrations total=${String(companyRegs.length)}, uniqueKeys=${String(uniqueKeys.length)}`)
  for (const reg of companyRegs) {
    console.log(
      `  REG [${reg.key}] kind=${vendorDeclByKey.get(reg.key) ?? 'UNDECLARED'} `
      + `id=${reg.id ?? reg.entryKey ?? '-'} comp=${reg.component} @ ${reg.source}`,
    )
  }
  console.log(`undeclaredRegistrations=${String(undeclaredRegs.length)}`)
  for (const bad of undeclaredRegs) console.log(`  UNDECLARED_SLOT: ${bad.key} @ ${bad.source}`)
}

function runOfficialBundlesAndToolsAudit(): void {
  const t0 = performance.now()
  const companyPatch = readFileSync(resolve(ROOT, 'packages/company-pack/cordis.patch.yml'), 'utf8')
  const companyManifest = readJson<PackageManifestLike>('packages/company-pack/package.json')
  const disabledInCompany = asArray(loadCordisYaml(companyPatch))
    .filter((entry): entry is Record<string, unknown> =>
      typeof entry === 'object' && entry !== null && (entry as Record<string, unknown>).disabled === true)
    .map(entry => String(entry.id ?? entry.name))

  const hostToolFiles = globSync('packages/company-pack/src/host/**/*-tool.ts', { cwd: ROOT })
  const extraToolFiles = [
    'packages/company-pack/src/host/cultivation/cultivation.ts',
    'packages/company-pack/src/host/workspace/workspace-doors.ts',
    'packages/company-pack/src/host/delegation/workflow-runs.ts',
    'packages/company-pack/src/host/delegation/subagent-retry.ts',
  ]
  const allToolCandidates = [...new Set([...hostToolFiles, ...extraToolFiles])].sort()

  const toolAudit: string[] = []
  for (const rel of allToolCandidates) {
    if (!existsSync(resolve(ROOT, rel))) continue
    const text = readFileSync(resolve(ROOT, rel), 'utf8')
    const registersTool = text.includes('tools.register(') || text.includes('registerLocalizedRegistration(')
    if (!registersTool) continue
    const hasTimeoutMs = /timeoutMs\s*:/.test(text)
    const toolNameMatch = /name:\s*['"]([a-z0-9_]+)['"]/.exec(text)
    toolAudit.push(`${toolNameMatch?.[1] ?? rel} (${rel}) timeoutMs=${String(hasTimeoutMs)}`)
  }

  const ms = (performance.now() - t0).toFixed(1)
  console.log(`\n=== EXP-1C/D: Official Bundles & Custom Tool timeoutMs Audit (${ms}ms) ===`)
  console.log(`Official PROFILE_TEMPLATES: ${Object.keys(PROFILE_TEMPLATES).join(', ')}`)
  console.log(`Official PROTECTED_PLUGINS=${String(PROTECTED_PLUGINS.size)}, OPTIONAL_BUNDLES=${String(OPTIONAL_BUNDLES.length)}, EXTENSION_BUNDLES=${String(EXTENSION_BUNDLES.length)}, EXPERIMENTAL_BUNDLES=${String(EXPERIMENTAL_BUNDLES.length)}`)
  console.log(`company-pack cordis.patch.yml disabled count=${String(disabledInCompany.length)}: ${disabledInCompany.join(', ')}`)
  console.log(`company-pack client.inject count=${String(companyManifest.dsh?.client?.inject?.length ?? 0)}`)
  console.log(`Custom tools audit (${String(toolAudit.length)} files):`)
  for (const row of toolAudit) console.log(`  TOOL: ${row}`)
}

runCordisConfigAudit()
runSlotWalkAudit()
runOfficialBundlesAndToolsAudit()

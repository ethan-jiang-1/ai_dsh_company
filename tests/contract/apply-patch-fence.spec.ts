/**
 * Reference-truth differential test for `extractApplyPatchPaths` against upstream
 * `@deepseek-ai/dsh-fs-patch` `parsePatch` (`vendor/dsh/packages/fs/fs-patch/src/parse.ts`).
 *
 * Proves: for valid Codex patches (Add/Update/Delete/Move to, heredoc wrappers, CRLF,
 * multiple files, hunk body lines resembling directives), `extractApplyPatchPaths` returns
 * the exact same ordered file paths as upstream `parsePatch`; for truncated/partial patches
 * lacking `*** End Patch`, defensive scanning still extracts target paths for the fence.
 *
 * Does not prove: OS sandbox behavior. Real `ToolRuntime` wiring for `registerWorkspaceFence` and
 * `registerComplianceGuards` is covered by `tests/host/contract/host-world-matrix.spec.ts` and
 * `tests/host/delegation/compliance-guards.spec.ts`; `tests/host/fs/workspace-fence.spec.ts` covers `tools/pre-execute` wiring.
 */
import { describe, expect, it } from 'vitest'
import { parsePatch } from '../../vendor/dsh/packages/fs/fs-patch/src/parse.ts'
import { extractApplyPatchPaths, fenceVerdict } from '../../packages/company-pack/src/host/fs/workspace-fence-rules.ts'

function upstreamPaths(patch: string): string[] {
  return parsePatch(patch).flatMap(op => (
    op.kind === 'update' && op.moveTo !== undefined ? [op.path, op.moveTo] : [op.path]
  ))
}

describe('extractApplyPatchPaths ↔ vendor parsePatch reference truth', () => {
  const validMatrix: ReadonlyArray<{ readonly label: string; readonly patch: string }> = [
    {
      label: 'multi-op add + update + move + delete',
      patch: [
        '*** Begin Patch',
        '*** Add File: docs/a.md',
        '+line 1',
        '+*** Delete File: docs/not-a-header.md',
        '*** Update File: docs/old.md',
        '*** Move to: docs/renamed.md',
        '@@ heading',
        ' *** Update File: docs/context-not-a-header.md',
        '-old',
        '+new',
        '*** End of File',
        '*** Delete File: docs/obsolete.md',
        '*** End Patch',
      ].join('\n'),
    },
    {
      label: 'single-quoted EOF heredoc with CRLF',
      patch: [
        "<<'EOF'",
        '*** Begin Patch',
        '*** Update File: .dsh-company/deliverables/m1/drafts/mrd.md',
        '-old',
        '+new',
        '*** End Patch',
        'EOF',
      ].join('\r\n'),
    },
    {
      label: 'double-quoted EOF heredoc with trailing whitespace',
      patch: [
        '  <<"EOF"',
        '*** Begin Patch',
        '*** Add File: src/hello world.ts',
        '+export const x = 1',
        '*** End Patch',
        'EOF  ',
      ].join('\n'),
    },
    {
      label: 'hunk body containing +Move to directive is ignored in update',
      patch: [
        '*** Begin Patch',
        '*** Update File: docs/safe.md',
        '@@',
        '+*** Move to: /etc/passwd',
        '-old',
        '+new',
        '*** End Patch',
      ].join('\n'),
    },
    {
      label: 'empty patch',
      patch: '*** Begin Patch\n*** End Patch',
    },
  ]

  it('matches upstream parsePatch file paths verbatim across valid patch matrix', () => {
    for (const item of validMatrix) {
      expect(extractApplyPatchPaths(item.patch), item.label).toEqual(upstreamPaths(item.patch))
    }
  })

  it('defensively extracts target paths from malformed/truncated patches and aligns with parsePatch rejections', () => {
    const truncated = '*** Begin Patch\n*** Update File: ../other-ws/secret.md\n-a\n+b'
    expect(() => parsePatch(truncated)).toThrow()
    expect(extractApplyPatchPaths(truncated)).toEqual(['../other-ws/secret.md'])
    expect(fenceVerdict({
      tool: 'apply_patch',
      args: { input: truncated },
      cwd: '/tmp/ws-a',
      allowedRoots: [],
      isCompanySession: true,
    }).kind).toBe('deny')

    // Missing `*** Begin Patch`: upstream rejects; defensive extractor still catches escaping path
    const noBegin = '*** Update File: ../other-ws/no-begin.md\n@@\n-a\n+b\n*** End Patch'
    expect(() => parsePatch(noBegin)).toThrow()
    expect(extractApplyPatchPaths(noBegin)).toEqual(['../other-ws/no-begin.md'])

    // Empty path headers: rejected by upstream `parsePatch` and produce no false paths
    for (const emptyHeader of [
      '*** Begin Patch\n*** Add File:   \n+x\n*** End Patch',
      '*** Begin Patch\n*** Update File: docs/ok.md\n*** Move to:   \n@@\n-a\n+b\n*** End Patch',
    ]) {
      expect(() => parsePatch(emptyHeader)).toThrow()
    }
    expect(extractApplyPatchPaths('*** Begin Patch\n*** Add File:   \n+x\n*** End Patch')).toEqual([])

    // `*** End of File` immediately followed by `*** Move to:` is invalid upstream (zero disk writes)
    const moveAfterEof = '*** Begin Patch\n*** Update File: docs/ok.md\n*** End of File\n*** Move to: ../outside/evil.md\n*** End Patch'
    expect(() => parsePatch(moveAfterEof)).toThrow()

    // Duplicate `*** Move to:` in a single Update header: upstream throws PatchParseError; first target still checked by fence
    const doubleMove = [
      '*** Begin Patch',
      '*** Update File: docs/ok.md',
      '*** Move to: ../other-ws/first.md',
      '*** Move to: docs/second.md',
      '@@',
      '-a',
      '+b',
      '*** End Patch',
    ].join('\n')
    expect(() => parsePatch(doubleMove)).toThrow()
    expect(fenceVerdict({
      tool: 'apply_patch',
      args: { input: doubleMove },
      cwd: '/tmp/ws-a',
      allowedRoots: [],
      isCompanySession: true,
    }).kind).toBe('deny')
  })
})

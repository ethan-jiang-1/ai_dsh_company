/**
 * Reference-truth differential test for `extractApplyPatchPaths` against upstream
 * `@deepseek-ai/dsh-fs-patch` `parsePatch` (`vendor/dsh/packages/fs/fs-patch/src/parse.ts`).
 *
 * Proves: for valid Codex patches (Add/Update/Delete/Move to, heredoc wrappers, CRLF,
 * multiple files, hunk body lines resembling directives), `extractApplyPatchPaths` returns
 * the exact same ordered file paths as upstream `parsePatch`; for truncated/partial patches
 * lacking `*** End Patch`, defensive scanning still extracts target paths for the fence.
 *
 * Does not prove: OS sandbox or ToolRuntime wiring (covered by `workspace-fence.spec.ts`).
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
      label: 'empty patch',
      patch: '*** Begin Patch\n*** End Patch',
    },
  ]

  it('matches upstream parsePatch file paths verbatim across valid patch matrix', () => {
    for (const item of validMatrix) {
      expect(extractApplyPatchPaths(item.patch), item.label).toEqual(upstreamPaths(item.patch))
    }
  })

  it('defensively extracts target paths from malformed/truncated patches lacking End Patch', () => {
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
  })
})

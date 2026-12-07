import { describe, expect, it } from 'vitest'
import { extractJson } from '../src/review/json.js'
import { resolveInRepo } from '../src/util/paths.js'
import { sanitizeMarkdown } from '../src/util/sanitize.js'

describe('sanitizeMarkdown', () => {
  it('neutralises mentions, links, images and HTML', () => {
    const out = sanitizeMarkdown(
      'cc @octocat see [here](https://evil.example) ![x](https://evil.example/p.png) <img src=x> fixes #12',
    )
    expect(out).not.toMatch(/(^|\s)@octocat/)
    expect(out).not.toContain('](')
    expect(out).not.toContain('<img')
    expect(out).not.toMatch(/(^|\s)#12/)
  })

  it('escapes code fences and headings', () => {
    const out = sanitizeMarkdown('```\n## Heading')
    expect(out).not.toContain('```')
    expect(out).toContain('\\## Heading')
  })
})

describe('extractJson', () => {
  it('handles fenced and wrapped JSON', () => {
    expect(extractJson('```json\n{"findings":[]}\n```')).toEqual({ findings: [] })
    expect(extractJson('Here you go: {"findings":[]} thanks')).toEqual({ findings: [] })
  })

  it('throws on garbage', () => {
    expect(() => extractJson('no json here')).toThrow()
  })
})

describe('resolveInRepo', () => {
  it('blocks traversal', () => {
    expect(resolveInRepo('/repo', '../etc/passwd')).toBeNull()
    expect(resolveInRepo('/repo', '/etc/passwd')).toBeNull()
    expect(resolveInRepo('/repo', 'src/a.ts')).toBe('/repo/src/a.ts')
  })
})

import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ModelFinding } from '../src/findings/schema.js'
import { validateFindings } from '../src/findings/validate.js'

let repo: string

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), 'asr-'))
  await mkdir(join(repo, 'src'))
  await writeFile(
    join(repo, 'src/app.js'),
    [
      'function handler(req, res) {',
      '  const id = req.query.id',
      "  db.query('SELECT * FROM users WHERE id = ' + id)",
      '}',
    ].join('\n'),
  )
})

const base: ModelFinding = {
  tier: 'exploitable',
  cwe: 'CWE-89',
  title: 'SQL injection',
  locations: [
    { path: 'src/app.js', line: 3, snippet: "db.query('SELECT * FROM users WHERE id = ' + id)" },
  ],
  trace: [
    { path: 'src/app.js', line: 2, description: 'id read from query string' },
    { path: 'src/app.js', line: 3, description: 'concatenated into SQL' },
  ],
  reasoning: 'User input reaches the query unescaped.',
  exampleInput: '1 OR 1=1',
  confidence: 'high',
  remediation: 'Use a parameterised query.',
}

describe('validateFindings', () => {
  it('keeps a well-evidenced exploitable finding', async () => {
    const { kept, dropped } = await validateFindings(repo, [base])
    expect(dropped).toHaveLength(0)
    expect(kept[0].tier).toBe('exploitable')
  })

  it('demotes exploitable without an example input', async () => {
    const { kept } = await validateFindings(repo, [{ ...base, exampleInput: undefined }])
    expect(kept[0].tier).toBe('likely')
  })

  it('drops findings with fabricated snippets', async () => {
    const { kept, dropped } = await validateFindings(repo, [
      { ...base, locations: [{ path: 'src/app.js', line: 3, snippet: 'eval(userInput)' }] },
    ])
    expect(kept).toHaveLength(0)
    expect(dropped[0].reason).toMatch(/quoted code not found/)
  })

  it('drops findings citing files outside the repo', async () => {
    const { dropped } = await validateFindings(repo, [
      { ...base, locations: [{ path: '../../etc/passwd', line: 1 }] },
    ])
    expect(dropped).toHaveLength(1)
  })

  it('deduplicates by fingerprint', async () => {
    const { kept } = await validateFindings(repo, [base, { ...base, title: 'Same issue again' }])
    expect(kept).toHaveLength(1)
  })
})

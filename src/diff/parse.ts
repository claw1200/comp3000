import { matchesGlob } from 'node:path'

export interface Hunk {
  header: string
  newStart: number
  newLines: number
  body: string
}

export interface FileDiff {
  path: string
  status: 'added' | 'modified' | 'deleted' | 'renamed'
  hunks: Hunk[]
  /** Dependency manifests, CI, Dockerfiles, IaC, auth config: get extra scrutiny. */
  sensitive: boolean
}

const SENSITIVE_PATTERNS = [
  '**/package.json',
  '**/requirements*.txt',
  '**/pyproject.toml',
  '**/go.mod',
  '**/Cargo.toml',
  '**/pom.xml',
  '**/build.gradle*',
  '**/Gemfile',
  '.github/workflows/**',
  '**/Dockerfile*',
  '**/*.tf',
  '**/*.bicep',
  '**/k8s/**',
  '**/helm/**',
  '**/*auth*',
  '**/*security*',
  '**/.env*',
]

function matchesAny(path: string, patterns: string[]): boolean {
  return patterns.some((p) => matchesGlob(path, p) || matchesGlob(`./${path}`, p))
}

/** Minimal unified-diff parser. TODO(context-builder): expand hunks to enclosing symbols. */
export function parseDiff(diff: string): FileDiff[] {
  const files: FileDiff[] = []
  let current: FileDiff | undefined
  let hunk: Hunk | undefined

  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) {
      const m = /^diff --git a\/(.+?) b\/(.+)$/.exec(line)
      current = { path: m?.[2] ?? '', status: 'modified', hunks: [], sensitive: false }
      hunk = undefined
      files.push(current)
      continue
    }
    if (!current) continue

    if (line.startsWith('new file mode')) current.status = 'added'
    else if (line.startsWith('deleted file mode')) current.status = 'deleted'
    else if (line.startsWith('rename to ')) current.status = 'renamed'
    else if (line.startsWith('+++ ') && !line.startsWith('+++ /dev/null'))
      current.path = line.slice(4).replace(/^b\//, '')
    else if (line.startsWith('@@')) {
      const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line)
      hunk = {
        header: line,
        newStart: Number(m?.[1] ?? 0),
        newLines: Number(m?.[2] ?? 1),
        body: '',
      }
      current.hunks.push(hunk)
    } else if (hunk && /^[ +\-\\]/.test(line)) {
      hunk.body += line + '\n'
    }
  }

  for (const f of files) f.sensitive = matchesAny(f.path, SENSITIVE_PATTERNS)
  return files
}

export interface SelectedDiff {
  files: FileDiff[]
  skipped: { path: string; reason: string }[]
}

export function selectFiles(files: FileDiff[], exclude: string[], maxBytes: number): SelectedDiff {
  const selected: FileDiff[] = []
  const skipped: SelectedDiff['skipped'] = []
  let total = 0

  // Review sensitive files first so they survive the size budget.
  const ordered = [...files].sort((a, b) => Number(b.sensitive) - Number(a.sensitive))
  for (const f of ordered) {
    if (f.status === 'deleted') skipped.push({ path: f.path, reason: 'deleted' })
    else if (matchesAny(f.path, exclude)) skipped.push({ path: f.path, reason: 'excluded' })
    else {
      const size = f.hunks.reduce((n, h) => n + h.body.length, 0)
      if (total + size > maxBytes) skipped.push({ path: f.path, reason: 'diff size budget' })
      else {
        total += size
        selected.push(f)
      }
    }
  }
  return { files: selected, skipped }
}

/** Renders hunks with new-file line numbers so the model can cite exact lines. */
export function renderForModel(files: FileDiff[]): string {
  return files
    .map((f) => {
      const hunks = f.hunks
        .map((h) => {
          let n = h.newStart
          const lines = h.body
            .split('\n')
            .filter(Boolean)
            .map((l) => {
              if (l.startsWith('-')) return `     ${l}`
              if (l.startsWith('\\')) return `     ${l}`
              return `${String(n++).padStart(4)} ${l}`
            })
          return [h.header, ...lines].join('\n')
        })
        .join('\n')
      const flag = f.sensitive ? ' sensitive="true"' : ''
      const path = f.path.replace(/["<>&]/g, '_')
      return `<file path="${path}" status="${f.status}"${flag}>\n${hunks}\n</file>`
    })
    .join('\n\n')
}

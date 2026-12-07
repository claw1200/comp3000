import { isAbsolute, relative, resolve } from 'node:path'

/**
 * Resolves a repo-relative path and returns null if it escapes the workspace.
 * Every tool that touches the filesystem on the model's behalf must go through this.
 */
export function resolveInRepo(workspace: string, path: string): string | null {
  if (path.includes('\0')) return null
  const root = resolve(workspace)
  const abs = resolve(root, path)
  const rel = relative(root, abs)
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return null
  return abs
}

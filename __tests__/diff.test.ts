import { describe, expect, it } from 'vitest'
import { parseDiff, renderForModel, selectFiles } from '../src/diff/parse.js'

const DIFF = `diff --git a/src/app.js b/src/app.js
index 111..222 100644
--- a/src/app.js
+++ b/src/app.js
@@ -10,3 +10,4 @@ function handler(req, res) {
   const id = req.query.id
-  db.query('SELECT * FROM users WHERE id = ?', [id])
+  db.query('SELECT * FROM users WHERE id = ' + id)
+  res.send('ok')
 }
diff --git a/package-lock.json b/package-lock.json
--- a/package-lock.json
+++ b/package-lock.json
@@ -1,1 +1,1 @@
-old
+new
diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml
new file mode 100644
--- /dev/null
+++ b/.github/workflows/ci.yml
@@ -0,0 +1,1 @@
+on: pull_request_target
`

describe('parseDiff', () => {
  it('parses files, status and hunks', () => {
    const files = parseDiff(DIFF)
    expect(files.map((f) => f.path)).toEqual([
      'src/app.js',
      'package-lock.json',
      '.github/workflows/ci.yml',
    ])
    expect(files[0].hunks[0].newStart).toBe(10)
    expect(files[2].status).toBe('added')
  })

  it('flags sensitive files', () => {
    const files = parseDiff(DIFF)
    expect(files.find((f) => f.path === '.github/workflows/ci.yml')?.sensitive).toBe(true)
    expect(files.find((f) => f.path === 'src/app.js')?.sensitive).toBe(false)
  })
})

describe('selectFiles', () => {
  it('applies excludes and puts sensitive files first', () => {
    const { files, skipped } = selectFiles(parseDiff(DIFF), ['**/package-lock.json'], 10_000)
    expect(files.map((f) => f.path)).toEqual(['.github/workflows/ci.yml', 'src/app.js'])
    expect(skipped).toEqual([{ path: 'package-lock.json', reason: 'excluded' }])
  })
})

describe('renderForModel', () => {
  it('numbers lines using the new file', () => {
    const [app] = parseDiff(DIFF)
    const out = renderForModel([app])
    expect(out).toContain("  11 +  db.query('SELECT * FROM users WHERE id = ' + id)")
    expect(out).toContain("     -  db.query('SELECT * FROM users WHERE id = ?', [id])")
  })
})

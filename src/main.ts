import { writeFile } from 'node:fs/promises'
import * as core from '@actions/core'
import * as github from '@actions/github'
import { loadConfig } from './config.js'
import { parseDiff, renderForModel, selectFiles } from './diff/parse.js'
import { validateFindings } from './findings/validate.js'
import { TIERS, atLeast } from './findings/tiers.js'
import { upsertSummaryComment } from './github/comment.js'
import { currentPullRequest, fetchDiff } from './github/pr.js'
import { createProvider } from './providers/index.js'
import { renderSummary } from './report/markdown.js'
import { toSarif } from './report/sarif.js'
import { review } from './review/reviewer.js'

const VERSION = '0.1.0'

export async function run(): Promise<void> {
  try {
    const config = loadConfig()
    const pr = currentPullRequest()
    if (!pr) {
      core.warning('Not a pull_request event; nothing to review.')
      return
    }

    const octokit = github.getOctokit(config.githubToken)
    const { files, skipped } = selectFiles(
      parseDiff(await fetchDiff(octokit, pr)),
      config.exclude,
      config.maxDiffBytes,
    )
    core.info(`Reviewing ${files.length} file(s); skipped ${skipped.length}.`)

    const provider = createProvider(config)
    core.info(`Provider: ${provider.name}, model: ${provider.model}`)

    const raw = files.length
      ? await core.group('Model review', () =>
          review(provider, {
            title: pr.title,
            diff: renderForModel(files),
            skipped: skipped.map((s) => s.path),
          }),
        )
      : []

    const { kept, dropped } = await validateFindings(config.workspace, raw)
    for (const d of dropped) core.info(`Dropped finding "${d.finding.title}": ${d.reason}`)

    const summary = renderSummary({
      findings: kept,
      droppedCount: dropped.length,
      skipped,
      provider: provider.name,
      model: provider.model,
    })
    await core.summary.addRaw(summary).write()
    if (config.postComment) await upsertSummaryComment(octokit, pr, summary)

    if (config.sarifFile) {
      await writeFile(config.sarifFile, JSON.stringify(toSarif(kept, VERSION), null, 2))
      core.setOutput('sarif-file', config.sarifFile)
    }

    const highest = TIERS.find((t) => kept.some((f) => f.tier === t)) ?? 'none'
    core.setOutput('findings-count', kept.length)
    core.setOutput('highest-tier', highest)

    if (config.failOnTier !== 'none' && highest !== 'none' && atLeast(highest, config.failOnTier)) {
      core.setFailed(`Found ${highest} finding(s); fail-on-tier is "${config.failOnTier}".`)
    }
  } catch (err) {
    core.setFailed(err instanceof Error ? err.message : String(err))
  }
}

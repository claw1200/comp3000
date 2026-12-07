import type { Octokit, PullRequestRef } from './pr.js'

/** Hidden marker so each push updates one comment instead of posting a new one. */
export const COMMENT_MARKER = '<!-- ai-security-review:summary -->'

export async function upsertSummaryComment(
  octokit: Octokit,
  pr: PullRequestRef,
  body: string,
): Promise<void> {
  const fullBody = `${COMMENT_MARKER}\n${body}`
  const comments = await octokit.paginate(octokit.rest.issues.listComments, {
    owner: pr.owner,
    repo: pr.repo,
    issue_number: pr.number,
    per_page: 100,
  })
  const existing = comments.find(
    (c) => c.user?.type === 'Bot' && c.body?.startsWith(COMMENT_MARKER),
  )

  if (existing) {
    await octokit.rest.issues.updateComment({
      owner: pr.owner,
      repo: pr.repo,
      comment_id: existing.id,
      body: fullBody,
    })
  } else {
    await octokit.rest.issues.createComment({
      owner: pr.owner,
      repo: pr.repo,
      issue_number: pr.number,
      body: fullBody,
    })
  }
}

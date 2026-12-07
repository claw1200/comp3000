import * as github from '@actions/github'

export type Octokit = ReturnType<typeof github.getOctokit>

export interface PullRequestRef {
  owner: string
  repo: string
  number: number
  headSha: string
  title: string
}

export function currentPullRequest(): PullRequestRef | null {
  const pr = github.context.payload.pull_request
  if (!pr) return null
  return {
    owner: github.context.repo.owner,
    repo: github.context.repo.repo,
    number: pr.number,
    headSha: pr.head?.sha ?? github.context.sha,
    title: String(pr.title ?? ''),
  }
}

export async function fetchDiff(octokit: Octokit, pr: PullRequestRef): Promise<string> {
  const res = await octokit.rest.pulls.get({
    owner: pr.owner,
    repo: pr.repo,
    pull_number: pr.number,
    mediaType: { format: 'diff' },
  })
  // With the diff media type the response body is the raw diff string.
  return res.data as unknown as string
}

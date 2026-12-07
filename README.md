# AI Security Review

A GitHub Action that reviews pull requests for security flaws using a large language model. It works with a cloud model or a local one. Each finding is tagged with a tier based on the evidence behind it.

- **Model-agnostic:** Anthropic, any OpenAI-compatible API, or a local model through Ollama.
- **Evidence-based tiers:** the action checks every cited `file:line` against the code. It drops findings with made-up citations and demotes findings whose evidence doesn't support their tier.
- **Results in GitHub:** a summary comment on the PR, the job summary, and SARIF results for GitHub Code Scanning.
- **Hardened against the PR it reviews:** PR content is fenced off as untrusted input, model output is cleaned before it is posted, and file access is confined to the repository.

> **Status:** early template (v0.1). Phase 1 is a single structured review pass. The staged pipeline (triage, investigate, verify) and exploration tools are on the [roadmap](#roadmap).

## Usage

```yaml
name: AI security review
on:
  pull_request: # never pull_request_target

permissions:
  contents: read
  pull-requests: write # summary comment
  security-events: write # SARIF upload

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - id: review
        uses: your-org/ai-security-review@v1
        with:
          provider: anthropic
          api-key: ${{ secrets.ANTHROPIC_API_KEY }}
      - if: always() && steps.review.outputs.sarif-file != ''
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: ${{ steps.review.outputs.sarif-file }}
```

More examples are in [`examples/`](examples/):

| File                                                                  | Setup                                      |
| --------------------------------------------------------------------- | ------------------------------------------ |
| [`cloud-anthropic.yml`](examples/cloud-anthropic.yml)                 | Anthropic, with SARIF upload               |
| [`cloud-openai-compatible.yml`](examples/cloud-openai-compatible.yml) | OpenAI or any OpenAI-compatible gateway    |
| [`local-ollama.yml`](examples/local-ollama.yml)                       | Local model in an Ollama service container |

## Inputs

| Input            | Default                     | Description                                                                                           |
| ---------------- | --------------------------- | ----------------------------------------------------------------------------------------------------- |
| `provider`       | `anthropic`                 | `anthropic`, `openai` (any OpenAI-compatible API) or `ollama`.                                        |
| `model`          | per provider                | Model ID. Defaults: `claude-opus-5-5`, `gpt-5`, `qwen3-coder`.                                        |
| `api-key`        |                             | Provider API key. Required except for `ollama`. Always pass it from a secret.                         |
| `base-url`       |                             | Custom endpoint. Ollama defaults to `http://localhost:11434/v1`.                                      |
| `effort`         | `high`                      | Reasoning effort, for providers that support it (`low` to `max`).                                     |
| `fail-on-tier`   | `exploitable`               | Fail the check at or above this tier: `exploitable`, `likely`, `weakness`, `informational` or `none`. |
| `post-comment`   | `true`                      | Post or update one summary comment on the PR.                                                         |
| `sarif-file`     | `ai-security-review.sarif`  | Where to write SARIF. Leave empty to skip.                                                            |
| `max-diff-bytes` | `200000`                    | Diff size budget. Sensitive files (CI, manifests, Dockerfiles, IaC, auth) are reviewed first.         |
| `exclude`        | lockfiles, `dist`, `vendor` | Comma-separated globs to skip.                                                                        |
| `github-token`   | `${{ github.token }}`       | Used to read the diff and post the comment.                                                           |

## Outputs

| Output           | Description                                 |
| ---------------- | ------------------------------------------- |
| `findings-count` | Number of findings after validation.        |
| `highest-tier`   | Highest tier found, or `none`.              |
| `sarif-file`     | Path to the SARIF file, if one was written. |

## Tiers

| Tier                 | Evidence required                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Exploitable          | A traced path from an untrusted source to a dangerous sink, each step cited by file and line, plus an example attack input |
| Likely risk          | A dangerous pattern on externally reachable code, with one link in the chain unconfirmed                                   |
| Weakness / hardening | Bad practice that isn't attackable right now (weak hash, missing rate limit, verbose errors)                               |
| Informational        | Worth a reviewer's attention, but not a flaw                                                                               |

The action enforces these tiers itself instead of trusting the model's label ([`src/findings/validate.ts`](src/findings/validate.ts)):

- If a cited file doesn't exist, a line is past the end of the file, or the quoted code isn't at the cited line, the finding is **dropped**.
- If an "exploitable" finding has no source-to-sink trace or example input, it is **demoted** to "likely". The same happens when a trace step can't be checked.
- Duplicate findings are merged by fingerprint: a hash of the rule, the sink location and the normalised code.

## Using a local model

Set `provider: ollama`. The diff never leaves the runner. A GitHub-hosted runner has no GPU, so only small models are practical there. For real use, run on a [self-hosted runner](https://docs.github.com/actions/hosting-your-own-runners) with a GPU and Ollama installed, and set `base-url` if Ollama isn't on `localhost`. Any OpenAI-compatible local server (vLLM, LM Studio, llama.cpp) also works with `provider: openai` and `base-url`.

## Security model

The PR author controls every byte the model reads, so the action treats the PR as hostile:

- **Workflow:** use `pull_request`, not `pull_request_target`. On fork PRs, GitHub then withholds secrets and gives only a read-only token, so untrusted code never runs with your API key.
- **No code execution:** the action reads the diff and the files in the repository. It never builds or runs PR code.
- **Prompt injection:** PR content goes inside a delimiter tag with a random name, so it can't close the tag early. The model is told to report manipulation attempts rather than follow them. Citation checks catch made-up evidence.
- **Output sanitisation:** before model text reaches a comment, the action escapes HTML, removes links and images, and neutralises `@mentions`, `#123` references and code fences ([`src/util/sanitize.ts`](src/util/sanitize.ts)).
- **Path confinement:** every file the model cites is resolved inside the workspace. Path traversal is rejected ([`src/util/paths.ts`](src/util/paths.ts)).

To report a vulnerability in the action itself, see [SECURITY.md](SECURITY.md).

## Development

```bash
npm install
npm test          # vitest
npm run all       # format check, typecheck, lint, test, build
```

GitHub runs `dist/index.js` directly, so **commit `dist/` after every source change** (`npm run build`). CI fails if `dist/` is out of date.

```
src/
  index.ts / main.ts        entry point and orchestration
  config.ts                 action inputs
  providers/                Provider interface + Anthropic and OpenAI-compatible adapters
  diff/parse.ts             unified diff parsing, file selection, line-numbered rendering
  review/                   prompts, JSON extraction, review loop with schema repair
  findings/                 schema (zod), tiers, evidence validation
  report/                   markdown summary and SARIF
  github/                   PR diff fetch and summary comment upsert
  util/                     output sanitisation and path confinement
```

### Adding a provider

Implement `Provider` from [`src/providers/types.ts`](src/providers/types.ts) and register it in [`src/providers/index.ts`](src/providers/index.ts) and the `provider` input in `action.yml`. The harness depends only on this interface.

## Publishing to the Marketplace

1. Make the repository public. `action.yml` must stay at the repository root, and its `name` must be unique on the Marketplace.
2. Replace `your-org/ai-security-review` in this README and in `examples/` with the real repository path.
3. Run `npm run build`, commit `dist/`, then create a release with a semver tag (`v1.0.0`) and tick **Publish this Action to the GitHub Marketplace**.
4. Move a major tag so that users can pin `@v1`: `git tag -fa v1 -m v1 && git push origin v1 --force`.

## Roadmap

From [plan.md](plan.md):

- [x] Provider layer (Anthropic, OpenAI-compatible, Ollama)
- [x] Findings schema, validation and repair
- [x] Tier enforcement and citation checks
- [x] Summary comment, job summary, SARIF
- [ ] Context builder: tree-sitter symbol expansion, call graph, repo map
- [ ] Exploration tools (`read_file`, `grep`, `find_definition`, ...) with budgets and an audit log
- [ ] Staged pipeline: triage, investigate, verify, merge
- [ ] Text-based tool-call fallback for local models
- [ ] Inline review comments
- [ ] Scanner integration (Semgrep, gitleaks, osv-scanner)
- [ ] Per-repository config (`.secharness.yml`)
- [ ] Evaluation suite

## License

[MIT](LICENSE)

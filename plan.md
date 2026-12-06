# AI code security harness

## Functional Requirements

- Run on GitHub PRs as an Action
- Model Agnostic
- Take the PR diff as input, but be able to explore the wider repository
- Produce a list of security flaws, each tagged with an evidence-based tier

---

## Context Builder

Prepares a focused starting context from the PR before the model is involved, using deterministic steps.

- Parse the PR diff into files and hunks
- Expand each hunk to its enclosing function or class (tree-sitter)
- Extract changed symbols, their callers and their callees (local call graph)
- Flag sensitive file types for extra checks: dependency manifests, CI workflows, Dockerfiles, IaC, auth config
- Produce a short repo map: directory tree, languages, frameworks, likely entry points (routes, CLI handlers, message consumers)

## Exploration Tools

Read-only tools that let the model investigate code outside the diff.

- `read_file(path, start, end)`
- `grep(pattern, glob)`
- `list_dir(path)`
- `find_definition(symbol)` / `find_references(symbol)` (tree-sitter or ctags)
- `git_log(path)` / `git_blame(path)`

Constraints:

- Read-only and confined to the checked-out repo (path traversal blocked)
- Budgets on tool calls, tokens and wall-clock time per run
- Every tool call is logged to form an audit trail of the investigation

## Analysis Pipeline

Splits the review into stages instead of using one prompt.

- **Triage:** identify changed areas worth deeper analysis (input handling, auth, crypto, file/OS access, SQL, deserialisation, secrets)
- **Investigate:** a bounded agent loop per area, using the exploration tools
- **Verify:** a separate adversarial pass that tries to disprove each finding (is the input really attacker-controlled? is it sanitised upstream?)
- **Merge:** deduplicate and assemble the final findings list

## Tiering and Evidence Validation

Tiers are decided by the evidence a finding carries, and the harness enforces this rather than trusting the model's label.

| Tier | Evidence required |
|---|---|
| Exploitable | Traced path from an untrusted source to a dangerous sink, each step cited by file and line, plus an example attack input |
| Likely risk | Dangerous pattern on externally reachable code, with one link in the chain unconfirmed |
| Weakness / hardening | Bad practice that isn't currently attackable (weak hash, missing rate limit, verbose errors) |
| Informational | Worth a reviewer's attention, not a flaw |

- Check that every cited `file:line` exists and contains the quoted code
- Automatically demote findings whose evidence doesn't meet their claimed tier
- Drop findings with fabricated citations

## Findings Schema

A strict structured output format for every finding.

- Fields: `id`, `tier`, `cwe`, `title`, `locations[]`, `trace[]` (source → sink steps), `reasoning`, `confidence`, `remediation`, `fingerprint`
- Validate model output against the schema and send failures back for repair
- `fingerprint` (hash of rule + sink + normalised code) is used to deduplicate across pushes to the same PR

## Scanner Integration

Runs existing static tools on the changed files and passes their results to the model as leads to confirm or dismiss.

- Semgrep (code patterns)
- gitleaks (secrets)
- osv-scanner (vulnerable dependencies)
- Also serves as a baseline for evaluation

## Repository Configuration

A per-repo config file (e.g. `.secharness.yml`) supplying threat-model context the model can't infer.

- Trust boundaries and entry points (e.g. "everything under `api/routes` is internet-facing")
- Paths to ignore
- Accepted risks
- Minimum tier that fails the check

## Harness Security

The PR author controls all the content the model reads, so the harness itself is an attack target.

- **Prompt injection:** wrap repo content as clearly marked untrusted data; rely on the verify stage as a second check against injected instructions
- **Workflow safety:** use `pull_request`, not `pull_request_target`, for forks; no write tokens during analysis; keep the API key out of any step that runs PR code
- **No code execution:** never run PR code in this phase
- **Output sanitisation:** prevent model text injecting markdown, links or mentions into PR comments

## Model Provider Layer

Keeps the harness independent of any one model.

- Single `Provider` interface: `chat(messages, tools) → response`
- Adapters for Anthropic, OpenAI and a local model (Ollama)
- Fallback that parses tool calls from plain text for models without native tool calling
- Harness logic never depends on which model is in use

## GitHub Integration

Delivers results where reviewers already work.

- Runs as a GitHub Action on PR events
- Summary comment grouped by tier
- Inline review comments on the affected lines
- SARIF upload to GitHub Code Scanning
- Check status that fails on the configured tier
- Updates existing comments on new pushes instead of re-posting (via fingerprints)

## Evaluation Suite

Measures whether the harness adds value beyond the model alone.

- **Vulnerable PRs:** reverse known CVE-fix commits so each becomes a PR that introduces a known vulnerability
- **Clean PRs:** measure the false-positive rate
- **Metrics:** precision and recall per tier
- **Comparisons:** across models; across harness setups (with/without verify stage, diff-only vs with exploration); against Semgrep alone
- Record full run transcripts so runs can be replayed and inspected

---

## Phase 1 Scope

**In:** Context Builder, Exploration Tools, Analysis Pipeline, Tiering and Evidence Validation, Findings Schema, Harness Security, Model Provider Layer, GitHub Integration (summary comment + SARIF), Evaluation Suite (~20 vulnerable / ~20 clean PRs)

**Deferred:** Scanner Integration, Repository Configuration, inline review comments

# Security policy

This action reads attacker-controlled content (pull requests) and passes it to a language model. Its own security matters.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's **Report a vulnerability** button on the Security tab of this repository. Do not open a public issue.

We are especially interested in:

- prompt injection that suppresses real findings or plants false ones that survive validation
- model output that escapes sanitisation in PR comments (links, mentions, HTML)
- path traversal or reads outside the checked-out repository
- any way to expose the provider API key or `GITHUB_TOKEN`

## Supported versions

Only the latest major version (`v1`) receives security fixes.

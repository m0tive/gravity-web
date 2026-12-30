# Security checks in CI

The `security-lint` job in `.github/workflows/ci.yml`. Every step blocks. It runs on pushes and pull requests, and `deploy.yml` waits for it, so nothing is published when it fails.

| Check | What it is for |
|---|---|
| zizmor (offline) | Weak spots in the workflows and `dependabot.yml`: unpinned actions, injection, broad permissions |
| actionlint with shellcheck | Mistakes in workflows and in their `run:` blocks |
| shellcheck | The git hooks in `.husky/` |
| gitleaks | Secrets in the commits of the push or pull request |
| `npm audit signatures` | Installed packages carry the registry's signature, and any provenance holds |
| `npm audit --audit-level=high` | Known vulnerabilities of high severity or worse. It can turn red without a change here, when an advisory is published |

## Bumping the tools

Dependabot does not see them. Their versions and SHA-256 hashes are in the job's `env`.

1. Pick a release that is at least a week old, and read its notes.
2. Get the hash of the asset the job downloads. actionlint and gitleaks publish a `*_checksums.txt` with each release. zizmor and shellcheck do not: take the digest GitHub shows beside the asset on the release page, and check that `sha256sum` of your download matches it.
3. Change the version and the hash together, and let CI run.

## Actions

Actions are pinned to full commit hashes, with the version in a comment. Dependabot updates both, after a cooldown of seven days.

`npm ci` runs with `--ignore-scripts` in CI and in the deploy, so no package's install script runs there.

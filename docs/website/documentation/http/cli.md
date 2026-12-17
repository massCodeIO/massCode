---
title: CLI Runner
description: "Run saved massCode HTTP collections in your terminal and CI pipelines with @masscode/cli without launching the desktop app."
---

# CLI Runner

Use `@masscode/cli` (`masscode http run`) to run saved HTTP collections directly from a [Markdown Vault](/documentation/storage) in a terminal or CI pipeline without opening the desktop app.

The CLI opens the vault in strictly **read-only** mode: it never creates, modifies, or deletes files in your checkout, and it keeps extracted variables, cookies, and secrets strictly in memory.

## Run a Collection

```bash
npx -y @masscode/cli http run auth --vault ./vault --env staging
```

Or install the CLI once in CI or locally:

```bash
npm install -g @masscode/cli
masscode http run auth --vault ./vault --env staging --json
```

The `<collection>` argument accepts a collection name or nested folder path relative to `http/` (for example `auth` or `api/v2/users`).

## Options

| Flag | Description |
| --- | --- |
| `--vault <path>` | Path to the massCode Markdown Vault directory (required). |
| `--env <name>` | Exact name of a saved environment from `http/.state.yaml`. Omit to run without an environment. |
| `--secret NAME=ENV_VAR` | Bind a secret variable <code v-pre>{{NAME}}</code> from a process environment variable (repeatable). |
| `--continue-on-failure` | Continue executing remaining steps after a failed step instead of stopping early. |
| `--insecure` | Skip TLS certificate verification. |
| `--timeout <ms>` | Per-request timeout in milliseconds (`1`–`300000`, default `30000`). |
| `--json` | Write a single JSON report to `stdout`. |
| `-h`, `--help` | Show CLI usage. |
| `-v`, `--version` | Show CLI version. |

## Secrets and Environments

Secret variables saved in the desktop app stay outside the vault in your OS keychain, so `http/.state.yaml` never contains their values. In CI, pass secrets by mapping each variable name to a process environment variable with `--secret NAME=ENV_VAR`:

```bash
API_TOKEN="$CI_API_TOKEN" masscode http run auth --vault ./vault --env staging --secret apiToken=API_TOKEN
```

- Precedence matches the desktop app: collection variables → environment variables → `--secret` mappings → per-run extracted variables.
- If a selected environment declares a variable in `secretKeys` and the collection references it without a `--secret` mapping (or prior extraction), preflight fails with exit code `2` (`SECRET_MISSING`).
- Secret values are masked in error messages, and neither response bodies nor variable values are written to reports.

::: warning Trusted collections in CI
Only run collections from trusted revisions when CI secret environment variables are exposed to the job.
:::

## Execution Order and Assertions

The CLI mirrors [Folder Runner](/documentation/http/runner) ordering and pass/fail rules:

1. Requests inside each folder run oldest-created first (`createdAt`, then request ID), followed by child folders in sidebar order.
2. Extracted values from **Variables → Post-response** become available to later steps via <code v-pre>{{name}}</code> for the current run only.
3. HTTP status `400` or higher, network errors, timeouts, GraphQL `errors` / invalid responses, and failed assertions or extractions fail the step.
4. By default, execution stops on the first failed step and marks remaining steps as `skipped`.

## Exit Codes and JSON Report

| Exit code | Meaning |
| --- | --- |
| `0` | All steps passed. |
| `1` | One or more steps failed. |
| `2` | Invalid arguments, missing/invalid vault, collection, environment, or secret env var, or unsupported v1 feature. |

With `--json`, `stdout` receives one JSON document:

```json
{
  "version": 1,
  "state": "passed",
  "collection": "auth",
  "environment": "staging",
  "durationMs": 142,
  "summary": {
    "total": 2,
    "passed": 2,
    "failed": 0,
    "skipped": 0
  },
  "steps": [
    {
      "requestId": 1,
      "name": "Login",
      "folderPath": "auth",
      "method": "POST",
      "state": "passed",
      "status": 200,
      "durationMs": 74,
      "assertions": [{ "index": 0, "name": "Status is 200", "ok": true }],
      "extractions": [{ "index": 0, "name": "token", "ok": true }]
    }
  ]
}
```

Diagnostics for exit code `2` are always written to `stderr`.

## Limitations in v1

The first CLI release covers declarative HTTP workflows and validates the entire collection before sending the first request. The following features fail preflight with exit code `2`:

- JavaScript `preRequest` and `postResponse` scripts
- OAuth 2.0 authentication
- `binary` request bodies and `multipart` file entries

WebSocket entries and deleted requests are skipped automatically.

## GitHub Actions Example

```yaml
name: API Smoke Tests

on:
  pull_request:
  workflow_dispatch:

jobs:
  http-tests:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: "22"

      - name: Run massCode HTTP collection
        env:
          API_TOKEN: ${{ secrets.STAGING_API_TOKEN }}
        run: |
          npx -y @masscode/cli@0.1.0 http run auth \
            --vault ./vault \
            --env staging \
            --secret apiToken=API_TOKEN \
            --json
```

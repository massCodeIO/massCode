# @masscode/cli

Standalone CLI and CI HTTP Runner for running saved **massCode** HTTP collections directly from a Markdown Vault without launching the desktop app.

> **Read-only execution:** `masscode http run` reads `<vault>/http/.state.yaml` and saved `.md` request files in read-only mode. It never creates, edits, or deletes any files in the vault.

## Usage

```bash
npx -y @masscode/cli http run <collection> --vault <path> [options]
```

Or install globally / in CI:

```bash
npm install -g @masscode/cli
masscode http run auth --vault ./vault --env staging --json
```

## Options

| Flag | Description |
| --- | --- |
| `--vault <path>` | Path to the massCode Markdown Vault directory (required) |
| `--env <name>` | Saved HTTP environment name from `http/.state.yaml` |
| `--secret NAME=ENV_VAR` | Bind a secret variable from a process environment variable (repeatable) |
| `--continue-on-failure` | Continue running remaining requests after a failed step |
| `--insecure` | Skip TLS certificate verification |
| `--timeout <ms>` | Per-request timeout in milliseconds (`1..300000`, default `30000`) |
| `--json` | Emit a single JSON report to `stdout` |
| `-h`, `--help` | Show CLI help |
| `-v`, `--version` | Show CLI version |

## Exit Codes

- `0` — all steps passed
- `1` — one or more steps failed
- `2` — invalid arguments, invalid/missing vault or collection, missing secret env var, or unsupported v1 feature

## Supported in v1

- Sequential execution in Desktop Folder Runner order (oldest created requests first by `createdAt`, then child folders by `orderIndex`)
- Collection/folder inheritance (headers, auth, variables, assertions, extractions)
- Bearer, Basic, API Key, and AWS Signature v4 authentication
- GraphQL POST queries/mutations, `json`, `text`, `form-urlencoded`, and text-only `multipart` bodies
- Temporary per-run variables from extractions and in-memory cookie jar
- Secret masking across error outputs; response bodies and variable values are omitted from reports

JavaScript pre-request/post-response scripts, OAuth 2.0 interactive flows, binary/file bodies, and WebSocket entries are rejected during preflight with exit code `2`.

## License

AGPL-3.0

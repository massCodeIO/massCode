# @masscode/mcp-bridge

Local `stdio` → loopback HTTP bridge for connecting `stdio`-based MCP clients (such as **Antigravity**, **Claude Desktop**, **Codex**, **Cursor**, **VS Code Copilot**, and other MCP-compatible hosts) and MCP registries to your running **massCode** desktop app.

> **Requires the massCode desktop app:** this package forwards local MCP calls to massCode's built-in loopback server (`http://127.0.0.1:4321/mcp`). Keep massCode open with **Enable API integrations** and **Enable MCP access** turned on in **Preferences → API**.

## Prerequisites

1. Install and launch [massCode](https://masscode.io/).
2. Open **Preferences → API**.
3. Turn on **Enable API integrations**, generate an Integration token, and copy it.
4. Turn on **Enable MCP access**.
5. *(Optional)* Turn on **Allow MCP to modify existing items** if your client should edit, move, trash, or restore existing snippets, notes, folders, or HTTP requests.

## Client Setup

### Standard MCP JSON Config (Antigravity, Claude Desktop, Cursor, etc.)

Add `masscode` to your MCP client's JSON configuration (for example, Antigravity, Claude Desktop, or Cursor):

```json
{
  "mcpServers": {
    "masscode": {
      "command": "npx",
      "args": ["-y", "@masscode/mcp-bridge"],
      "env": {
        "MASSCODE_INTEGRATION_TOKEN": "YOUR_TOKEN"
      }
    }
  }
}
```

### Direct HTTP vs. stdio Bridge

Clients that support Streamable HTTP directly (such as Claude Code, Codex, Cursor, and VS Code Copilot) can connect to `http://127.0.0.1:4321/mcp` without a bridge, or launch `npx -y @masscode/mcp-bridge` when a `stdio` command or MCP registry entry is required.

If you changed the API port in **Preferences → API**, pass `"MASSCODE_MCP_URL": "http://127.0.0.1:YOUR_PORT/mcp"` inside `"env"`.

## Environment Variables & CLI Flags

| Variable / Flag | Default | Description |
| --- | --- | --- |
| `MASSCODE_INTEGRATION_TOKEN` | *(required)* | Integration API bearer token from **Preferences → API** |
| `MASSCODE_API_TOKEN` | — | Fallback env variable for the integration token |
| `MASSCODE_MCP_URL` / `--url` | `http://127.0.0.1:4321/mcp` | Loopback HTTP endpoint URL |
| `MASSCODE_API_URL` | — | Fallback loopback base URL (normalized to `/mcp`) |
| `MASSCODE_MCP_TIMEOUT_MS` / `--timeout` | `60000` | Per-request timeout in milliseconds (`1000..600000`) |
| `-h`, `--help` | — | Show CLI usage and exit |
| `-v`, `--version` | — | Print package version and exit |

## Security

- **Loopback only:** refuses any non-loopback host and non-`/mcp` path (only `http://127.0.0.1` and `http://localhost` targeting `/mcp` are allowed).
- **No redirects:** HTTP redirects are rejected (`redirect: 'error'`) so your bearer token is never forwarded elsewhere.
- **Env-only token:** tokens are read from environment variables rather than CLI arguments so secrets do not appear in process lists (`ps`).
- **Local vault:** your snippets, Markdown notes, and saved HTTP collections stay on disk in your local Markdown Vault.

## License

AGPL-3.0

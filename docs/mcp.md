# shmakk MCP

shmakk can connect to Model Context Protocol servers over stdio or HTTP (Streamable HTTP) and expose their tools to the agent.

## Configuration

Config files are loaded from:

1. `.shmakk/mcp.json` in the workspace
2. `~/.config/shmakk/mcp.json` globally

### stdio

```json
{
  "mcpServers": {
    "browser": {
      "command": "npx",
      "args": ["-y", "@example/mcp-server-browser"],
      "env": {
        "BROWSER_TOKEN": "${BROWSER_TOKEN}"
      },
      "safety": "uncertain",
      "safeTools": ["read_page", "screenshot"],
      "unsafeTools": ["delete_cookies"],
      "timeout": 30000,
      "disabled": false
    }
  }
}
```

### HTTP with bearer token

```json
{
  "mcpServers": {
    "remote": {
      "url": "https://mcp.example.com/mcp",
      "headers": {
        "Authorization": "Bearer ${MCP_TOKEN}"
      },
      "safety": "uncertain",
      "timeout": 30000,
      "disabled": false
    }
  }
}
```

For a bare token, `bearerToken` is a shortcut that expands to `Authorization: Bearer <token>`. An explicit `Authorization` header wins when both are present:

```json
{
  "mcpServers": {
    "remote": {
      "url": "https://mcp.example.com/mcp",
      "bearerToken": "${MCP_TOKEN}"
    }
  }
}
```

Fields:

| Field | Purpose |
|-------|---------|
| `command` | Executable to spawn (stdio) |
| `args` | Command arguments (stdio) |
| `env` | Extra environment variables; `${NAME}` is interpolated from the current environment (stdio) |
| `url` | HTTP(S) endpoint for a Streamable HTTP server (http) |
| `headers` | Extra request headers; `${NAME}` is interpolated (http) |
| `bearerToken` | Shorthand for an `Authorization: Bearer <token>` header (http) |
| `safety` | Default safety classification for tools: `safe`, `uncertain`, or `unsafe` |
| `safeTools` | Tool names that are always considered safe |
| `unsafeTools` | Tool names that always require confirmation |
| `timeout` | Tool-call timeout in milliseconds |
| `disabled` | Skip this server when true |

When a server config has `url`, it uses HTTP; otherwise it uses stdio. HTTP servers send each JSON-RPC message as an HTTP POST and accept either a JSON or server-sent-events (SSE) response, and carry the `Mcp-Session-Id` header between requests when the server issues one.

## Status

From outside a session:

```bash
shmakk --mcp-status
```

From inside a session:

```text
mcp status
```

## Tool behavior

MCP servers start when a shmakk session starts. shmakk performs the MCP initialize handshake, discovers tools with `tools/list`, and calls tools with `tools/call`.

Text content is returned to the agent directly. Image content is preserved as base64 with a size cap so vision-capable providers can use it without blowing out context.

MCP tools go through the same review/safety flow as built-in tools. Use `safeTools` and `unsafeTools` when a server's default safety level is too broad.

## Browser automation

shmakk also has built-in browser automation tools. If your setup uses Playwright, install it separately:

```bash
npm install playwright
npx playwright install chromium
```

Browser commands include navigation, clicking, typing, page reading, screenshots, evaluating JavaScript, selecting, waiting, scrolling, and closing.


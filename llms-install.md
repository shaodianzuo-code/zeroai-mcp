# Install ZeroAi MCP

Read-only catalog for the [ZeroAi](https://zeroai.si) storefront. It lists membership and CDK products, stock, and purchase links. It does not place orders or take payment. No API key.

质保订阅，封号有保障，售后有人管。

Node.js 20 or newer for the npx install. `dist/` is already committed.

## npx

```bash
npx -y github:shaodianzuo-code/zeroai-mcp
```

## Docker

```bash
docker run -i --rm ghcr.io/shaodianzuo-code/zeroai-mcp:0.1.0
```

The image speaks stdio. Pass `-i` and do not allocate a TTY.

## Claude Desktop

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- Linux: `~/.config/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "zeroai": {
      "command": "npx",
      "args": ["-y", "github:shaodianzuo-code/zeroai-mcp"]
    }
  }
}
```

## Cursor

`.cursor/mcp.json`, or Cursor Settings → MCP.

```json
{
  "mcpServers": {
    "zeroai": {
      "command": "npx",
      "args": ["-y", "github:shaodianzuo-code/zeroai-mcp"]
    }
  }
}
```

## Cline

VS Code Cline MCP settings, usually `cline_mcp_settings.json`.

```json
{
  "mcpServers": {
    "zeroai": {
      "command": "npx",
      "args": ["-y", "github:shaodianzuo-code/zeroai-mcp"]
    }
  }
}
```

Docker instead of npx, for any of the three:

```json
{
  "mcpServers": {
    "zeroai": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "ghcr.io/shaodianzuo-code/zeroai-mcp:0.1.0"]
    }
  }
}
```

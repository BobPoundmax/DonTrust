# Don Trust

Planning and development workspace for **Don Trust**.

## Status

Infrastructure scaffolding — application design in progress.

## Documentation

All product and architecture decisions live in **[`docs/SPECIFICATION.md`](docs/SPECIFICATION.md)**. Read it before making changes; update Decisions and Changelog after agreed changes.

See [`docs/README.md`](docs/README.md) for the documentation workflow.

## Repository

- **GitHub:** [BobPoundmax/DonTrust](https://github.com/BobPoundmax/DonTrust) (private)

## Local setup

### Render MCP (Cursor)

1. Create an API key in [Render Dashboard → Account Settings → API Keys](https://dashboard.render.com/u/settings#api-keys).
2. Set the user environment variable (PowerShell):

   ```powershell
   [System.Environment]::SetEnvironmentVariable('RENDER_API_KEY', 'rnd_your_key_here', 'User')
   ```

3. Restart Cursor.
4. Verify: Settings → Tools & MCP → `render` server is connected.

Project MCP config: `.cursor/mcp.json` (uses `${env:RENDER_API_KEY}`, not committed secrets).

### Render skills

Render agent skills are installed globally in `~/.cursor/skills/` from [render-oss/skills](https://github.com/render-oss/skills).

Update skills:

```bash
render skills update
```

Or reinstall via Render CLI: `render skills install`.

## Structure

```text
DonTrust/
├── docs/           # Specification and project documentation
├── .cursor/        # Cursor MCP and rules
└── README.md
```

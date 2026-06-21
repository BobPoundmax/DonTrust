# Render setup (MCP + skills)

## 1. Create Render API key

1. Sign in at [Render Dashboard](https://dashboard.render.com).
2. Open **Account Settings** → **API Keys** ([direct link](https://dashboard.render.com/u/settings#api-keys)).
3. Click **Create API Key**, name it e.g. `cursor-dontrust`.
4. Copy the key (starts with `rnd_`). You will not see it again.

## 2. Set environment variable (Windows)

Run in PowerShell (replace with your key):

```powershell
[System.Environment]::SetEnvironmentVariable('RENDER_API_KEY', 'rnd_your_key_here', 'User')
```

Verify (new terminal or after restart):

```powershell
[Environment]::GetEnvironmentVariable('RENDER_API_KEY', 'User')
```

**Restart Cursor** so it picks up the new variable.

## 3. Verify MCP in Cursor

1. Cursor → **Settings** → **Tools & MCP**
2. Server `render` should appear from project `.cursor/mcp.json`
3. Status should be connected (green) once `RENDER_API_KEY` is set
4. In chat, ask: «list my Render services»

### Troubleshooting

| Issue | Fix |
|-------|-----|
| MCP not listed | Reload window or restart Cursor |
| Auth errors | Check key prefix `Bearer` is in config (already in `.cursor/mcp.json`) |
| Empty services | Run workspace selection via MCP (`list_workspaces`, `select_workspace`) |
| Wrong URL | Must be `https://mcp.render.com/mcp` (not `/sse`) |

## 4. Render skills (global)

Installed in `C:\Users\ibvin\.cursor\skills\` (21 skills from [render-oss/skills](https://github.com/render-oss/skills)).

Update later:

```bash
npx skills add render-oss/skills
```

Then copy from `.agents/skills/` to `~/.cursor/skills/` if the CLI installs locally again.

Or install Render CLI and run `render skills update`.

## 5. Security

- Never commit `.env` with a real key
- Use `.env.example` as template only
- Project MCP config uses `${env:RENDER_API_KEY}` — no secrets in git

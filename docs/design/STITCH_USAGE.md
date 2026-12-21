# Stitch design provenance and MCP setup

## Actual activity

On 2026-12-21 the repository was inspected and contained no approved Stitch designs, exported images, HTML or design files. The user confirmed that no design existed, asked for MCP configuration, and delegated the remaining design work. The implementation therefore uses newly generated Stitch designs rather than claiming to reproduce nonexistent prior approvals.

Google Stitch MCP was authenticated through a local user environment variable. Its `initialize` request returned HTTP 200, and `tools/list` exposed the available project/design/export tools. A private project was created, followed by one `generate_screen_from_text` call requesting matching login and registration screens. The actual generated HTML and PNG assets were retrieved with `download_file`. No generation was fabricated or attributed to Code0.

- Project: `12773561631562897055` — CloudLedger — Phase 2 Authentication; visibility returned `PRIVATE`.
- Login screen: `877d77e6a73944f5a695a742a0bcce97`.
- Registration screen: `1cb914e35fdb4c6ea5f5ff56ff939084`.
- Shared design system: `assets/950d252d87484f0cb78b9589625be800`.
- Project URL: <https://stitch.withgoogle.com/projects/12773561631562897055> (requires the owning account).

The generator reported that both screens share the dark teal story panel, pale mint headline accent, warm light form surface, Inter typeface, infrastructure motif and mobile brand header. It offered optional login error-state, mobile registration and dashboard follow-ups; those generation suggestions were not executed. Phase 3/dashboard analytics were not started. Real error/mobile behavior is implemented and tested in React.

## Archived sources and implementation

The `stitch/` directory contains the unchanged exported `login.html`, `register.html`, their PNG previews, `design-system.json` and the exact nonsecret `request.json`. These are reference artifacts; the application does not run their CDN scripts or static form handlers. Prettier excludes this directory to retain source fidelity.

React translates them into `AuthLayout`, `Brand`, `AuthField` and the shared `AuthPage`. Tailwind 4 compiles the styles locally, Lucide replaces Material Symbols, and Inter is bundled through `@fontsource-variable/inter` rather than fetched from Google at runtime. Responsive sizing and form states are implemented with working routes, session context and backend communication.

The generated references contain unsupported IAM/encryption claims in their footer. The live application replaces those with accurate private-workspace copy: Phase 2 has no provider integration. Controls for unsupported social login, password recovery and terms acceptance were not added. Existing public Phase 1 views retain their layout.

| Reusable token | Value                                   |
| -------------- | --------------------------------------- |
| `ink`          | `#12282c`                               |
| `accent`       | `#087f70`                               |
| `mint`         | `#a6e8cb`                               |
| `canvas`       | `#fafbf8`                               |
| `line`         | `#dfe6e1`                               |
| `muted`        | `#64756f`                               |
| `font-auth`    | bundled Inter Variable, system fallback |

Browser screenshots of the implemented desktop login and mobile registration are produced in ignored `test-results/`. They were visually reviewed alongside the exported reference. No claim of a separate user visual sign-off or pixel-perfect screenshot comparison is made.

## MCP configuration

The repository's `.codex/config.toml` contains only:

```toml
[mcp_servers.stitch]
url = "https://stitch.googleapis.com/mcp"
env_http_headers = { "X-Goog-Api-Key" = "STITCH_API_KEY" }
```

This machine also has the same entry in its local user-level Codex configuration. `codex mcp get stitch` confirmed it is enabled with streamable HTTP and an environment-backed API-key header. The key value is stored only in the local Windows user environment, not in source, application configuration, the lockfile, or these documents. Restart Codex/its host after changing the user environment to load the native connection. Because a credential was pasted into chat during setup, rotation was recommended; no rotation is claimed.

For future use, create or rotate the key in Stitch Settings → API Keys and set `STITCH_API_KEY` locally. Never paste keys into project files or commit them. The optional `scripts/stitch.mjs` helper reads only the process environment and supports MCP tool discovery/calls; it is not a runtime app dependency. In a fresh PowerShell, load an existing user value without printing it:

```powershell
$env:STITCH_API_KEY = [Environment]::GetEnvironmentVariable('STITCH_API_KEY', 'User')
node scripts/stitch.mjs tools/list
codex mcp get stitch
```

Connection and export behavior follows [Google's Stitch MCP setup](https://stitch.withgoogle.com/docs/mcp/setup) and [official Stitch skills setup](https://github.com/google-labs-code/stitch-skills). No extra plugin was installed; directory discovery found no matching Stitch plugin, so the official remote MCP protocol was used directly.

# Development notes

Detailed notes for people working on this app. The [README](../README.md) has the short version.

Shellui file manager - a small React app embedded in the **administration** iframe. File upload, download, list, move, and rename go through `@shellui/sdk` (`shellui.storage`); the root shell executes them against [storage-service](https://github.com/shellui/storage-service) using `storage.url`. Access grants and share links still call storage-service directly with the session JWT.

## Features

- **Company files** - one system bucket per company (`company`), plus optional read-only connector mounts
- **App storage** - Locations shows an Apps group for per-app buckets from `GET /storage/v1/apps`. Browse is read-only via `GET /storage/v1/apps/{app_id}/browse`. A 404 from older storage-service builds hides the group.
- Nested folders, upload / download / rename / delete (gated by `access.can_write`)
- **Path access grants** - manage folder/file permissions (allow/deny for users or the whole company)
- **Public share links** - capability URLs with expiry and/or download limits; anonymous redeem on storage-service
- Theme synced from Shellui (`appearance`)
- i18n (`en` / `fr`) synced from Shellui language settings
- Auth via `SHELLUI_SETTINGS.accessToken` (Bearer JWT)

## Local setup

```bash
pnpm install
pnpm start   # http://localhost:5175
```

After `shellui.init()`, this app reads `storage.url` from SDK settings (host `storage` in `shellui.config.ts`). In local Vite dev you can also set `VITE_STORAGE_URL` (see [Environment variables](#environment-variables)) so access grants and share links work before the parent pushes settings.

Host ports in the shared dev stack (`shellui/shellui/dev/docker-compose.yml`):

| Service              | Host port |
| -------------------- | --------- |
| identity-service     | 8001      |
| storage-service      | 8002      |
| admin                | 5173      |
| dashboard            | 5174      |
| **files** (this app) | **5175**  |

Host config (`shellui/shellui.config.ts`):

```ts
storage: {
  url: 'http://localhost:8002',
  filesUrl: 'http://localhost:5175/',
},
```

## Local dev stack (Docker Compose)

The compose file lives in the [shellui](https://github.com/shellui/shellui) repo under `dev/`. Clone sibling repos next to each other, then:

```bash
cd shellui/dev
./start.sh
```

Clone layout, URLs, common commands and troubleshooting are in the [Shellui dev stack guide](https://github.com/shellui/shellui/blob/develop/docs/dev-stack.md). The notes below are specific to files.

This repo’s `Dockerfile` exposes a **`dev` target** (production nginx stage unchanged and still the default for publish):

- Installs dependencies only; compose bind-mounts this repo at `/app` and uses an anonymous volume for `/app/node_modules`.
- Runs `pnpm run dev -- --host 0.0.0.0 --port 5175` (browser: **http://localhost:5175**).
- HMR uses the published port (`VITE_DEV_ORIGIN` / `VITE_DEV_PORT` if you override the host mapping).
- Set `CHOKIDAR_USEPOLLING=true` or `VITE_USE_POLLING=true` when bind mounts do not emit file events (common on macOS).

Example compose build stanza:

```yaml
files:
  build:
    context: ../../files
    target: dev
  ports:
    - '5175:5175'
  volumes:
    - ../../files:/app
    - /app/node_modules
  environment:
    VITE_STORAGE_URL: http://localhost:8002
    VITE_IDENTITY_URL: http://localhost:8001
```

## Environment variables

Local Vite dev only (`import.meta.env.DEV`). Production embeds and the published Docker image do not read these; service URLs still come from the host shell at runtime.

| Variable              | Default (if unset)      | Description                                                                                                                                                                        |
| --------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_STORAGE_URL`    | (none)                  | Browser-facing storage-service origin for direct API calls (access grants, share links). Falls back when `storage.url` from the parent is empty. Example: `http://localhost:8002`. |
| `VITE_IDENTITY_URL`   | (none)                  | Browser-facing identity-service origin for local tooling and compose mapping. Sign-in stays in the host shell. Example: `http://localhost:8001`.                                   |
| `VITE_USE_POLLING`    | (off)                   | Set to `true` to poll the Vite file watcher (Docker bind mounts).                                                                                                                  |
| `CHOKIDAR_USEPOLLING` | (off)                   | Same as `VITE_USE_POLLING` when set to `true`.                                                                                                                                     |
| `VITE_DEV_ORIGIN`     | `http://localhost:5175` | Public origin for the dev server (HMR and asset URLs).                                                                                                                             |
| `VITE_DEV_PORT`       | `5175`                  | Dev server and HMR client port.                                                                                                                                                    |

See [.env.example](../.env.example) for copy-paste values. Do not commit secrets.

Admin sidebar → **Storage** → **Files**. Shellui shares the session JWT with `storage.filesUrl`. The explorer syncs the current location to `/{bucket}` or `/{bucket}/{folderId}` (stable folder UUID, mirrored on the Admin chrome URL) so refresh survives renames. Preview, permissions, share-link, move, and **storage picker** UIs open in the Shellui modal via hash routes on the same origin (`#/viewer`, `#/permissions`, `#/share`, `#/move`, `#/select`). File explorer operations use `shellui.storage` (messages to the shell); share-link downloads are served by storage-service at `/storage/v1/share/link/{token}` (no JWT). See storage-service [access](https://github.com/shellui/storage-service/blob/main/docs/access.md) and [sharing](https://github.com/shellui/storage-service/blob/main/docs/sharing.md) docs.

Apps inside Shellui open the picker with `shellui.selectFolders()` / `shellui.selectFiles()` - the host loads this app at `#/select`.

## Production

Production deploy (GitHub Pages) outputs the site at the **root** of the domain (**https://files.shellui.com/**). Set the host’s `storage.filesUrl` to that origin.

## Docker image

Each published release is pushed to Docker Hub as `shellui/files` (tags `X.Y.Z`, `X.Y`, and `latest` for the highest stable release only). The image is multi-arch (amd64 and arm64), serves the static build with unprivileged nginx on port `8080`, and has a built-in healthcheck on `/health`.

```bash
docker run -p 8080:8080 -e FRAME_ANCESTORS="https://admin.shellui.com" shellui/files:latest
```

The image holds no secrets and no region-specific URLs. Identity, email, storage and hosting URLs come from the host shell config at runtime, so the same image works in every region.

| Variable          | Required          | Description                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FRAME_ANCESTORS` | Yes in production | Space-separated exact origins allowed to embed the app (the admin origins that open the file manager). Sets the `frame-ancestors` CSP header and `/parent-origins.json`. Each entry must be `'self'` or an `http(s)` origin. A bare `*` is refused. When unset, only same-origin framing is allowed. Wildcard hosts stay on the CSP header and are omitted from `/parent-origins.json`. |

The app calls `shellui.init()` only for an allowlisted parent. The published host allows `https://admin.shellui.com`, `https://dashboard.shellui.com`, and `https://playground.shellui.com`. The container adds exact `FRAME_ANCESTORS` origins from `/parent-origins.json`. `pnpm dev` also allows `http://localhost` and `http://127.0.0.1`. A missing or unknown parent renders the standalone notice and does not call storage.

Releases are published by `.github/workflows/publish.yml`. It needs the `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` repository secrets (a Read & Write token for the `shellui` namespace). A manual run only moves `latest` when it publishes the highest stable tag.

## Tests

```bash
pnpm test
pnpm typecheck
pnpm format:check
```

Pull requests (and pushes to `develop` / `main`) run the same checks plus production build, secret scan, dependency audit, and CodeQL. GitHub Pages deploy still runs only after merge to `main`. Require those CI jobs in branch protection before merging.

## Structure

| Path      | Role                                                                         |
| --------- | ---------------------------------------------------------------------------- |
| `src/`    | Vite + React source                                                          |
| `public/` | Static files copied to `dist/` (including `CNAME` for **files.shellui.com**) |

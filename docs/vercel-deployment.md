# Vercel Deployment

This fork deploys the extraction API to Vercel as a serverless function. The repo's upstream (`kepano/defuddle`) has no Vercel deployment — these files are fork-only and must be preserved on every upstream sync (see `AGENTS.md` → Fork maintenance).

## Deployment Target

- **Project:** `defuddle-nexus` (org `vobcodees-projects`, project id `prj_fEgwgzcuoJK21lAAmdcWiuC2zSpq`)
- **Production URL:** https://defuddle-nexus.vercel.app
- **API endpoint:** `GET https://defuddle-nexus.vercel.app/?url={target_url}`
- **Repo:** `vobcodee/defuddle`, branch `main` — every push to `main` triggers a production build

## Architecture

API-only deployment. The library build (`npm run build`, `dist/`) is **not** used by Vercel; the serverless function bundles `src/` directly:

- `api/index.ts` — the only function. On `/` (no `url` param) it renders a small landing page with an extraction form. With `?url={target}` (or a path-style `/{target_url}`) it:
  1. fetches the target page (blocks its own host, `defuddle.md`, `defuddle.dev`, `localhost`; rejects pages over 5 MB)
  2. parses with `linkedom` + `DefuddleClass.parseAsync()`
  3. converts to Markdown via `toMarkdown(result, { markdown: true }, url)` and returns it with YAML frontmatter
  4. returns `Cache-Control: public, max-age=3600` and permissive CORS headers

## Configuration Files

### `vercel.json`
- `buildCommand`: `echo` (disabled) — the function bundles `src/` itself, no `dist/` needed
- `outputDirectory`: `public` — empty (`public/.gitkeep`); satisfies Vercel's static-output check
- `rewrites`: all traffic (`/api/:path*` and `/(.*)`) → `/api/index`
- `headers`: CORS (`Access-Control-Allow-Origin: *`, methods `GET, POST, OPTIONS`)
- `functions`: `api/index.ts` → `maxDuration: 30` (slow page fetches)

### `.npmrc` — not present (deliberately)
pnpm installs from `pnpm-lock.yaml` in Vercel's build. The lockfile must mirror `package-lock.json` exactly — see Lockfile policy.

### Lockfile policy (critical)
The repo ships both `package-lock.json` (upstream, npm CI) and `pnpm-lock.yaml` (Vercel, pnpm). After any change to `package.json`:

```
npx pnpm@10 import        # converts package-lock.json versions into pnpm-lock.yaml
```

NEVER regenerate with `pnpm install --lockfile-only` (fresh resolution). It picks newer transitive versions that can crash the function at cold start while npm CI stays green: a fresh resolve picked `css-select@7` (ESM-only), and linkedom's CJS build `require()`s `css-select`, producing `ERR_REQUIRE_ESM` → `FUNCTION_INVOCATION_FAILED` with empty runtime logs.

## How to Deploy

Automated: push to `main` (production). Other branches get preview deployments.

Manual:
```bash
vercel link            # once; .vercel/ holds the project link (gitignored)
vercel --prod          # deploy current working tree to production
```

## Testing

Always `curl`, never a browser:
```bash
curl "https://defuddle-nexus.vercel.app/?url=https://example.com"
curl "https://defuddle-nexus.vercel.app/?url=https://stephango.com/saw"
curl "https://defuddle-nexus.vercel.app/"    # landing page, expect 200
```

Runtime logs for a failed function:
```bash
vercel logs https://defuddle-nexus-<id>-vobcodees-projects.vercel.app --project defuddle-nexus
```
(Cold-start crashes log nothing until a request hits; `curl` the URL first, then stream logs.)

## Maintenance

- **Node.js version:** Vercel project setting (currently 24.x; dashboard → Project Settings → Node.js Version).
- **Environment variables:** none required; the function is stateless (no KV/Postgres/Stripe).
- **Local function test without deploying:** `vercel dev`, or bundle locally:
  `npx esbuild api/index.ts --bundle --platform=node --format=cjs --outfile=/tmp/api-test.js` and invoke the default export with a mock request/response.
- **Upstream syncs:** keep `vercel.json`, `api/index.ts`, `public/.gitkeep`, `pnpm-lock.yaml`, and the `.shipstudio/` lines in `.gitignore`; if `package.json` changed, run the Lockfile policy above. `api/index.ts` uses `DefuddleClass` / `parseAsync` / `toMarkdown(result, options, url)` — re-check those exports after major upstream changes.

## History

The original plan (migrating the upstream Cloudflare Worker site — KV rate-limiting, Durable Objects billing, edge cache) was abandoned: Durable Objects have no Vercel equivalent and the billing logic depends on them. The deployed function is the landing page + extraction API only; `website/src/index.ts` (Cloudflare Worker) remains untouched for upstream compatibility.

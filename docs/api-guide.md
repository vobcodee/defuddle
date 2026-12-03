# Defuddle API User Guide

The Defuddle API extracts clean article content and metadata from any web page and returns it as Markdown with YAML frontmatter. It is hosted on Vercel at:

**https://defuddle-nexus.vercel.app**

No API key, sign-up, or rate limiting. One endpoint.

## Quick start

Open it in your browser:

```
https://defuddle-nexus.vercel.app/?url=https://stephango.com/saw
```

Or with `curl`:

```bash
curl "https://defuddle-nexus.vercel.app/?url=https://example.com"
```

Returns:

```markdown
---
title: "Example Domain"
source: "https://example.com"
domain: "example.com"
word_count: 25
---

This domain is for use in documentation examples without needing permission.
```

## Endpoint

```
GET /?url={target_url}
```

| Parameter | Required | Description |
|---|---|---|
| `url` | yes | The web page to extract. Must be `http(s)://` (a scheme-less value gets `https://` prepended). **URL-encode it** when passing it as a query value in code. |

There is also a path-style form, `GET /{target_url}`, but it is not recommended: slashes in the path can be normalized away by the CDN and cause errors. Always use `?url=`.

Without a `url` parameter you get a small HTML landing page with an extraction form (HTTP 200) — usable as a minimal UI.

## Response

### Success — `200`

- `Content-Type: text/markdown; charset=utf-8`
- Body: YAML frontmatter followed by the article body as clean Markdown.

Frontmatter fields (present only when extracted, except `source` which is always set):

| Field | Meaning |
|---|---|
| `title` | Article title (double quotes escaped) |
| `author` | Author name |
| `published` | Published date as found on the page |
| `source` | The URL you submitted |
| `domain` | Hostname of the source |
| `description` | Meta description |
| `word_count` | Word count of extracted content |

### Headers you can rely on

| Header | Value |
|---|---|
| `access-control-allow-origin: *` | Call it from any website or app (CORS is fully open) |
| `cache-control: public, max-age=3600` | Responses may be cached by CDNs/browsers for 1 hour |
| `content-type: text/markdown; charset=utf-8` | Always Markdown on success |

### Errors — JSON body `{"error": "..."}`

| Status | Cause | Example message |
|---|---|---|
| `400` | Malformed or missing target URL | `Invalid URL. Please provide a valid web address.` |
| `400` | Submitting the API's own host (or defuddle.md / defuddle.dev / localhost) | `Cannot convert this URL.` |
| `502` | Target page unreachable or returned non-2xx | `Failed to fetch: 404 Not Found` |
| `502` | Target is not an HTML page (PDF, raw text, JSON…) | `Not an HTML page (content-type: text/plain; charset=utf-8)` |
| `502` | Page body exceeds 5 MB | `Page too large (…, max 5MB)` |

Note: a `502` with "Failed to fetch: 404" means the *target* page returned 404 — the extraction ran but the page doesn't exist. Check the URL you passed.

## Limits

- **Page size:** 5 MB max.
- **Time:** the function is capped at 30 s per request; very slow pages may fail with a `502`.
- **Rate limiting / auth:** none. Be reasonable — requests are not throttled, so don't use it as a crawler backend for thousands of URLs.
- **Content types:** HTML / XHTML only.

## Examples

### curl

```bash
curl "https://defuddle-nexus.vercel.app/?url=https%3A%2F%2Fexample.com%2Farticle"
```

### JavaScript (browser or Node)

```js
const target = encodeURIComponent('https://example.com/article');
const res = await fetch(`https://defuddle-nexus.vercel.app/?url=${target}`);
if (!res.ok) {
  const { error } = await res.json();
  throw new Error(error);
}
const markdown = await res.text();
```

```js
// Parse the frontmatter out of the response
const [, frontmatter = '', body = ''] = markdown.match(/^---\n([\s\S]*?)\n\n([\s\S]*)$/) ?? [];
const meta = {};
for (const line of frontmatter.split('\n')) {
  const [, key, value] = line.match(/^(\w+):\s*(.*)$/) ?? [];
  if (key) meta[key] = value.replace(/^"|"$/g, '');
}
```

### Python

```python
import urllib.parse, urllib.request

target = urllib.parse.quote("https://example.com/article", safe="")
with urllib.request.urlopen(f"https://defuddle-nexus.vercel.app/?url={target}", timeout=30) as r:
    print(r.read().decode())
```

### Save as a Markdown file

```bash
curl -s "https://defuddle-nexus.vercel.app/?url=https%3A%2F%2Fexample.com%2Farticle" -o article.md
```

## What the extraction does

The page is parsed with [Defuddle](https://github.com/kepano/defuddle): ads, navigation, headers/footers, cookie banners and other clutter are removed; the main article content, its images, tables, code blocks and footnotes are kept; the result is converted to Markdown. Metadata (title, author, published date, description) comes from the page's own metadata.

If the extraction misses content or grabs the wrong region, the underlying library accepts options (`contentSelector`, debug mode) — but the hosted API exposes no options. Self-host instead: deploy this repo to Vercel (`vercel --prod`) or use the library directly (`npm i defuddle`), and tweak `api/index.ts`.

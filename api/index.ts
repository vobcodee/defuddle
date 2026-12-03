import type { VercelRequest, VercelResponse } from '@vercel/node';
import { parseHTML } from 'linkedom';
import { DefuddleClass } from '../src/node';
import { toMarkdown } from '../src/markdown';
import type { DefuddleResponse } from '../src/types';

const PRIMARY_HOST = 'defuddle-nexus.vercel.app';
const BLOCKED_HOSTS = [PRIMARY_HOST, 'defuddle.md', 'defuddle.dev', 'localhost'];
const MAX_SIZE = 5 * 1024 * 1024; // 5MB

// Landing page HTML
function getLandingPage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Defuddle - Article Content Extractor</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      line-height: 1.6;
      max-width: 800px;
      margin: 0 auto;
      padding: 2rem;
      background: #f5f5f5;
    }
    .container {
      background: white;
      padding: 2rem;
      border-radius: 8px;
      box-shadow: 0 2px 4px rgba(0,0,0,0.1);
    }
    h1 { color: #333; margin-bottom: 1rem; }
    p { color: #666; margin-bottom: 1rem; }
    .input-group {
      display: flex;
      gap: 0.5rem;
      margin: 1.5rem 0;
    }
    input[type="url"] {
      flex: 1;
      padding: 0.75rem;
      border: 1px solid #ddd;
      border-radius: 4px;
      font-size: 1rem;
    }
    button {
      padding: 0.75rem 1.5rem;
      background: #0066cc;
      color: white;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-size: 1rem;
    }
    button:hover { background: #0052a3; }
    .features {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 1rem;
      margin-top: 2rem;
    }
    .feature {
      padding: 1rem;
      background: #f8f9fa;
      border-radius: 4px;
    }
    .feature h3 {
      font-size: 1rem;
      color: #333;
      margin-bottom: 0.5rem;
    }
    .feature p {
      font-size: 0.875rem;
      color: #666;
    }
    code {
      background: #f4f4f4;
      padding: 0.2rem 0.4rem;
      border-radius: 3px;
      font-family: monospace;
    }
    .api-example {
      background: #f8f9fa;
      padding: 1rem;
      border-radius: 4px;
      margin-top: 1rem;
    }
    .api-example pre {
      overflow-x: auto;
      font-size: 0.875rem;
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>Defuddle</h1>
    <p>Extract clean article content from any web page. Convert cluttered HTML into readable Markdown.</p>

    <form action="/" method="GET">
      <div class="input-group">
        <input
          type="url"
          name="url"
          placeholder="https://example.com/article"
          required
          autofocus
        />
        <button type="submit">Extract</button>
      </div>
    </form>

    <div class="api-example">
      <p><strong>API Usage:</strong></p>
      <pre>GET /?url={url}</pre>
      <p>Example: <code>/?url=https://example.com/article</code></p>
    </div>

    <div class="features">
      <div class="feature">
        <h3>Clean Content</h3>
        <p>Removes ads, navigation, and clutter. Keeps the article text.</p>
      </div>
      <div class="feature">
        <h3>Metadata</h3>
        <p>Extracts title, author, published date, and description.</p>
      </div>
      <div class="feature">
        <h3>Markdown Output</h3>
        <p>Returns clean Markdown with YAML frontmatter.</p>
      </div>
    </div>
  </div>

</body>
</html>`;
}

async function convertToMarkdown(targetUrl: string): Promise<DefuddleResponse> {
  const response = await fetch(targetUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; Defuddle/1.0; +https://defuddle.vercel.app)',
      'Accept': 'text/html,application/xhtml+xml',
    },
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch: ${response.status} ${response.statusText}`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
    throw new Error(`Not an HTML page (content-type: ${contentType})`);
  }

  const contentLength = response.headers.get('content-length');
  if (contentLength && parseInt(contentLength) > MAX_SIZE) {
    throw new Error(`Page too large (${Math.round(parseInt(contentLength) / 1024 / 1024)}MB, max 5MB)`);
  }

  const html = await response.text();

  if (html.length > MAX_SIZE) {
    throw new Error(`Page too large (${Math.round(html.length / 1024 / 1024)}MB, max 5MB)`);
  }

  const { document } = parseHTML(html);

  const doc = document as any;
  if (!doc.styleSheets) {
    doc.styleSheets = [];
  }
  if (doc.defaultView && !doc.defaultView.getComputedStyle) {
    doc.defaultView.getComputedStyle = () => ({ display: '' });
  }

  const defuddle = new DefuddleClass(document as unknown as Document, {
    url: targetUrl,
  });

  const result = await defuddle.parseAsync();
  toMarkdown(result, { markdown: true }, targetUrl);

  return result;
}

function formatResponse(result: DefuddleResponse, sourceUrl: string): string {
  const frontmatter: string[] = ['---'];

  if (result.title) {
    frontmatter.push(`title: "${result.title.replace(/"/g, '\\"')}"`);
  }
  if (result.author) {
    frontmatter.push(`author: "${result.author.replace(/"/g, '\\"')}"`);
  }
  if (result.published) {
    frontmatter.push(`published: ${result.published}`);
  }
  frontmatter.push(`source: "${sourceUrl}"`);
  if (result.domain) {
    frontmatter.push(`domain: "${result.domain}"`);
  }
  if (result.description) {
    frontmatter.push(`description: "${result.description.replace(/"/g, '\\"')}"`);
  }
  if (result.wordCount) {
    frontmatter.push(`word_count: ${result.wordCount}`);
  }

  frontmatter.push('---');

  return frontmatter.join('\n') + '\n\n' + result.content;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }

  const url = new URL(req.url || '/', `https://${req.headers.host || PRIMARY_HOST}`);
  const path = url.pathname;

  if (path === '/favicon.ico') {
    return res.status(204).end();
  }

  let targetUrl: string | undefined;

  // Check for query parameter ?url=...
  if (req.query.url && typeof req.query.url === 'string') {
    targetUrl = req.query.url;
  } else if (path !== '/' && path !== '') {
    // Fallback to path-based URL extraction
    targetUrl = path.slice(1);
    targetUrl = decodeURIComponent(targetUrl);
  }

  // If no URL provided, show landing page
  if (!targetUrl) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(getLandingPage());
  }

  if (url.search && !req.query.url) {
    targetUrl += url.search;
  }

  if (!targetUrl.match(/^https?:\/\//)) {
    targetUrl = 'https://' + targetUrl;
  }

  let parsedTarget: URL;
  try {
    parsedTarget = new URL(targetUrl);
  } catch {
    return res.status(400).json({ error: 'Invalid URL. Please provide a valid web address.' });
  }

  if (BLOCKED_HOSTS.some(host => parsedTarget.hostname.includes(host))) {
    return res.status(400).json({ error: 'Cannot convert this URL.' });
  }

  try {
    const result = await convertToMarkdown(targetUrl);
    const markdown = formatResponse(result, targetUrl);

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(markdown);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'An unexpected error occurred';
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(502).json({ error: message });
  }
}

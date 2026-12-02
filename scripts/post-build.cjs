const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const distDir = path.join(projectRoot, 'docs', '.vuepress', 'dist');
const docsDir = path.join(projectRoot, 'docs');
const sitemapDistPath = path.join(distDir, 'sitemap.xml');
const sitemapPublicPath = path.join(docsDir, '.vuepress', 'public', 'sitemap.xml');

console.log('[post-build] 开始执行全栈 SEO 与 Bing 抓取强化处理...');

if (!fs.existsSync(distDir)) {
  console.error('[post-build] 错误: dist 目录不存在，请先执行 vuepress build docs');
  process.exit(1);
}

function scanMarkdown(dir) {
  let list = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['.vuepress', 'node_modules', '.temp', '.cache', 'dist'].includes(entry.name)) continue;
      list = list.concat(scanMarkdown(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      list.push(fullPath);
    }
  }
  return list;
}

const mdFiles = scanMarkdown(docsDir);
const metaMap = new Map();

for (const file of mdFiles) {
  const content = fs.readFileSync(file, 'utf8');
  const stat = fs.statSync(file);
  
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  let permalink = null;
  let dateModified = null;
  let title = '';

  if (fmMatch) {
    const fm = fmMatch[1];
    const pMatch = fm.match(/permalink:\s*(.+)/);
    const dMatch = fm.match(/dateModified:\s*(.+)/);
    const cMatch = fm.match(/createTime:\s*(.+)/);
    const tMatch = fm.match(/title:\s*(.+)/);
    
    if (pMatch) permalink = pMatch[1].trim();
    if (dMatch) dateModified = dMatch[1].trim();
    else if (cMatch) dateModified = cMatch[1].trim();
    if (tMatch) title = tMatch[1].trim();
  }

  let isoDate = dateModified ? new Date(dateModified).toISOString() : new Date(stat.mtimeMs).toISOString();

  if (permalink) {
    const norm = permalink.endsWith('/') ? permalink : permalink + '/';
    metaMap.set(norm, { file, date: isoDate, title });
  }
}

let existingUrls = [];
if (fs.existsSync(sitemapDistPath)) {
  const sitemapRaw = fs.readFileSync(sitemapDistPath, 'utf8');
  const locMatches = [...sitemapRaw.matchAll(/<loc>(.*?)<\/loc>/g)];
  existingUrls = locMatches.map(m => m[1]);
}

if (existingUrls.length === 0) {
  existingUrls.push('https://pushts.com/');
  for (const [slug] of metaMap.entries()) {
    existingUrls.push(`https://pushts.com${slug}`);
  }
}

existingUrls = Array.from(new Set(existingUrls));

let sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
sitemapXml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

const defaultDate = new Date().toISOString();

for (const urlStr of existingUrls) {
  const urlObj = new URL(urlStr);
  const pathname = urlObj.pathname.endsWith('/') ? urlObj.pathname : urlObj.pathname + '/';
  
  const meta = metaMap.get(pathname) || metaMap.get(urlObj.pathname);
  const lastmod = meta ? meta.date : defaultDate;

  let priority = '0.7';
  let changefreq = 'weekly';

  if (pathname === '/') {
    priority = '1.0';
    changefreq = 'daily';
  } else if (pathname === '/article/clash-recommend-2026/' || pathname === '/tools/') {
    priority = '0.95';
    changefreq = 'daily';
  } else if (pathname.startsWith('/article/')) {
    priority = '0.85';
    changefreq = 'weekly';
  } else if (pathname.startsWith('/notes/')) {
    priority = '0.80';
    changefreq = 'weekly';
  } else if (pathname.includes('/tags/') || pathname.includes('/categories/') || pathname === '/blog/') {
    priority = '0.50';
    changefreq = 'daily';
  }

  sitemapXml += `  <url>\n`;
  sitemapXml += `    <loc>${urlStr}</loc>\n`;
  sitemapXml += `    <lastmod>${lastmod}</lastmod>\n`;
  sitemapXml += `    <changefreq>${changefreq}</changefreq>\n`;
  sitemapXml += `    <priority>${priority}</priority>\n`;
  sitemapXml += `  </url>\n`;
}

sitemapXml += `</urlset>\n`;

fs.writeFileSync(sitemapDistPath, sitemapXml, 'utf8');
fs.writeFileSync(sitemapPublicPath, sitemapXml, 'utf8');
console.log(`[post-build] 成功写入 sitemap.xml，包含 ${existingUrls.length} 个规范 URL！`);

const indexNowKey = '7ec54bed5e684bee9e50ea059b0e5538';
const keyFileSource = path.join(docsDir, '.vuepress', 'public', `${indexNowKey}.txt`);
const keyFileDist = path.join(distDir, `${indexNowKey}.txt`);

if (fs.existsSync(keyFileSource)) {
  fs.copyFileSync(keyFileSource, keyFileDist);
  console.log(`[post-build] 成功同步 IndexNow 验证文件: ${indexNowKey}.txt`);
}

function fixHtmlSeoIssues(dir) {
  let count = 0;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      count += fixHtmlSeoIssues(full);
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      let html = fs.readFileSync(full, 'utf8');
      const original = html;
      html = html.replace(/<img\b([^>]*?src=["'][^"']*pushlab-logo\.jpg["'][^>]*?)>/gi, (match) => {
        if (/alt=""/i.test(match) || /alt=''/i.test(match)) {
          return match.replace(/alt=(["'])["']/i, 'alt=$1推手 · PushLab$1');
        } else if (/\balt\b(?!\s*=)/i.test(match)) {
          return match.replace(/\balt\b/i, 'alt="推手 · PushLab"');
        } else if (!/\balt=/i.test(match)) {
          return match.replace('<img', '<img alt="推手 · PushLab"');
        }
        return match;
      });

      const rel = path.relative(distDir, full).replace(/\\/g, '/');
      if (rel !== '404.html' && !rel.startsWith('go/') && !/<link[^>]+rel=["']canonical["']/i.test(html)) {
        const route = rel === 'index.html' ? '/' : '/' + rel.replace(/index\.html$/, '');
        html = html.replace('</head>', `  <link rel="canonical" href="https://pushts.com${route}">\n  </head>`);
      }

      if (html !== original) {
        fs.writeFileSync(full, html, 'utf8');
        count++;
      }
    }
  }
  return count;
}

const fixedAlts = fixHtmlSeoIssues(distDir);
console.log(`[post-build] 成功修复 ${fixedAlts} 个 HTML 文件的 SEO (Alt / Canonical) 属性！`);

const robotsContent = `User-agent: *
Allow: /
Disallow: /go/

User-agent: GPTBot
Allow: /
Disallow: /go/

User-agent: OAI-SearchBot
Allow: /
Disallow: /go/

User-agent: ClaudeBot
Allow: /
Disallow: /go/

User-agent: PerplexityBot
Allow: /
Disallow: /go/

User-agent: Google-Extended
Allow: /
Disallow: /go/

User-agent: Bingbot
Allow: /
Disallow: /go/

Sitemap: https://pushts.com/sitemap.xml
`;
fs.writeFileSync(path.join(distDir, 'robots.txt'), robotsContent, 'utf8');
console.log('[post-build] 成功加固 robots.txt（显式放行 AI Search/GEO 爬虫）');

const rootDistDir = path.join(projectRoot, 'dist');
if (fs.existsSync(rootDistDir)) {
  fs.rmSync(rootDistDir, { recursive: true, force: true });
}
fs.cpSync(distDir, rootDistDir, { recursive: true });

console.log('[post-build] 成功同步构建产物至根目录 dist/');


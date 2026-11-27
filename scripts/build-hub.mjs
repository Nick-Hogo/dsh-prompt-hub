/*
 * Hub 静态产物构建与 PR 校验脚本：将 hub/rules/*.md 编译为轻量级摘要索引、单条详情 JSON 与 github.io 静态页面。
 *
 * 关联文件：
 * dsh-prompt-hub
 * ├─ scripts/build-hub.mjs  ← 当前：解析校验 Markdown 规则，输出 hub/dist 静态站点与两级 JSON
 * ├─ hub/rules/*.md           规则源文件（PR 贡献入口，含 Frontmatter 元数据与正文）
 * ├─ hub/dist/index.json      一级摘要索引（仅含摘要元数据，不含正文）
 * ├─ hub/dist/items/*.json    二级单条详情（按需加载完整正文）
 * ├─ hub/dist/index.html      GitHub Pages 可视化浏览与贡献指引页
 * └─ index.js                 服务端：优先拉取远端 github.io 产物，离线回退本地 hub/dist
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES_DIR = join(ROOT, 'hub', 'rules');
const DIST_DIR = join(ROOT, 'hub', 'dist');
const REPO_URL = 'https://github.com/Nick-Hogo/dsh-prompt-hub';
const CONTRIBUTE_URL = `${REPO_URL}/blob/main/hub/CONTRIBUTING.md`;
const ID_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

/* 估算规则文本的 Token 数量，保持与前端估算口径一致 */
export function estimateTokens(text) {
  if (!text) return 0;
  let cjk = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) > 0x7f) cjk += 1;
  }
  return Math.max(1, Math.round(cjk * 0.65 + (text.length - cjk) * 0.28));
}

/* 计算规则标题与正文的短哈希，用于客户端无正文比对远端更新 */
export function computeRuleHash(label, content) {
  return createHash('sha256').update(`${label}\n${content}`, 'utf8').digest('hex').slice(0, 8);
}

/* 解析单行键值或方括号数组形式的极简 YAML Frontmatter */
export function parseRuleMarkdown(raw, fileName) {
  const normalized = raw.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`${fileName}: 缺少以 --- 包裹的 Frontmatter 元数据头`);

  const meta = {};
  for (const line of match[1].split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) throw new Error(`${fileName}: 无法解析元数据行 "${trimmed}"`);
    const key = trimmed.slice(0, colonIdx).trim();
    let val = trimmed.slice(colonIdx + 1).trim();
    if (val.startsWith('[') && val.endsWith(']')) {
      meta[key] = val
        .slice(1, -1)
        .split(',')
        .map(s => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
    } else {
      meta[key] = val.replace(/^['"]|['"]$/g, '');
    }
  }

  const content = match[2].trim();
  const expectedId = basename(fileName, '.md');
  const id = String(meta.id || '').trim();
  const label = String(meta.label || '').trim();
  const summary = String(meta.summary || '').trim();
  const author = String(meta.author || 'community').trim();
  const tags = Array.isArray(meta.tags) ? meta.tags : (meta.tags ? [String(meta.tags)] : []);
  const order = meta.order !== undefined && Number.isFinite(Number(meta.order)) ? Number(meta.order) : 999;

  if (!id || !ID_RE.test(id)) {
    throw new Error(`${fileName}: id "${id}" 不合法（需为 2-63 位小写字母、数字或连字符）`);
  }
  if (id !== expectedId) {
    throw new Error(`${fileName}: Frontmatter 中的 id "${id}" 必须与文件名 "${expectedId}.md" 一致`);
  }
  if (!label || label.length > 80) {
    throw new Error(`${fileName}: label 不能为空且不超过 80 字`);
  }
  if (!summary || summary.length > 120) {
    throw new Error(`${fileName}: summary 摘要不能为空且不超过 120 字`);
  }
  if (!content) {
    throw new Error(`${fileName}: 规则正文不能为空`);
  }
  if (content.length > 32000) {
    throw new Error(`${fileName}: 规则正文超过 32000 字符上限`);
  }

  return {
    id,
    label,
    summary,
    author,
    tags,
    order,
    tokens: estimateTokens(content),
    hash: computeRuleHash(label, content),
    content,
  };
}

/* 读取并校验指定目录下的全部 Markdown 规则文件，返回排序后的规则对象列表 */
export function loadAndValidateRules(rulesDir = RULES_DIR) {
  const files = readdirSync(rulesDir).filter(f => f.endsWith('.md')).sort();
  if (!files.length) throw new Error('hub/rules 目录下未找到任何 .md 规则文件');

  const seen = new Set();
  const parsed = files.map(file => {
    const item = parseRuleMarkdown(readFileSync(join(rulesDir, file), 'utf8'), file);
    if (seen.has(item.id)) throw new Error(`存在重复的规则 id: "${item.id}"`);
    seen.add(item.id);
    return item;
  });

  return parsed.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.id.localeCompare(b.id)));
}

/* 生成 github.io 静态展示页面 HTML，默认仅拉取 index.json 展示摘要，展开时按需请求单条详情 */
function buildHtmlPage() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>DSH Prompt Hub · 系统提示词规则中心</title>
  <style>
    :root {
      --bg: #ffffff;
      --surface: #f7f8fa;
      --surface2: #eef0f4;
      --text: #111318;
      --muted: #6b7280;
      --faint: #9ca3af;
      --line: rgba(15, 17, 21, 0.08);
      --line-strong: rgba(15, 17, 21, 0.16);
      --hover: rgba(15, 17, 21, 0.04);
      --accent: #111318;
      --on-accent: #ffffff;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0f1115;
        --surface: #171a21;
        --surface2: #212631;
        --text: #eceef2;
        --muted: #9ca3af;
        --faint: #6b7280;
        --line: rgba(255, 255, 255, 0.08);
        --line-strong: rgba(255, 255, 255, 0.16);
        --hover: rgba(255, 255, 255, 0.04);
        --accent: #eceef2;
        --on-accent: #0f1115;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font: 13.5px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .wrap { max-width: 820px; margin: 0 auto; padding: 44px 24px 72px; }
    .top { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 12px; margin-bottom: 8px; }
    .top h1 { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.01em; }
    .subtitle { margin: 0 0 24px; color: var(--muted); font-size: 13px; }
    .links { display: flex; gap: 8px; align-items: center; }
    .btn {
      padding: 5px 11px; border: 1px solid var(--line-strong); border-radius: 6px;
      background: transparent; color: var(--text); font: inherit; font-size: 12px;
      text-decoration: none; cursor: pointer; transition: background .15s ease;
    }
    .btn:hover { background: var(--hover); }
    .btn--primary { background: var(--accent); color: var(--on-accent); border-color: var(--accent); font-weight: 600; }
    .btn--primary:hover { opacity: 0.88; background: var(--accent); }
    .toolbar {
      display: flex; flex-wrap: wrap; gap: 10px; align-items: center;
      padding-bottom: 14px; border-bottom: 1px solid var(--line-strong);
    }
    .search {
      flex: 1 1 220px; min-width: 180px; padding: 6px 10px;
      border: 1px solid var(--line); border-radius: 6px;
      background: var(--surface); color: var(--text); font: inherit; font-size: 13px; outline: none;
    }
    .search:focus { border-color: var(--line-strong); background: var(--bg); }
    .tags { display: flex; flex-wrap: wrap; gap: 6px; }
    .tag {
      padding: 3px 9px; border: 0; border-radius: 99px;
      background: var(--surface); color: var(--muted); font: inherit; font-size: 12px; cursor: pointer;
    }
    .tag.is-on { background: var(--surface2); color: var(--text); font-weight: 600; }
    .guide {
      display: none; margin: 14px 0; padding: 14px 16px;
      border-radius: 8px; background: var(--surface); color: var(--muted); font-size: 12.5px;
    }
    .guide.is-open { display: block; }
    .guide pre {
      margin: 8px 0 0; padding: 10px 12px; border-radius: 6px;
      background: var(--bg); border: 1px solid var(--line); overflow-x: auto; color: var(--text);
    }
    .row { padding: 14px 4px; border-bottom: 1px solid var(--line); }
    .bar { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
    .hit { flex: 1; min-width: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .title-line { display: flex; align-items: baseline; flex-wrap: wrap; gap: 8px; }
    .title { font-weight: 600; font-size: 14px; }
    .meta { color: var(--faint); font-size: 12px; }
    .summary { margin-top: 4px; color: var(--muted); font-size: 12.5px; }
    .detail {
      display: none; margin-top: 12px; padding: 12px 14px;
      border-radius: 8px; background: var(--surface); color: var(--text);
      white-space: pre-wrap; font-size: 12.5px; line-height: 1.7;
    }
    .detail.is-open { display: block; }
    .empty { padding: 32px 0; color: var(--faint); font-size: 13px; }
    .foot { margin-top: 20px; color: var(--faint); font-size: 12px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
    .foot a { color: var(--muted); }
  </style>
</head>
<body>
  <main class="wrap">
    <header class="top">
      <h1>DSH Prompt Hub</h1>
      <div class="links">
        <button type="button" class="btn" id="toggleGuide">通过 PR 贡献规则</button>
        <a class="btn btn--primary" id="repoLink" href="${REPO_URL}" target="_blank" rel="noopener">GitHub 仓库</a>
      </div>
    </header>
    <p class="subtitle">面向 DSH 的系统提示词订阅市场 · 列表仅加载轻量摘要，展开或收藏时按需拉取正文。</p>

    <section class="guide" id="guideBox">
      <strong>如何提交自定义规则（GitHub PR）：</strong>
      在仓库 <code>hub/rules/</code> 下新建 <code>&lt;id&gt;.md</code> 并发起 Pull Request，合并后会自动构建发布至本页与插件 Hub 面板。
      <pre>---
id: my-rule-id
label: 规则标题
summary: 一句话说明规则的核心作用（80 字以内）
author: your-github-id
tags: [通用, 编程]
---
在此编写系统提示词正文……</pre>
    </section>

    <div class="toolbar">
      <input class="search" id="searchInput" type="search" placeholder="搜索规则标题、摘要或标签…" aria-label="搜索规则" />
      <div class="tags" id="tagBar"></div>
    </div>

    <div id="listRoot"><div class="empty">正在读取规则摘要索引…</div></div>

    <footer class="foot">
      <span id="statText"></span>
      <span>索引接口：<a href="./index.json">./index.json</a></span>
    </footer>
  </main>

  <script>
    (function () {
      const state = { items: [], query: '', tag: '全部', expanded: {}, cache: {}, loading: {} };
      const listRoot = document.getElementById('listRoot');
      const tagBar = document.getElementById('tagBar');
      const statText = document.getElementById('statText');
      const searchInput = document.getElementById('searchInput');
      const guideBox = document.getElementById('guideBox');

      document.getElementById('toggleGuide').addEventListener('click', () => {
        guideBox.classList.toggle('is-open');
      });
      searchInput.addEventListener('input', e => {
        state.query = e.target.value.trim().toLowerCase();
        render();
      });

      function el(tag, attrs, ...children) {
        const node = document.createElement(tag);
        if (attrs) {
          for (const [k, v] of Object.entries(attrs)) {
            if (k === 'className') node.className = v;
            else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
            else if (v !== undefined && v !== null) node.setAttribute(k, String(v));
          }
        }
        for (const child of children) {
          if (child === null || child === undefined || child === false) continue;
          node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
        }
        return node;
      }

      async function toggleDetail(id) {
        if (state.expanded[id]) {
          delete state.expanded[id];
          render();
          return;
        }
        state.expanded[id] = true;
        if (!state.cache[id] && !state.loading[id]) {
          state.loading[id] = true;
          render();
          try {
            const res = await fetch('./items/' + encodeURIComponent(id) + '.json');
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            state.cache[id] = data.content || '';
          } catch (err) {
            state.cache[id] = '读取正文失败：' + (err && err.message ? err.message : String(err));
          } finally {
            delete state.loading[id];
          }
        }
        render();
      }

      async function copyRule(id, btn) {
        if (!state.cache[id]) {
          const res = await fetch('./items/' + encodeURIComponent(id) + '.json');
          if (res.ok) {
            const data = await res.json();
            state.cache[id] = data.content || '';
          }
        }
        if (state.cache[id] && navigator.clipboard) {
          await navigator.clipboard.writeText(state.cache[id]);
          const prev = btn.textContent;
          btn.textContent = '已复制';
          setTimeout(() => { btn.textContent = prev; }, 1400);
        }
      }

      function renderTags() {
        const set = new Set(['全部']);
        state.items.forEach(item => (item.tags || []).forEach(t => set.add(t)));
        tagBar.replaceChildren(...[...set].map(t => el(
          'button',
          { type: 'button', className: 'tag' + (state.tag === t ? ' is-on' : ''), onClick: () => { state.tag = t; renderTags(); render(); } },
          t
        )));
      }

      function render() {
        const filtered = state.items.filter(item => {
          if (state.tag !== '全部' && !(item.tags || []).includes(state.tag)) return false;
          if (!state.query) return true;
          const hay = (item.label + ' ' + item.summary + ' ' + (item.author || '') + ' ' + (item.tags || []).join(' ')).toLowerCase();
          return hay.includes(state.query);
        });
        statText.textContent = '共 ' + state.items.length + ' 条可订阅规则（当前显示 ' + filtered.length + ' 条）';

        if (!filtered.length) {
          listRoot.replaceChildren(el('div', { className: 'empty' }, '没有匹配的规则'));
          return;
        }

        listRoot.replaceChildren(...filtered.map(item => {
          const open = Boolean(state.expanded[item.id]);
          const bodyText = state.loading[item.id] ? '正在按需加载完整提示词…' : (state.cache[item.id] || '');
          const copyBtn = el('button', { type: 'button', className: 'btn', onClick: e => { e.stopPropagation(); copyRule(item.id, copyBtn); } }, '复制正文');
          return el('div', { className: 'row' },
            el('div', { className: 'bar' },
              el('button', { type: 'button', className: 'hit', onClick: () => toggleDetail(item.id) },
                el('div', { className: 'title-line' },
                  el('span', { className: 'title' }, (open ? '▾ ' : '▸ ') + item.label),
                  el('span', { className: 'meta' }, '@' + item.author + ' · ~' + item.tokens + ' tok' + ((item.tags && item.tags.length) ? ' · ' + item.tags.join(' / ') : ''))
                ),
                el('div', { className: 'summary' }, item.summary)
              ),
              copyBtn
            ),
            el('div', { className: 'detail' + (open ? ' is-open' : '') }, bodyText)
          );
        }));
      }

      fetch('./index.json')
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(data => {
          state.items = Array.isArray(data.items) ? data.items : [];
          if (data.repoUrl) document.getElementById('repoLink').href = data.repoUrl;
          renderTags();
          render();
        })
        .catch(err => {
          listRoot.replaceChildren(el('div', { className: 'empty' }, '加载规则索引失败：' + (err && err.message ? err.message : String(err))));
        });
    })();
  </script>
</body>
</html>
`;
}

/* 构建完整的 hub/dist 目录产物：摘要索引 index.json、单条详情 items/<id>.json 与 github.io 静态页 */
export function buildHub({ rulesDir = RULES_DIR, distDir = DIST_DIR, checkOnly = false } = {}) {
  const rules = loadAndValidateRules(rulesDir);
  if (checkOnly) return rules;

  const itemsDir = join(distDir, 'items');
  rmSync(distDir, { recursive: true, force: true });
  mkdirSync(itemsDir, { recursive: true });

  // 一级摘要索引：刻意剥离 content 正文，确保插件拉取市场列表时体量极小
  const summaries = rules.map(({ id, label, summary, author, tags, tokens, hash, order }) => ({
    id,
    label,
    summary,
    author,
    tags,
    tokens,
    hash,
    order,
  }));

  writeFileSync(
    join(distDir, 'index.json'),
    `${JSON.stringify({ version: 1, repoUrl: REPO_URL, contributeUrl: CONTRIBUTE_URL, items: summaries }, null, 2)}\n`,
    'utf8',
  );

  // 二级单条详情：包含完整 content 正文，供预览展开与收藏订阅按需拉取
  for (const rule of rules) {
    writeFileSync(join(itemsDir, `${rule.id}.json`), `${JSON.stringify(rule, null, 2)}\n`, 'utf8');
  }

  writeFileSync(join(distDir, 'index.html'), buildHtmlPage(), 'utf8');
  writeFileSync(join(distDir, '.nojekyll'), '', 'utf8');
  return rules;
}

/* 命令行入口：支持 --check 仅校验（用于 PR CI）或直接生成静态产物 */
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const checkOnly = process.argv.includes('--check');
  try {
    const rules = buildHub({ checkOnly });
    console.log(checkOnly ? `校验通过：共 ${rules.length} 条合法规则` : `构建完成：已输出 ${rules.length} 条规则至 hub/dist`);
  } catch (error) {
    console.error(`Hub 构建校验失败：${error?.message || error}`);
    process.exit(1);
  }
}

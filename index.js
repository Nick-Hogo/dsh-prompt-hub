/*
 * 提示词工坊（dsh-prompt-hub）服务端部分：本地规则持久化、Hub 远端摘要与单条详情代理缓存、按工作区动态注入系统提示词。
 *
 * 关联文件：
 * dsh-prompt-hub
 * ├─ index.js              ← 当前：本地规则存储、Hub 索引/详情代理与离线兜底、系统提示词动态注入
 * ├─ client.js               前端：工作区规则管理 + Hub 探索订阅界面
 * ├─ cordis.patch.yml        默认规则配置（首次启动的种子数据）
 * ├─ scripts/build-hub.mjs   构建脚本：将 hub/rules/*.md 编译为 hub/dist 静态站点与两级 JSON
 * └─ hub/dist/               内置离线兜底源（同步托管于 GitHub Pages 供线上增量更新）
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const inject = ['systemPrompt', 'sessions', 'workspaceRegistry'];

const DEFAULT_HUB_URL = 'https://nick-hogo.github.io/dsh-prompt-hub';
const DEFAULT_REPO_URL = 'https://github.com/Nick-Hogo/dsh-prompt-hub';
const DEFAULT_CONTRIBUTE_URL = `${DEFAULT_REPO_URL}/blob/main/hub/CONTRIBUTING.md`;
const BUNDLED_HUB_DIR = join(dirname(fileURLToPath(import.meta.url)), 'hub', 'dist');
const HUB_CACHE_TTL_MS = 10 * 60 * 1000;
const HUB_ID_RE = /^[a-z0-9][a-z0-9-_]{1,62}$/i;
const UNGROUPED_ID = '__ungrouped__';

/* 解析数据存储目录，默认落于 ~/.dsh/dsh-prompt-hub */
function dataDir(config) {
  const custom = typeof config?.dataDir === 'string' && config.dataDir.trim();
  return custom ? config.dataDir : join(homedir(), '.dsh', 'dsh-prompt-hub');
}

/* 返回本地规则持久化文件路径 */
function rulesFile(config) {
  return join(dataDir(config), 'prompts.json');
}

/* 返回旧版插件名的数据文件路径，用于首次升级时平滑迁移 */
function legacyRulesFile(config) {
  const custom = typeof config?.dataDir === 'string' && config.dataDir.trim();
  return custom ? null : join(homedir(), '.dsh', 'dsh-session-view', 'prompts.json');
}

/* 返回远端 Hub 摘要索引的本地缓存文件路径 */
function hubCacheFile(config) {
  return join(dataDir(config), 'hub-cache.json');
}

/* 返回单条 Hub 规则详情的本地缓存文件路径 */
function hubItemCacheFile(config, id) {
  return join(dataDir(config), 'hub-items', `${id}.json`);
}

/* 原子写入 JSON 文件，避免中途异常留下半截损坏文件 */
function writeJsonAtomic(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSync(tmp, file);
}

/* 安全读取并解析 JSON 文件，文件不存在或解析失败时返回 null */
function readJsonSafe(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') console.error(`dsh-prompt-hub: 读取文件失败 (${file})`, error);
    return null;
  }
}

/* 过滤并规范化规则列表，丢弃非法项并保留合法的 Hub 订阅溯源元数据与按工作区局部停用列表 */
function normalize(list) {
  const items = Array.isArray(list) ? list : [];
  return items
    .filter(item => item && typeof item.label === 'string' && item.label.trim() && typeof item.content === 'string' && item.content.trim())
    .map(item => {
      const ws = Array.isArray(item.workspaces) ? item.workspaces.filter(w => typeof w === 'string' && w.trim()).map(w => w.trim()) : [];
      const disabledWs = Array.isArray(item.disabledWorkspaces)
        ? [...new Set(item.disabledWorkspaces.filter(w => typeof w === 'string' && w.trim()).map(w => w.trim()))]
        : [];
      const rawSrc = item.source;
      const source = rawSrc && typeof rawSrc === 'object' && typeof rawSrc.hubId === 'string' && HUB_ID_RE.test(rawSrc.hubId.trim())
        ? {
            type: 'hub',
            hubId: rawSrc.hubId.trim(),
            hash: typeof rawSrc.hash === 'string' ? rawSrc.hash.trim() : '',
            author: typeof rawSrc.author === 'string' ? rawSrc.author.trim() : '',
          }
        : undefined;
      return {
        id: typeof item.id === 'string' && item.id ? item.id : `r_${Math.random().toString(36).slice(2, 10)}`,
        label: item.label.trim(),
        content: item.content.trim(),
        workspaces: ws.length ? ws : ['*'],
        enabled: item.enabled !== false,
        ...(disabledWs.length ? { disabledWorkspaces: disabledWs } : {}),
        ...(source ? { source } : {}),
      };
    });
}

/* 读取单个规则文件，成功返回规范化后的数组，否则返回 null */
function readRulesFrom(file) {
  const parsed = readJsonSafe(file);
  if (Array.isArray(parsed?.rules)) {
    const rules = normalize(parsed.rules);
    if (parsed.rules.length === 0 || rules.length) return rules;
  }
  return null;
}

/* 读取规则文件；文件不存在时优先迁移旧版数据，再回落到配置里的种子规则 */
function loadRules(config) {
  const existing = readRulesFrom(rulesFile(config));
  if (existing !== null) return existing;
  const legacyPath = legacyRulesFile(config);
  const migrated = legacyPath ? readRulesFrom(legacyPath) : null;
  const initial = migrated !== null ? migrated : normalize(config?.prompts);
  try {
    saveRules(config, initial);
  } catch (error) {
    console.error('dsh-prompt-hub: 写入初始规则文件失败', error);
  }
  return initial;
}

/* 将规则列表持久化写入本地文件 */
function saveRules(config, rules) {
  writeJsonAtomic(rulesFile(config), { version: 1, rules });
}

/* 清洗单条 Hub 摘要条目并强制剔除正文，保证索引接口仅下发轻量摘要 */
function normalizeHubSummary(item) {
  if (!item || typeof item !== 'object') return null;
  const id = typeof item.id === 'string' ? item.id.trim() : '';
  const label = typeof item.label === 'string' ? item.label.trim() : '';
  if (!HUB_ID_RE.test(id) || !label) return null;
  return {
    id,
    label,
    summary: typeof item.summary === 'string' ? item.summary.trim() : '',
    author: typeof item.author === 'string' && item.author.trim() ? item.author.trim() : 'community',
    tags: Array.isArray(item.tags) ? item.tags.filter(t => typeof t === 'string' && t.trim()).map(t => t.trim()) : [],
    tokens: Number.isFinite(Number(item.tokens)) ? Math.max(1, Math.round(Number(item.tokens))) : 1,
    hash: typeof item.hash === 'string' ? item.hash.trim() : '',
    order: Number.isFinite(Number(item.order)) ? Number(item.order) : 999,
  };
}

/* 规范化 Hub 索引载荷，输出排好序的摘要列表与仓库地址 */
function normalizeHubIndex(raw) {
  if (!raw || !Array.isArray(raw.items)) return null;
  const seen = new Set();
  const items = [];
  for (const entry of raw.items) {
    const clean = normalizeHubSummary(entry);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    items.push(clean);
  }
  return {
    repoUrl: typeof raw.repoUrl === 'string' && raw.repoUrl.trim() ? raw.repoUrl.trim() : DEFAULT_REPO_URL,
    contributeUrl: typeof raw.contributeUrl === 'string' && raw.contributeUrl.trim() ? raw.contributeUrl.trim() : DEFAULT_CONTRIBUTE_URL,
    items,
  };
}

/* 校验并规范化单条 Hub 规则详情（包含完整提示词正文） */
function normalizeHubItem(raw) {
  const summary = normalizeHubSummary(raw);
  const content = typeof raw?.content === 'string' ? raw.content.trim() : '';
  if (!summary || !content) return null;
  return { ...summary, content };
}

/* 解析远端 Hub 基础地址与内置兜底目录配置 */
function hubEndpoints(config) {
  const hubUrl = (typeof config?.hubUrl === 'string' && config.hubUrl.trim() ? config.hubUrl.trim() : DEFAULT_HUB_URL).replace(/\/+$/, '');
  const bundledDir = typeof config?.bundledHubDir === 'string' && config.bundledHubDir.trim() ? config.bundledHubDir.trim() : BUNDLED_HUB_DIR;
  const fetchFn = typeof config?.fetchImpl === 'function' ? config.fetchImpl : globalThis.fetch;
  return { hubUrl, bundledDir, fetchFn };
}

/* 拉取 Hub 摘要索引：未过期时优先读缓存，否则请求 github.io 并在失败时回退缓存或内置源 */
async function resolveHubIndex(config, refresh = false) {
  const { hubUrl, bundledDir, fetchFn } = hubEndpoints(config);
  const cachePath = hubCacheFile(config);
  const cached = normalizeHubIndex(readJsonSafe(cachePath));
  const cachedRaw = cached ? readJsonSafe(cachePath) : null;
  const cachedAt = Number(cachedRaw?.cachedAt || 0);

  if (!refresh && cached && cachedAt > 0 && Date.now() - cachedAt < HUB_CACHE_TTL_MS) {
    return { ...cached, hubUrl, cachedAt, source: 'cache' };
  }

  if (typeof fetchFn === 'function') {
    try {
      const res = await fetchFn(`${hubUrl}/index.json`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(4500),
      });
      if (res?.ok) {
        const remote = normalizeHubIndex(await res.json());
        if (remote) {
          const now = Date.now();
          try {
            writeJsonAtomic(cachePath, { version: 1, cachedAt: now, ...remote });
          } catch (error) {
            console.error('dsh-prompt-hub: 写入 Hub 索引缓存失败', error);
          }
          return { ...remote, hubUrl, cachedAt: now, source: 'remote' };
        }
      }
    } catch {
      // 远端不可达或尚未发布时静默回退至本地缓存或内置索引
    }
  }

  if (cached) {
    return { ...cached, hubUrl, cachedAt: cachedAt || null, source: 'cache' };
  }

  const bundled = normalizeHubIndex(readJsonSafe(join(bundledDir, 'index.json')));
  if (bundled) {
    return { ...bundled, hubUrl, cachedAt: null, source: 'bundled' };
  }

  throw new Error('无法获取提示词工坊规则索引（远端与内置源均不可用）');
}

/* 按需获取单条 Hub 规则完整正文：优先拉取远端并落盘缓存，离线时回退缓存或内置源 */
async function resolveHubItem(config, rawId) {
  const id = typeof rawId === 'string' ? rawId.trim() : '';
  if (!HUB_ID_RE.test(id)) {
    const err = new Error('规则 ID 格式不合法');
    err.status = 400;
    throw err;
  }

  const { hubUrl, bundledDir, fetchFn } = hubEndpoints(config);
  const itemCachePath = hubItemCacheFile(config, id);

  if (typeof fetchFn === 'function') {
    try {
      const res = await fetchFn(`${hubUrl}/items/${encodeURIComponent(id)}.json`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(4500),
      });
      if (res?.ok) {
        const remoteItem = normalizeHubItem(await res.json());
        if (remoteItem && remoteItem.id === id) {
          try {
            writeJsonAtomic(itemCachePath, remoteItem);
          } catch (error) {
            console.error('dsh-prompt-hub: 写入单条规则缓存失败', error);
          }
          return { item: remoteItem, source: 'remote' };
        }
      }
    } catch {
      // 远端单文件拉取失败时继续尝试本地缓存与内置产物
    }
  }

  const cachedItem = normalizeHubItem(readJsonSafe(itemCachePath));
  if (cachedItem && cachedItem.id === id) {
    return { item: cachedItem, source: 'cache' };
  }

  const bundledItem = normalizeHubItem(readJsonSafe(join(bundledDir, 'items', `${id}.json`)));
  if (bundledItem && bundledItem.id === id) {
    return { item: bundledItem, source: 'bundled' };
  }

  const err = new Error(`未找到 Hub 规则「${id}」`);
  err.status = 404;
  throw err;
}

/* 把命中工作区的规则拼成最终注入文本 */
function promptText(items) {
  if (!items.length) return '';
  return items.map(item => `【${item.label}】\n${item.content}`).join('\n\n');
}

/* 判断规则是否适用于给定工作区；支持 disabledWorkspaces 在特定工作区局部取消启用全局或共享规则 */
function appliesTo(rule, workspace) {
  if (Array.isArray(rule.disabledWorkspaces) && rule.disabledWorkspaces.length) {
    if (!workspace && rule.disabledWorkspaces.includes(UNGROUPED_ID)) return false;
    if (workspace && (rule.disabledWorkspaces.includes(workspace.id) || rule.disabledWorkspaces.includes(workspace.path) || (workspace.title && rule.disabledWorkspaces.includes(workspace.title)))) {
      return false;
    }
  }
  if (!Array.isArray(rule.workspaces) || rule.workspaces.includes('*')) return true;
  if (!workspace) return rule.workspaces.includes(UNGROUPED_ID);
  return rule.workspaces.includes(workspace.id) || rule.workspaces.includes(workspace.path) || rule.workspaces.includes(workspace.title);
}

/* 读取工作区列表，形状统一成 { id, path, title } */
function listWorkspaces(ctx) {
  try {
    const registry = ctx.get('workspaceRegistry');
    if (!registry || typeof registry.list !== 'function') return [];
    const raw = registry.list();
    const items = Array.isArray(raw) ? raw : Array.isArray(raw?.workspaces) ? raw.workspaces : [];
    return items.filter(Boolean).map(item => ({ id: String(item.id ?? ''), path: String(item.path ?? ''), title: String(item.title ?? '') }));
  } catch (error) {
    console.error('dsh-prompt-hub: 读取工作区列表失败', error);
    return [];
  }
}

/* 读取请求体，限制大小避免异常请求撑爆内存 */
function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/* 统一写 JSON 响应 */
function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

/* 插件主入口：注册动态系统提示词装配段，并暴露本地规则与 Hub 市场接口 */
export function apply(ctx, config) {
  let rules = loadRules(config);

  /* 按当前装配上下文解析命中的规则文本；无命中或读取异常时返回空串 */
  const resolvePromptText = context => {
    try {
      const agentId = context?.agent?.id ?? context?.scope?.id;
      const sessions = ctx.get('sessions');
      const session = agentId ? sessions?.get?.(agentId) : undefined;
      const cwd = session?.header?.cwd ?? context?.agent?.options?.cwd;
      const workspaces = listWorkspaces(ctx);
      const workspace = cwd ? workspaces.find(item => item.path === cwd) : undefined;
      const selected = rules.filter(rule => rule.enabled !== false && appliesTo(rule, workspace));
      return promptText(selected);
    } catch (error) {
      console.error('dsh-prompt-hub: 装配系统提示词失败', error);
      return '';
    }
  };

  /* 注册唯一动态提示词段：每次模型步骤按当前工作区实时计算，避免跨会话叠加与泄漏 */
  const registerSection = () => {
    const systemPrompt = ctx.get('systemPrompt');
    if (!systemPrompt || typeof systemPrompt.section !== 'function') return undefined;
    return systemPrompt.section({
      name: 'dsh-prompt-hub.prompt',
      order: 850,
      interpolate: false,
      text: resolvePromptText,
    });
  };
  if (typeof ctx.effect === 'function') {
    ctx.effect(registerSection, 'dsh-prompt-hub: systemPrompt');
  } else {
    registerSection();
  }

  /* 暴露前端读写与 Hub 订阅接口；没有 webServer 或 workspaceRegistry 时保持静默 */
  ctx.inject(['webServer', 'workspaceRegistry'], host => {
    const base = '/dsh-prompt-hub';

    /* GET|POST /dsh-prompt-hub/state → 本地规则列表 + 工作区列表（传入 sessionId 时同步解析所属工作区） */
    host.effect(() => host.webServer.register({
      kind: 'exact',
      path: `${base}/state`,
      handler: async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
        const workspaces = listWorkspaces(ctx);
        let sessionWorkspaceId = null;
        if (req.method === 'POST') {
          try {
            const raw = await readBody(req);
            const body = raw ? JSON.parse(raw) : {};
            if (typeof body?.sessionId === 'string' && body.sessionId) {
              const session = ctx.get('sessions')?.get?.(body.sessionId);
              const cwd = session?.header?.cwd;
              const matched = cwd ? workspaces.find(w => w.path === cwd) : undefined;
              sessionWorkspaceId = matched ? matched.id : UNGROUPED_ID;
            }
          } catch {
            // sessionId 解析失败不阻断状态读取
          }
        }
        sendJson(res, 200, { rules, workspaces, ...(sessionWorkspaceId ? { sessionWorkspaceId } : {}) });
      },
    }), 'dsh-prompt-hub: state');

    /* PUT /dsh-prompt-hub/rules → 整体替换本地规则列表并落盘 */
    host.effect(() => host.webServer.register({
      kind: 'exact',
      path: `${base}/rules`,
      handler: async (req, res) => {
        if (req.method !== 'PUT') return sendJson(res, 405, { error: 'method not allowed' });
        try {
          const payload = JSON.parse(await readBody(req));
          const next = normalize(payload?.rules);
          saveRules(config, next);
          rules = next;
          sendJson(res, 200, { rules });
        } catch (error) {
          console.error('dsh-prompt-hub: 保存规则失败', error);
          sendJson(res, 400, { error: String(error?.message ?? error) });
        }
      },
    }), 'dsh-prompt-hub: rules');

    /* GET|POST /dsh-prompt-hub/hub/index → 返回仅含摘要元数据的 Hub 规则目录 */
    host.effect(() => host.webServer.register({
      kind: 'exact',
      path: `${base}/hub/index`,
      handler: async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
        try {
          let refresh = false;
          if (req.method === 'POST') {
            const raw = await readBody(req);
            const body = raw ? JSON.parse(raw) : {};
            refresh = Boolean(body?.refresh);
          } else if (typeof req.url === 'string' && req.url.includes('?')) {
            refresh = new URL(req.url, 'http://localhost').searchParams.get('refresh') === '1';
          }
          sendJson(res, 200, await resolveHubIndex(config, refresh));
        } catch (error) {
          sendJson(res, 502, { error: String(error?.message ?? error) });
        }
      },
    }), 'dsh-prompt-hub: hub/index');

    /* GET|POST /dsh-prompt-hub/hub/item → 按需拉取单条 Hub 规则的完整正文详情 */
    host.effect(() => host.webServer.register({
      kind: 'exact',
      path: `${base}/hub/item`,
      handler: async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
        try {
          let id = '';
          if (req.method === 'POST') {
            const raw = await readBody(req);
            const body = raw ? JSON.parse(raw) : {};
            id = typeof body?.id === 'string' ? body.id : '';
          } else if (typeof req.url === 'string' && req.url.includes('?')) {
            id = new URL(req.url, 'http://localhost').searchParams.get('id') || '';
          }
          sendJson(res, 200, await resolveHubItem(config, id));
        } catch (error) {
          const status = Number.isInteger(error?.status) ? error.status : 502;
          sendJson(res, status, { error: String(error?.message ?? error) });
        }
      },
    }), 'dsh-prompt-hub: hub/item');
  });
}

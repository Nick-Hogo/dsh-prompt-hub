/*
 * DSH Prompt Hub 服务端部分：规则持久化 + 按工作区动态注入系统提示词 + 前端读写接口。
 *
 * 关联文件：
 * dsh-prompt-hub
 * ├─ index.js         ← 当前：存储、HTTP 接口、注入
 * ├─ client.js         前端：规则管理界面（经 HTTP 读写本文件持久化的数据）
 * └─ cordis.patch.yml  默认规则配置（首次启动的种子数据）
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const inject = ['systemPrompt', 'sessions', 'workspaceRegistry'];

/* 数据目录：~/.dsh/dsh-prompt-hub，与其它本地插件保持一致 */
function dataDir(config) {
  const custom = typeof config?.dataDir === 'string' && config.dataDir.trim();
  return custom ? config.dataDir : join(homedir(), '.dsh', 'dsh-prompt-hub');
}

/* 规则文件路径 */
function rulesFile(config) {
  return join(dataDir(config), 'prompts.json');
}

/* 旧版插件名的数据文件路径，用于平滑迁移 */
function legacyRulesFile(config) {
  const custom = typeof config?.dataDir === 'string' && config.dataDir.trim();
  return custom ? null : join(homedir(), '.dsh', 'dsh-session-view', 'prompts.json');
}

/* 过滤并规范化一份规则列表，丢弃结构不合法的项 */
function normalize(list) {
  const items = Array.isArray(list) ? list : [];
  return items
    .filter(item => item && typeof item.label === 'string' && item.label.trim() && typeof item.content === 'string' && item.content.trim())
    .map(item => {
      const ws = Array.isArray(item.workspaces) ? item.workspaces.filter(w => typeof w === 'string' && w.trim()).map(w => w.trim()) : [];
      return {
        id: typeof item.id === 'string' && item.id ? item.id : `r_${Math.random().toString(36).slice(2, 10)}`,
        label: item.label.trim(),
        content: item.content.trim(),
        workspaces: ws.length ? ws : ['*'],
        enabled: item.enabled !== false,
      };
    });
}

/* 读取单个规则文件，成功返回规范化后的数组，否则返回 null */
function readRulesFrom(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (Array.isArray(parsed?.rules)) {
      const rules = normalize(parsed.rules);
      if (parsed.rules.length === 0 || rules.length) return rules;
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') console.error('dsh-prompt-hub: 读取规则文件失败', error);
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
  // 首次启动把迁移结果或种子规则落盘，此后文件就是唯一数据源
  try {
    saveRules(config, initial);
  } catch (error) {
    console.error('dsh-prompt-hub: 写入初始规则文件失败', error);
  }
  return initial;
}

/* 原子写入规则文件，避免写一半留下损坏的 JSON */
function saveRules(config, rules) {
  const file = rulesFile(config);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ version: 1, rules }, null, 2)}\n`, 'utf8');
  renameSync(tmp, file);
}

/* 把命中工作区的规则拼成最终注入文本 */
function promptText(items) {
  if (!items.length) return '';
  return items.map(item => `【${item.label}】\n${item.content}`).join('\n\n');
}

/* 判断规则是否适用于给定工作区；workspaces 含 '*' 表示通用规则 */
function appliesTo(rule, workspace) {
  if (!Array.isArray(rule.workspaces) || rule.workspaces.includes('*')) return true;
  if (!workspace) return false;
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

export function apply(ctx, config) {
  /* 内存中的当前规则，随文件同步更新 */
  let rules = loadRules(config);

  /* 按当前装配上下文解析命中的规则文本；无命中或读取异常时返回空串（由 dsh-system-prompt 自动跳过） */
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

  /* 注册唯一动态提示词段：每次模型步骤按当前 agent 工作区实时计算，避免跨会话叠加与泄漏，且规则变更立即生效 */
  const registerSection = () => {
    const systemPrompt = ctx.get('systemPrompt');
    if (!systemPrompt || typeof systemPrompt.section !== 'function') return undefined;
    return systemPrompt.section({
      name: 'dsh-prompt-hub.prompt',
      order: 850,
      // 规则正文是用户自由输入，可能包含 {{...}}；关闭插值避免装配阶段报错
      interpolate: false,
      text: resolvePromptText,
    });
  };
  if (typeof ctx.effect === 'function') {
    ctx.effect(registerSection, 'dsh-prompt-hub: systemPrompt');
  } else {
    registerSection();
  }

  /* 暴露前端读写接口；没有 webServer 或 workspaceRegistry 时插件保持静默 */
  ctx.inject(['webServer', 'workspaceRegistry'], host => {
    const base = '/dsh-prompt-hub';

    /* GET /dsh-prompt-hub/state → 规则列表 + 工作区列表 */
    host.effect(() => host.webServer.register({
      kind: 'exact',
      path: `${base}/state`,
      handler: async (req, res) => {
        if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
        sendJson(res, 200, { rules, workspaces: listWorkspaces(ctx) });
      },
    }), 'dsh-prompt-hub: state');

    /* PUT /dsh-prompt-hub/rules → 整体替换规则列表并落盘 */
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
  });
}

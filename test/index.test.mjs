/*
 * index.js 的隔离测试：验证规则持久化、工作区匹配注入，以及前端读写接口的行为。
 * 所有文件读写都指向临时目录，HTTP 交互通过直接调用注册的 handler 完成，不启动真实服务。
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { apply } from '../index.js';

/* 构造最小宿主上下文：模拟 dsh-system-prompt 的具名 section 注册/释放与路由注册 */
function fakeHost(dataDir, options = {}) {
  const sections = new Map();
  const routes = new Map();
  const disposers = [];
  const workspaces = options.workspaces ?? [{ id: 'w1', path: '/proj/rsi', title: 'RSI' }];
  const sessionCwds = options.sessionCwds ?? { default: '/proj/rsi' };
  const services = {
    sessions: {
      get: id => {
        const cwd = Object.hasOwn(sessionCwds, id) ? sessionCwds[id] : sessionCwds.default;
        return cwd ? { header: { cwd } } : undefined;
      },
    },
    workspaceRegistry: { list: () => workspaces },
    systemPrompt: {
      section: s => {
        if (sections.has(s.name)) throw new Error(`duplicate section: ${s.name}`);
        sections.set(s.name, s);
        return () => { sections.delete(s.name); };
      },
    },
    webServer: { register: route => { routes.set(route.path, route); return () => { routes.delete(route.path); }; } },
  };
  const injectables = { webServer: services.webServer, workspaceRegistry: services.workspaceRegistry };
  const effect = fn => {
    const dispose = fn();
    if (typeof dispose === 'function') disposers.push(dispose);
  };
  const ctx = {
    get: name => services[name],
    effect,
    inject: (names, cb) => { if (names.every(n => injectables[n])) cb({ ...ctx, webServer: injectables.webServer, effect }); },
  };
  const assemble = agentId => {
    const context = agentId ? { agent: { id: agentId }, scope: { id: agentId } } : {};
    return [...sections.values()]
      .map(s => ({
        name: s.name,
        order: s.order,
        interpolate: s.interpolate,
        text: typeof s.text === 'function' ? s.text(context) : s.text,
      }))
      .filter(s => s.text.length > 0);
  };
  const dispose = () => { while (disposers.length) disposers.pop()(); };
  return { ctx, sections, routes, assemble, dispose };
}

/* 造一个够用的 HTTP 请求：方法、可读的请求体 */
function makeReq(method, body) {
  const listeners = {};
  const req = {
    method,
    on: (name, fn) => { (listeners[name] ||= []).push(fn); },
    destroy: () => {},
  };
  setImmediate(() => {
    if (body !== undefined) (listeners.data || []).forEach(fn => fn(Buffer.from(body)));
    (listeners.end || []).forEach(fn => fn());
  });
  return req;
}

/* 造一个收集响应的对象 */
function makeRes() {
  const res = { status: 0, headers: {}, body: '' };
  res.writeHead = (status, headers) => { res.status = status; Object.assign(res.headers, headers); };
  res.end = chunk => { if (chunk) res.body += chunk; };
  return res;
}

/* 每个用例独立的数据目录，测试结束后清理 */
function withTempDir(fn) {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dshsv-'));
    try { await fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
  };
}

test('首次启动时把配置里的种子规则写入本地文件', withTempDir(async dir => {
  const { ctx } = fakeHost(dir);
  apply(ctx, { dataDir: dir, prompts: [{ label: '默认', content: '种子内容', workspaces: ['*'] }] });
  const saved = JSON.parse(readFileSync(join(dir, 'prompts.json'), 'utf8'));
  assert.equal(saved.rules.length, 1, 'GET 之前就应完成首次落盘之外的读取');
}));

test('规则正文含 {{变量}} 时关闭插值，避免装配阶段报未知变量', withTempDir(async dir => {
  const { ctx, sections, assemble } = fakeHost(dir);
  apply(ctx, { dataDir: dir, prompts: [{ label: '模板', content: '输出 {{name}}', workspaces: ['*'] }] });
  assert.equal(sections.size, 1, '只应注册唯一一个具名 section');
  const rendered = assemble('a1');
  assert.equal(rendered.length, 1);
  assert.equal(rendered[0].interpolate, false, '必须显式关闭插值');
  assert.match(rendered[0].text, /\{\{name\}\}/, '正文应原样保留');
}));

test('多会话按各自 cwd 隔离匹配，互不串扰且不累积 section', withTempDir(async dir => {
  const { ctx, sections, assemble } = fakeHost(dir, {
    workspaces: [
      { id: 'w1', path: '/proj/rsi', title: 'RSI' },
      { id: 'w2', path: '/proj/other', title: 'Other' },
    ],
    sessionCwds: { a1: '/proj/rsi', a2: '/proj/other' },
  });
  apply(ctx, {
    dataDir: dir,
    prompts: [
      { label: '通用', content: '所有工作区生效', workspaces: ['*'] },
      { label: 'RSI专属', content: '只对 RSI 生效', workspaces: ['w1'] },
      { label: 'Other专属', content: '只对 Other 生效', workspaces: ['w2'] },
    ],
  });
  const first = assemble('a1');
  const second = assemble('a2');
  assert.equal(sections.size, 1, '无论装配多少个会话都只保留一个 section');
  assert.match(first[0].text, /所有工作区生效/);
  assert.match(first[0].text, /只对 RSI 生效/);
  assert.doesNotMatch(first[0].text, /只对 Other 生效/);
  assert.match(second[0].text, /所有工作区生效/);
  assert.match(second[0].text, /只对 Other 生效/);
  assert.doesNotMatch(second[0].text, /只对 RSI 生效/);
}));

test('没有任何命中规则时返回空串，装配阶段自动跳过', withTempDir(async dir => {
  const { ctx, assemble } = fakeHost(dir, { workspaces: [{ id: 'w1', path: '/proj/rsi', title: 'RSI' }] });
  apply(ctx, { dataDir: dir, prompts: [{ label: '其他', content: '无关内容', workspaces: ['w9'] }] });
  assert.equal(assemble('a3').length, 0, '无命中规则时不应输出空段');
}));

test('宿主服务抛错时不向调用方抛出，避免会话不可用', withTempDir(async dir => {
  const host = fakeHost(dir);
  const origGet = host.ctx.get;
  host.ctx.get = name => (name === 'sessions' ? { get: () => { throw new Error('storage fault'); } } : origGet(name));
  apply(host.ctx, { dataDir: dir, prompts: [{ label: 'x', content: 'y', workspaces: ['*'] }] });
  assert.doesNotThrow(() => {
    assert.deepEqual(host.assemble('a4'), []);
  });
}));

test('插件卸载时通过 effect 释放 systemPrompt section', withTempDir(async dir => {
  const { ctx, sections, dispose } = fakeHost(dir);
  apply(ctx, { dataDir: dir, prompts: [{ label: '默认', content: '内容', workspaces: ['*'] }] });
  assert.equal(sections.size, 1);
  dispose();
  assert.equal(sections.size, 0, '卸载后不应残留 section');
}));

test('GET /state 返回规则与工作区列表', withTempDir(async dir => {
  const { ctx, routes } = fakeHost(dir);
  apply(ctx, { dataDir: dir, prompts: [{ label: '默认', content: '内容', workspaces: ['*'] }] });
  const res = makeRes();
  await routes.get('/dsh-prompt-hub/state').handler(makeReq('GET'), res);
  const data = JSON.parse(res.body);
  assert.equal(res.status, 200);
  assert.equal(data.rules.length, 1);
  assert.deepEqual(data.workspaces, [{ id: 'w1', path: '/proj/rsi', title: 'RSI' }]);
}));

test('PUT /rules 接收的规则会落盘，并对已有会话立即生效', withTempDir(async dir => {
  const { ctx, routes, assemble } = fakeHost(dir);
  apply(ctx, { dataDir: dir, prompts: [{ label: '旧', content: '旧内容', workspaces: ['*'] }] });
  assert.match(assemble('a5')[0].text, /旧内容/);
  const res = makeRes();
  await routes.get('/dsh-prompt-hub/rules').handler(makeReq('PUT', JSON.stringify({ rules: [{ label: '新', content: '新内容', workspaces: ['*'] }] })), res);
  assert.equal(res.status, 200);
  const saved = JSON.parse(readFileSync(join(dir, 'prompts.json'), 'utf8'));
  assert.equal(saved.rules[0].label, '新', '写入应立即持久化');
  assert.match(assemble('a5')[0].text, /新内容/, '已有会话下一次装配应立即使用新规则');
  assert.doesNotMatch(assemble('a5')[0].text, /旧内容/);
}));

test('PUT /rules 收到非法 JSON 时返回 400 且不改动已有规则', withTempDir(async dir => {
  const { ctx, routes } = fakeHost(dir);
  apply(ctx, { dataDir: dir, prompts: [{ label: '默认', content: '内容', workspaces: ['*'] }] });
  const res = makeRes();
  await routes.get('/dsh-prompt-hub/rules').handler(makeReq('PUT', '{ 非法'), res);
  assert.equal(res.status, 400);
  const saved = JSON.parse(readFileSync(join(dir, 'prompts.json'), 'utf8'));
  assert.equal(saved.rules.length, 1, '解析失败不应破坏已保存的数据');
}));

/* 模拟清空规则后重启，确认读取的是已保存的空列表而非默认规则。 */
test('清空规则后重启不会恢复种子规则', withTempDir(async dir => {
  const config = { dataDir: dir, prompts: [{ label: '默认', content: '种子内容' }] };
  const first = fakeHost(dir);
  apply(first.ctx, config);
  const put = makeRes();
  await first.routes.get('/dsh-prompt-hub/rules').handler(makeReq('PUT', '{"rules":[]}'), put);
  assert.equal(put.status, 200);
  const restarted = fakeHost(dir);
  apply(restarted.ctx, config);
  const get = makeRes();
  await restarted.routes.get('/dsh-prompt-hub/state').handler(makeReq('GET'), get);
  assert.deepEqual(JSON.parse(get.body).rules, []);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'prompts.json'), 'utf8')).rules, []);
}));

test('停用的规则不参与注入，重新启用后立即生效', withTempDir(async dir => {
  const { ctx, routes, assemble } = fakeHost(dir);
  apply(ctx, {
    dataDir: dir,
    prompts: [
      { id: 'r1', label: '启用项', content: '生效内容', workspaces: ['*'], enabled: true },
      { id: 'r2', label: '停用项', content: '隐藏内容', workspaces: ['*'], enabled: false },
    ],
  });
  const before = assemble('a6');
  assert.equal(before.length, 1);
  assert.match(before[0].text, /生效内容/);
  assert.doesNotMatch(before[0].text, /隐藏内容/);

  const res = makeRes();
  await routes.get('/dsh-prompt-hub/rules').handler(makeReq('PUT', JSON.stringify({
    rules: [
      { id: 'r1', label: '启用项', content: '生效内容', workspaces: ['*'], enabled: false },
      { id: 'r2', label: '停用项', content: '隐藏内容', workspaces: ['*'], enabled: true },
    ],
  })), res);
  assert.equal(res.status, 200);
  const after = assemble('a6');
  assert.doesNotMatch(after[0].text, /生效内容/);
  assert.match(after[0].text, /隐藏内容/);
}));

test('非预期方法返回 405', withTempDir(async dir => {
  const { ctx, routes } = fakeHost(dir);
  apply(ctx, { dataDir: dir, prompts: [] });
  const res = makeRes();
  await routes.get('/dsh-prompt-hub/state').handler(makeReq('POST'), res);
  assert.equal(res.status, 405);
}));

/*
 * index.js 与 scripts/build-hub.mjs 的隔离单元与集成测试：
 * 验证本地规则持久化、按工作区动态注入、Hub 规则编译校验，以及 Hub 摘要/详情代理缓存与离线回退。
 *
 * 关联文件：
 * dsh-prompt-hub
 * ├─ test/index.test.mjs     ← 当前：服务端与构建脚本测试套件
 * ├─ index.js                  服务端实现
 * └─ scripts/build-hub.mjs     Hub 静态站点与两级索引构建脚本
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { apply } from '../index.js';
import { loadAndValidateRules, parseRuleMarkdown } from '../scripts/build-hub.mjs';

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

/* 造一个够用的 HTTP 请求：支持方法、URL 与可读请求体 */
function makeReq(method, body, url = '') {
  const listeners = {};
  const req = {
    method,
    url,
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

/* 为单个测试用例创建并自动清理独立临时目录 */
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
  assert.equal(saved.rules.length, 1, 'GET 之前就应完成首次落盘');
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

test('未分组（__ungrouped__）规则仅对未绑定已注册工作区的会话生效，不泄漏到项目工作区', withTempDir(async dir => {
  const { ctx, assemble } = fakeHost(dir, {
    workspaces: [{ id: 'w1', path: '/proj/rsi', title: 'RSI' }],
    sessionCwds: { a_proj: '/proj/rsi', a_temp: '/Users/guan/Downloads', a_none: undefined },
  });
  apply(ctx, {
    dataDir: dir,
    prompts: [
      { label: '通用', content: '全局内容', workspaces: ['*'] },
      { label: '未分组专属', content: '仅日常临时对话生效', workspaces: ['__ungrouped__'] },
      { label: 'RSI专属', content: '仅RSI项目生效', workspaces: ['w1'] },
    ],
  });
  const projOut = assemble('a_proj')[0].text;
  const tempOut = assemble('a_temp')[0].text;
  const noneOut = assemble('a_none')[0].text;

  assert.match(projOut, /全局内容/);
  assert.match(projOut, /仅RSI项目生效/);
  assert.doesNotMatch(projOut, /仅日常临时对话生效/, '未分组专属规则不得混入已注册的项目工作区');

  assert.match(tempOut, /全局内容/);
  assert.match(tempOut, /仅日常临时对话生效/, '未注册目录的临时会话应命中未分组规则');
  assert.doesNotMatch(tempOut, /仅RSI项目生效/);

  assert.match(noneOut, /仅日常临时对话生效/, '无 cwd 的纯对话会话也应命中未分组规则');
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

test('停用的规则不参与注入，且保留 Hub 订阅 source 元数据', withTempDir(async dir => {
  const { ctx, routes, assemble } = fakeHost(dir);
  apply(ctx, { dataDir: dir, prompts: [] });
  const put = makeRes();
  await routes.get('/dsh-prompt-hub/rules').handler(makeReq('PUT', JSON.stringify({
    rules: [
      {
        id: 'hub_occams-razor',
        label: '奥卡姆剃刀',
        content: '如无必要勿增实体',
        workspaces: ['*'],
        enabled: false,
        source: { type: 'hub', hubId: 'occams-razor', hash: 'a1b2c3d4', author: 'official' },
      },
    ],
  })), put);
  assert.equal(put.status, 200);
  const saved = JSON.parse(readFileSync(join(dir, 'prompts.json'), 'utf8'));
  assert.equal(saved.rules[0].enabled, false);
  assert.deepEqual(saved.rules[0].source, { type: 'hub', hubId: 'occams-razor', hash: 'a1b2c3d4', author: 'official' });
  assert.equal(assemble('a6').length, 0, '默认关闭的收藏规则不应注入系统提示词');

  const enableRes = makeRes();
  await routes.get('/dsh-prompt-hub/rules').handler(makeReq('PUT', JSON.stringify({
    rules: [{ ...saved.rules[0], enabled: true }],
  })), enableRes);
  assert.equal(enableRes.status, 200);
  assert.match(assemble('a6')[0].text, /如无必要勿增实体/);
}));

test('非预期方法返回 405，且 POST /state 支持解析会话所属工作区', withTempDir(async dir => {
  const { ctx, routes } = fakeHost(dir, {
    workspaces: [{ id: 'w1', path: '/proj/rsi', title: 'RSI' }],
    sessionCwds: { s_rsi: '/proj/rsi', s_free: '/tmp/scratch' },
  });
  apply(ctx, { dataDir: dir, prompts: [] });

  const bad = makeRes();
  await routes.get('/dsh-prompt-hub/state').handler(makeReq('DELETE'), bad);
  assert.equal(bad.status, 405);

  const projRes = makeRes();
  await routes.get('/dsh-prompt-hub/state').handler(makeReq('POST', JSON.stringify({ sessionId: 's_rsi' })), projRes);
  assert.equal(JSON.parse(projRes.body).sessionWorkspaceId, 'w1');

  const freeRes = makeRes();
  await routes.get('/dsh-prompt-hub/state').handler(makeReq('POST', JSON.stringify({ sessionId: 's_free' })), freeRes);
  assert.equal(JSON.parse(freeRes.body).sessionWorkspaceId, '__ungrouped__');
}));

test('disabledWorkspaces 支持在特定工作区或未分组局部取消启用全局规则而不影响其它工作区', withTempDir(async dir => {
  const { ctx, routes, assemble } = fakeHost(dir, {
    workspaces: [
      { id: 'w1', path: '/proj/rsi', title: 'RSI' },
      { id: 'w2', path: '/proj/web', title: 'Web' },
    ],
    sessionCwds: { s_w1: '/proj/rsi', s_w2: '/proj/web', s_ug: undefined },
  });
  apply(ctx, { dataDir: dir, prompts: [] });

  const put = makeRes();
  await routes.get('/dsh-prompt-hub/rules').handler(makeReq('PUT', JSON.stringify({
    rules: [
      { id: 'g1', label: '写作规范', content: '写作正文', workspaces: ['*'], enabled: true, disabledWorkspaces: ['w1'] },
      { id: 'g2', label: '代码规范', content: '代码正文', workspaces: ['*'], enabled: true, disabledWorkspaces: ['__ungrouped__'] },
    ],
  })), put);
  assert.equal(put.status, 200);

  const w1Text = assemble('s_w1')[0].text;
  const w2Text = assemble('s_w2')[0].text;
  const ugText = assemble('s_ug')[0].text;

  assert.doesNotMatch(w1Text, /写作正文/, '在 w1 被局部取消的全局规则不应注入 w1');
  assert.match(w1Text, /代码正文/);

  assert.match(w2Text, /写作正文/, '未被取消的其它项目工作区仍正常注入');
  assert.match(w2Text, /代码正文/);

  assert.match(ugText, /写作正文/);
  assert.doesNotMatch(ugText, /代码正文/, '在未分组局部取消的全局规则不应注入未分组会话');
}));

test('Hub 构建产物与 PR 校验：索引不含正文，单条文件包含完整内容', () => {
  const rules = loadAndValidateRules();
  assert.ok(rules.length >= 7, '初始 Hub 规则集应包含全部种子规则');
  const distIndex = JSON.parse(readFileSync(new URL('../hub/dist/index.json', import.meta.url), 'utf8'));
  assert.equal(distIndex.items.length, rules.length);
  for (const item of distIndex.items) {
    assert.equal(Object.hasOwn(item, 'content'), false, 'index.json 必须剥离 content 正文以避免列表体积膨胀');
    assert.ok(item.summary.length > 0, '每条索引必须具备摘要');
    const detail = JSON.parse(readFileSync(new URL(`../hub/dist/items/${item.id}.json`, import.meta.url), 'utf8'));
    assert.equal(detail.hash, item.hash);
    assert.ok(detail.content.length > 0, '按需单条文件必须包含完整正文');
  }

  assert.throws(() => parseRuleMarkdown('无头部正文', 'bad.md'), /Frontmatter/, '缺失头部的 PR 规则应被拦截');
  assert.throws(
    () => parseRuleMarkdown('---\nid: other-id\nlabel: 标题\nsummary: 摘要\n---\n正文', 'mismatch.md'),
    /一致/,
    'ID 与文件名不一致的 PR 规则应被拦截',
  );
});

test('Hub 索引接口支持远端拉取、正文剥离、本地缓存命中与强制刷新', withTempDir(async dir => {
  let remoteCalls = 0;
  let versionTag = 'v1';
  const fetchImpl = async url => {
    remoteCalls += 1;
    assert.match(String(url), /\/index\.json$/);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        repoUrl: 'https://github.com/Nick-Hogo/dsh-prompt-hub',
        items: [{
          id: 'demo-rule',
          label: '示例规则',
          summary: `摘要-${versionTag}`,
          author: 'alice',
          tags: ['测试'],
          tokens: 42,
          hash: versionTag === 'v1' ? '11111111' : '22222222',
          content: '即使远端误带了正文也应被服务端剔除',
        }],
      }),
    };
  };

  const { ctx, routes } = fakeHost(dir);
  apply(ctx, { dataDir: dir, hubUrl: 'https://example.github.io/hub', fetchImpl, prompts: [] });

  const first = makeRes();
  await routes.get('/dsh-prompt-hub/hub/index').handler(makeReq('POST', '{"refresh":false}'), first);
  const firstData = JSON.parse(first.body);
  assert.equal(first.status, 200);
  assert.equal(firstData.source, 'remote');
  assert.equal(firstData.items[0].summary, '摘要-v1');
  assert.equal(Object.hasOwn(firstData.items[0], 'content'), false, '服务端必须保证列表响应不带 content');
  assert.equal(remoteCalls, 1);

  versionTag = 'v2';
  const second = makeRes();
  await routes.get('/dsh-prompt-hub/hub/index').handler(makeReq('POST', '{"refresh":false}'), second);
  const secondData = JSON.parse(second.body);
  assert.equal(secondData.source, 'cache', '未过期前默认命中缓存');
  assert.equal(secondData.items[0].hash, '11111111');
  assert.equal(remoteCalls, 1);

  const refreshed = makeRes();
  await routes.get('/dsh-prompt-hub/hub/index').handler(makeReq('POST', '{"refresh":true}'), refreshed);
  const refreshedData = JSON.parse(refreshed.body);
  assert.equal(refreshedData.source, 'remote', '强制刷新应重新请求远端');
  assert.equal(refreshedData.items[0].hash, '22222222');
  assert.equal(remoteCalls, 2);
}));

test('远端不可用时 Hub 索引与单条详情均无缝回退至内置离线源，且拦截非法 ID', withTempDir(async dir => {
  const fetchImpl = async () => { throw new Error('network offline'); };
  const { ctx, routes } = fakeHost(dir);
  apply(ctx, { dataDir: dir, fetchImpl, prompts: [] });

  const idxRes = makeRes();
  await routes.get('/dsh-prompt-hub/hub/index').handler(makeReq('POST', '{}'), idxRes);
  const idxData = JSON.parse(idxRes.body);
  assert.equal(idxRes.status, 200);
  assert.equal(idxData.source, 'bundled');
  assert.ok(idxData.items.some(it => it.id === 'occams-razor'));

  const itemRes = makeRes();
  await routes.get('/dsh-prompt-hub/hub/item').handler(makeReq('POST', JSON.stringify({ id: 'occams-razor' })), itemRes);
  const itemData = JSON.parse(itemRes.body);
  assert.equal(itemRes.status, 200);
  assert.equal(itemData.source, 'bundled');
  assert.match(itemData.item.content, /如无必要，勿增实体/);

  const badIdRes = makeRes();
  await routes.get('/dsh-prompt-hub/hub/item').handler(makeReq('POST', JSON.stringify({ id: '../package' })), badIdRes);
  assert.equal(badIdRes.status, 400, '路径穿越或非法 ID 必须返回 400');

  const notFoundRes = makeRes();
  await routes.get('/dsh-prompt-hub/hub/item').handler(makeReq('POST', JSON.stringify({ id: 'non-existent-rule' })), notFoundRes);
  assert.equal(notFoundRes.status, 404, '不存在的规则应返回 404');
}));

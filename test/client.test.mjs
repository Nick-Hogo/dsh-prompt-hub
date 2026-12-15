/*
 * client.js 的零外部依赖回归测试：
 * 覆盖顶部「工作区 / 规则库 / 发现」三标签正交架构、纯工作区导航（含未分组）、
 * 工作区「从规则库选用」一键挂载、发现页双列卡片收藏与弹窗详情，以及对话输入框下方快捷选择器联动。
 *
 * 关联文件：
 * dsh-prompt-hub
 * ├─ test/client.test.mjs  ← 当前：前端组件与交互流回归测试
 * └─ client.js               前端提示词工坊与输入栏快捷选择器界面
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/* 创建零外部依赖的最小 React 运行时与可查询虚拟 DOM 树，支撑函数组件、类组件与全部 Hooks */
function createMiniReact() {
  class Component {
    constructor(props) { this.props = props; this.state = {}; }
    setState(patch) { Object.assign(this.state, typeof patch === 'function' ? patch(this.state) : patch); }
  }

  function createElement(type, props, ...rawChildren) {
    const children = [];
    const push = item => {
      if (Array.isArray(item)) item.forEach(push);
      else if (item !== null && item !== undefined && item !== false && item !== true) children.push(item);
    };
    rawChildren.forEach(push);
    return {
      $$vnode: true,
      type,
      props: { ...(props || {}), children: children.length === 0 ? undefined : (children.length === 1 ? children[0] : children) },
      children,
    };
  }

  let currentInstance = null;
  let hookCursor = 0;
  const Fragment = Symbol.for('react.fragment');

  const React = {
    Component,
    Fragment,
    createElement,
    useState(initial) {
      const inst = currentInstance;
      const idx = hookCursor++;
      if (idx >= inst.hooks.length) {
        inst.hooks.push({ value: typeof initial === 'function' ? initial() : initial });
      }
      const slot = inst.hooks[idx];
      const setter = next => {
        const val = typeof next === 'function' ? next(slot.value) : next;
        if (!Object.is(val, slot.value)) {
          slot.value = val;
          inst.root.scheduleRender();
        }
      };
      return [slot.value, setter];
    },
    useRef(initial) {
      const inst = currentInstance;
      const idx = hookCursor++;
      if (idx >= inst.hooks.length) inst.hooks.push({ current: initial });
      return inst.hooks[idx];
    },
    useCallback(fn, deps) {
      const inst = currentInstance;
      const idx = hookCursor++;
      const prev = inst.hooks[idx];
      if (!prev || !deps || !prev.deps || deps.some((d, i) => !Object.is(d, prev.deps[i]))) {
        inst.hooks[idx] = { fn, deps };
      }
      return inst.hooks[idx].fn;
    },
    useEffect(fn, deps) {
      const inst = currentInstance;
      const idx = hookCursor++;
      const prev = inst.hooks[idx];
      const changed = !prev || !deps || !prev.deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
      if (changed) {
        const record = { fn, deps, cleanup: prev?.cleanup };
        inst.hooks[idx] = record;
        inst.root.pendingEffects.push(() => {
          if (typeof record.cleanup === 'function') record.cleanup();
          record.cleanup = fn();
        });
      }
    },
  };

  /* 构造带文本提取、选择器查询与交互触发辅助方法的虚拟宿主节点 */
  function createHostNode(tag, props, childNodes) {
    return {
      tag,
      props: props || {},
      children: childNodes,
      get className() { return String(this.props.className || ''); },
      get disabled() { return Boolean(this.props.disabled); },
      get textContent() {
        if (this.tag === 'style') return '';
        return this.children.map(c => (typeof c === 'string' ? c : c.textContent)).join('');
      },
      findAll(pred, acc = []) {
        if (pred(this)) acc.push(this);
        for (const c of this.children) {
          if (typeof c !== 'string') c.findAll(pred, acc);
        }
        return acc;
      },
      click() {
        if (this.disabled || typeof this.props.onClick !== 'function') return;
        this.props.onClick({ preventDefault() {}, stopPropagation() {} });
      },
      input(value) {
        if (this.disabled || typeof this.props.onChange !== 'function') return;
        this.props.onChange({ target: { value }, preventDefault() {}, stopPropagation() {} });
      },
    };
  }

  /* 创建可持续重渲染并管理组件实例生命周期的测试根节点 */
  function mountRoot(rootVNode) {
    const instances = new Map();
    const root = {
      tree: null,
      dirty: false,
      pendingEffects: [],
      scheduleRender() { this.dirty = true; },
      renderPass() {
        this.dirty = false;
        const seenPaths = new Set();
        const renderNode = (vnode, path) => {
          if (vnode === null || vnode === undefined || typeof vnode === 'boolean') return null;
          if (typeof vnode === 'string' || typeof vnode === 'number') return String(vnode);
          if (!vnode.$$vnode) return String(vnode);

          if (typeof vnode.type === 'string' || vnode.type === Fragment) {
            const tag = vnode.type === Fragment ? 'fragment' : vnode.type;
            const kids = [];
            vnode.children.forEach((child, i) => {
              const keyPart = child && child.$$vnode && child.props?.key !== undefined ? `k:${child.props.key}` : String(i);
              const rendered = renderNode(child, `${path}/${tag}[${keyPart}]`);
              if (rendered !== null) kids.push(rendered);
            });
            return createHostNode(tag, vnode.props, kids);
          }

          if (typeof vnode.type === 'function') {
            seenPaths.add(path);
            let inst = instances.get(path);
            if (!inst || inst.type !== vnode.type) {
              inst = { type: vnode.type, hooks: [], root, cls: null };
              instances.set(path, inst);
            }
            if (vnode.type.prototype && typeof vnode.type.prototype.render === 'function') {
              if (!inst.cls) inst.cls = new vnode.type(vnode.props);
              else inst.cls.props = vnode.props;
              try {
                const sub = inst.cls.render();
                return renderNode(sub, `${path}/c`);
              } catch (err) {
                if (typeof vnode.type.getDerivedStateFromError === 'function') {
                  Object.assign(inst.cls.state, vnode.type.getDerivedStateFromError(err));
                  return renderNode(inst.cls.render(), `${path}/e`);
                }
                throw err;
              }
            }
            const prevInst = currentInstance;
            const prevCursor = hookCursor;
            currentInstance = inst;
            hookCursor = 0;
            let sub;
            try {
              sub = vnode.type(vnode.props);
            } finally {
              currentInstance = prevInst;
              hookCursor = prevCursor;
            }
            return renderNode(sub, `${path}/f`);
          }

          return null;
        };

        this.tree = renderNode(rootVNode, 'root');
        for (const [k, inst] of instances.entries()) {
          if (!seenPaths.has(k)) {
            for (const h of inst.hooks) { if (typeof h?.cleanup === 'function') h.cleanup(); }
            instances.delete(k);
          }
        }
      },
      async flush() {
        for (let guard = 0; guard < 20; guard += 1) {
          while (this.pendingEffects.length) {
            const effects = this.pendingEffects.splice(0);
            effects.forEach(fn => fn());
          }
          await new Promise(r => setTimeout(r, 0));
          if (this.dirty) {
            this.renderPass();
            continue;
          }
          if (!this.pendingEffects.length) break;
        }
      },
    };
    root.renderPass();
    return root;
  }

  return { React, mountRoot };
}

/* 创建基于内存的 localStorage 模拟对象 */
function createStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: k => { map.delete(k); },
  };
}

/* 加载 client.js 并挂载主面板与输入栏插槽组件，返回查询辅助方法与网络模拟状态 */
function setupClient(mockOptions = {}) {
  const { React, mountRoot } = createMiniReact();
  const localStorage = createStorage();
  const win = {
    localStorage,
    confirm: () => true,
    requestAnimationFrame: fn => { fn(); return 1; },
  };
  globalThis.localStorage = localStorage;
  globalThis.requestAnimationFrame = win.requestAnimationFrame;

  const state = {
    rules: mockOptions.rules ? structuredClone(mockOptions.rules) : [],
    workspaces: mockOptions.workspaces ?? [
      { id: 'w1', path: '/proj/rsi', title: 'RSI' },
      { id: 'w2', path: '/proj/web', title: 'WebApp' },
    ],
    hubItems: mockOptions.hubItems ?? [
      { id: 'occams-razor', label: '奥卡姆剃刀原则', summary: '如无必要勿增实体摘要', author: 'official', tags: ['工程原则'], tokens: 95, hash: 'hash_v1' },
      { id: 'frontend-ux', label: '前端交互规范', summary: '降低认知负担与渐进披露', author: 'official', tags: ['前端'], tokens: 120, hash: 'hash_ux1' },
    ],
    hubDetails: mockOptions.hubDetails ?? {
      'occams-razor': { id: 'occams-razor', label: '奥卡姆剃刀原则', summary: '如无必要勿增实体摘要', author: 'official', tags: ['工程原则'], tokens: 95, hash: 'hash_v1', content: '核心原则：如无必要，勿增实体。完整正文 V1。' },
      'frontend-ux': { id: 'frontend-ux', label: '前端交互规范', summary: '降低认知负担与渐进披露', author: 'official', tags: ['前端'], tokens: 120, hash: 'hash_ux1', content: '前端完整正文内容。' },
    },
    calls: [],
  };

  const defaultFetch = async (url, options = {}) => {
    const u = String(url);
    const body = options.body ? JSON.parse(options.body) : {};
    state.calls.push({ url: u, method: options.method || 'GET', body });
    if (u.endsWith('/state')) {
      return { ok: true, status: 200, json: async () => ({ rules: state.rules, workspaces: state.workspaces }) };
    }
    if (u.endsWith('/rules') && options.method === 'PUT') {
      state.rules = body.rules;
      return { ok: true, status: 200, json: async () => ({ rules: state.rules }) };
    }
    if (u.endsWith('/hub/index')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          source: 'remote',
          repoUrl: 'https://github.com/Nick-Hogo/dsh-prompt-hub',
          contributeUrl: 'https://github.com/Nick-Hogo/dsh-prompt-hub/blob/main/hub/CONTRIBUTING.md',
          items: state.hubItems,
        }),
      };
    }
    if (u.endsWith('/hub/item')) {
      const detail = state.hubDetails[body.id];
      if (!detail) return { ok: false, status: 404, json: async () => ({ error: 'not found' }) };
      return { ok: true, status: 200, json: async () => ({ item: detail, source: 'remote' }) };
    }
    return { ok: false, status: 404, json: async () => ({ error: 'not found' }) };
  };

  win.fetch = mockOptions.fetch || defaultFetch;

  const slots = [];
  let selectedPanel = null;
  const wsMembership = mockOptions.wsMembership ?? [{ workspaceId: 'w1', sessionIds: ['sess_rsi'] }];
  let plugin = null;
  let registeredId = null;
  win.__ModuleLoader__ = { load: ({ id, factory }) => { registeredId = id; plugin = factory(n => { if (n === 'react') return React; throw new Error(`unexpected module: ${n}`); }); } };
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  new Function('window', 'fetch', source)(win, (...args) => win.fetch(...args));

  const services = {
    layout: { selectPanel: id => { selectedPanel = id; } },
    workspaces: { list: { getSnapshot: () => ({ items: wsMembership, archivedSessionIds: [] }), subscribe: () => () => {} } },
  };
  plugin.apply({
    get: name => services[name],
    slots: { inject: (_key, fn) => fn(), register: (slot, comp) => slots.push({ slot, comp }) },
  });
  const View = slots.find(s => s.slot.name === 'main').comp;
  const inputSlot = slots.find(s => s.slot.name === 'conversation.input.left');
  const wrapHelper = root => ({
    root,
    get text() { return root.tree.textContent; },
    tab: label => root.tree.findAll(n => n.tag === 'button' && n.props.role === 'tab' && n.textContent.includes(label))[0],
    navItem: label => root.tree.findAll(n => n.tag === 'button' && n.className.includes('dshsv__nav-item') && n.textContent.includes(label))[0],
    menuItem: label => root.tree.findAll(n => n.tag === 'button' && n.props.role === 'menuitemcheckbox' && n.textContent.includes(label))[0],
    button: label => root.tree.findAll(n => n.tag === 'button' && n.textContent.trim() === label)[0],
    buttonMatch: re => root.tree.findAll(n => n.tag === 'button' && re.test(n.textContent.trim()))[0],
    byClass: cls => root.tree.findAll(n => n.className.split(/\s+/).includes(cls)),
    inputs: type => root.tree.findAll(n => n.tag === 'input' && (!type || n.props.type === type)),
    async act(fn) { fn(); await root.flush(); },
  });
  return {
    state,
    localStorage,
    get selectedPanel() { return selectedPanel; },
    get registeredId() { return registeredId; },
    inputSlot,
    async mount() {
      const root = mountRoot(React.createElement(View));
      await root.flush();
      return wrapHelper(root);
    },
    async mountInputPicker(sessionId) {
      const injected = inputSlot.slot.inject ? inputSlot.slot.inject(sessionId) : {};
      const root = mountRoot(React.createElement(inputSlot.comp, injected));
      await root.flush();
      return wrapHelper(root);
    },
  };
}

test('客户端模块按完整包名注册，供 DSH 模块加载器按包名检索', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const { registeredId } = setupClient({ rules: [] });
  assert.equal(registeredId, pkg.name);
});

test('顶部展示「工作区 / 规则库 / 发现」三个正交标签页，工作区侧栏仅展示纯粹的工作区列表', async () => {
  const { mount } = setupClient({ rules: [{ id: 'r1', label: '服务端规则', content: '来自文件的内容', workspaces: ['*'] }] });
  const ui = await mount();
  assert.match(ui.text, /提示词工坊/);
  assert.ok(ui.tab('工作区'), '应渲染工作区标签页');
  assert.ok(ui.tab('规则库'), '应渲染规则库标签页');
  assert.ok(ui.tab('发现'), '应渲染发现标签页');
  assert.ok(ui.navItem('所有工作区'));
  assert.ok(ui.navItem('未分组'));
  assert.ok(ui.navItem('RSI'));
  assert.equal(ui.navItem('我的预设'), undefined, '侧边栏不再冗余展示我的预设');
  assert.equal(ui.navItem('我的收藏'), undefined, '侧边栏不再冗余展示我的收藏');
});

test('在「未分组」与项目工作区添加规则免选适用范围，并统一沉淀进「规则库」', async () => {
  const { state, mount } = setupClient({ rules: [] });
  const ui = await mount();

  // 在未分组新建规则
  await ui.act(() => ui.navItem('未分组').click());
  await ui.act(() => ui.button('+ 添加规则').click());
  assert.equal(ui.inputs('radio').length, 0, '工作区内新建规则不应显示适用范围单选框');
  await ui.act(() => {
    ui.byClass('dshsv__title-in')[0].input('日常问答助手风格');
    ui.byClass('dshsv__text-in')[0].input('简洁自然对话');
  });
  await ui.act(() => ui.button('保存').click());
  assert.deepEqual(state.rules[0].workspaces, ['__ungrouped__']);

  // 在 RSI 工作区新建规则
  await ui.act(() => ui.navItem('RSI').click());
  await ui.act(() => ui.button('+ 添加规则').click());
  await ui.act(() => {
    ui.byClass('dshsv__title-in')[0].input('RSI 专属架构约定');
    ui.byClass('dshsv__text-in')[0].input('严禁引入未声明依赖');
  });
  await ui.act(() => ui.button('保存').click());
  assert.deepEqual(state.rules[1].workspaces, ['w1']);

  // 切到全宽「规则库」统一查看全部资产与归属标记
  await ui.act(() => ui.tab('规则库').click());
  assert.equal(ui.byClass('dshsv__nav').length, 0, '规则库应采用全宽单栏布局');
  assert.match(ui.text, /日常问答助手风格/);
  assert.match(ui.text, /未分组/);
  assert.match(ui.text, /RSI 专属架构约定/);
  assert.match(ui.text, /RSI/);
});

test('在「规则库」中新建规则支持配置适用范围，未勾选指定工作区时禁止保存', async () => {
  const { mount } = setupClient({ rules: [] });
  const ui = await mount();

  await ui.act(() => ui.tab('规则库').click());
  await ui.act(() => ui.button('+ 新建规则').click());
  assert.equal(ui.inputs('radio').length, 2, '规则库中应支持选择所有工作区或指定工作区');

  await ui.act(() => {
    ui.byClass('dshsv__title-in')[0].input('跨项目规则');
    ui.byClass('dshsv__text-in')[0].input('规则内容');
    ui.inputs('radio')[1].input(true);
  });
  assert.equal(ui.button('保存').disabled, true, '选择指定工作区但未勾选时应禁用保存');
  assert.match(ui.text, /请至少勾选一个工作区/);
});

test('服务端不可用时显示错误提示且导航仍可渲染，旧版 localStorage 自动迁移至规则库', async () => {
  const broken = setupClient({ fetch: async () => { throw new Error('连接被拒绝'); } });
  const brokenUi = await broken.mount();
  assert.match(brokenUi.text, /连接被拒绝/);
  assert.ok(brokenUi.navItem('所有工作区'));

  const mig = setupClient({ rules: [{ id: 'r1', label: '已有', content: '服务端内容', workspaces: ['*'] }] });
  mig.localStorage.setItem('dsh-session-view.prompts.v2', JSON.stringify([
    { label: '迁移规则', content: '旧内容', workspaces: ['*'] },
    { label: '已有', content: '服务端内容', workspaces: ['*'] },
  ]));
  await mig.mount();
  assert.deepEqual(mig.state.rules.map(r => r.label), ['已有', '迁移规则']);
  assert.equal(mig.localStorage.getItem('dsh-session-view.prompts.v2'), null);
});

test('顶部切换至「发现」标签页后以双列卡片网格展示摘要，支持单行标签折叠展开与点击卡片弹窗按需加载全文', async () => {
  const { state, mount } = setupClient({
    rules: [],
    hubItems: [
      { id: 'occams-razor', label: '奥卡姆剃刀原则', summary: '如无必要勿增实体摘要', author: 'official', tags: ['工程原则', '架构', '通用', '极简'], tokens: 95, hash: 'hash_v1' },
      { id: 'frontend-ux', label: '前端交互规范', summary: '降低认知负担与渐进披露', author: 'official', tags: ['前端', '交互', 'UI'], tokens: 120, hash: 'hash_ux1' },
    ],
  });
  const ui = await mount();

  await ui.act(() => ui.tab('发现').click());
  assert.equal(ui.byClass('dshsv__nav').length, 0, '发现标签页应采用全宽布局');
  assert.equal(ui.byClass('dshsv-card').length, 2, '应以独立卡片渲染每条发现规则');
  assert.equal(ui.byClass('dshsv__tags')[0].className.includes('is-open'), false, '标签栏默认应折叠为单行');
  assert.ok(ui.button('更多 ▾'), '标签较多时右侧应提供更多展开按钮');
  await ui.act(() => ui.button('更多 ▾').click());
  assert.equal(ui.byClass('dshsv__tags')[0].className.includes('is-open'), true, '点击更多后应展开全部标签');
  assert.ok(ui.button('收起 ▴'), '展开后按钮应切换为收起');

  assert.doesNotMatch(ui.text, /完整正文 V1/, '卡片列表态只展示摘要，不展示完整正文');
  assert.equal(state.calls.filter(c => c.url.endsWith('/hub/item')).length, 0, '仅浏览卡片不应请求单条详情');

  await ui.act(() => ui.buttonMatch(/奥卡姆剃刀原则/).click());
  assert.equal(ui.byClass('dshsv-modal').length, 1, '点击卡片应打开详情预览弹窗');
  assert.equal(state.calls.filter(c => c.url.endsWith('/hub/item')).length, 1);
  assert.match(ui.text, /完整正文 V1/);
  await ui.act(() => ui.button('关闭').click());
  assert.equal(ui.byClass('dshsv-modal').length, 0, '点击关闭后应销毁详情弹窗');
});

test('发现页卡片收藏后收入规则库（默认关闭），并可在具体工作区通过「从规则库选用」一键挂载启用', async () => {
  const { state, mount } = setupClient({ rules: [] });
  const ui = await mount();

  await ui.act(() => ui.tab('发现').click());
  await ui.act(() => ui.byClass('dshsv-card__fav')[0].click());

  assert.equal(state.rules.length, 1);
  assert.equal(state.rules[0].enabled, false, '收藏后默认必须处于关闭状态');
  assert.equal(ui.byClass('dshsv-card__fav')[0].textContent.trim(), '已收藏');

  // 再次点击取消收藏并测试撤销恢复
  await ui.act(() => ui.byClass('dshsv-card__fav')[0].click());
  assert.equal(state.rules.length, 0);
  await ui.act(() => ui.button('撤销').click());
  assert.equal(state.rules.length, 1);

  // 切到具体工作区 RSI：未启用前不污染列表，但可通过右上角「从规则库选用」一键启用到 RSI
  await ui.act(() => ui.tab('工作区').click());
  await ui.act(() => ui.navItem('RSI').click());
  assert.match(ui.text, /0\/0 生效/);
  await ui.act(() => ui.buttonMatch(/^从规则库选用/).click());
  await ui.act(() => ui.button('+ 启用').click());

  assert.equal(state.rules[0].enabled, true);
  assert.deepEqual(state.rules[0].workspaces, ['w1'], '从 RSI 选用规则库条目时应精准挂载至 RSI');
  assert.match(ui.text, /1\/1 生效/);
  assert.match(ui.text, /奥卡姆剃刀原则/);
});

test('远端规则更新时在「规则库」与「发现」标签页同步提示，更新保留本地配置且支持撤销', async () => {
  const { state, mount } = setupClient({
    rules: [{
      id: 'hub_occams-razor',
      label: '奥卡姆剃刀原则',
      content: '旧版正文 V0',
      workspaces: ['w1'],
      enabled: true,
      source: { type: 'hub', hubId: 'occams-razor', hash: 'old_hash', author: 'official' },
    }],
  });
  state.hubItems[0].hash = 'new_hash_v2';
  state.hubDetails['occams-razor'] = {
    id: 'occams-razor',
    label: '奥卡姆剃刀原则（修订版）',
    summary: '如无必要勿增实体摘要',
    author: 'official',
    tags: ['工程原则'],
    tokens: 98,
    hash: 'new_hash_v2',
    content: '更新后的完整正文 V2',
  };

  const ui = await mount();
  assert.match(ui.tab('规则库').textContent, /↑1/, '顶部规则库标签页应显示待更新数');
  assert.match(ui.tab('发现').textContent, /↑1/, '顶部发现标签页应显示待更新数');

  await ui.act(() => ui.tab('规则库').click());
  await ui.act(() => ui.button('同步更新').click());

  assert.equal(state.rules[0].content, '更新后的完整正文 V2');
  assert.equal(state.rules[0].enabled, true, '更新后保留原有的启用状态');
  assert.deepEqual(state.rules[0].workspaces, ['w1'], '更新后保留原有的工作区绑定');

  await ui.act(() => ui.button('撤销').click());
  assert.equal(state.rules[0].content, '旧版正文 V0', '撤销应恢复旧版正文');
});

test('工作区输入框下方快捷按钮支持按当前工作区勾选启用或取消部分提示词，并与主面板实时联动', async () => {
  const client = setupClient({
    rules: [
      { id: 'g1', label: '全局写作风格', content: '结论先行', workspaces: ['*'], enabled: true },
      { id: 'g2', label: '代码注释规范', content: '中文注释', workspaces: ['*'], enabled: true },
      { id: 'fav1', label: '前端交互规范', content: '渐进披露', workspaces: ['*'], enabled: false, source: { type: 'hub', hubId: 'frontend-ux', hash: 'h1', author: 'official' } },
    ],
  });
  assert.ok(client.inputSlot, '应向 conversation.input.left 注册输入框下方快捷插槽');

  const picker = await client.mountInputPicker('sess_rsi');
  assert.match(picker.text, /提示词 2/);

  await picker.act(() => picker.buttonMatch(/^提示词/).click());
  assert.match(picker.text, /RSI · 2 条生效/);
  assert.match(picker.text, /从规则库选用/);

  await picker.act(() => picker.menuItem('代码注释规范').click());
  assert.deepEqual(client.state.rules.find(r => r.id === 'g2').disabledWorkspaces, ['w1']);
  assert.equal(client.state.rules.find(r => r.id === 'g2').enabled, true);

  await picker.act(() => picker.menuItem('前端交互规范').click());
  const enabledFav = client.state.rules.find(r => r.id === 'fav1');
  assert.equal(enabledFav.enabled, true);
  assert.deepEqual(enabledFav.workspaces, ['w1']);

  await picker.act(() => picker.button('全部取消').click());
  assert.match(picker.text, /RSI · 0 条生效/);

  const panel = await client.mount();
  await picker.act(() => picker.button('管理面板 ↗').click());
  await panel.root.flush();
  assert.equal(client.selectedPanel, 'dsh-prompt-hub');
  assert.match(panel.byClass('dshsv__head')[0].textContent, /RSI/, '主面板应联动定位到工作区标签下的 RSI');
});

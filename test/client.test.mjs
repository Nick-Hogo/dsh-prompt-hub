/*
 * client.js 的零外部依赖回归测试：
 * 内置轻量级 React Hooks/VDOM 测试协调器模拟宿主环境，无需外部 jsdom/node_modules，
 * 覆盖本地规则管理、旧版迁移，以及 Hub 摘要浏览、按需拉取详情、收藏默认关闭、无损更新与撤销闭环。
 *
 * 关联文件：
 * dsh-prompt-hub
 * ├─ test/client.test.mjs  ← 当前：前端组件与交互流回归测试
 * └─ client.js               前端规则管理与 Hub 市场界面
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

  const React = {
    Component,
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

          const kids = [];
          vnode.children.forEach((child, i) => {
            const keyPart = child && child.$$vnode && child.props?.key !== undefined ? `k:${child.props.key}` : String(i);
            const rendered = renderNode(child, `${path}/${vnode.type}[${keyPart}]`);
            if (rendered !== null) kids.push(rendered);
          });
          return createHostNode(vnode.type, vnode.props, kids);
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

/* 加载 client.js 并挂载主面板组件，返回根查询器与网络模拟安装入口 */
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
    workspaces: mockOptions.workspaces ?? [{ id: 'w1', path: '/proj/rsi', title: 'RSI' }],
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
  let plugin = null;
  win.__ModuleLoader__ = { load: ({ factory }) => { plugin = factory(n => { if (n === 'react') return React; throw new Error(`unexpected module: ${n}`); }); } };
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  new Function('window', 'fetch', source)(win, (...args) => win.fetch(...args));

  plugin.apply({ slots: { inject: (_key, fn) => fn(), register: (slot, comp) => slots.push({ slot, comp }) } });
  const View = slots.find(s => s.slot.name === 'main').comp;
  return {
    state,
    localStorage,
    async mount() {
      const root = mountRoot(React.createElement(View));
      await root.flush();
      return {
        root,
        get text() { return root.tree.textContent; },
        button: label => root.tree.findAll(n => n.tag === 'button' && n.textContent.trim() === label)[0],
        buttonMatch: re => root.tree.findAll(n => n.tag === 'button' && re.test(n.textContent.trim()))[0],
        byClass: cls => root.tree.findAll(n => n.className.split(/\s+/).includes(cls)),
        inputs: type => root.tree.findAll(n => n.tag === 'input' && (!type || n.props.type === type)),
        async act(fn) { fn(); await root.flush(); },
      };
    },
  };
}

test('界面从服务端读取本地规则并显示规则广场与工作区导航', async () => {
  const { mount } = setupClient({ rules: [{ id: 'r1', label: '服务端规则', content: '来自文件的内容', workspaces: ['*'] }] });
  const ui = await mount();
  assert.match(ui.text, /服务端规则/);
  assert.match(ui.text, /规则广场/);
  assert.match(ui.text, /RSI/);
  assert.match(ui.text, /1\/1 生效/);
});

test('点击编辑后表单回填且不提前写回服务端，新建保存后持久化', async () => {
  const { state, mount } = setupClient({ rules: [{ id: 'r1', label: '服务端规则', content: '来自文件的内容', workspaces: ['*'] }] });
  const ui = await mount();

  await ui.act(() => ui.button('编辑').click());
  assert.ok(ui.button('保存'), '编辑态应出现保存按钮');
  assert.equal(state.calls.filter(c => c.url.endsWith('/rules')).length, 0, '仅打开编辑不应写回服务端');
  await ui.act(() => ui.button('取消').click());

  await ui.act(() => ui.button('+ 添加规则').click());
  await ui.act(() => {
    ui.byClass('dshsv__title-in')[0].input('手写新规则');
    ui.byClass('dshsv__text-in')[0].input('手写规则正文');
  });
  const saveBtn = ui.button('保存');
  assert.equal(saveBtn.disabled, false);
  await ui.act(() => saveBtn.click());
  assert.equal(state.rules.length, 2);
  assert.equal(state.rules[1].label, '手写新规则');
});

test('指定工作区但未勾选任何工作区时保存被禁用', async () => {
  const { mount } = setupClient({ rules: [] });
  const ui = await mount();
  await ui.act(() => ui.button('+ 添加规则').click());
  await ui.act(() => {
    ui.byClass('dshsv__title-in')[0].input('x');
    ui.byClass('dshsv__text-in')[0].input('y');
    ui.inputs('radio')[1].input(true);
  });
  assert.equal(ui.button('保存').disabled, true);
  assert.match(ui.text, /请至少勾选一个工作区/);
});

test('服务端不可用时显示错误提示且导航仍可渲染，旧版 localStorage 自动迁移', async () => {
  const broken = setupClient({ fetch: async () => { throw new Error('连接被拒绝'); } });
  const brokenUi = await broken.mount();
  assert.match(brokenUi.text, /连接被拒绝/);
  assert.match(brokenUi.text, /所有工作区/);

  const mig = setupClient({ rules: [{ id: 'r1', label: '已有', content: '服务端内容', workspaces: ['*'] }] });
  mig.localStorage.setItem('dsh-session-view.prompts.v2', JSON.stringify([
    { label: '迁移规则', content: '旧内容', workspaces: ['*'] },
    { label: '已有', content: '服务端内容', workspaces: ['*'] },
  ]));
  await mig.mount();
  assert.deepEqual(mig.state.rules.map(r => r.label), ['已有', '迁移规则']);
  assert.equal(mig.localStorage.getItem('dsh-session-view.prompts.v2'), null);
});

test('Hub 规则广场默认仅展示摘要不拉取正文，展开时才按需请求单条详情', async () => {
  const { state, mount } = setupClient({ rules: [] });
  const ui = await mount();

  await ui.act(() => ui.buttonMatch(/^规则广场/).click());
  assert.match(ui.text, /奥卡姆剃刀原则/);
  assert.match(ui.text, /如无必要勿增实体摘要/, '列表应直接展示摘要');
  assert.doesNotMatch(ui.text, /完整正文 V1/, '未展开时不应展示完整正文');
  assert.equal(state.calls.filter(c => c.url.endsWith('/hub/item')).length, 0, '浏览列表阶段不得请求单条详情接口');

  await ui.act(() => ui.buttonMatch(/奥卡姆剃刀原则/).click());
  assert.equal(state.calls.filter(c => c.url.endsWith('/hub/item')).length, 1, '点击展开后应按需请求单条详情');
  assert.match(ui.text, /完整正文 V1/, '展开后应渲染完整提示词正文');
});

test('从 Hub 点击收藏后加入本地且默认处于关闭状态，支持快捷前往开启', async () => {
  const { state, mount } = setupClient({ rules: [] });
  const ui = await mount();

  await ui.act(() => ui.buttonMatch(/^规则广场/).click());
  const collectBtn = ui.root.tree.findAll(n => n.tag === 'button' && n.textContent.trim() === '+ 收藏')[0];
  await ui.act(() => collectBtn.click());

  assert.equal(state.rules.length, 1, '收藏后应写入本地规则');
  assert.equal(state.rules[0].enabled, false, '收藏后的规则必须默认关闭');
  assert.equal(state.rules[0].source.hubId, 'occams-razor');
  assert.equal(state.rules[0].source.hash, 'hash_v1');
  assert.match(ui.text, /已收藏·未启用/);
  assert.match(ui.text, /默认关闭/);

  await ui.act(() => ui.button('前往启用 →').click());
  assert.match(ui.text, /0\/1 生效/, '跳转回所有工作区后应显示 0/1 生效');
});

test('远端规则哈希更新时提示待更新，同步后保留本地启停与工作区绑定并支持撤销', async () => {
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
  assert.match(ui.text, /↑1/, '左侧导航应在检测到远端新哈希时显示待更新角标');

  await ui.act(() => ui.buttonMatch(/^规则广场/).click());
  assert.ok(ui.button('更新'), '存在远端更新的已收藏规则应显示更新按钮');
  await ui.act(() => ui.button('更新').click());

  assert.equal(state.rules[0].content, '更新后的完整正文 V2');
  assert.equal(state.rules[0].source.hash, 'new_hash_v2');
  assert.equal(state.rules[0].enabled, true, '同步更新不得重置用户已开启的开关状态');
  assert.deepEqual(state.rules[0].workspaces, ['w1'], '同步更新必须保留用户自定义的工作区归属');

  await ui.act(() => ui.button('撤销').click());
  assert.equal(state.rules[0].content, '旧版正文 V0', '点击撤销应恢复更新前的规则版本');
});

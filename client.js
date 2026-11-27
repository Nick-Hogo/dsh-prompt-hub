/*
 * DSH Prompt Hub 前端界面（Linear 无框单线流 + Hub 订阅市场）：
 * 左侧导航整合「规则市场（Hub）」与「我的规则（全局及各工作区）」；
 * Hub 列表默认仅加载轻量摘要避免信息过载，展开或点击收藏时才按需请求完整正文；
 * 收藏后的规则以默认关闭状态加入本地，支持按工作区分配、一键无损同步远端更新与操作撤销。
 *
 * 关联文件：
 * dsh-prompt-hub
 * ├─ client.js         ← 当前：本地规则管理界面 + Hub 市场浏览与收藏订阅交互
 * ├─ index.js          服务端：本地规则持久化、Hub 摘要/详情代理缓存、按工作区动态注入
 * ├─ cordis.patch.yml  默认规则配置（首次启动的种子数据）
 * └─ hub/dist/         GitHub Pages 静态分发源与本地离线兜底源
 */
window.__ModuleLoader__.load({
  id: 'dsh-prompt-hub',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const API = '/dsh-prompt-hub';
    const HUB_SCOPE = '__hub__';
    const NL = String.fromCharCode(10);

    const T = {
      bg: 'var(--dsw-alias-bg-base,#fff)',
      surface: 'var(--dsw-alias-bg-layer-1,#f7f8fa)',
      surface2: 'var(--dsw-alias-bg-layer-2,#eef0f4)',
      text: 'var(--dsw-alias-label-primary,#111318)',
      muted: 'var(--dsw-alias-label-secondary,#6b7280)',
      faint: 'var(--dsw-alias-label-tertiary,#9ca3af)',
      line: 'var(--dsw-alias-border-l1,rgba(15,17,21,.07))',
      lineStrong: 'var(--dsw-alias-border-l2,rgba(15,17,21,.15))',
      hover: 'var(--dsw-alias-interactive-bg-hover,rgba(15,17,21,.04))',
      accent: 'var(--dsw-alias-label-primary,#111318)',
      onAccent: 'var(--dsw-alias-label-primary-inverted,#fff)',
      danger: 'var(--dsw-alias-status-error,#dc2626)',
    };

    const css = `
.dshsv{box-sizing:border-box;height:100%;overflow:auto;background:${T.bg};color:${T.text};font-size:13px;line-height:1.55;-webkit-font-smoothing:antialiased}
.dshsv *,.dshsv *::before,.dshsv *::after{box-sizing:border-box}
.dshsv button,.dshsv input,.dshsv textarea{font:inherit;color:inherit}
.dshsv__wrap{max-width:900px;margin:0 auto;padding:36px 28px 64px}
.dshsv__top{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:28px}
.dshsv__top h1{margin:0;font-size:18px;font-weight:600;letter-spacing:-.01em}
.dshsv__grid{display:grid;grid-template-columns:168px minmax(0,1fr);gap:36px;align-items:start}
@media(max-width:720px){.dshsv__wrap{padding:20px 16px 48px}.dshsv__grid{grid-template-columns:1fr;gap:20px}}
.dshsv__nav{display:flex;flex-direction:column;gap:2px}
.dshsv__nav-label{margin:16px 10px 6px;font-size:11px;color:${T.faint}}
.dshsv__nav-label.is-first{margin-top:2px}
.dshsv__nav-item{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;padding:6px 10px;border:0;border-radius:6px;background:none;color:${T.muted};text-align:left;cursor:pointer;transition:background .15s ease,color .15s ease}
.dshsv__nav-item:hover{color:${T.text};background:${T.hover}}
.dshsv__nav-item.is-active{color:${T.text};background:${T.surface2};font-weight:600}
.dshsv__nav-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshsv__nav-num{flex:none;font-size:12px;font-weight:400;color:${T.faint}}
.dshsv__nav-num.is-alert{color:${T.text};font-weight:600}
.dshsv__head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding-bottom:10px;border-bottom:1px solid ${T.lineStrong}}
.dshsv__head-left{display:flex;align-items:baseline;flex-wrap:wrap;gap:10px;min-width:0}
.dshsv__head h2{margin:0;font-size:14px;font-weight:600}
.dshsv__meta{color:${T.muted};font-size:12px;font-weight:400}
.dshsv__ghost{display:inline-flex;align-items:center;padding:4px 8px;border:0;border-radius:6px;background:transparent;color:${T.muted};font-size:12px;text-decoration:none;cursor:pointer;transition:background .15s ease,color .15s ease}
.dshsv__ghost:hover:not(:disabled){background:${T.hover};color:${T.text}}
.dshsv__ghost:disabled{opacity:.38;cursor:not-allowed}
.dshsv__ghost.is-strong{color:${T.text};font-weight:600}
.dshsv__ghost.is-danger{color:${T.danger}}
.dshsv__primary{padding:5px 12px;border:0;border-radius:6px;background:${T.accent};color:${T.onAccent};font-size:12px;font-weight:600;cursor:pointer;transition:opacity .15s ease}
.dshsv__primary:disabled{opacity:.4;cursor:not-allowed}
.dshsv__filter{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid ${T.line}}
.dshsv__search{flex:1 1 180px;min-width:150px;padding:5px 10px;border:1px solid ${T.line};border-radius:6px;background:${T.surface};font-size:12.5px;outline:none}
.dshsv__search:focus{border-color:${T.lineStrong};background:${T.bg}}
.dshsv__pills{display:flex;flex-wrap:wrap;gap:4px}
.dshsv__pill{padding:3px 9px;border:0;border-radius:99px;background:${T.surface};color:${T.muted};font-size:12px;cursor:pointer;transition:background .15s ease,color .15s ease}
.dshsv__pill:hover{color:${T.text}}
.dshsv__pill.is-on{background:${T.surface2};color:${T.text};font-weight:600}
.dshsv__collapse{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .22s cubic-bezier(.22,1,.36,1),opacity .18s ease}
.dshsv__collapse.is-open{grid-template-rows:1fr;opacity:1}
.dshsv__collapse-in{overflow:hidden;min-height:0}
.dshsv__row{padding:13px 4px;border-bottom:1px solid ${T.line};transition:opacity .18s ease}
.dshsv__row.is-off{opacity:.48}
.dshsv__bar{display:flex;align-items:center;gap:10px}
.dshsv__main-hit{flex:1;min-width:0;padding:0;border:0;background:none;text-align:left;cursor:pointer}
.dshsv__row-title{display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:13.5px;font-weight:500}
.dshsv__chev{display:inline-block;flex:none;width:12px;color:${T.faint};transition:transform .18s cubic-bezier(.22,1,.36,1),color .18s ease}
.dshsv__chev.is-open{transform:rotate(90deg);color:${T.text}}
.dshsv__tag{color:${T.faint};font-size:12px;font-weight:400}
.dshsv__sub{margin:3px 0 0 18px;color:${T.muted};font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshsv__sub.is-wrap{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.dshsv__ops{display:flex;align-items:center;gap:2px;opacity:0;transition:opacity .15s ease}
.dshsv__ops.is-static{opacity:1;flex:none;gap:4px}
.dshsv__row:hover .dshsv__ops,.dshsv__row:focus-within .dshsv__ops,.dshsv__row.is-open .dshsv__ops{opacity:1}
@media(hover:none){.dshsv__ops{opacity:1}}
.dshsv__switch{position:relative;flex:none;width:30px;height:17px;padding:0;border:0;border-radius:99px;background:${T.surface2};cursor:pointer;transition:background .18s ease}
.dshsv__switch.is-on{background:${T.accent}}
.dshsv__switch i{position:absolute;top:2.5px;left:2.5px;width:12px;height:12px;border-radius:50%;background:${T.bg};transition:transform .18s cubic-bezier(.22,1,.36,1)}
.dshsv__switch.is-on i{transform:translateX(13px);background:${T.onAccent}}
.dshsv__body{padding:10px 8px 4px 18px;color:${T.muted};white-space:pre-wrap;line-height:1.7;font-size:12.5px}
.dshsv__edit{padding:12px 4px 6px 18px}
.dshsv__edit.is-new{padding:14px 4px 14px;border-bottom:1px solid ${T.line}}
.dshsv__title-in{width:100%;border:0;border-bottom:1px solid ${T.lineStrong};padding:6px 0;background:transparent;font-size:14px;font-weight:600;outline:none;margin-bottom:10px}
.dshsv__text-in{width:100%;min-height:112px;border:1px solid ${T.line};border-radius:8px;padding:10px 12px;background:${T.surface};line-height:1.65;resize:vertical;outline:none}
.dshsv__text-in:focus{border-color:${T.lineStrong};background:${T.bg}}
.dshsv__scope{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin:10px 0;font-size:12px;color:${T.muted}}
.dshsv__scope label{display:inline-flex;align-items:center;gap:5px;cursor:pointer}
.dshsv__chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.dshsv__chip{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:99px;background:${T.surface};color:${T.muted};font-size:12px;cursor:pointer}
.dshsv__chip.is-on{background:${T.surface2};color:${T.text};font-weight:500}
.dshsv__hint{margin:6px 0 8px;color:${T.faint};font-size:12px}
.dshsv__edit-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px}
.dshsv__foot{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding-top:14px;color:${T.faint};font-size:12px}
.dshsv__preview{margin:10px 0 0;padding:12px 14px;border-radius:8px;background:${T.surface};color:${T.muted};white-space:pre-wrap;line-height:1.65;font-size:12.5px}
.dshsv__notice{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid ${T.line};font-size:12px;color:${T.muted}}
.dshsv__err{padding:8px 0;color:${T.danger};font-size:12px}
.dshsv__empty{padding:28px 0;color:${T.faint};font-size:12.5px}
@media(prefers-reduced-motion:reduce){.dshsv__collapse,.dshsv__chev,.dshsv__row,.dshsv__switch,.dshsv__switch i,.dshsv__ops{transition:none!important}}`;

    /* 判断规则是否作用于所有工作区 */
    const isGlobal = r => !Array.isArray(r.workspaces) || !r.workspaces.length || r.workspaces.includes('*');
    /* 判断规则当前是否处于启用状态 */
    const isEnabled = r => r.enabled !== false;
    /* 判断规则是否专属绑定到给定工作区 */
    const isDedicatedTo = (r, id, ws) => !isGlobal(r) && Array.isArray(r.workspaces) && (r.workspaces.includes(id) || Boolean(ws && (r.workspaces.includes(ws.path) || (ws.title && r.workspaces.includes(ws.title)))));
    /* 判断规则在当前选定工作区视图下是否显示 */
    const appliesTo = (r, scope, ws) => (scope === '*' ? isGlobal(r) : isGlobal(r) || isDedicatedTo(r, scope, ws));
    /* 判断已收藏的本地规则与远端摘要哈希相比是否有新版本 */
    const hasHubUpdate = (localRule, hubItem) => Boolean(localRule?.source?.hubId && hubItem?.hash && localRule.source.hash && localRule.source.hash !== hubItem.hash);
    /* 按中英文字符比例估算提示词 Token 消耗 */
    const estimateTokens = text => {
      if (!text) return 0;
      let cjk = 0;
      for (let i = 0; i < text.length; i += 1) { if (text.charCodeAt(i) > 0x7f) cjk += 1; }
      return Math.max(1, Math.round(cjk * 0.65 + (text.length - cjk) * 0.28));
    };
    /* 将 Token 数值格式化为紧凑字符串 */
    const fmtTokens = n => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

    /* 读取本地规则列表与宿主工作区列表 */
    const fetchState = async () => {
      const res = await fetch(`${API}/state`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`读取配置失败（HTTP ${res.status}）`);
      return res.json();
    };
    /* 将规则列表整体保存至服务端 */
    const putRules = async rules => {
      const res = await fetch(`${API}/rules`, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rules }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `保存失败（HTTP ${res.status}）`);
      return Array.isArray(data?.rules) ? data.rules : rules;
    };
    /* 拉取 Hub 轻量摘要目录（不含规则正文） */
    const fetchHubIndex = async (refresh = false) => {
      const res = await fetch(`${API}/hub/index`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh: Boolean(refresh) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `加载 Hub 索引失败（HTTP ${res.status}）`);
      return data;
    };
    /* 按需拉取单条 Hub 规则的完整正文详情 */
    const fetchHubItem = async id => {
      const res = await fetch(`${API}/hub/item`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.item) throw new Error(data?.error || `加载规则详情失败（HTTP ${res.status}）`);
      return data.item;
    };
    /* 解析并校验从本地 JSON 文件导入的规则列表 */
    const parseImportedRules = raw => {
      const parsed = JSON.parse(raw);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.rules) ? parsed.rules : null;
      if (!arr) throw new Error('文件格式不正确：需要包含 rules 数组');
      const cleaned = arr.filter(r => r && typeof r.label === 'string' && r.label.trim() && typeof r.content === 'string' && r.content.trim());
      if (!cleaned.length) throw new Error('未在文件中找到有效规则');
      return cleaned.map(r => ({
        label: r.label.trim(),
        content: r.content.trim(),
        workspaces: Array.isArray(r.workspaces) && r.workspaces.length ? r.workspaces.filter(w => typeof w === 'string' && w.trim()) : ['*'],
        enabled: r.enabled !== false,
      }));
    };
    const LEGACY_KEYS = ['dsh-session-view.prompts.v2', 'dsh-session-view.prompts.v1'];
    /* 将旧版浏览器缓存中的规则平滑合并至服务端并清理旧键 */
    const migrateLegacy = async rules => {
      const legacy = [];
      for (const k of LEGACY_KEYS) {
        try {
          const x = JSON.parse(localStorage.getItem(k));
          if (Array.isArray(x)) legacy.push(...x.filter(r => r && typeof r.label === 'string' && typeof r.content === 'string'));
        } catch {}
      }
      if (!legacy.length) return rules;
      const same = (a, b) => a.label.trim() === b.label.trim() && a.content.trim() === b.content.trim();
      const extra = legacy.filter((r, i) => !rules.some(x => same(x, r)) && legacy.findIndex(y => same(y, r)) === i);
      const saved = extra.length ? await putRules([...rules, ...extra]) : rules;
      for (const k of LEGACY_KEYS) { try { localStorage.removeItem(k); } catch {} }
      return saved;
    };

    /* 捕获渲染期异常的错误边界组件 */
    class Boundary extends React.Component {
      constructor(p) { super(p); this.state = { error: null }; }
      static getDerivedStateFromError(error) { return { error }; }
      render() {
        if (!this.state.error) return this.props.children;
        return h('div', { className: 'dshsv__wrap' }, h('div', { className: 'dshsv__err' }, '界面渲染出错：', String(this.state.error?.message || this.state.error)));
      }
    }

    /* 无框极简就地编辑区（下划线标题 + 轻底文本框 + 行内二段删除） */
    function EditorForm({ draft, workspaces, saving, formError, onPatch, onToggleId, onSave, onCancel, onDelete, isNew, sourceRule }) {
      const [confirmDel, setConfirmDel] = React.useState(false);
      const ids = Array.isArray(draft.ids) ? draft.ids : [];
      const knownSet = new Set(workspaces.map(w => w.id));
      const ghostIds = ids.filter(id => !knownSet.has(id));
      const valid = Boolean(draft.label.trim() && draft.content.trim() && (draft.all || ids.length));
      const textModified = Boolean(sourceRule?.source?.hubId && (draft.label.trim() !== sourceRule.label || draft.content.trim() !== sourceRule.content));
      const onKeyDown = e => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && valid && !saving) { e.preventDefault(); onSave(); }
        if (e.key === 'Escape' && !saving) { e.preventDefault(); onCancel(); }
      };
      return h('div', { className: 'dshsv__edit' + (isNew ? ' is-new' : ''), onKeyDown },
        formError && h('div', { className: 'dshsv__err' }, formError),
        h('input', { className: 'dshsv__title-in', value: draft.label, disabled: saving, onChange: e => onPatch({ label: e.target.value }), placeholder: '规则名称（如：代码审查规范）' }),
        h('textarea', { className: 'dshsv__text-in', value: draft.content, disabled: saving, onChange: e => onPatch({ content: e.target.value }), placeholder: '填写希望模型遵守的要求（Cmd/Ctrl + Enter 保存，Esc 取消）' }),
        sourceRule?.source?.hubId && h('div', { className: 'dshsv__hint' },
          textModified
            ? '已修改标题或正文：保存后将脱离 Hub 订阅转为独立本地规则。'
            : '来自 Hub 收藏：仅修改适用范围会继续保留远端更新关联。'),
        h('div', { className: 'dshsv__scope' },
          h('span', null, '适用范围：'),
          h('label', null, h('input', { type: 'radio', checked: draft.all, disabled: saving, onChange: () => onPatch({ all: true }) }), '所有工作区'),
          h('label', null, h('input', { type: 'radio', checked: !draft.all, disabled: saving, onChange: () => onPatch({ all: false }) }), '指定工作区')),
        !draft.all && h('div', { className: 'dshsv__chips' },
          workspaces.map(w => h('label', { key: w.id, className: 'dshsv__chip' + (ids.includes(w.id) ? ' is-on' : ''), title: w.path },
            h('input', { type: 'checkbox', checked: ids.includes(w.id), disabled: saving, onChange: () => onToggleId(w.id) }), w.title || w.path)),
          ghostIds.map(gid => h('label', { key: gid, className: 'dshsv__chip is-on', title: '取消勾选即可移除失效绑定' },
            h('input', { type: 'checkbox', checked: true, disabled: saving, onChange: () => onToggleId(gid) }), `已失效 (${gid})`)),
          !ids.length && h('span', { className: 'dshsv__meta' }, '请至少勾选一个工作区')),
        h('div', { className: 'dshsv__edit-foot' },
          h('div', null,
            !isNew && !confirmDel && h('button', { type: 'button', className: 'dshsv__ghost is-danger', disabled: saving, onClick: () => setConfirmDel(true) }, '删除规则'),
            !isNew && confirmDel && h('span', { style: { display: 'inline-flex', gap: '6px', alignItems: 'center' } },
              h('button', { type: 'button', className: 'dshsv__ghost is-danger is-strong', disabled: saving, onClick: onDelete }, '确认删除'),
              h('button', { type: 'button', className: 'dshsv__ghost', disabled: saving, onClick: () => setConfirmDel(false) }, '取消'))),
          h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
            h('button', { type: 'button', className: 'dshsv__ghost', disabled: saving, onClick: onCancel }, '取消'),
            h('button', { type: 'button', className: 'dshsv__primary', disabled: !valid || saving, onClick: onSave }, saving ? '保存中…' : '保存'))));
    }

    /* Hub 探索面板：列表仅展示摘要，展开或点击收藏/更新时按需拉取完整提示词 */
    function HubView({ hubState, localRules, saving, busyHubId, onRefresh, onToggleDetail, onSubscribe, onUpdateRule, onUnsubscribe }) {
      const [query, setQuery] = React.useState('');
      const [activeTag, setActiveTag] = React.useState('全部');

      const hubItems = hubState.items;
      const byHubId = new Map();
      for (const r of localRules) {
        if (r?.source?.hubId && !byHubId.has(r.source.hubId)) byHubId.set(r.source.hubId, r);
      }

      const subscribedCount = hubItems.filter(it => byHubId.has(it.id)).length;
      const updateCount = hubItems.filter(it => hasHubUpdate(byHubId.get(it.id), it)).length;

      const tags = ['全部'];
      if (subscribedCount > 0) tags.push('已收藏');
      if (updateCount > 0) tags.push('待更新');
      for (const it of hubItems) {
        for (const t of (Array.isArray(it.tags) ? it.tags : [])) {
          if (!tags.includes(t)) tags.push(t);
        }
      }

      const q = query.trim().toLowerCase();
      const filtered = hubItems.filter(it => {
        const local = byHubId.get(it.id);
        if (activeTag === '已收藏' && !local) return false;
        if (activeTag === '待更新' && !hasHubUpdate(local, it)) return false;
        if (activeTag !== '全部' && activeTag !== '已收藏' && activeTag !== '待更新' && !(it.tags || []).includes(activeTag)) return false;
        if (!q) return true;
        const hay = `${it.label} ${it.summary || ''} ${it.author || ''} ${(it.tags || []).join(' ')}`.toLowerCase();
        return hay.includes(q);
      });

      const sourceText = hubState.source === 'remote' ? '远端实时 (github.io)' : hubState.source === 'cache' ? '本地索引缓存' : hubState.source === 'bundled' ? '内置离线源' : '';

      return h('div', null,
        h('div', { className: 'dshsv__head' },
          h('div', { className: 'dshsv__head-left' },
            h('h2', null, '规则广场'),
            h('span', { className: 'dshsv__meta' },
              hubState.status === 'loading' && !hubItems.length
                ? '正在同步摘要…'
                : `${hubItems.length} 条可订阅 · 已收藏 ${subscribedCount} 条` + (updateCount ? ` · ${updateCount} 条可更新` : ''))),
          h('div', { style: { display: 'inline-flex', gap: '4px', alignItems: 'center' } },
            h('button', { type: 'button', className: 'dshsv__ghost', disabled: hubState.refreshing, onClick: () => onRefresh(true) }, hubState.refreshing ? '刷新中…' : '刷新'),
            hubState.contributeUrl && h('a', { className: 'dshsv__ghost is-strong', href: hubState.contributeUrl, target: '_blank', rel: 'noopener noreferrer' }, '提交 PR 贡献 ↗'))),
        hubState.error && h('div', { className: 'dshsv__err' },
          hubState.error,
          ' ',
          h('button', { type: 'button', className: 'dshsv__ghost is-strong', onClick: () => onRefresh(true) }, '重试')),
        hubItems.length > 0 && h('div', { className: 'dshsv__filter' },
          h('input', {
            type: 'search',
            className: 'dshsv__search',
            value: query,
            onChange: e => setQuery(e.target.value),
            placeholder: '搜索标题、摘要或标签…',
            'aria-label': '搜索 Hub 规则',
          }),
          h('div', { className: 'dshsv__pills' },
            tags.map(t => h('button', {
              key: t,
              type: 'button',
              className: 'dshsv__pill' + (activeTag === t ? ' is-on' : ''),
              onClick: () => setActiveTag(t),
            }, t)))),
        filtered.length ? filtered.map(item => {
          const local = byHubId.get(item.id);
          const updatable = hasHubUpdate(local, item);
          const isOpen = Boolean(hubState.expanded[item.id]);
          const detail = hubState.details[item.id];
          const detailLoading = Boolean(hubState.detailLoading[item.id]);
          const detailErr = hubState.detailErrors[item.id];
          const rowBusy = saving || busyHubId === item.id;
          const metaTag = `@${item.author || 'official'} · ~${fmtTokens(item.tokens || 1)} tok` + (item.tags?.length ? ` · ${item.tags.join(' / ')}` : '');

          return h('div', { key: item.id, className: 'dshsv__row' + (isOpen ? ' is-open' : '') },
            h('div', { className: 'dshsv__bar' },
              h('button', { type: 'button', className: 'dshsv__main-hit', 'aria-expanded': isOpen, onClick: () => onToggleDetail(item.id) },
                h('div', { className: 'dshsv__row-title' },
                  h('span', { className: 'dshsv__chev' + (isOpen ? ' is-open' : '') }, '▸'),
                  h('span', null, item.label),
                  h('span', { className: 'dshsv__tag' }, metaTag)),
                h('div', { className: 'dshsv__sub is-wrap' }, item.summary || '点击展开查看完整提示词正文')),
              h('div', { className: 'dshsv__ops is-static' },
                !local && h('button', {
                  type: 'button',
                  className: 'dshsv__ghost is-strong',
                  disabled: rowBusy,
                  onClick: () => onSubscribe(item),
                }, busyHubId === item.id ? '拉取中…' : '+ 收藏'),
                local && updatable && h('button', {
                  type: 'button',
                  className: 'dshsv__primary',
                  disabled: rowBusy,
                  onClick: () => onUpdateRule(item, local),
                }, busyHubId === item.id ? '更新中…' : '更新'),
                local && !updatable && h('span', { className: 'dshsv__tag', style: { padding: '0 4px' } }, isEnabled(local) ? '已收藏·已启用' : '已收藏·未启用'),
                local && h('button', {
                  type: 'button',
                  className: 'dshsv__ghost',
                  disabled: rowBusy,
                  title: '从本地规则移除该收藏',
                  onClick: () => onUnsubscribe(local),
                }, '移除'))),
            h('div', { className: 'dshsv__collapse' + (isOpen ? ' is-open' : '') },
              h('div', { className: 'dshsv__collapse-in' },
                h('div', { className: 'dshsv__body' },
                  detailLoading
                    ? '正在按需加载完整提示词…'
                    : detailErr
                      ? `读取详情失败：${detailErr}`
                      : (detail?.content || '')))));
        }) : h('div', { className: 'dshsv__empty' },
          hubState.status === 'loading' ? '正在读取 Hub 规则摘要…' : '没有匹配的 Hub 规则。'),
        h('div', { className: 'dshsv__foot' },
          sourceText && h('span', null, `数据源：${sourceText}`),
          sourceText && h('span', null, '·'),
          h('span', null, '列表仅传输摘要，展开或收藏时才拉取全文；收藏后默认关闭，可在「我的规则」中启用或绑定工作区。')));
    }

    /* 主面板组件：管理本地工作区规则状态与 Hub 订阅流 */
    function Panel({ hostNav }) {
      const [items, setItems] = React.useState([]);
      const [workspaces, setWorkspaces] = React.useState([]);
      const [status, setStatus] = React.useState('loading');
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState(null);
      const [formError, setFormError] = React.useState('');
      const [saving, setSaving] = React.useState(false);
      const [busyHubId, setBusyHubId] = React.useState('');
      const [scope, setScope] = React.useState('*');
      const [expanded, setExpanded] = React.useState({});
      const [draft, setDraft] = React.useState(null);
      const [draftOpen, setDraftOpen] = React.useState(false);
      const [previewOpen, setPreviewOpen] = React.useState(false);
      const [undo, setUndo] = React.useState(null);
      const [copied, setCopied] = React.useState(false);
      const [hub, setHub] = React.useState({
        status: 'idle',
        refreshing: false,
        error: '',
        source: '',
        repoUrl: '',
        contributeUrl: '',
        items: [],
        expanded: {},
        details: {},
        detailLoading: {},
        detailErrors: {},
      });
      const closeTimer = React.useRef(null);
      const fileRef = React.useRef(null);

      /* 加载或刷新 Hub 摘要索引，不阻塞本地规则首屏渲染 */
      const loadHub = React.useCallback(async (refresh = false) => {
        setHub(prev => ({
          ...prev,
          status: prev.items.length ? prev.status : 'loading',
          refreshing: Boolean(refresh),
          error: '',
        }));
        try {
          const data = await fetchHubIndex(refresh);
          setHub(prev => ({
            ...prev,
            status: 'ready',
            refreshing: false,
            error: '',
            source: data?.source || '',
            repoUrl: data?.repoUrl || '',
            contributeUrl: data?.contributeUrl || '',
            items: Array.isArray(data?.items) ? data.items : [],
            // 强制刷新后清空详情内存缓存，确保展开时读取最新正文
            details: refresh ? {} : prev.details,
          }));
        } catch (err) {
          setHub(prev => ({
            ...prev,
            status: 'failed',
            refreshing: false,
            error: String(err?.message || err),
          }));
        }
      }, []);

      React.useEffect(() => {
        let live = true;
        fetchState()
          .then(async data => {
            const rules = await migrateLegacy(Array.isArray(data?.rules) ? data.rules : []).catch(() => (Array.isArray(data?.rules) ? data.rules : []));
            return { ...data, rules };
          })
          .then(data => {
            if (!live) return;
            setItems(data.rules);
            setWorkspaces(Array.isArray(data?.workspaces) ? data.workspaces : []);
            setStatus('ready');
            loadHub(false);
          })
          .catch(err => {
            if (!live) return;
            setError(String(err?.message || err));
            setStatus('failed');
          });
        return () => { live = false; clearTimeout(closeTimer.current); };
      }, [loadHub]);

      /* 按需获取单条 Hub 规则详情并写入前端内存缓存 */
      const ensureHubDetail = async id => {
        if (hub.details[id]?.content) return hub.details[id];
        setHub(prev => ({
          ...prev,
          detailLoading: { ...prev.detailLoading, [id]: true },
          detailErrors: { ...prev.detailErrors, [id]: '' },
        }));
        try {
          const item = await fetchHubItem(id);
          setHub(prev => ({
            ...prev,
            details: { ...prev.details, [id]: item },
            detailLoading: { ...prev.detailLoading, [id]: false },
          }));
          return item;
        } catch (err) {
          const msg = String(err?.message || err);
          setHub(prev => ({
            ...prev,
            detailLoading: { ...prev.detailLoading, [id]: false },
            detailErrors: { ...prev.detailErrors, [id]: msg },
          }));
          throw err;
        }
      };

      /* 在 Hub 面板中展开或收起单条规则全文 */
      const toggleHubDetail = id => {
        const willOpen = !hub.expanded[id];
        setHub(prev => ({ ...prev, expanded: { ...prev.expanded, [id]: willOpen } }));
        if (willOpen && !hub.details[id] && !hub.detailLoading[id]) {
          ensureHubDetail(id).catch(() => {});
        }
      };

      /* 将 Hub 规则加入本地收藏，严格保持默认关闭状态 */
      const subscribeHubItem = async summaryItem => {
        if (saving || busyHubId) return;
        if (items.some(r => r?.source?.hubId === summaryItem.id)) return;
        setBusyHubId(summaryItem.id);
        setError('');
        try {
          const detail = await ensureHubDetail(summaryItem.id);
          const newRule = {
            id: `hub_${detail.id}`,
            label: detail.label,
            content: detail.content,
            workspaces: ['*'],
            enabled: false,
            source: {
              type: 'hub',
              hubId: detail.id,
              hash: detail.hash || summaryItem.hash || '',
              author: detail.author || summaryItem.author || 'official',
            },
          };
          const saved = await putRules([...items, newRule]);
          setItems(saved);
          setNotice({
            text: `已收藏「${detail.label}」（默认关闭）`,
            actionLabel: '前往启用 →',
            onAction: () => { setScope('*'); setNotice(null); },
          });
        } catch (err) {
          setError(`收藏失败：${String(err?.message || err)}`);
        } finally {
          setBusyHubId('');
        }
      };

      /* 将已收藏的 Hub 规则无损更新至远端最新版本，保留本地启停与工作区绑定 */
      const updateSubscribedRule = async (summaryItem, localRule) => {
        if (saving || busyHubId) return;
        setBusyHubId(summaryItem.id);
        setError('');
        try {
          const snapshot = items;
          const detail = await fetchHubItem(summaryItem.id);
          setHub(prev => ({ ...prev, details: { ...prev.details, [summaryItem.id]: detail } }));
          const next = items.map(r => (r === localRule || (r.id && r.id === localRule.id)
            ? {
                ...r,
                label: detail.label,
                content: detail.content,
                source: {
                  type: 'hub',
                  hubId: detail.id,
                  hash: detail.hash || summaryItem.hash || '',
                  author: detail.author || summaryItem.author || r.source?.author || 'official',
                },
              }
            : r));
          setItems(await putRules(next));
          setUndo({ snapshot, message: `已更新「${detail.label}」至最新版本` });
        } catch (err) {
          setError(`更新失败：${String(err?.message || err)}`);
        } finally {
          setBusyHubId('');
        }
      };

      /* 从本地规则列表中移除某条已收藏的 Hub 规则，并提供一键撤销 */
      const unsubscribeHubRule = async localRule => {
        if (saving || busyHubId) return;
        const snapshot = items;
        const next = items.filter(r => r !== localRule && (!localRule.id || r.id !== localRule.id));
        setSaving(true);
        setError('');
        try {
          setItems(await putRules(next));
          setUndo({ snapshot, message: `已移除收藏「${localRule.label}」` });
        } catch (err) {
          setError(`移除失败：${String(err?.message || err)}`);
        } finally {
          setSaving(false);
        }
      };

      const isHubView = scope === HUB_SCOPE;
      const current = workspaces.find(w => w.id === scope);
      const entries = isHubView ? [] : items.map((rule, index) => ({ rule, index, key: rule.id || `idx_${index}` })).filter(e => appliesTo(e.rule, scope, current));
      const activeEntries = entries.filter(e => isEnabled(e.rule));

      /* 启动新建或就地编辑抽屉 */
      const startDraft = next => {
        clearTimeout(closeTimer.current);
        setFormError('');
        setDraft(next);
        setDraftOpen(false);
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setDraftOpen(true));
        else setDraftOpen(true);
      };
      /* 平滑收起编辑抽屉 */
      const closeDraft = () => {
        setDraftOpen(false);
        setFormError('');
        clearTimeout(closeTimer.current);
        closeTimer.current = setTimeout(() => setDraft(null), 220);
      };

      const openNew = () => startDraft({ target: '__new__', index: null, label: '', content: '', enabled: true, all: scope === '*', ids: scope === '*' ? [] : [scope], dirty: false });
      const openEdit = (rule, index, key) => startDraft({ target: key, index, label: rule.label, content: rule.content, enabled: isEnabled(rule), all: isGlobal(rule), ids: isGlobal(rule) ? [] : (Array.isArray(rule.workspaces) ? rule.workspaces.slice() : []), dirty: false });
      const patch = part => setDraft(d => (d ? { ...d, ...part, dirty: true } : d));
      const toggleId = id => setDraft(d => {
        if (!d) return d;
        const list = Array.isArray(d.ids) ? d.ids : [];
        return { ...d, dirty: true, ids: list.includes(id) ? list.filter(x => x !== id) : [...list, id] };
      });
      const toggleExpand = key => setExpanded(prev => ({ ...prev, [key]: !prev[key] }));

      /* 保存新建或修改后的本地规则；若仅改动范围则保留 Hub 订阅信息 */
      const save = async () => {
        if (!draft || saving) return;
        const ids = Array.isArray(draft.ids) ? draft.ids : [];
        if (!draft.label.trim() || !draft.content.trim() || (!draft.all && !ids.length)) return;
        const prevRule = draft.index !== null ? items[draft.index] : null;
        const base = prevRule?.id ? { id: prevRule.id } : {};
        const keepSource = prevRule?.source?.hubId && prevRule.label === draft.label.trim() && prevRule.content === draft.content.trim()
          ? { source: prevRule.source }
          : {};
        const rule = {
          ...base,
          label: draft.label.trim(),
          content: draft.content.trim(),
          workspaces: draft.all ? ['*'] : ids.slice(),
          enabled: draft.enabled !== false,
          ...keepSource,
        };
        const next = draft.index === null ? [...items, rule] : items.map((x, i) => (i === draft.index ? rule : x));
        setSaving(true);
        setFormError('');
        try {
          const saved = await putRules(next);
          setItems(saved);
          setError('');
          closeDraft();
        } catch (err) {
          setFormError(String(err?.message || err));
        } finally {
          setSaving(false);
        }
      };

      /* 删除单条本地规则并保存撤销快照 */
      const remove = async () => {
        if (!draft || draft.index === null || saving) return;
        const snapshot = items;
        const removedLabel = items[draft.index]?.label || draft.label;
        const next = items.filter((_, i) => i !== draft.index);
        setSaving(true);
        try {
          const saved = await putRules(next);
          setItems(saved);
          setError('');
          setUndo({ snapshot, message: `已删除「${removedLabel}」` });
          closeDraft();
        } catch (err) {
          setFormError(String(err?.message || err));
        } finally {
          setSaving(false);
        }
      };

      /* 恢复最近一次删除、移除收藏或更新前的规则快照 */
      const restoreUndo = async () => {
        if (!undo || saving) return;
        setSaving(true);
        try {
          setItems(await putRules(undo.snapshot));
          setUndo(null);
        } catch (err) {
          setError(String(err?.message || err));
        } finally {
          setSaving(false);
        }
      };

      /* 切换单条本地规则的启用与停用状态 */
      const toggleRuleEnabled = async index => {
        if (saving) return;
        const next = items.map((r, i) => (i === index ? { ...r, enabled: !isEnabled(r) } : r));
        setItems(next);
        try {
          setItems(await putRules(next));
          setError('');
        } catch (err) {
          setItems(items);
          setError(String(err?.message || err));
        }
      };

      /* 上移或下移调整规则拼接顺序 */
      const moveRule = async (fromIndex, toIndex) => {
        if (saving || fromIndex === toIndex || toIndex < 0 || toIndex >= items.length) return;
        const next = items.slice();
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        setItems(next);
        try {
          setItems(await putRules(next));
          setError('');
        } catch (err) {
          setItems(items);
          setError(String(err?.message || err));
        }
      };

      /* 将当前本地规则导出为 JSON 备份文件 */
      const exportRules = () => {
        const blob = new Blob([`${JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), rules: items }, null, 2)}\n`], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `dsh-prompt-hub-rules-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      };

      /* 从本地 JSON 文件增量导入不重复规则 */
      const importRules = async e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || saving) return;
        setSaving(true);
        setError('');
        try {
          const incoming = parseImportedRules(await file.text());
          const same = (a, b) => a.label.trim() === b.label.trim() && a.content.trim() === b.content.trim();
          const fresh = incoming.filter((r, i) => !items.some(x => same(x, r)) && incoming.findIndex(y => same(y, r)) === i);
          if (!fresh.length) { setNotice({ text: '规则均已存在，未重复导入' }); return; }
          setItems(await putRules([...items, ...fresh]));
          setNotice({ text: `已导入 ${fresh.length} 条规则` });
        } catch (err) {
          setError(`导入失败：${String(err?.message || err)}`);
        } finally {
          setSaving(false);
        }
      };

      /* 切换左侧视图（Hub 广场 / 全局规则 / 指定工作区） */
      const selectScope = id => {
        if (draftOpen && draft?.dirty && !window.confirm('当前编辑尚未保存，确定切换视图并放弃修改吗？')) return;
        setScope(id);
        if (draft) closeDraft();
        if (id === HUB_SCOPE && hub.status === 'idle') loadHub(false);
      };

      const hubUpdateCount = hub.items.filter(it => {
        const local = items.find(r => r?.source?.hubId === it.id);
        return hasHubUpdate(local, it);
      }).length;
      const globalActiveCount = items.filter(r => isGlobal(r) && isEnabled(r)).length;

      const nav = h('nav', { className: 'dshsv__nav', 'aria-label': 'Prompt Hub 导航' },
        h('div', { className: 'dshsv__nav-label is-first' }, '发现'),
        h('button', { type: 'button', className: 'dshsv__nav-item' + (isHubView ? ' is-active' : ''), onClick: () => selectScope(HUB_SCOPE) },
          h('span', { className: 'dshsv__nav-name' }, '规则广场'),
          h('span', { className: 'dshsv__nav-num' + (hubUpdateCount ? ' is-alert' : '') },
            hubUpdateCount ? `↑${hubUpdateCount}` : (hub.items.length ? String(hub.items.length) : ''))),
        h('div', { className: 'dshsv__nav-label' }, '我的规则'),
        h('button', { type: 'button', className: 'dshsv__nav-item' + (scope === '*' ? ' is-active' : ''), onClick: () => selectScope('*') },
          h('span', { className: 'dshsv__nav-name' }, '所有工作区'),
          h('span', { className: 'dshsv__nav-num' }, String(globalActiveCount))),
        h('div', { className: 'dshsv__nav-label' }, '工作区'),
        workspaces.length ? workspaces.map(w => {
          const own = items.filter(r => isDedicatedTo(r, w.id, w)).length;
          return h('button', { key: w.id, type: 'button', title: w.path, className: 'dshsv__nav-item' + (scope === w.id ? ' is-active' : ''), onClick: () => selectScope(w.id) },
            h('span', { className: 'dshsv__nav-name' }, w.title || w.path),
            h('span', { className: 'dshsv__nav-num' }, own ? `+${own}` : ''));
        }) : h('span', { className: 'dshsv__meta', style: { padding: '0 10px' } }, '暂无工作区'));

      const isNewMounted = draft?.target === '__new__';
      const isNewOpen = isNewMounted && draftOpen;
      const newDrawer = h('div', { className: 'dshsv__collapse' + (isNewOpen ? ' is-open' : '') },
        h('div', { className: 'dshsv__collapse-in' },
          isNewMounted && h(EditorForm, { draft, workspaces, saving, formError, onPatch: patch, onToggleId: toggleId, onSave: save, onCancel: closeDraft, isNew: true })));

      const list = entries.length ? entries.map(({ rule, index, key }, pos) => {
        const enabled = isEnabled(rule);
        const isEditMounted = draft?.target === key;
        const isEditOpen = isEditMounted && draftOpen;
        const isViewOpen = Boolean(expanded[key]) && !isEditOpen;
        const isOpen = isViewOpen || isEditOpen;
        const prevEntry = pos > 0 ? entries[pos - 1] : null;
        const nextEntry = pos < entries.length - 1 ? entries[pos + 1] : null;
        const hubMatch = rule.source?.hubId ? hub.items.find(it => it.id === rule.source.hubId) : null;
        const updatable = hasHubUpdate(rule, hubMatch);
        const tags = [];
        if (!isGlobal(rule)) tags.push('专属');
        else if (scope !== '*') tags.push('通用');
        if (rule.source?.hubId) tags.push(updatable ? 'Hub · 可更新' : 'Hub');
        const scopeTag = tags.length ? `· ${tags.join(' · ')}` : '';

        return h('div', { key, className: 'dshsv__row' + (!enabled ? ' is-off' : '') + (isOpen ? ' is-open' : '') },
          h('div', { className: 'dshsv__bar' },
            h('button', { type: 'button', className: 'dshsv__main-hit', 'aria-expanded': isOpen, onClick: () => (isEditOpen ? closeDraft() : toggleExpand(key)) },
              h('div', { className: 'dshsv__row-title' },
                h('span', { className: 'dshsv__chev' + (isOpen ? ' is-open' : '') }, '▸'),
                h('span', null, rule.label),
                scopeTag && h('span', { className: 'dshsv__tag' }, scopeTag)),
              !isOpen && h('div', { className: 'dshsv__sub' }, rule.content.replace(/\s+/g, ' '))),
            h('div', { className: 'dshsv__ops' },
              updatable && hubMatch && h('button', { type: 'button', className: 'dshsv__ghost is-strong', disabled: saving || Boolean(busyHubId), onClick: () => updateSubscribedRule(hubMatch, rule) }, busyHubId === hubMatch.id ? '更新中…' : '同步更新'),
              prevEntry && h('button', { type: 'button', className: 'dshsv__ghost', title: '上移', disabled: saving, onClick: () => moveRule(index, prevEntry.index) }, '↑'),
              nextEntry && h('button', { type: 'button', className: 'dshsv__ghost', title: '下移', disabled: saving, onClick: () => moveRule(index, nextEntry.index) }, '↓'),
              h('button', { type: 'button', className: 'dshsv__ghost', onClick: () => (isEditOpen ? closeDraft() : openEdit(rule, index, key)) }, isEditOpen ? '收起' : '编辑')),
            h('button', { type: 'button', role: 'switch', 'aria-checked': enabled, 'aria-label': enabled ? `停用「${rule.label}」` : `启用「${rule.label}」`, title: enabled ? '点击停用' : '点击启用', className: 'dshsv__switch' + (enabled ? ' is-on' : ''), onClick: () => toggleRuleEnabled(index) }, h('i', null))),
          h('div', { className: 'dshsv__collapse' + (isViewOpen ? ' is-open' : '') },
            h('div', { className: 'dshsv__collapse-in' },
              h('div', { className: 'dshsv__body' }, rule.content))),
          h('div', { className: 'dshsv__collapse' + (isEditOpen ? ' is-open' : '') },
            h('div', { className: 'dshsv__collapse-in' },
              isEditMounted && h(EditorForm, { draft, workspaces, saving, formError, onPatch: patch, onToggleId: toggleId, onSave: save, onCancel: closeDraft, onDelete: remove, isNew: false, sourceRule: rule }))));
      }) : !isNewOpen && h('div', { className: 'dshsv__empty' },
        status === 'loading'
          ? '正在读取…'
          : h('span', null, '暂无规则，可点击右上角「+ 添加规则」自建文本，或前往左侧',
              h('button', { type: 'button', className: 'dshsv__ghost is-strong', onClick: () => selectScope(HUB_SCOPE) }, '规则广场'),
              '收藏订阅。'));

      const rawPreview = activeEntries.map(({ rule }) => `【${rule.label}】${NL}${rule.content}`).join(NL + NL);
      const totalTokens = estimateTokens(rawPreview);
      const copyPreview = () => {
        if (!rawPreview || !navigator?.clipboard?.writeText) return;
        navigator.clipboard.writeText(rawPreview).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
      };

      const sectionTitle = scope === '*' ? '通用规则' : (current?.title || current?.path || '工作区');
      const canJump = (scope === '*' || isHubView) ? hostNav?.canBack : hostNav?.canOpenWorkspace;
      const jumpLabel = (scope === '*' || isHubView) ? '← 返回会话' : `进入 ${current?.title || '该工作区'} 会话 →`;
      const onJump = () => ((scope === '*' || isHubView) ? hostNav.backToSession() : hostNav.openWorkspaceSession(scope));

      return h('section', { className: 'dshsv', 'aria-label': 'DSH Prompt Hub' }, h('style', null, css),
        h(Boundary, null,
          h('div', { className: 'dshsv__wrap' },
            h('div', { className: 'dshsv__top' },
              h('h1', null, 'DSH Prompt Hub'),
              canJump && h('button', { type: 'button', className: 'dshsv__ghost', onClick: onJump }, jumpLabel)),
            h('div', { className: 'dshsv__grid' },
              nav,
              h('div', { style: { minWidth: 0 } },
                error && h('div', { className: 'dshsv__err' }, error),
                notice && h('div', { className: 'dshsv__notice' },
                  h('span', null, notice.text),
                  h('span', { style: { display: 'inline-flex', gap: '6px' } },
                    notice.actionLabel && h('button', { type: 'button', className: 'dshsv__ghost is-strong', onClick: notice.onAction }, notice.actionLabel),
                    h('button', { type: 'button', className: 'dshsv__ghost', onClick: () => setNotice(null) }, '关闭'))),
                undo && h('div', { className: 'dshsv__notice' },
                  h('span', null, undo.message),
                  h('span', { style: { display: 'inline-flex', gap: '6px' } },
                    h('button', { type: 'button', className: 'dshsv__ghost is-strong', disabled: saving, onClick: restoreUndo }, '撤销'),
                    h('button', { type: 'button', className: 'dshsv__ghost', onClick: () => setUndo(null) }, '忽略'))),
                isHubView
                  ? h(HubView, {
                      hubState: hub,
                      localRules: items,
                      saving,
                      busyHubId,
                      onRefresh: loadHub,
                      onToggleDetail: toggleHubDetail,
                      onSubscribe: subscribeHubItem,
                      onUpdateRule: updateSubscribedRule,
                      onUnsubscribe: unsubscribeHubRule,
                    })
                  : h('div', null,
                      h('div', { className: 'dshsv__head' },
                        h('div', { className: 'dshsv__head-left' },
                          h('h2', null, sectionTitle),
                          h('span', { className: 'dshsv__meta' }, `${activeEntries.length}/${entries.length} 生效 · ~${fmtTokens(totalTokens)} tok`)),
                        h('button', { type: 'button', className: 'dshsv__ghost is-strong', disabled: status !== 'ready' || isNewOpen, onClick: openNew }, '+ 添加规则')),
                      newDrawer,
                      h('div', null, list),
                      h('div', { className: 'dshsv__foot' },
                        h('input', { ref: fileRef, type: 'file', accept: '.json,application/json', style: { display: 'none' }, onChange: importRules }),
                        h('button', { type: 'button', className: 'dshsv__ghost', onClick: () => setPreviewOpen(v => !v) }, previewOpen ? '收起注入预览' : '预览最终注入文本'),
                        previewOpen && activeEntries.length > 0 && h('button', { type: 'button', className: 'dshsv__ghost', onClick: copyPreview }, copied ? '已复制' : '复制全文'),
                        h('span', null, '·'),
                        h('button', { type: 'button', className: 'dshsv__ghost', disabled: status !== 'ready' || saving, onClick: () => fileRef.current?.click() }, '导入预设'),
                        h('span', null, '·'),
                        h('button', { type: 'button', className: 'dshsv__ghost', disabled: !items.length, onClick: exportRules }, '导出 JSON')),
                      h('div', { className: 'dshsv__collapse' + (previewOpen ? ' is-open' : '') },
                        h('div', { className: 'dshsv__collapse-in' },
                          h('pre', { className: 'dshsv__preview' }, activeEntries.length ? rawPreview : '（当前无生效规则，不会注入任何内容）')))))))));
    }

    /* 侧边栏面板图标组件 */
    function Icon({ size = 20, active }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
        h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 3, stroke: active ? 'var(--dsw-alias-brand-primary,currentColor)' : 'currentColor', strokeWidth: 1.8 }),
        h('path', { d: 'M7 9h10M7 13h7M7 17h10', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }));
    }
    return {
      inject: ['slots'],
      /* 客户端插件挂载入口：注入宿主返回/工作区会话跳转能力并注册主视图插槽 */
      apply(ctx) {
        const readSvc = name => { try { return typeof ctx.get === 'function' ? ctx.get(name) : ctx[name]; } catch { return undefined; } };
        const hostNav = {
          get canBack() { return Boolean(readSvc('layout')?.selectPanel); },
          get canOpenWorkspace() { return Boolean(readSvc('uiWorkspace') || readSvc('layout')?.selectPanel); },
          backToSession: () => { readSvc('layout')?.selectPanel?.(null); },
          openWorkspaceSession: workspaceId => {
            const uiWorkspace = readSvc('uiWorkspace');
            const wsSnap = readSvc('workspaces')?.list?.getSnapshot?.();
            const wsItem = wsSnap?.items?.find?.(x => x.workspaceId === workspaceId);
            const archived = new Set(wsSnap?.archivedSessionIds ?? []);
            const activeIds = (wsItem?.sessionIds ?? []).filter(id => !archived.has(id));
            if (activeIds.length > 0 && typeof uiWorkspace?.openSession === 'function') uiWorkspace.openSession(activeIds[0]);
            else if (typeof uiWorkspace?.startSession === 'function') uiWorkspace.startSession(workspaceId);
            else readSvc('layout')?.selectPanel?.(null);
          },
        };
        function View() { return h(Boundary, null, h(Panel, { hostNav })); }
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: 'dsh-prompt-hub', order: 25, label: 'Prompt Hub' }, Icon));
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'dsh-prompt-hub' }, View));
      },
    };
  },
});

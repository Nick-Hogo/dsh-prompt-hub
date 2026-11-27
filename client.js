/*
 * DSH Prompt Hub 前端界面（方案 A · Linear 无框单线流）：
 * 左侧极简工作区导航（仅标专属规则增量），右侧零卡片框单线分割列表；
 * 常态仅展示标题摘要与启停开关，悬停渐进显露排序与原地编辑，低频导入导出与预览收于底部。
 *
 * 关联文件：
 * dsh-prompt-hub
 * ├─ client.js         ← 当前：规则管理界面
 * ├─ index.js          服务端：规则持久化、HTTP 接口、按工作区动态注入
 * └─ cordis.patch.yml  默认规则配置（首次启动的种子数据）
 */
window.__ModuleLoader__.load({
  id: 'dsh-prompt-hub',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const API = '/dsh-prompt-hub';
    const NL = String.fromCharCode(10);

    // 颜色变量带兜底值，自适应宿主亮色与暗色主题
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
.dshsv__nav-item{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;padding:6px 10px;border:0;border-radius:6px;background:none;color:${T.muted};text-align:left;cursor:pointer;transition:background .15s ease,color .15s ease}
.dshsv__nav-item:hover{color:${T.text};background:${T.hover}}
.dshsv__nav-item.is-active{color:${T.text};background:${T.surface2};font-weight:600}
.dshsv__nav-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshsv__nav-num{flex:none;font-size:12px;font-weight:400;color:${T.faint}}
.dshsv__head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding-bottom:10px;border-bottom:1px solid ${T.lineStrong}}
.dshsv__head-left{display:flex;align-items:baseline;flex-wrap:wrap;gap:10px;min-width:0}
.dshsv__head h2{margin:0;font-size:14px;font-weight:600}
.dshsv__meta{color:${T.muted};font-size:12px;font-weight:400}
.dshsv__ghost{padding:4px 8px;border:0;border-radius:6px;background:transparent;color:${T.muted};font-size:12px;cursor:pointer;transition:background .15s ease,color .15s ease}
.dshsv__ghost:hover:not(:disabled){background:${T.hover};color:${T.text}}
.dshsv__ghost:disabled{opacity:.38;cursor:not-allowed}
.dshsv__ghost.is-strong{color:${T.text};font-weight:600}
.dshsv__ghost.is-danger{color:${T.danger}}
.dshsv__primary{padding:5px 12px;border:0;border-radius:6px;background:${T.accent};color:${T.onAccent};font-size:12px;font-weight:600;cursor:pointer;transition:opacity .15s ease}
.dshsv__primary:disabled{opacity:.4;cursor:not-allowed}
.dshsv__collapse{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .22s cubic-bezier(.22,1,.36,1),opacity .18s ease}
.dshsv__collapse.is-open{grid-template-rows:1fr;opacity:1}
.dshsv__collapse-in{overflow:hidden;min-height:0}
.dshsv__row{padding:13px 4px;border-bottom:1px solid ${T.line};transition:opacity .18s ease}
.dshsv__row.is-off{opacity:.48}
.dshsv__bar{display:flex;align-items:center;gap:10px}
.dshsv__main-hit{flex:1;min-width:0;padding:0;border:0;background:none;text-align:left;cursor:pointer}
.dshsv__row-title{display:flex;align-items:center;gap:6px;font-size:13.5px;font-weight:500}
.dshsv__chev{display:inline-block;flex:none;width:12px;color:${T.faint};transition:transform .18s cubic-bezier(.22,1,.36,1),color .18s ease}
.dshsv__chev.is-open{transform:rotate(90deg);color:${T.text}}
.dshsv__tag{color:${T.faint};font-size:12px;font-weight:400}
.dshsv__sub{margin:3px 0 0 18px;color:${T.muted};font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshsv__ops{display:flex;align-items:center;gap:2px;opacity:0;transition:opacity .15s ease}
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
.dshsv__edit-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px}
.dshsv__foot{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding-top:14px;color:${T.faint};font-size:12px}
.dshsv__preview{margin:10px 0 0;padding:12px 14px;border-radius:8px;background:${T.surface};color:${T.muted};white-space:pre-wrap;line-height:1.65;font-size:12.5px}
.dshsv__notice{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid ${T.line};font-size:12px;color:${T.muted}}
.dshsv__err{padding:8px 0;color:${T.danger};font-size:12px}
.dshsv__empty{padding:28px 0;color:${T.faint};font-size:12.5px}
@media(prefers-reduced-motion:reduce){.dshsv__collapse,.dshsv__chev,.dshsv__row,.dshsv__switch,.dshsv__switch i,.dshsv__ops{transition:none!important}}`;

    const isGlobal = r => !Array.isArray(r.workspaces) || !r.workspaces.length || r.workspaces.includes('*');
    const isEnabled = r => r.enabled !== false;
    const isDedicatedTo = (r, id, ws) => !isGlobal(r) && Array.isArray(r.workspaces) && (r.workspaces.includes(id) || Boolean(ws && (r.workspaces.includes(ws.path) || (ws.title && r.workspaces.includes(ws.title)))));
    const appliesTo = (r, scope, ws) => (scope === '*' ? isGlobal(r) : isGlobal(r) || isDedicatedTo(r, scope, ws));
    const estimateTokens = text => {
      if (!text) return 0;
      let cjk = 0;
      for (let i = 0; i < text.length; i += 1) { if (text.charCodeAt(i) > 0x7f) cjk += 1; }
      return Math.max(1, Math.round(cjk * 0.65 + (text.length - cjk) * 0.28));
    };
    const fmtTokens = n => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

    const fetchState = async () => {
      const res = await fetch(`${API}/state`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`读取配置失败（HTTP ${res.status}）`);
      return res.json();
    };
    const putRules = async rules => {
      const res = await fetch(`${API}/rules`, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rules }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `保存失败（HTTP ${res.status}）`);
      return Array.isArray(data?.rules) ? data.rules : rules;
    };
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

    class Boundary extends React.Component {
      constructor(p) { super(p); this.state = { error: null }; }
      static getDerivedStateFromError(error) { return { error }; }
      render() {
        if (!this.state.error) return this.props.children;
        return h('div', { className: 'dshsv__wrap' }, h('div', { className: 'dshsv__err' }, '界面渲染出错：', String(this.state.error?.message || this.state.error)));
      }
    }

    /* 无框极简就地编辑区（下划线标题 + 轻底文本框 + 行内二段删除） */
    function EditorForm({ draft, workspaces, saving, formError, onPatch, onToggleId, onSave, onCancel, onDelete, isNew }) {
      const [confirmDel, setConfirmDel] = React.useState(false);
      const ids = Array.isArray(draft.ids) ? draft.ids : [];
      const knownSet = new Set(workspaces.map(w => w.id));
      const ghostIds = ids.filter(id => !knownSet.has(id));
      const valid = Boolean(draft.label.trim() && draft.content.trim() && (draft.all || ids.length));
      const onKeyDown = e => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && valid && !saving) { e.preventDefault(); onSave(); }
        if (e.key === 'Escape' && !saving) { e.preventDefault(); onCancel(); }
      };
      return h('div', { className: 'dshsv__edit' + (isNew ? ' is-new' : ''), onKeyDown },
        formError && h('div', { className: 'dshsv__err' }, formError),
        h('input', { className: 'dshsv__title-in', value: draft.label, disabled: saving, onChange: e => onPatch({ label: e.target.value }), placeholder: '规则名称（如：代码审查规范）' }),
        h('textarea', { className: 'dshsv__text-in', value: draft.content, disabled: saving, onChange: e => onPatch({ content: e.target.value }), placeholder: '填写希望模型遵守的要求（Cmd/Ctrl + Enter 保存，Esc 取消）' }),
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

    function Panel({ hostNav }) {
      const [items, setItems] = React.useState([]);
      const [workspaces, setWorkspaces] = React.useState([]);
      const [status, setStatus] = React.useState('loading');
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [formError, setFormError] = React.useState('');
      const [saving, setSaving] = React.useState(false);
      const [scope, setScope] = React.useState('*');
      const [expanded, setExpanded] = React.useState({});
      const [draft, setDraft] = React.useState(null);
      const [draftOpen, setDraftOpen] = React.useState(false);
      const [previewOpen, setPreviewOpen] = React.useState(false);
      const [undo, setUndo] = React.useState(null);
      const [copied, setCopied] = React.useState(false);
      const closeTimer = React.useRef(null);
      const fileRef = React.useRef(null);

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
          })
          .catch(err => {
            if (!live) return;
            setError(String(err?.message || err));
            setStatus('failed');
          });
        return () => { live = false; clearTimeout(closeTimer.current); };
      }, []);

      const current = workspaces.find(w => w.id === scope);
      const entries = items.map((rule, index) => ({ rule, index, key: rule.id || `idx_${index}` })).filter(e => appliesTo(e.rule, scope, current));
      const activeEntries = entries.filter(e => isEnabled(e.rule));

      const startDraft = next => {
        clearTimeout(closeTimer.current);
        setFormError('');
        setDraft(next);
        setDraftOpen(false);
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setDraftOpen(true));
        else setDraftOpen(true);
      };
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

      const save = async () => {
        if (!draft || saving) return;
        const ids = Array.isArray(draft.ids) ? draft.ids : [];
        if (!draft.label.trim() || !draft.content.trim() || (!draft.all && !ids.length)) return;
        const base = draft.index !== null && items[draft.index]?.id ? { id: items[draft.index].id } : {};
        const rule = { ...base, label: draft.label.trim(), content: draft.content.trim(), workspaces: draft.all ? ['*'] : ids.slice(), enabled: draft.enabled !== false };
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
          setUndo({ snapshot, label: removedLabel });
          closeDraft();
        } catch (err) {
          setFormError(String(err?.message || err));
        } finally {
          setSaving(false);
        }
      };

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
          if (!fresh.length) { setNotice('规则均已存在，未重复导入'); return; }
          setItems(await putRules([...items, ...fresh]));
          setNotice(`已导入 ${fresh.length} 条规则`);
        } catch (err) {
          setError(`导入失败：${String(err?.message || err)}`);
        } finally {
          setSaving(false);
        }
      };

      const selectScope = id => {
        if (draftOpen && draft?.dirty && !window.confirm('当前编辑尚未保存，确定切换工作区并放弃修改吗？')) return;
        setScope(id);
        if (draft) closeDraft();
      };

      const globalActiveCount = items.filter(r => isGlobal(r) && isEnabled(r)).length;
      const nav = h('nav', { className: 'dshsv__nav', 'aria-label': '选择工作区' },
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
        const scopeTag = !isGlobal(rule) ? '· 专属' : (scope !== '*' ? '· 通用' : '');

        return h('div', { key, className: 'dshsv__row' + (!enabled ? ' is-off' : '') + (isOpen ? ' is-open' : '') },
          h('div', { className: 'dshsv__bar' },
            h('button', { type: 'button', className: 'dshsv__main-hit', 'aria-expanded': isOpen, onClick: () => (isEditOpen ? closeDraft() : toggleExpand(key)) },
              h('div', { className: 'dshsv__row-title' },
                h('span', { className: 'dshsv__chev' + (isOpen ? ' is-open' : '') }, '▸'),
                h('span', null, rule.label),
                scopeTag && h('span', { className: 'dshsv__tag' }, scopeTag)),
              !isOpen && h('div', { className: 'dshsv__sub' }, rule.content.replace(/\s+/g, ' '))),
            h('div', { className: 'dshsv__ops' },
              prevEntry && h('button', { type: 'button', className: 'dshsv__ghost', title: '上移', disabled: saving, onClick: () => moveRule(index, prevEntry.index) }, '↑'),
              nextEntry && h('button', { type: 'button', className: 'dshsv__ghost', title: '下移', disabled: saving, onClick: () => moveRule(index, nextEntry.index) }, '↓'),
              h('button', { type: 'button', className: 'dshsv__ghost', onClick: () => (isEditOpen ? closeDraft() : openEdit(rule, index, key)) }, isEditOpen ? '收起' : '编辑')),
            h('button', { type: 'button', role: 'switch', 'aria-checked': enabled, 'aria-label': enabled ? `停用「${rule.label}」` : `启用「${rule.label}」`, title: enabled ? '点击停用' : '点击启用', className: 'dshsv__switch' + (enabled ? ' is-on' : ''), onClick: () => toggleRuleEnabled(index) }, h('i', null))),
          h('div', { className: 'dshsv__collapse' + (isViewOpen ? ' is-open' : '') },
            h('div', { className: 'dshsv__collapse-in' },
              h('div', { className: 'dshsv__body' }, rule.content))),
          h('div', { className: 'dshsv__collapse' + (isEditOpen ? ' is-open' : '') },
            h('div', { className: 'dshsv__collapse-in' },
              isEditMounted && h(EditorForm, { draft, workspaces, saving, formError, onPatch: patch, onToggleId: toggleId, onSave: save, onCancel: closeDraft, onDelete: remove, isNew: false }))));
      }) : !isNewOpen && h('div', { className: 'dshsv__empty' }, status === 'loading' ? '正在读取…' : '暂无规则，点击右上角「+ 添加规则」创建。');

      const rawPreview = activeEntries.map(({ rule }) => `【${rule.label}】${NL}${rule.content}`).join(NL + NL);
      const totalTokens = estimateTokens(rawPreview);
      const copyPreview = () => {
        if (!rawPreview || !navigator?.clipboard?.writeText) return;
        navigator.clipboard.writeText(rawPreview).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
      };

      const sectionTitle = scope === '*' ? '通用规则' : (current?.title || current?.path || '工作区');
      const canJump = scope === '*' ? hostNav?.canBack : hostNav?.canOpenWorkspace;
      const jumpLabel = scope === '*' ? '← 返回会话' : `进入 ${current?.title || '该工作区'} 会话 →`;
      const onJump = () => (scope === '*' ? hostNav.backToSession() : hostNav.openWorkspaceSession(scope));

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
                notice && h('div', { className: 'dshsv__notice' }, h('span', null, notice), h('button', { type: 'button', className: 'dshsv__ghost', onClick: () => setNotice('') }, '关闭')),
                undo && h('div', { className: 'dshsv__notice' },
                  h('span', null, `已删除「${undo.label}」`),
                  h('span', { style: { display: 'inline-flex', gap: '6px' } },
                    h('button', { type: 'button', className: 'dshsv__ghost is-strong', disabled: saving, onClick: restoreUndo }, '撤销'),
                    h('button', { type: 'button', className: 'dshsv__ghost', onClick: () => setUndo(null) }, '忽略'))),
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
                    h('pre', { className: 'dshsv__preview' }, activeEntries.length ? rawPreview : '（当前无生效规则，不会注入任何内容）'))))))));
    }

    function Icon({ size = 20, active }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
        h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 3, stroke: active ? 'var(--dsw-alias-brand-primary,currentColor)' : 'currentColor', strokeWidth: 1.8 }),
        h('path', { d: 'M7 9h10M7 13h7M7 17h10', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }));
    }
    return {
      inject: ['slots'],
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

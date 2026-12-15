/*
 * 提示词工坊（dsh-prompt-hub）前端界面：
 * 1. 主面板采用职责正交的顶部三标签页架构：
 *    - 「工作区」（使用态）：纯工作区导航（所有工作区 / 未分组 / 各项目），专注当前工作区生效规则、从规则库选用与注入预览；
 *    - 「规则库」（资产态）：全宽统一管理全部自建与收藏规则，支持来源筛选、适用范围分配、远端更新同步与导入导出；
 *    - 「发现」（市场态）：双列卡片网格浏览社区规则，单行折叠标签筛选，支持卡片直接收藏与弹窗预览全文。
 * 2. 对话输入框下方快捷选择器（conversation.input.left）：不离开会话即可按当前工作区勾选启用或取消部分系统提示词。
 *
 * 关联文件：
 * dsh-prompt-hub
 * ├─ client.js         ← 当前：三标签页主管理面板 + 对话输入框下方快捷提示词开关弹层
 * ├─ index.js          服务端：本地规则持久化、工作区局部排除、Hub 摘要/详情代理缓存与动态注入
 * ├─ cordis.patch.yml  默认规则配置（首次启动的种子数据）
 * └─ hub/dist/         GitHub Pages 静态分发源与本地离线兜底源
 */
window.__ModuleLoader__.load({
  id: '@nick-hugo/dsh-prompt-hub',
  factory(require) {
    const React = require('react');
    let createPortal = null;
    try { createPortal = require('react-dom')?.createPortal || null; } catch {}
    const h = React.createElement;
    const API = '/dsh-prompt-hub';
    const UNGROUPED_ID = '__ungrouped__';
    const UNGROUPED_WS = { id: UNGROUPED_ID, path: '未绑定项目目录的临时或日常会话', title: '未分组' };
    const STYLE_ID = 'dsh-prompt-hub-style';
    const NL = String.fromCharCode(10);

    const T = {
      bg: 'var(--dsw-alias-bg-base,#fff)',
      popupBg: 'var(--dsw-specific-popup-bg,var(--dsw-alias-bg-base,#fff))',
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

    // 字阶严格对齐 DSH 原生规范：主标题 20/28(500)、导航与条目标题 14/20(500)、正文摘要 13/20、辅助元信息 12/18
    const css = `
.dshsv{box-sizing:border-box;height:100%;overflow:auto;background:${T.bg};color:${T.text};font-size:13px;line-height:20px;-webkit-font-smoothing:antialiased}
.dshsv *,.dshsv *::before,.dshsv *::after,.dshsv-pop *,.dshsv-pop *::before,.dshsv-pop *::after,.dshsv-modal *,.dshsv-modal *::before,.dshsv-modal *::after{box-sizing:border-box}
.dshsv button,.dshsv input,.dshsv textarea,.dshsv-pop button,.dshsv-pop input,.dshsv-modal button{font:inherit;color:inherit}
.dshsv__wrap{max-width:940px;margin:0 auto;padding:28px clamp(20px,4vw,44px) 64px}
.dshsv__top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px}
.dshsv__top h1{margin:0;font-size:20px;font-weight:500;line-height:28px}
.dshsv__tabs{display:flex;align-items:center;gap:24px;margin-bottom:28px;border-bottom:1px solid ${T.line}}
.dshsv__tab{position:relative;display:inline-flex;align-items:center;gap:6px;padding:8px 2px 11px;border:0;background:none;color:${T.muted};font-size:14px;font-weight:400;line-height:20px;cursor:pointer;transition:color .15s ease}
.dshsv__tab:hover{color:${T.text}}
.dshsv__tab.is-active{color:${T.text};font-weight:500}
.dshsv__tab.is-active::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:2px;border-radius:2px;background:${T.accent}}
.dshsv__tab-badge{padding:0 6px;border-radius:99px;background:${T.surface2};color:${T.muted};font-size:12px;font-weight:500;line-height:18px}
.dshsv__tab-badge.is-alert{background:${T.accent};color:${T.onAccent}}
.dshsv__grid{display:grid;grid-template-columns:180px minmax(0,1fr);gap:32px;align-items:start}
@media(max-width:720px){.dshsv__wrap{padding:20px 16px 48px}.dshsv__grid{grid-template-columns:1fr;gap:20px}}
.dshsv__nav{display:flex;flex-direction:column;gap:2px}
.dshsv__nav-sep{height:1px;margin:8px 10px;background:${T.line}}
.dshsv__nav-item{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;padding:7px 12px;border:0;border-radius:8px;background:none;color:${T.muted};font-size:14px;font-weight:400;line-height:20px;text-align:left;cursor:pointer;transition:background .15s ease,color .15s ease}
.dshsv__nav-item:hover{color:${T.text};background:${T.hover}}
.dshsv__nav-item.is-active{color:${T.text};background:${T.surface2};font-weight:500}
.dshsv__nav-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshsv__nav-num{flex:none;font-size:12px;line-height:18px;font-weight:400;color:${T.faint}}
.dshsv__head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;padding-bottom:12px;border-bottom:1px solid ${T.lineStrong}}
.dshsv__head-left{display:flex;align-items:baseline;flex-wrap:wrap;gap:10px;min-width:0}
.dshsv__head h2{margin:0;font-size:14px;font-weight:500;line-height:22px}
.dshsv__meta{color:${T.faint};font-size:12px;line-height:18px;font-weight:400}
.dshsv__ghost{display:inline-flex;align-items:center;padding:5px 9px;border:0;border-radius:6px;background:transparent;color:${T.muted};font-size:13px;line-height:18px;text-decoration:none;cursor:pointer;transition:background .15s ease,color .15s ease}
.dshsv__ghost:hover:not(:disabled){background:${T.hover};color:${T.text}}
.dshsv__ghost:disabled{opacity:.38;cursor:not-allowed}
.dshsv__ghost.is-strong{color:${T.text};font-weight:500}
.dshsv__ghost.is-danger{color:${T.danger}}
.dshsv__primary{padding:6px 13px;border:0;border-radius:6px;background:${T.accent};color:${T.onAccent};font-size:13px;line-height:18px;font-weight:500;cursor:pointer;transition:opacity .15s ease}
.dshsv__primary:disabled{opacity:.4;cursor:not-allowed}
.dshsv__toolbar{display:flex;align-items:center;gap:8px;padding:0 0 12px}
.dshsv__tagbar{display:flex;align-items:flex-start;gap:8px;padding:0 0 16px}
.dshsv__tags{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:6px;max-height:28px;overflow:hidden}
.dshsv__tags.is-open{max-height:none;overflow:visible}
.dshsv__pill{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 11px;border:1px solid transparent;border-radius:99px;background:${T.surface};color:${T.muted};font-size:12px;line-height:18px;white-space:nowrap;cursor:pointer;transition:background .15s ease,color .15s ease}
.dshsv__pill:hover{color:${T.text};background:${T.surface2}}
.dshsv__pill.is-on{background:${T.accent};color:${T.onAccent};font-weight:500}
.dshsv__pill-cnt{opacity:.68;font-size:12px}
.dshsv__tag-more{display:inline-flex;align-items:center;flex:none;height:28px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:${T.muted};font-size:12px;line-height:18px;white-space:nowrap;cursor:pointer;transition:background .15s ease,color .15s ease}
.dshsv__tag-more:hover{background:${T.hover};color:${T.text}}
.dshsv__search-wrap{position:relative;flex:1 1 auto;min-width:140px;display:flex;align-items:center}
.dshsv__search-ico{position:absolute;left:10px;color:${T.faint};pointer-events:none;display:inline-flex}
.dshsv__search{width:100%;height:32px;padding:0 10px 0 32px;border:1px solid ${T.lineStrong};border-radius:8px;background:${T.surface};font-size:13px;line-height:20px;outline:none;transition:border-color .15s ease,background .15s ease}
.dshsv__search:focus{border-color:${T.accent};background:${T.bg}}
.dshsv__bar-btn{display:inline-flex;align-items:center;gap:5px;flex:none;height:32px;padding:0 12px;border:1px solid ${T.lineStrong};border-radius:8px;background:${T.bg};color:${T.muted};font-size:13px;line-height:20px;font-weight:400;white-space:nowrap;text-decoration:none;cursor:pointer;transition:background .15s ease,color .15s ease,border-color .15s ease}
.dshsv__bar-btn:hover:not(:disabled){background:${T.hover};color:${T.text}}
.dshsv__bar-btn:disabled{opacity:.42;cursor:not-allowed}
.dshsv__bar-btn.is-on{border-color:${T.accent};background:${T.accent};color:${T.onAccent};font-weight:500}
.dshsv__bar-btn.is-strong{color:${T.text};font-weight:500}
@media(max-width:600px){.dshsv__toolbar{flex-wrap:wrap}.dshsv__search-wrap{flex:1 1 100%}}
.dshsv__picker{margin:10px 0 4px;padding:12px 14px;border:1px solid ${T.line};border-radius:10px;background:${T.surface}}
.dshsv__picker-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:12px;line-height:18px;color:${T.muted}}
.dshsv__picker-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:7px 4px;border-top:1px solid ${T.line}}
.dshsv__picker-row:first-of-type{border-top:0}
.dshsv-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
@media(max-width:680px){.dshsv-cards{grid-template-columns:1fr}}
.dshsv-card{display:flex;flex-direction:column;justify-content:space-between;gap:12px;padding:16px;border:1px solid ${T.lineStrong};border-radius:12px;background:${T.bg};transition:border-color .16s ease,background .16s ease,box-shadow .16s ease}
.dshsv-card:hover{background:${T.surface};box-shadow:0 4px 16px rgba(0,0,0,.05)}
.dshsv-card.is-collected{background:${T.surface}}
.dshsv-card__top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.dshsv-card__head-btn{flex:1;min-width:0;padding:0;border:0;background:none;text-align:left;cursor:pointer}
.dshsv-card__title{font-size:14px;font-weight:500;line-height:20px;color:${T.text};margin-bottom:3px;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}
.dshsv-card__meta{font-size:12px;line-height:18px;color:${T.faint};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshsv-card__actions{display:inline-flex;align-items:center;gap:6px;flex:none}
.dshsv-card__fav{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border:1px solid ${T.lineStrong};border-radius:99px;background:${T.bg};color:${T.text};font-size:12px;line-height:18px;font-weight:500;cursor:pointer;transition:background .15s ease,border-color .15s ease,color .15s ease}
.dshsv-card__fav:hover:not(:disabled){background:${T.hover};border-color:${T.text}}
.dshsv-card__fav:disabled{opacity:.45;cursor:not-allowed}
.dshsv-card__fav.is-on{border-color:transparent;background:${T.surface2};color:${T.text}}
.dshsv-card__fav.is-on:hover:not(:disabled){background:${T.hover};border-color:${T.lineStrong}}
.dshsv-card__body-btn{display:block;width:100%;flex:1;padding:0;border:0;background:none;text-align:left;cursor:pointer}
.dshsv-card__summary{margin:0;color:${T.muted};font-size:13px;line-height:20px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:40px}
.dshsv-card__foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:10px;border-top:1px solid ${T.line}}
.dshsv-card__tags{display:flex;flex-wrap:wrap;gap:5px;min-width:0;overflow:hidden}
.dshsv-card__tag{padding:2px 8px;border:0;border-radius:5px;background:${T.surface2};color:${T.muted};font-size:12px;line-height:18px;cursor:pointer;transition:color .15s ease}
.dshsv-card__tag:hover{color:${T.text}}
.dshsv-card__more{flex:none;padding:2px 4px;border:0;background:none;color:${T.muted};font-size:12px;line-height:18px;cursor:pointer;transition:color .15s ease}
.dshsv-card__more:hover{color:${T.text}}
.dshsv-modal-mask{position:fixed;inset:0;z-index:9998;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.38);backdrop-filter:blur(2px)}
.dshsv-modal{width:100%;max-width:640px;max-height:min(80vh,680px);display:flex;flex-direction:column;border:1px solid ${T.lineStrong};border-radius:14px;background:${T.popupBg};color:${T.text};box-shadow:0 20px 48px rgba(0,0,0,.22);overflow:hidden}
.dshsv-modal__head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 20px 14px;border-bottom:1px solid ${T.line}}
.dshsv-modal__title{margin:0 0 4px;font-size:16px;font-weight:500;line-height:24px}
.dshsv-modal__meta{font-size:12px;line-height:18px;color:${T.faint}}
.dshsv-modal__body{flex:1;overflow-y:auto;padding:16px 20px}
.dshsv-modal__sum{margin:0 0 12px;padding:10px 12px;border-radius:8px;background:${T.surface};color:${T.muted};font-size:13px;line-height:20px}
.dshsv-modal__pre{margin:0;padding:14px;border:1px solid ${T.line};border-radius:8px;background:${T.surface};color:${T.text};white-space:pre-wrap;word-break:break-word;font:inherit;font-size:13px;line-height:1.72}
.dshsv-modal__foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:12px 20px;border-top:1px solid ${T.line};background:${T.surface}}
.dshsv__collapse{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .22s cubic-bezier(.22,1,.36,1),opacity .18s ease}
.dshsv__collapse.is-open{grid-template-rows:1fr;opacity:1}
.dshsv__collapse-in{overflow:hidden;min-height:0}
.dshsv__row{padding:14px 4px;border-bottom:1px solid ${T.line};transition:opacity .18s ease}
.dshsv__row.is-off{opacity:.5}
.dshsv__bar{display:flex;align-items:center;gap:10px}
.dshsv__main-hit{flex:1;min-width:0;padding:0;border:0;background:none;text-align:left;cursor:pointer}
.dshsv__row-title{display:flex;align-items:center;flex-wrap:wrap;gap:8px;font-size:14px;font-weight:500;line-height:20px}
.dshsv__chev{display:inline-block;flex:none;width:12px;color:${T.faint};transition:transform .18s cubic-bezier(.22,1,.36,1),color .18s ease}
.dshsv__chev.is-open{transform:rotate(90deg);color:${T.text}}
.dshsv__tag{color:${T.faint};font-size:12px;line-height:18px;font-weight:400}
.dshsv__sub{margin:4px 0 0 20px;color:${T.muted};font-size:13px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshsv__ops{display:flex;align-items:center;gap:2px;opacity:0;transition:opacity .15s ease}
.dshsv__row:hover .dshsv__ops,.dshsv__row:focus-within .dshsv__ops,.dshsv__row.is-open .dshsv__ops{opacity:1}
@media(hover:none){.dshsv__ops{opacity:1}}
.dshsv__switch{position:relative;flex:none;width:32px;height:18px;padding:0;border:0;border-radius:99px;background:${T.surface2};cursor:pointer;transition:background .18s ease}
.dshsv__switch.is-on{background:${T.accent}}
.dshsv__switch i{position:absolute;top:3px;left:3px;width:12px;height:12px;border-radius:50%;background:${T.bg};transition:transform .18s cubic-bezier(.22,1,.36,1)}
.dshsv__switch.is-on i{transform:translateX(14px);background:${T.onAccent}}
.dshsv__body{padding:10px 8px 4px 20px;color:${T.muted};white-space:pre-wrap;line-height:1.72;font-size:13px}
.dshsv__edit{padding:12px 4px 6px 20px}
.dshsv__edit.is-new{padding:14px 4px 16px;border-bottom:1px solid ${T.line}}
.dshsv__title-in{width:100%;border:0;border-bottom:1px solid ${T.lineStrong};padding:6px 0;background:transparent;font-size:14px;font-weight:500;line-height:22px;outline:none;margin-bottom:10px}
.dshsv__text-in{width:100%;min-height:116px;border:1px solid ${T.line};border-radius:8px;padding:10px 12px;background:${T.surface};font-size:13px;line-height:1.68;resize:vertical;outline:none}
.dshsv__text-in:focus{border-color:${T.lineStrong};background:${T.bg}}
.dshsv__scope{display:flex;align-items:center;flex-wrap:wrap;gap:14px;margin:10px 0;font-size:13px;line-height:20px;color:${T.muted}}
.dshsv__scope label{display:inline-flex;align-items:center;gap:5px;cursor:pointer}
.dshsv__chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.dshsv__chip{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:99px;background:${T.surface};color:${T.muted};font-size:12px;line-height:18px;cursor:pointer}
.dshsv__chip.is-on{background:${T.surface2};color:${T.text};font-weight:500}
.dshsv__hint{margin:6px 0 8px;color:${T.faint};font-size:12px;line-height:18px}
.dshsv__edit-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:10px}
.dshsv__foot{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding-top:16px;color:${T.faint};font-size:12px;line-height:18px}
.dshsv__preview{margin:10px 0 0;padding:12px 14px;border-radius:8px;background:${T.surface};color:${T.muted};white-space:pre-wrap;line-height:1.68;font-size:13px}
.dshsv__notice{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;margin-bottom:10px;border-bottom:1px solid ${T.line};font-size:13px;line-height:20px;color:${T.muted}}
.dshsv__err{padding:8px 0;color:${T.danger};font-size:13px;line-height:20px}
.dshsv__empty{padding:32px 0;color:${T.faint};font-size:13px;line-height:20px}
.dshsv-trig{display:inline-flex;align-items:center;gap:4px;height:28px;max-width:180px;padding:0 6px 0 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:${T.muted};font:inherit;font-size:13px;font-weight:500;line-height:20px;cursor:pointer;outline:none;transition:background .12s ease,color .12s ease}
.dshsv-trig:hover,.dshsv-trig.is-open{background:${T.hover};color:${T.text}}
.dshsv-trig__icon{display:inline-flex;flex:none}
.dshsv-trig__label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dshsv-trig__chev{display:inline-flex;flex:none;color:${T.faint};transition:transform .12s ease}
.dshsv-trig__chev.is-open{transform:rotate(180deg)}
.dshsv-pop{position:fixed;z-index:9999;width:320px;max-width:calc(100vw - 24px);border:1px solid ${T.lineStrong};border-radius:10px;background:${T.popupBg};color:${T.text};box-shadow:0 10px 30px rgba(0,0,0,.14);font-size:13px;line-height:20px;-webkit-font-smoothing:antialiased;overflow:hidden}
.dshsv-pop__head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 12px;border-bottom:1px solid ${T.line}}
.dshsv-pop__title{font-weight:500;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshsv-pop__meta{color:${T.faint};font-size:12px;flex:none}
.dshsv-pop__search{padding:6px 10px;border-bottom:1px solid ${T.line}}
.dshsv-pop__search input{width:100%;padding:5px 8px;border:1px solid ${T.line};border-radius:6px;background:${T.surface};font-size:12px;outline:none}
.dshsv-pop__search input:focus{border-color:${T.lineStrong};background:${T.bg}}
.dshsv-pop__list{max-height:260px;overflow-y:auto;padding:4px}
.dshsv-pop__sec{padding:6px 8px 3px;font-size:12px;color:${T.faint}}
.dshsv-pop__item{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;border-radius:6px;background:none;text-align:left;cursor:pointer;transition:background .12s ease}
.dshsv-pop__item:hover:not(:disabled){background:${T.hover}}
.dshsv-pop__item:disabled{opacity:.5;cursor:not-allowed}
.dshsv-pop__box{display:inline-flex;align-items:center;justify-content:center;flex:none;width:15px;height:15px;border:1.5px solid ${T.lineStrong};border-radius:4px;background:transparent;color:transparent;font-size:10px;font-weight:700;transition:background .12s ease,border-color .12s ease,color .12s ease}
.dshsv-pop__box.is-on{border-color:${T.accent};background:${T.accent};color:${T.onAccent}}
.dshsv-pop__name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
.dshsv-pop__item.is-off .dshsv-pop__name{color:${T.muted}}
.dshsv-pop__badge{flex:none;color:${T.faint};font-size:12px}
.dshsv-pop__empty{padding:18px 12px;text-align:center;color:${T.faint};font-size:12px}
.dshsv-pop__foot{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;border-top:1px solid ${T.line};background:${T.surface};font-size:12px;color:${T.muted}}
@media(prefers-reduced-motion:reduce){.dshsv__collapse,.dshsv__chev,.dshsv__row,.dshsv__switch,.dshsv__switch i,.dshsv__ops,.dshsv-trig__chev{transition:none!important}}`;

    /* 确保全局样式表挂载至 document.head，使未打开主面板时的对话输入栏组件同样具备样式 */
    function ensureStyleMounted() {
      if (typeof document === 'undefined' || !document.head) return;
      if (document.getElementById(STYLE_ID)) return;
      const tag = document.createElement('style');
      tag.id = STYLE_ID;
      tag.textContent = css;
      document.head.appendChild(tag);
    }

    /* 模块级共享状态总线：确保对话输入栏快捷开关与主管理面板之间实时同步规则与目标工作区 */
    const sharedBus = {
      rules: null,
      workspaces: null,
      pendingScope: null,
      listeners: new Set(),
      publish(nextRules, nextWorkspaces) {
        if (Array.isArray(nextRules)) this.rules = nextRules;
        if (Array.isArray(nextWorkspaces)) this.workspaces = nextWorkspaces;
        this.listeners.forEach(fn => { try { fn(); } catch {} });
      },
      subscribe(fn) {
        this.listeners.add(fn);
        return () => { this.listeners.delete(fn); };
      },
    };

    /* 判断规则是否为来自发现市场的收藏规则 */
    const isFavorite = r => Boolean(r?.source?.hubId);
    /* 判断规则是否作用于所有工作区 */
    const isGlobal = r => !Array.isArray(r.workspaces) || !r.workspaces.length || r.workspaces.includes('*');
    /* 判断规则主开关是否处于启用状态 */
    const isEnabled = r => r.enabled !== false;
    /* 判断规则是否专属绑定到给定工作区 */
    const isDedicatedTo = (r, id, ws) => !isGlobal(r) && Array.isArray(r.workspaces) && (r.workspaces.includes(id) || Boolean(ws && id !== UNGROUPED_ID && (r.workspaces.includes(ws.path) || (ws.title && r.workspaces.includes(ws.title)))));
    /* 判断规则是否在特定工作区被局部排除停用 */
    const isDisabledInWorkspace = (r, id, ws) => {
      if (!Array.isArray(r.disabledWorkspaces) || !r.disabledWorkspaces.length) return false;
      if (r.disabledWorkspaces.includes(id)) return true;
      return Boolean(ws && id !== UNGROUPED_ID && (r.disabledWorkspaces.includes(ws.path) || (ws.title && r.disabledWorkspaces.includes(ws.title))));
    };
    /* 判断规则在给定具体工作区（含未分组）是否实际生效注入 */
    const isEffectiveInWorkspace = (r, id, ws) => {
      if (!isEnabled(r) || isDisabledInWorkspace(r, id, ws)) return false;
      return isGlobal(r) || isDedicatedTo(r, id, ws);
    };
    /* 在指定具体工作区（含未分组）内切换单条规则的启用/取消状态，不破坏其它工作区配置 */
    const toggleRuleInWorkspace = (r, wsId, ws) => {
      const matchKey = k => k === wsId || Boolean(ws && wsId !== UNGROUPED_ID && (k === ws.path || (ws.title && k === ws.title)));
      const cleanDisabled = Array.isArray(r.disabledWorkspaces) ? r.disabledWorkspaces.filter(k => !matchKey(k)) : [];

      if (isEffectiveInWorkspace(r, wsId, ws)) {
        if (isGlobal(r)) {
          return { ...r, disabledWorkspaces: [...cleanDisabled, wsId] };
        }
        const otherWs = (r.workspaces || []).filter(k => !matchKey(k));
        if (otherWs.length === 0) {
          const next = { ...r, workspaces: [wsId], enabled: false };
          if (cleanDisabled.length) next.disabledWorkspaces = cleanDisabled;
          else delete next.disabledWorkspaces;
          return next;
        }
        return { ...r, disabledWorkspaces: [...cleanDisabled, wsId] };
      }

      const next = { ...r };
      if (cleanDisabled.length) next.disabledWorkspaces = cleanDisabled;
      else delete next.disabledWorkspaces;

      if (isGlobal(r)) {
        if (!isEnabled(r)) {
          next.workspaces = [wsId];
          next.enabled = true;
        }
        return next;
      }
      if (!isDedicatedTo(r, wsId, ws)) {
        next.workspaces = [...(Array.isArray(r.workspaces) ? r.workspaces : []), wsId];
      }
      next.enabled = true;
      return next;
    };

    /* 判断已收藏的本地规则与远端摘要哈希相比是否有新版本 */
    const hasHubUpdate = (localRule, hubItem) => Boolean(localRule?.source?.hubId && hubItem?.hash && localRule.source.hash && localRule.source.hash !== hubItem.hash);
    /* 将规则绑定的工作区格式化为简短可读标签 */
    const formatScopeSummary = (r, workspaces) => {
      if (!isEnabled(r)) return '未启用';
      if (isGlobal(r)) {
        const mutedCnt = Array.isArray(r.disabledWorkspaces) ? r.disabledWorkspaces.length : 0;
        return mutedCnt ? `所有工作区（排除 ${mutedCnt} 个）` : '所有工作区';
      }
      const names = (r.workspaces || []).map(id => {
        if (id === UNGROUPED_ID) return UNGROUPED_WS.title;
        const hit = workspaces.find(w => w.id === id || w.path === id || w.title === id);
        return hit ? (hit.title || hit.path) : id;
      });
      return names.length <= 2 ? names.join('、') : `${names.slice(0, 2).join('、')} +${names.length - 2}`;
    };
    /* 判断规则在「工作区」标签页当前选中的工作区下是否展示 */
    const matchesWorkspaceView = (r, scope, ws) => {
      if (scope === '*') return isGlobal(r) && (!isFavorite(r) || isEnabled(r));
      return isDedicatedTo(r, scope, ws) || (isGlobal(r) && isEnabled(r));
    };
    /* 按中英文字符比例估算提示词 Token 消耗 */
    const estimateTokens = text => {
      if (!text) return 0;
      let cjk = 0;
      for (let i = 0; i < text.length; i += 1) { if (text.charCodeAt(i) > 0x7f) cjk += 1; }
      return Math.max(1, Math.round(cjk * 0.65 + (text.length - cjk) * 0.28));
    };
    /* 将 Token 数值格式化为紧凑字符串 */
    const fmtTokens = n => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

    /* 读取本地规则列表与工作区列表（可选传入 sessionId 解析该会话所属工作区） */
    const fetchState = async sessionId => {
      const opts = sessionId
        ? { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId }) }
        : { credentials: 'same-origin' };
      const res = await fetch(`${API}/state`, opts);
      if (!res.ok) throw new Error(`读取配置失败（HTTP ${res.status}）`);
      const data = await res.json();
      sharedBus.publish(data?.rules, data?.workspaces);
      return data;
    };
    /* 将规则列表整体保存至服务端并广播同步 */
    const putRules = async rules => {
      const res = await fetch(`${API}/rules`, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rules }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `保存失败（HTTP ${res.status}）`);
      const saved = Array.isArray(data?.rules) ? data.rules : rules;
      sharedBus.publish(saved, null);
      return saved;
    };
    /* 拉取 Hub 轻量摘要目录（不含规则正文） */
    const fetchHubIndex = async (refresh = false) => {
      const res = await fetch(`${API}/hub/index`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh: Boolean(refresh) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `加载发现列表失败（HTTP ${res.status}）`);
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

    /* 对话输入框下方快捷提示词开关组件：按当前会话所属工作区勾选启用或取消部分系统提示词 */
    function InputPromptPicker({ sessionId, hostBridge }) {
      const [rules, setRules] = React.useState(() => sharedBus.rules || []);
      const [workspaces, setWorkspaces] = React.useState(() => sharedBus.workspaces || []);
      const [serverWsId, setServerWsId] = React.useState(null);
      const [open, setOpen] = React.useState(false);
      const [saving, setSaving] = React.useState(false);
      const [query, setQuery] = React.useState('');
      const [pos, setPos] = React.useState({ left: 16, bottom: 64 });
      const [, forceTick] = React.useState(0);
      const btnRef = React.useRef(null);
      const popRef = React.useRef(null);

      React.useEffect(() => {
        let live = true;
        fetchState(sessionId)
          .then(data => {
            if (!live) return;
            if (Array.isArray(data?.rules)) setRules(data.rules);
            if (Array.isArray(data?.workspaces)) setWorkspaces(data.workspaces);
            if (data?.sessionWorkspaceId) setServerWsId(data.sessionWorkspaceId);
          })
          .catch(() => {});
        const unsubBus = sharedBus.subscribe(() => {
          if (Array.isArray(sharedBus.rules)) setRules(sharedBus.rules);
          if (Array.isArray(sharedBus.workspaces)) setWorkspaces(sharedBus.workspaces);
        });
        const unsubWs = hostBridge.subscribeWorkspaces(() => forceTick(n => n + 1));
        return () => { live = false; unsubBus(); unsubWs(); };
      }, [sessionId, hostBridge]);

      /* 计算弹层在输入框正上方的视口坐标 */
      const syncPosition = React.useCallback(() => {
        const el = btnRef.current;
        if (!el || typeof el.getBoundingClientRect !== 'function' || typeof window === 'undefined') return;
        const rect = el.getBoundingClientRect();
        const maxLeft = Math.max(12, (window.innerWidth || 800) - 332);
        setPos({
          left: Math.max(12, Math.min(rect.left, maxLeft)),
          bottom: Math.max(12, (window.innerHeight || 600) - rect.top + 6),
        });
      }, []);

      React.useEffect(() => {
        if (!open || typeof document === 'undefined') return undefined;
        syncPosition();
        const onDocPointer = e => {
          const t = e.target;
          if (btnRef.current?.contains?.(t) || popRef.current?.contains?.(t)) return;
          setOpen(false);
        };
        const onKey = e => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onDocPointer, true);
        document.addEventListener('keydown', onKey, true);
        if (typeof window !== 'undefined' && window.addEventListener) {
          window.addEventListener('resize', syncPosition);
        }
        return () => {
          document.removeEventListener('mousedown', onDocPointer, true);
          document.removeEventListener('keydown', onKey, true);
          if (typeof window !== 'undefined' && window.removeEventListener) {
            window.removeEventListener('resize', syncPosition);
          }
        };
      }, [open, syncPosition]);

      const clientWsId = hostBridge.resolveSessionWorkspaceId(sessionId, workspaces);
      const wsId = clientWsId || serverWsId || UNGROUPED_ID;
      const wsObj = wsId === UNGROUPED_ID ? null : workspaces.find(w => w.id === wsId);
      const wsTitle = wsId === UNGROUPED_ID ? UNGROUPED_WS.title : (wsObj?.title || wsObj?.path || '当前工作区');

      const activeRules = rules.filter(r => isEffectiveInWorkspace(r, wsId, wsObj));
      const activeTokens = estimateTokens(activeRules.map(r => `【${r.label}】${NL}${r.content}`).join(NL + NL));

      const q = query.trim().toLowerCase();
      const matchQuery = r => !q || `${r.label} ${r.content}`.toLowerCase().includes(q);

      const primaryEntries = [];
      const extraEntries = [];
      rules.forEach((rule, index) => {
        if (!matchQuery(rule)) return;
        const active = isEffectiveInWorkspace(rule, wsId, wsObj);
        const dedicated = isDedicatedTo(rule, wsId, wsObj);
        const mutedHere = isGlobal(rule) && isEnabled(rule) && isDisabledInWorkspace(rule, wsId, wsObj);
        if (active || dedicated || mutedHere) primaryEntries.push({ rule, index, active });
        else extraEntries.push({ rule, index, active: false });
      });

      /* 切换单条规则在当前工作区的启用状态并立即持久化 */
      const onToggleItem = async index => {
        if (saving) return;
        const prev = rules;
        const next = rules.map((r, i) => (i === index ? toggleRuleInWorkspace(r, wsId, wsObj) : r));
        setRules(next);
        setSaving(true);
        try {
          setRules(await putRules(next));
        } catch {
          setRules(prev);
        } finally {
          setSaving(false);
        }
      };

      /* 一键暂停当前工作区内的全部生效规则 */
      const onDisableAllHere = async () => {
        if (saving || !activeRules.length) return;
        const prev = rules;
        const next = rules.map(r => (isEffectiveInWorkspace(r, wsId, wsObj) ? toggleRuleInWorkspace(r, wsId, wsObj) : r));
        setRules(next);
        setSaving(true);
        try {
          setRules(await putRules(next));
        } catch {
          setRules(prev);
        } finally {
          setSaving(false);
        }
      };

      /* 跳转打开提示词工坊主面板并自动定位至当前工作区 */
      const onOpenHubPanel = () => {
        setOpen(false);
        sharedBus.pendingScope = wsId;
        sharedBus.publish(null, null);
        hostBridge.openMainPanel();
      };

      const toggleOpen = () => {
        const nextOpen = !open;
        setOpen(nextOpen);
        if (nextOpen) {
          setQuery('');
          fetchState(sessionId)
            .then(data => {
              if (Array.isArray(data?.rules)) setRules(data.rules);
              if (Array.isArray(data?.workspaces)) setWorkspaces(data.workspaces);
              if (data?.sessionWorkspaceId) setServerWsId(data.sessionWorkspaceId);
            })
            .catch(() => {});
        }
      };

      const renderRow = ({ rule, index, active }) => {
        const badge = isGlobal(rule)
          ? (isFavorite(rule) ? '收藏·全局' : '全局')
          : isDedicatedTo(rule, wsId, wsObj)
            ? '专属'
            : (isFavorite(rule) ? '收藏' : '规则库');
        return h('button', {
          key: rule.id || `idx_${index}`,
          type: 'button',
          role: 'menuitemcheckbox',
          'aria-checked': active,
          disabled: saving,
          title: rule.content.slice(0, 140),
          className: 'dshsv-pop__item' + (!active ? ' is-off' : ''),
          onClick: () => onToggleItem(index),
        },
          h('span', { className: 'dshsv-pop__box' + (active ? ' is-on' : ''), 'aria-hidden': true }, active ? '✓' : ''),
          h('span', { className: 'dshsv-pop__name' }, rule.label),
          h('span', { className: 'dshsv-pop__badge' }, badge));
      };

      const popoverNode = open && h('div', {
        ref: popRef,
        role: 'menu',
        'aria-label': '快速选择系统提示词',
        className: 'dshsv-pop',
        style: { left: `${pos.left}px`, bottom: `${pos.bottom}px` },
      },
        h('div', { className: 'dshsv-pop__head' },
          h('span', { className: 'dshsv-pop__title' }, `${wsTitle} · ${activeRules.length} 条生效`),
          activeRules.length > 0
            ? h('button', { type: 'button', className: 'dshsv__ghost', disabled: saving, onClick: onDisableAllHere }, '全部取消')
            : h('span', { className: 'dshsv-pop__meta' }, '未启用提示词')),
        rules.length > 5 && h('div', { className: 'dshsv-pop__search' },
          h('input', {
            type: 'search',
            value: query,
            onChange: e => setQuery(e.target.value),
            placeholder: '筛选提示词…',
            'aria-label': '筛选提示词',
          })),
        (primaryEntries.length > 0 || extraEntries.length > 0)
          ? h('div', { className: 'dshsv-pop__list' },
              primaryEntries.map(renderRow),
              extraEntries.length > 0 && h('div', { className: 'dshsv-pop__sec' }, primaryEntries.length > 0 ? '从规则库选用' : '可用规则库条目'),
              extraEntries.map(renderRow))
          : h('div', { className: 'dshsv-pop__empty' }, rules.length ? '无匹配的提示词' : '暂无可用提示词，可前往管理面板创建或收藏'),
        h('div', { className: 'dshsv-pop__foot' },
          h('span', null, activeRules.length ? `约 ~${fmtTokens(activeTokens)} tok · 下一轮即刻生效` : '勾选后对下一轮对话生效'),
          hostBridge.canOpenMainPanel && h('button', { type: 'button', className: 'dshsv__ghost is-strong', onClick: onOpenHubPanel }, '管理面板 ↗')));

      return h(React.Fragment, null,
        h('button', {
          ref: btnRef,
          type: 'button',
          'aria-haspopup': 'menu',
          'aria-expanded': open,
          title: `管理当前工作区（${wsTitle}）启用的系统提示词`,
          className: 'dshsv-trig' + (open ? ' is-open' : ''),
          onClick: toggleOpen,
        },
          h('span', { className: 'dshsv-trig__icon', 'aria-hidden': true },
            h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none' },
              h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 3, stroke: 'currentColor', strokeWidth: 1.9 }),
              h('path', { d: 'M7 9h10M7 13h7M7 17h10', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' }))),
          h('span', { className: 'dshsv-trig__label' }, activeRules.length > 0 ? `提示词 ${activeRules.length}` : '提示词'),
          h('span', { className: 'dshsv-trig__chev' + (open ? ' is-open' : ''), 'aria-hidden': true },
            h('svg', { width: 10, height: 10, viewBox: '0 0 12 12', fill: 'none' },
              h('path', { d: 'M3 4.5L6 7.5L9 4.5', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' })))),
        popoverNode && (createPortal && typeof document !== 'undefined' && document.body ? createPortal(popoverNode, document.body) : popoverNode));
    }

    /* 无框极简就地编辑区：工作区内新建或编辑时隐藏适用范围选择，规则库内支持完整工作区范围分配 */
    function EditorForm({ draft, workspaces, showScope, saving, formError, onPatch, onToggleId, onSave, onCancel, onDelete, isNew, sourceRule }) {
      const [confirmDel, setConfirmDel] = React.useState(false);
      const ids = Array.isArray(draft.ids) ? draft.ids : [];
      const selectableWorkspaces = [UNGROUPED_WS, ...workspaces];
      const knownSet = new Set(selectableWorkspaces.map(w => w.id));
      const ghostIds = ids.filter(id => !knownSet.has(id));
      const scopeOk = !showScope || draft.all || ids.length > 0;
      const valid = Boolean(draft.label.trim() && draft.content.trim() && scopeOk);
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
            ? '已修改标题或正文：保存后将脱离远端收藏关联，转为独立自建规则。'
            : '来自「发现」收藏：仅调整适用工作区会继续保留远端更新同步。'),
        showScope && h('div', { className: 'dshsv__scope' },
          h('span', null, '适用范围：'),
          h('label', null, h('input', { type: 'radio', checked: draft.all, disabled: saving, onChange: () => onPatch({ all: true }) }), '所有工作区'),
          h('label', null, h('input', { type: 'radio', checked: !draft.all, disabled: saving, onChange: () => onPatch({ all: false }) }), '指定工作区')),
        showScope && !draft.all && h('div', { className: 'dshsv__chips' },
          selectableWorkspaces.map(w => h('label', { key: w.id, className: 'dshsv__chip' + (ids.includes(w.id) ? ' is-on' : ''), title: w.path },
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

    /* 收藏星标图标：实心代表已收藏，空心代表未收藏 */
    function StarGlyph({ filled }) {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 24 24', fill: filled ? 'currentColor' : 'none', 'aria-hidden': true },
        h('path', {
          d: 'M12 3.4l2.68 5.43 6 .87-4.34 4.23 1.02 5.97L12 17.08 6.64 19.9l1.02-5.97L3.32 9.7l6-.87L12 3.4z',
          stroke: 'currentColor',
          strokeWidth: 1.9,
          strokeLinejoin: 'round',
        }));
    }

    /* 卡片式「发现」市场面板：双列卡片展示摘要、单行折叠标签筛选、直接收藏与弹窗预览全文 */
    function DiscoverView({ hubState, localRules, saving, busyHubId, onRefresh, onEnsureDetail, onSubscribe, onUpdateRule, onUnsubscribe, onOpenLibrary }) {
      const [query, setQuery] = React.useState('');
      const [activeTag, setActiveTag] = React.useState('全部');
      const [tagsExpanded, setTagsExpanded] = React.useState(false);
      const [measuredOverflow, setMeasuredOverflow] = React.useState(null);
      const [previewId, setPreviewId] = React.useState(null);
      const [copiedId, setCopiedId] = React.useState('');
      const tagsRef = React.useRef(null);

      const hubItems = hubState.items;
      const byHubId = new Map();
      for (const r of localRules) {
        if (r?.source?.hubId && !byHubId.has(r.source.hubId)) byHubId.set(r.source.hubId, r);
      }

      const subscribedCount = hubItems.filter(it => byHubId.has(it.id)).length;
      const updateCount = hubItems.filter(it => hasHubUpdate(byHubId.get(it.id), it)).length;
      const isCustomTag = activeTag !== '全部' && activeTag !== '已收藏' && activeTag !== '待更新';

      const rawTagCounts = new Map();
      for (const it of hubItems) {
        for (const t of (Array.isArray(it.tags) ? it.tags : [])) {
          rawTagCounts.set(t, (rawTagCounts.get(t) || 0) + 1);
        }
      }
      const sortedTags = [...rawTagCounts.entries()].sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])));
      if (!tagsExpanded && isCustomTag && rawTagCounts.has(activeTag)) {
        const idx = sortedTags.findIndex(([t]) => t === activeTag);
        if (idx > 0) {
          const [picked] = sortedTags.splice(idx, 1);
          sortedTags.unshift(picked);
        }
      }
      const tagEntries = [['全部', hubItems.length], ...sortedTags];

      React.useEffect(() => {
        const el = tagsRef.current;
        if (!el) return undefined;
        const measure = () => {
          if (el.clientHeight > 0) setMeasuredOverflow(el.scrollHeight > 32);
        };
        measure();
        if (typeof ResizeObserver === 'function') {
          const ro = new ResizeObserver(measure);
          ro.observe(el);
          return () => ro.disconnect();
        }
        return undefined;
      }, [hubItems.length, tagEntries.length, tagsExpanded]);
      const showMoreTags = tagsExpanded || (measuredOverflow !== null ? measuredOverflow : tagEntries.length > 6);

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

      /* 打开单张规则卡片的详情预览弹窗并按需加载完整正文 */
      const openPreview = id => {
        setPreviewId(id);
        if (!hubState.details[id] && !hubState.detailLoading[id]) {
          onEnsureDetail(id).catch(() => {});
        }
      };

      React.useEffect(() => {
        if (!previewId || typeof document === 'undefined') return undefined;
        const onKey = e => { if (e.key === 'Escape') setPreviewId(null); };
        document.addEventListener('keydown', onKey);
        return () => { document.removeEventListener('keydown', onKey); };
      }, [previewId]);

      const previewItem = previewId ? hubItems.find(it => it.id === previewId) : null;
      const previewDetail = previewId ? hubState.details[previewId] : null;
      const previewLoading = Boolean(previewId && hubState.detailLoading[previewId]);
      const previewErr = previewId ? hubState.detailErrors[previewId] : '';
      const previewLocal = previewId ? byHubId.get(previewId) : null;
      const previewUpdatable = hasHubUpdate(previewLocal, previewItem);

      const copyDetailContent = (id, text) => {
        if (!text || !navigator?.clipboard?.writeText) return;
        navigator.clipboard.writeText(text).then(() => {
          setCopiedId(id);
          setTimeout(() => setCopiedId(cur => (cur === id ? '' : cur)), 1400);
        }).catch(() => {});
      };

      const sourceText = hubState.source === 'remote' ? '远端实时 (github.io)' : hubState.source === 'cache' ? '本地索引缓存' : hubState.source === 'bundled' ? '内置离线源' : '';

      const modalNode = previewItem && h('div', {
        className: 'dshsv-modal-mask',
        role: 'dialog',
        'aria-modal': true,
        'aria-label': `规则详情：${previewItem.label}`,
        onClick: e => { if (e.target === e.currentTarget) setPreviewId(null); },
      },
        h('div', { className: 'dshsv-modal' },
          h('div', { className: 'dshsv-modal__head' },
            h('div', { style: { minWidth: 0 } },
              h('h3', { className: 'dshsv-modal__title' }, previewItem.label),
              h('div', { className: 'dshsv-modal__meta' },
                `@${previewItem.author || 'official'} · ~${fmtTokens(previewItem.tokens || 1)} tok` + (previewItem.tags?.length ? ` · ${previewItem.tags.join(' / ')}` : ''))),
            h('button', { type: 'button', className: 'dshsv__ghost', onClick: () => setPreviewId(null) }, '关闭')),
          h('div', { className: 'dshsv-modal__body' },
            previewItem.summary && h('p', { className: 'dshsv-modal__sum' }, previewItem.summary),
            h('pre', { className: 'dshsv-modal__pre' },
              previewLoading
                ? '正在按需拉取完整提示词正文…'
                : previewErr
                  ? `读取详情失败：${previewErr}`
                  : (previewDetail?.content || ''))),
          h('div', { className: 'dshsv-modal__foot' },
            h('div', { style: { display: 'inline-flex', gap: '8px', alignItems: 'center' } },
              previewDetail?.content && h('button', {
                type: 'button',
                className: 'dshsv__ghost',
                onClick: () => copyDetailContent(previewItem.id, previewDetail.content),
              }, copiedId === previewItem.id ? '已复制正文' : '复制正文'),
              previewLocal && h('button', {
                type: 'button',
                className: 'dshsv__ghost is-strong',
                onClick: () => { setPreviewId(null); onOpenLibrary(); },
              }, isEnabled(previewLocal) ? '已在规则库中启用 →' : '前往规则库启用 →')),
            h('div', { style: { display: 'inline-flex', gap: '8px', alignItems: 'center' } },
              previewLocal && previewUpdatable && h('button', {
                type: 'button',
                className: 'dshsv__primary',
                disabled: saving || busyHubId === previewItem.id,
                onClick: () => onUpdateRule(previewItem, previewLocal),
              }, busyHubId === previewItem.id ? '更新中…' : '同步新版本'),
              !previewLocal
                ? h('button', {
                    type: 'button',
                    className: 'dshsv__primary',
                    disabled: saving || busyHubId === previewItem.id,
                    onClick: () => onSubscribe(previewItem),
                  }, busyHubId === previewItem.id ? '收藏中…' : '收藏到规则库')
                : h('button', {
                    type: 'button',
                    className: 'dshsv-card__fav is-on',
                    disabled: saving || busyHubId === previewItem.id,
                    title: '点击取消收藏',
                    onClick: () => onUnsubscribe(previewLocal),
                  }, h(StarGlyph, { filled: true }), h('span', null, '已收藏'))))));

      return h('div', null,
        h('div', { className: 'dshsv__toolbar' },
          h('div', { className: 'dshsv__search-wrap' },
            h('span', { className: 'dshsv__search-ico', 'aria-hidden': true },
              h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none' },
                h('circle', { cx: 11, cy: 11, r: 7, stroke: 'currentColor', strokeWidth: 2 }),
                h('path', { d: 'M16.5 16.5L21 21', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }))),
            h('input', {
              type: 'search',
              className: 'dshsv__search',
              value: query,
              onChange: e => setQuery(e.target.value),
              placeholder: '搜索提示词名称、摘要或标签…',
              'aria-label': '搜索发现规则',
            })),
          updateCount > 0 && h('button', {
            type: 'button',
            'aria-pressed': activeTag === '待更新',
            className: 'dshsv__bar-btn' + (activeTag === '待更新' ? ' is-on' : ' is-strong'),
            onClick: () => setActiveTag(activeTag === '待更新' ? '全部' : '待更新'),
          }, `待更新 ${updateCount}`),
          h('button', {
            type: 'button',
            'aria-pressed': activeTag === '已收藏',
            title: activeTag === '已收藏' ? '点击显示全部规则' : '仅看已收藏规则',
            className: 'dshsv__bar-btn' + (activeTag === '已收藏' ? ' is-on' : ''),
            onClick: () => setActiveTag(activeTag === '已收藏' ? '全部' : '已收藏'),
          },
            h(StarGlyph, { filled: activeTag === '已收藏' || subscribedCount > 0 }),
            h('span', null, `已收藏 ${subscribedCount}/${hubItems.length}`)),
          h('button', {
            type: 'button',
            className: 'dshsv__bar-btn',
            disabled: hubState.refreshing,
            onClick: () => onRefresh(true),
          }, hubState.refreshing ? '刷新中…' : '刷新'),
          hubState.contributeUrl && h('a', {
            className: 'dshsv__bar-btn is-strong',
            href: hubState.contributeUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
          }, '提交 PR 贡献 ↗')),
        tagEntries.length > 1 && h('div', { className: 'dshsv__tagbar' },
          h('div', { ref: tagsRef, className: 'dshsv__tags' + (tagsExpanded ? ' is-open' : '') },
            tagEntries.map(([t, cnt]) => h('button', {
              key: t,
              type: 'button',
              className: 'dshsv__pill' + (activeTag === t ? ' is-on' : ''),
              onClick: () => setActiveTag(activeTag === t && t !== '全部' ? '全部' : t),
            },
              h('span', null, t),
              h('span', { className: 'dshsv__pill-cnt' }, String(cnt))))),
          showMoreTags && h('button', {
            type: 'button',
            'aria-expanded': tagsExpanded,
            className: 'dshsv__tag-more',
            onClick: () => setTagsExpanded(v => !v),
          }, tagsExpanded ? '收起 ▴' : '更多 ▾')),
        hubState.error && h('div', { className: 'dshsv__err' },
          hubState.error,
          ' ',
          h('button', { type: 'button', className: 'dshsv__ghost is-strong', onClick: () => onRefresh(true) }, '重试')),
        filtered.length ? h('div', { className: 'dshsv-cards' },
          filtered.map(item => {
            const local = byHubId.get(item.id);
            const collected = Boolean(local);
            const updatable = hasHubUpdate(local, item);
            const rowBusy = saving || busyHubId === item.id;

            return h('article', { key: item.id, className: 'dshsv-card' + (collected ? ' is-collected' : '') },
              h('div', { className: 'dshsv-card__top' },
                h('button', { type: 'button', className: 'dshsv-card__head-btn', onClick: () => openPreview(item.id) },
                  h('div', { className: 'dshsv-card__title' }, item.label),
                  h('div', { className: 'dshsv-card__meta' }, `@${item.author || 'official'} · ~${fmtTokens(item.tokens || 1)} tok`)),
                h('div', { className: 'dshsv-card__actions' },
                  collected && updatable && h('button', {
                    type: 'button',
                    className: 'dshsv__primary',
                    disabled: rowBusy,
                    onClick: () => onUpdateRule(item, local),
                  }, busyHubId === item.id ? '更新中…' : '更新'),
                  h('button', {
                    type: 'button',
                    'aria-pressed': collected,
                    title: collected ? '已收入规则库（点击取消收藏）' : '点击收藏到规则库（默认关闭）',
                    disabled: rowBusy,
                    className: 'dshsv-card__fav' + (collected ? ' is-on' : ''),
                    onClick: () => (collected ? onUnsubscribe(local) : onSubscribe(item)),
                  },
                    h(StarGlyph, { filled: collected }),
                    h('span', null, busyHubId === item.id && !updatable ? '处理中…' : (collected ? '已收藏' : '收藏'))))),
              h('button', { type: 'button', className: 'dshsv-card__body-btn', onClick: () => openPreview(item.id) },
                h('p', { className: 'dshsv-card__summary' }, item.summary || '点击查看完整提示词内容')),
              h('div', { className: 'dshsv-card__foot' },
                h('div', { className: 'dshsv-card__tags' },
                  (item.tags || []).slice(0, 3).map(tag => h('button', {
                    key: tag,
                    type: 'button',
                    className: 'dshsv-card__tag',
                    title: `按「${tag}」筛选`,
                    onClick: () => setActiveTag(activeTag === tag ? '全部' : tag),
                  }, tag))),
                h('button', { type: 'button', className: 'dshsv-card__more', onClick: () => openPreview(item.id) }, '查看全文 →')));
          })) : h('div', { className: 'dshsv__empty' },
          hubState.status === 'loading' ? '正在加载规则卡片…' : '没有匹配的提示词卡片。'),
        h('div', { className: 'dshsv__foot' },
          sourceText && h('span', null, `数据源：${sourceText}`),
          sourceText && h('span', null, '·'),
          h('span', null, '点击卡片可预览全文，点击右上角「收藏」即收入「规则库」（默认关闭）。')),
        modalNode && (createPortal && typeof document !== 'undefined' && document.body ? createPortal(modalNode, document.body) : modalNode));
    }

    /* 主面板组件：协调顶部「工作区 / 规则库 / 发现」三个正交标签页的数据与操作流 */
    function Panel({ hostNav }) {
      const [activeTab, setActiveTab] = React.useState('workspaces');
      const [scope, setScope] = React.useState(() => {
        const initial = sharedBus.pendingScope || '*';
        sharedBus.pendingScope = null;
        return initial;
      });
      const [libFilter, setLibFilter] = React.useState('all');
      const [libQuery, setLibQuery] = React.useState('');
      const [pickerOpen, setPickerOpen] = React.useState(false);
      const [items, setItems] = React.useState(() => sharedBus.rules || []);
      const [workspaces, setWorkspaces] = React.useState(() => sharedBus.workspaces || []);
      const [status, setStatus] = React.useState(() => (sharedBus.rules ? 'ready' : 'loading'));
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState(null);
      const [formError, setFormError] = React.useState('');
      const [saving, setSaving] = React.useState(false);
      const [busyHubId, setBusyHubId] = React.useState('');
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
        const unsub = sharedBus.subscribe(() => {
          if (Array.isArray(sharedBus.rules)) setItems(sharedBus.rules);
          if (Array.isArray(sharedBus.workspaces)) setWorkspaces(sharedBus.workspaces);
          if (sharedBus.pendingScope) {
            setActiveTab('workspaces');
            setScope(sharedBus.pendingScope);
            sharedBus.pendingScope = null;
          }
        });
        return () => { live = false; unsub(); clearTimeout(closeTimer.current); };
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

      /* 从发现页点击收藏后收入「规则库」，严格保持默认关闭状态 */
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
          setUndo(null);
          setNotice({
            text: `已收入「规则库」：${detail.label}（默认关闭）`,
            actionLabel: '前往规则库启用 →',
            onAction: () => {
              setActiveTab('library');
              setLibFilter('favorites');
              setNotice(null);
            },
          });
        } catch (err) {
          setError(`收藏失败：${String(err?.message || err)}`);
        } finally {
          setBusyHubId('');
        }
      };

      /* 将已收藏的规则无损更新至远端最新版本，保留本地启停、工作区绑定与局部排除设置 */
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

      /* 从规则库中移除某条收藏规则并提供一键撤销 */
      const unsubscribeHubRule = async localRule => {
        if (saving || busyHubId) return;
        const snapshot = items;
        const next = items.filter(r => r !== localRule && (!localRule.id || r.id !== localRule.id));
        setSaving(true);
        setError('');
        try {
          setItems(await putRules(next));
          setNotice(null);
          setUndo({ snapshot, message: `已移除收藏「${localRule.label}」` });
        } catch (err) {
          setError(`移除失败：${String(err?.message || err)}`);
        } finally {
          setSaving(false);
        }
      };

      const isLibraryTab = activeTab === 'library';
      const isSpecificWorkspace = activeTab === 'workspaces' && scope !== '*';
      const currentWs = scope === UNGROUPED_ID ? UNGROUPED_WS : workspaces.find(w => w.id === scope);
      const matchWs = scope === UNGROUPED_ID ? null : currentWs;

      const presets = items.filter(r => !isFavorite(r));
      const favorites = items.filter(isFavorite);
      const hubUpdateCount = hub.items.filter(it => {
        const local = favorites.find(r => r.source?.hubId === it.id);
        return hasHubUpdate(local, it);
      }).length;

      const libQ = libQuery.trim().toLowerCase();
      const entries = items
        .map((rule, index) => ({ rule, index, key: rule.id || `idx_${index}` }))
        .filter(({ rule }) => {
          if (isLibraryTab) {
            if (libFilter === 'custom' && isFavorite(rule)) return false;
            if (libFilter === 'favorites' && !isFavorite(rule)) return false;
            if (libFilter === 'updates') {
              const hm = rule.source?.hubId ? hub.items.find(it => it.id === rule.source.hubId) : null;
              if (!hasHubUpdate(rule, hm)) return false;
            }
            if (!libQ) return true;
            return `${rule.label} ${rule.content} ${rule.source?.author || ''}`.toLowerCase().includes(libQ);
          }
          return matchesWorkspaceView(rule, scope, matchWs);
        });

      const activeEntries = entries.filter(e => (isSpecificWorkspace ? isEffectiveInWorkspace(e.rule, scope, matchWs) : isEnabled(e.rule)));

      // 当前工作区尚未挂载的规则库条目，供「从规则库选用」一键挂载
      const pickableLibraryEntries = activeTab === 'workspaces'
        ? items
            .map((rule, index) => ({ rule, index }))
            .filter(({ rule }) => !matchesWorkspaceView(rule, scope, matchWs))
        : [];

      /* 将规则库中的某条未挂载规则一键启用到当前选定工作区 */
      const mountRuleIntoCurrentScope = async index => {
        if (saving) return;
        const next = items.map((r, i) => {
          if (i !== index) return r;
          if (scope === '*') return { ...r, workspaces: ['*'], enabled: true };
          return toggleRuleInWorkspace(r, scope, matchWs);
        });
        setSaving(true);
        try {
          setItems(await putRules(next));
          setError('');
        } catch (err) {
          setError(String(err?.message || err));
        } finally {
          setSaving(false);
        }
      };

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

      /* 打开新建表单：工作区标签下自动绑定当前工作区且不展示范围选择；规则库标签下支持自由勾选适用范围 */
      const openNew = () => {
        const autoGlobal = isLibraryTab || scope === '*';
        startDraft({
          target: '__new__',
          index: null,
          label: '',
          content: '',
          enabled: true,
          all: autoGlobal,
          ids: autoGlobal ? [] : [scope],
          showScope: isLibraryTab,
          dirty: false,
        });
      };

      /* 打开编辑表单：规则库内支持调整适用工作区范围，工作区内专注编辑规则文本 */
      const openEdit = (rule, index, key) => startDraft({
        target: key,
        index,
        label: rule.label,
        content: rule.content,
        enabled: isEnabled(rule),
        all: isGlobal(rule),
        ids: isGlobal(rule) ? [] : (Array.isArray(rule.workspaces) ? rule.workspaces.slice() : []),
        showScope: isLibraryTab,
        dirty: false,
      });

      const patch = part => setDraft(d => (d ? { ...d, ...part, dirty: true } : d));
      const toggleId = id => setDraft(d => {
        if (!d) return d;
        const list = Array.isArray(d.ids) ? d.ids : [];
        return { ...d, dirty: true, ids: list.includes(id) ? list.filter(x => x !== id) : [...list, id] };
      });
      const toggleExpand = key => setExpanded(prev => ({ ...prev, [key]: !prev[key] }));

      /* 保存新建或编辑后的规则；仅调整收藏规则适用范围时保留远端更新关联 */
      const save = async () => {
        if (!draft || saving) return;
        const ids = Array.isArray(draft.ids) ? draft.ids : [];
        const scopeOk = !draft.showScope || draft.all || ids.length > 0;
        if (!draft.label.trim() || !draft.content.trim() || !scopeOk) return;
        const prevRule = draft.index !== null ? items[draft.index] : null;
        const base = prevRule?.id ? { id: prevRule.id } : {};
        const keepDisabled = Array.isArray(prevRule?.disabledWorkspaces) && prevRule.disabledWorkspaces.length
          ? { disabledWorkspaces: prevRule.disabledWorkspaces }
          : {};
        const keepSource = prevRule?.source?.hubId && prevRule.label === draft.label.trim() && prevRule.content === draft.content.trim()
          ? { source: prevRule.source }
          : {};
        const resolvedWorkspaces = draft.all ? ['*'] : (ids.length ? ids.slice() : ['*']);
        const rule = {
          ...base,
          label: draft.label.trim(),
          content: draft.content.trim(),
          workspaces: resolvedWorkspaces,
          enabled: draft.enabled !== false,
          ...keepDisabled,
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

      /* 删除单条规则并记录可撤销快照 */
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

      /* 切换规则开关：在具体工作区视图内仅针对该工作区局部启停，在全局或规则库视图内切换规则主开关 */
      const toggleRuleSwitch = async index => {
        if (saving) return;
        const target = items[index];
        const next = items.map((r, i) => {
          if (i !== index) return r;
          return isSpecificWorkspace ? toggleRuleInWorkspace(r, scope, matchWs) : { ...r, enabled: !isEnabled(r) };
        });
        setItems(next);
        try {
          setItems(await putRules(next));
          setError('');
          if (!isLibraryTab && !isSpecificWorkspace && isEnabled(target) && isFavorite(target) && scope === '*') {
            setNotice({
              text: `已停用「${target.label}」（可在「规则库」中随时重新开启）`,
              actionLabel: '前往规则库',
              onAction: () => { setActiveTab('library'); setNotice(null); },
            });
          }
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

      /* 将当前规则库导出为 JSON 备份文件 */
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

      /* 从本地 JSON 文件增量导入不重复规则至规则库 */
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
          setNotice({ text: `已导入 ${fresh.length} 条规则至规则库` });
        } catch (err) {
          setError(`导入失败：${String(err?.message || err)}`);
        } finally {
          setSaving(false);
        }
      };

      /* 切换顶部「工作区 / 规则库 / 发现」一级标签页 */
      const switchTab = nextTab => {
        if (nextTab === activeTab) return;
        if (draftOpen && draft?.dirty && !window.confirm('当前编辑尚未保存，确定切换标签页并放弃修改吗？')) return;
        if (draft) closeDraft();
        setPickerOpen(false);
        setActiveTab(nextTab);
        if (nextTab === 'discover' && hub.status === 'idle') loadHub(false);
      };

      /* 切换「工作区」标签页内的左侧工作区项 */
      const selectScope = id => {
        if (id === scope) return;
        if (draftOpen && draft?.dirty && !window.confirm('当前编辑尚未保存，确定切换工作区并放弃修改吗？')) return;
        setScope(id);
        setPickerOpen(false);
        if (draft) closeDraft();
      };

      const globalActiveCount = items.filter(r => isGlobal(r) && isEnabled(r)).length;
      const ungroupedOwnCount = items.filter(r => isDedicatedTo(r, UNGROUPED_ID, null)).length;

      // 纯工作区导航：去掉冗余分组小标题，统一采用原生 14px 侧栏导航字号
      const nav = h('nav', { className: 'dshsv__nav', 'aria-label': '选择工作区' },
        h('button', { type: 'button', className: 'dshsv__nav-item' + (scope === '*' ? ' is-active' : ''), onClick: () => selectScope('*') },
          h('span', { className: 'dshsv__nav-name' }, '所有工作区'),
          h('span', { className: 'dshsv__nav-num' }, String(globalActiveCount))),
        h('button', { type: 'button', title: UNGROUPED_WS.path, className: 'dshsv__nav-item' + (scope === UNGROUPED_ID ? ' is-active' : ''), onClick: () => selectScope(UNGROUPED_ID) },
          h('span', { className: 'dshsv__nav-name' }, UNGROUPED_WS.title),
          h('span', { className: 'dshsv__nav-num' }, ungroupedOwnCount ? `+${ungroupedOwnCount}` : '')),
        workspaces.length > 0 && h('div', { className: 'dshsv__nav-sep', 'aria-hidden': true }),
        workspaces.map(w => {
          const own = items.filter(r => isDedicatedTo(r, w.id, w)).length;
          return h('button', { key: w.id, type: 'button', title: w.path, className: 'dshsv__nav-item' + (scope === w.id ? ' is-active' : ''), onClick: () => selectScope(w.id) },
            h('span', { className: 'dshsv__nav-name' }, w.title || w.path),
            h('span', { className: 'dshsv__nav-num' }, own ? `+${own}` : ''));
        }));

      const isNewMounted = draft?.target === '__new__';
      const isNewOpen = isNewMounted && draftOpen;
      const newDrawer = h('div', { className: 'dshsv__collapse' + (isNewOpen ? ' is-open' : '') },
        h('div', { className: 'dshsv__collapse-in' },
          isNewMounted && h(EditorForm, {
            draft,
            workspaces,
            showScope: Boolean(draft.showScope),
            saving,
            formError,
            onPatch: patch,
            onToggleId: toggleId,
            onSave: save,
            onCancel: closeDraft,
            isNew: true,
          })));

      const list = entries.length ? entries.map(({ rule, index, key }, pos) => {
        const enabled = isSpecificWorkspace ? isEffectiveInWorkspace(rule, scope, matchWs) : isEnabled(rule);
        const isEditMounted = draft?.target === key;
        const isEditOpen = isEditMounted && draftOpen;
        const isViewOpen = Boolean(expanded[key]) && !isEditOpen;
        const isOpen = isViewOpen || isEditOpen;
        const prevEntry = pos > 0 ? entries[pos - 1] : null;
        const nextEntry = pos < entries.length - 1 ? entries[pos + 1] : null;
        const hubMatch = rule.source?.hubId ? hub.items.find(it => it.id === rule.source.hubId) : null;
        const updatable = hasHubUpdate(rule, hubMatch);
        const inheritedGlobal = isSpecificWorkspace && isGlobal(rule);

        const tags = [];
        if (isLibraryTab) {
          tags.push(isFavorite(rule) ? `收藏 · @${rule.source.author || 'official'}` : '自建');
          tags.push(formatScopeSummary(rule, workspaces));
          if (updatable) tags.push('可更新');
        } else {
          if (inheritedGlobal) tags.push(enabled ? '全局' : '全局 · 本工作区已停用');
          else if (!isGlobal(rule)) tags.push('专属');
          if (isFavorite(rule)) tags.push(updatable ? '收藏 · 可更新' : '收藏');
        }
        const scopeTag = tags.length ? `· ${tags.join(' · ')}` : '';

        return h('div', { key, className: 'dshsv__row' + (!enabled ? ' is-off' : '') + (isOpen ? ' is-open' : '') },
          h('div', { className: 'dshsv__bar' },
            h('button', { type: 'button', className: 'dshsv__main-hit', 'aria-expanded': isOpen, onClick: () => (isEditOpen ? closeDraft() : toggleExpand(key)) },
              h('div', { className: 'dshsv__row-title' },
                h('span', { className: 'dshsv__chev' + (isOpen ? ' is-open' : '') }, '▸'),
                h('span', null, rule.label),
                scopeTag && h('span', { className: 'dshsv__tag' }, scopeTag)),
              !isOpen && h('div', { className: 'dshsv__sub' }, rule.content.replace(/\s+/g, ' '))),
            inheritedGlobal
              ? h('div', { className: 'dshsv__ops' },
                  h('button', { type: 'button', className: 'dshsv__ghost', title: '前往「所有工作区」管理全局规则', onClick: () => selectScope('*') }, '全局管理 →'))
              : h('div', { className: 'dshsv__ops' },
                  updatable && hubMatch && h('button', { type: 'button', className: 'dshsv__ghost is-strong', disabled: saving || Boolean(busyHubId), onClick: () => updateSubscribedRule(hubMatch, rule) }, busyHubId === hubMatch.id ? '更新中…' : '同步更新'),
                  prevEntry && !isSpecificWorkspace && h('button', { type: 'button', className: 'dshsv__ghost', title: '上移', disabled: saving, onClick: () => moveRule(index, prevEntry.index) }, '↑'),
                  nextEntry && !isSpecificWorkspace && h('button', { type: 'button', className: 'dshsv__ghost', title: '下移', disabled: saving, onClick: () => moveRule(index, prevEntry.index) }, '↓'),
                  h('button', { type: 'button', className: 'dshsv__ghost', onClick: () => (isEditOpen ? closeDraft() : openEdit(rule, index, key)) }, isEditOpen ? '收起' : '编辑')),
            h('button', {
              type: 'button',
              role: 'switch',
              'aria-checked': enabled,
              'aria-label': enabled ? `停用「${rule.label}」` : `启用「${rule.label}」`,
              title: isSpecificWorkspace && inheritedGlobal
                ? (enabled ? '仅在当前工作区停用该全局规则' : '在当前工作区恢复启用该全局规则')
                : (enabled ? '点击停用' : '点击启用'),
              className: 'dshsv__switch' + (enabled ? ' is-on' : ''),
              onClick: () => toggleRuleSwitch(index),
            }, h('i', null))),
          h('div', { className: 'dshsv__collapse' + (isViewOpen ? ' is-open' : '') },
            h('div', { className: 'dshsv__collapse-in' },
              h('div', { className: 'dshsv__body' }, rule.content))),
          h('div', { className: 'dshsv__collapse' + (isEditOpen ? ' is-open' : '') },
            h('div', { className: 'dshsv__collapse-in' },
              isEditMounted && h(EditorForm, {
                draft,
                workspaces,
                showScope: Boolean(draft.showScope),
                saving,
                formError,
                onPatch: patch,
                onToggleId: toggleId,
                onSave: save,
                onCancel: closeDraft,
                onDelete: remove,
                isNew: false,
                sourceRule: rule,
              }))));
      }) : !isNewOpen && h('div', { className: 'dshsv__empty' },
        status === 'loading'
          ? '正在读取…'
          : isLibraryTab
            ? (libFilter === 'favorites'
                ? h('span', null, '规则库中暂无收藏项，前往顶部',
                    h('button', { type: 'button', className: 'dshsv__ghost is-strong', onClick: () => switchTab('discover') }, '发现'),
                    '标签页浏览并收藏社区规则。')
                : '规则库暂无匹配规则，可点击右上角「+ 新建规则」创建或前往「发现」收藏。')
            : '当前工作区暂无规则，可点击右上角「+ 添加规则」创建，或从「规则库」选用。');

      const rawPreview = activeEntries.map(({ rule }) => `【${rule.label}】${NL}${rule.content}`).join(NL + NL);
      const totalTokens = estimateTokens(rawPreview);
      const copyPreview = () => {
        if (!rawPreview || !navigator?.clipboard?.writeText) return;
        navigator.clipboard.writeText(rawPreview).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
      };

      const sectionTitle = scope === '*' ? '所有工作区' : (currentWs?.title || currentWs?.path || '工作区');
      const isRealProjectWs = activeTab === 'workspaces' && isSpecificWorkspace && scope !== UNGROUPED_ID;
      const canJump = !isRealProjectWs ? hostNav?.canBack : hostNav?.canOpenWorkspace;
      const jumpLabel = !isRealProjectWs ? '← 返回会话' : `进入 ${currentWs?.title || '该工作区'} 会话 →`;
      const onJump = () => (!isRealProjectWs ? hostNav.backToSession() : hostNav.openWorkspaceSession(scope));

      const topTabs = h('div', { className: 'dshsv__tabs', role: 'tablist', 'aria-label': '提示词工坊模块切换' },
        h('button', {
          type: 'button',
          role: 'tab',
          'aria-selected': activeTab === 'workspaces',
          className: 'dshsv__tab' + (activeTab === 'workspaces' ? ' is-active' : ''),
          onClick: () => switchTab('workspaces'),
        }, h('span', null, '工作区')),
        h('button', {
          type: 'button',
          role: 'tab',
          'aria-selected': activeTab === 'library',
          className: 'dshsv__tab' + (activeTab === 'library' ? ' is-active' : ''),
          onClick: () => switchTab('library'),
        },
          h('span', null, '规则库'),
          (hubUpdateCount > 0 || items.length > 0) && h('span', { className: 'dshsv__tab-badge' + (hubUpdateCount ? ' is-alert' : '') },
            hubUpdateCount ? `↑${hubUpdateCount}` : String(items.length))),
        h('button', {
          type: 'button',
          role: 'tab',
          'aria-selected': activeTab === 'discover',
          className: 'dshsv__tab' + (activeTab === 'discover' ? ' is-active' : ''),
          onClick: () => switchTab('discover'),
        },
          h('span', null, '发现'),
          (hubUpdateCount > 0 || hub.items.length > 0) && h('span', { className: 'dshsv__tab-badge' + (hubUpdateCount ? ' is-alert' : '') },
            hubUpdateCount ? `↑${hubUpdateCount}` : String(hub.items.length))));

      const libraryFilterOptions = [
        ['all', '全部', items.length],
        ['custom', '自建', presets.length],
        ['favorites', '已收藏', favorites.length],
        ...(hubUpdateCount > 0 ? [['updates', '待更新', hubUpdateCount]] : []),
      ];

      return h('section', { className: 'dshsv', 'aria-label': '提示词工坊' }, h('style', null, css),
        h(Boundary, null,
          h('div', { className: 'dshsv__wrap' },
            h('div', { className: 'dshsv__top' },
              h('h1', null, '提示词工坊'),
              canJump && h('button', { type: 'button', className: 'dshsv__ghost', onClick: onJump }, jumpLabel)),
            topTabs,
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
            h('input', { ref: fileRef, type: 'file', accept: '.json,application/json', style: { display: 'none' }, onChange: importRules }),
            activeTab === 'discover'
              ? h(DiscoverView, {
                  hubState: hub,
                  localRules: items,
                  saving,
                  busyHubId,
                  onRefresh: loadHub,
                  onEnsureDetail: ensureHubDetail,
                  onSubscribe: subscribeHubItem,
                  onUpdateRule: updateSubscribedRule,
                  onUnsubscribe: unsubscribeHubRule,
                  onOpenLibrary: () => { setActiveTab('library'); setLibFilter('favorites'); },
                })
              : isLibraryTab
                ? h('div', null,
                    h('div', { className: 'dshsv__toolbar' },
                      h('div', { className: 'dshsv__search-wrap' },
                        h('span', { className: 'dshsv__search-ico', 'aria-hidden': true },
                          h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none' },
                            h('circle', { cx: 11, cy: 11, r: 7, stroke: 'currentColor', strokeWidth: 2 }),
                            h('path', { d: 'M16.5 16.5L21 21', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }))),
                        h('input', {
                          type: 'search',
                          className: 'dshsv__search',
                          value: libQuery,
                          onChange: e => setLibQuery(e.target.value),
                          placeholder: '搜索规则库中的标题或内容…',
                          'aria-label': '搜索规则库',
                        })),
                      libraryFilterOptions.map(([key, label, cnt]) => h('button', {
                        key,
                        type: 'button',
                        className: 'dshsv__bar-btn' + (libFilter === key ? ' is-on' : ''),
                        onClick: () => setLibFilter(key),
                      }, `${label} ${cnt}`)),
                      h('button', {
                        type: 'button',
                        className: 'dshsv__primary',
                        disabled: status !== 'ready' || isNewOpen,
                        onClick: openNew,
                      }, '+ 新建规则')),
                    newDrawer,
                    h('div', null, list),
                    h('div', { className: 'dshsv__foot' },
                      h('span', null, `共 ${items.length} 条本地资产（启用 ${items.filter(isEnabled).length} 条）`),
                      h('span', null, '·'),
                      h('button', { type: 'button', className: 'dshsv__ghost', disabled: status !== 'ready' || saving, onClick: () => fileRef.current?.click() }, '导入 JSON'),
                      h('span', null, '·'),
                      h('button', { type: 'button', className: 'dshsv__ghost', disabled: !items.length, onClick: exportRules }, '导出 JSON')))
                : h('div', { className: 'dshsv__grid' },
                    nav,
                    h('div', { style: { minWidth: 0 } },
                      h('div', { className: 'dshsv__head' },
                        h('div', { className: 'dshsv__head-left' },
                          h('h2', null, sectionTitle),
                          h('span', { className: 'dshsv__meta' }, `${activeEntries.length}/${entries.length} 生效 · ~${fmtTokens(totalTokens)} tok`)),
                        h('div', { style: { display: 'inline-flex', gap: '4px', alignItems: 'center' } },
                          pickableLibraryEntries.length > 0 && h('button', {
                            type: 'button',
                            className: 'dshsv__ghost',
                            onClick: () => setPickerOpen(v => !v),
                          }, pickerOpen ? '收起选用' : `从规则库选用 (${pickableLibraryEntries.length})`),
                          h('button', { type: 'button', className: 'dshsv__ghost is-strong', disabled: status !== 'ready' || isNewOpen, onClick: openNew }, '+ 添加规则'))),
                      pickerOpen && pickableLibraryEntries.length > 0 && h('div', { className: 'dshsv__picker' },
                        h('div', { className: 'dshsv__picker-head' },
                          h('span', null, `点击将规则库中的条目挂载到「${sectionTitle}」`),
                          h('button', { type: 'button', className: 'dshsv__ghost', onClick: () => switchTab('library') }, '管理规则库 →')),
                        pickableLibraryEntries.map(({ rule, index }) => h('div', { key: rule.id || `pick_${index}`, className: 'dshsv__picker-row' },
                          h('div', { style: { minWidth: 0 } },
                            h('div', { style: { fontWeight: 500, fontSize: '13px' } }, rule.label),
                            h('div', { className: 'dshsv__meta', style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } },
                              (isFavorite(rule) ? `@${rule.source.author || 'official'} · ` : '') + rule.content.replace(/\s+/g, ' ').slice(0, 60))),
                          h('button', {
                            type: 'button',
                            className: 'dshsv__ghost is-strong',
                            disabled: saving,
                            onClick: () => mountRuleIntoCurrentScope(index),
                          }, '+ 启用')))),
                      newDrawer,
                      h('div', null, list),
                      h('div', { className: 'dshsv__foot' },
                        h('button', { type: 'button', className: 'dshsv__ghost', onClick: () => setPreviewOpen(v => !v) }, previewOpen ? '收起注入预览' : '预览最终注入文本'),
                        previewOpen && activeEntries.length > 0 && h('button', { type: 'button', className: 'dshsv__ghost', onClick: copyPreview }, copied ? '已复制' : '复制全文')),
                      h('div', { className: 'dshsv__collapse' + (previewOpen ? ' is-open' : '') },
                        h('div', { className: 'dshsv__collapse-in' },
                          h('pre', { className: 'dshsv__preview' }, activeEntries.length ? rawPreview : '（当前无生效规则，不会注入任何内容）'))))))));
    }

    /* 侧边栏面板图标组件 */
    function Icon({ size = 20, active }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
        h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 3, stroke: active ? 'var(--dsw-alias-brand-primary,currentColor)' : 'currentColor', strokeWidth: 1.8 }),
        h('path', { d: 'M7 9h10M7 13h7M7 17h10', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }));
    }
    return {
      inject: ['slots'],
      /* 客户端插件挂载入口：注入全局样式并注册侧边栏、主管理面板及对话输入框下方快捷选择器 */
      apply(ctx) {
        ensureStyleMounted();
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
        const hostBridge = {
          get canOpenMainPanel() { return Boolean(readSvc('layout')?.selectPanel); },
          openMainPanel: () => { readSvc('layout')?.selectPanel?.('dsh-prompt-hub'); },
          subscribeWorkspaces: listener => {
            const sub = readSvc('workspaces')?.list?.subscribe;
            if (typeof sub === 'function') {
              try { return sub(listener) || (() => {}); } catch {}
            }
            return () => {};
          },
          resolveSessionWorkspaceId: (sessionId, knownWorkspaces) => {
            if (!sessionId) return null;
            const wsSnap = readSvc('workspaces')?.list?.getSnapshot?.();
            const byMembership = wsSnap?.items?.find?.(x => Array.isArray(x.sessionIds) && x.sessionIds.includes(sessionId))?.workspaceId;
            if (byMembership) return byMembership;
            const sessionSnap = readSvc('sessions')?.binding?.(sessionId)?.session?.getSnapshot?.();
            const cwd = sessionSnap?.cwd || sessionSnap?.header?.cwd;
            if (cwd && Array.isArray(knownWorkspaces)) {
              const byCwd = knownWorkspaces.find(w => w.path === cwd);
              if (byCwd) return byCwd.id;
            }
            return null;
          },
        };
        function View() { return h(Boundary, null, h(Panel, { hostNav })); }
        function InputSlotView(props) { return h(InputPromptPicker, { sessionId: props?.sessionId, hostBridge }); }

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: 'dsh-prompt-hub', order: 25, label: '提示词工坊' }, Icon));
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'dsh-prompt-hub' }, View));
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'dsh-prompt-hub-picker',
          order: 20,
          inject: sessionId => ({ sessionId }),
        }, InputSlotView));
      },
    };
  },
});

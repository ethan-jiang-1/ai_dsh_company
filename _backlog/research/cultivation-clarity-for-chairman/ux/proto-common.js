/* 培养区方案原型共用件：数据、组件、挂载。纯演示（假数据、无后端），形状取自真实 HQ 高管班子页。 */
(function () {
  const ROLES = {
    ceo: { s: 'CEO', n: 'CEO · 首席执行官', c: '#16181d', ch: '统筹战略方向、跨职能决策拍板与最终交付件正式发布，对产品立项、优先级取舍与公司级目标负责。' },
    vpe: { s: 'VPE', n: 'VP-Eng · 工程副总裁', c: '#f59e0b', ch: '负责技术架构、研发排期、工程可行性评估与技术风险把关，将业务需求转化为可落地的研发方案。' },
    vps: { s: 'VPS', n: 'VP-Sales · 销售副总裁', c: '#ef2d2d', ch: '负责客户声音、报价策略、商业机会与销售打单推进，确保产品方案具备真实商业竞争力。' },
    coo: { s: 'COO', n: 'COO · 首席运营官', c: '#22b55a', ch: '负责跨团队运营节奏、交付承接能力、排期协调与落地闭环，保障承诺按期兑现。' },
    cfo: { s: 'CFO', n: 'CFO · 首席财务官', c: '#2563eb', ch: '负责财务测算、毛利底线、预算约束与合规风控，为定价与资源投入提供量化依据。' },
    cmo: { s: 'CMO', n: 'CMO · 首席营销官', c: '#3f5fae', ch: '负责市场洞察、品牌定位、增长叙事与 MRD 市场需求定义，确保产品切中真实市场痛点。' },
  };
  const IDS = Object.keys(ROLES);
  const short = (id) => ROLES[id].s;
  const av = (id, cls) => `<span class="av ${cls || ''}" style="background:${ROLES[id].c}">${ROLES[id].s}</span>`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function seed() {
    return {
      rules: [
        { id: 'r1', role: 'ceo', text: '重大决策先给董事长一页纸结论，再展开依据。' },
        { id: 'r2', role: 'cmo', text: 'MRD 动笔前，先列出三个竞品的对比。' },
        { id: 'r3', role: 'cmo', text: '市场数据必须标注来源与日期。' },
        { id: 'r4', role: 'cfo', text: '任何超预算事项先给出对毛利的影响。' },
      ],
      props: [
        { id: 'p1', role: 'cmo', text: 'MRD 评审前，先过一遍真实用户访谈摘要。', from: 'CMO 自己提议' },
        { id: 'p2', role: 'vpe', text: '排期给区间而不是单点日期，并写明最大风险。', from: 'CEO 建议' },
      ],
      journal: 65,
      chats: {},
      n: 10,
    };
  }

  const rulesOf = (st, role) => st.rules.filter((r) => role === null || r.role === role);
  const propsOf = (st, role) => st.props.filter((r) => role === null || r.role === role);

  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast'; el.textContent = msg; document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  function ruleRow(r, o) {
    o = o || {};
    return `<div class="row">${o.showRole ? av(r.role, 'sm') : ''}<div class="lbl">${esc(r.text)}</div>`
      + (o.readonly ? '<span class="tag">只读</span>' : `<button class="btn ghost sm" data-act="verify" data-id="${r.id}">这条有效</button><button class="btn ghost sm" data-act="revoke" data-id="${r.id}">撤回</button>`)
      + '</div>';
  }
  function propRow(p, o) {
    o = o || {};
    return `<div class="row">${o.showRole ? av(p.role, 'sm') : ''}<div class="lbl">${esc(p.text)}<div class="sub">${esc(p.from)}${o.showRole ? ' · 对象 ' + short(p.role) : ''}</div></div>`
      + (o.readonly ? '<span class="tag">待该角色处理</span>' : `<button class="btn sm pri" data-act="adopt" data-id="${p.id}">采纳</button><button class="btn ghost sm" data-act="reject" data-id="${p.id}">拒绝</button>`)
      + '</div>';
  }
  function enactBox(role, o) {
    o = o || {};
    return `<div class="enact">${o.withRole ? `<span class="pre">让</span><select data-enact-role>${IDS.map((i) => `<option value="${i}" ${i === role ? 'selected' : ''}>${short(i)}</option>`).join('')}</select><span class="pre">今后</span>` : ''}`
      + `<input data-enact-text placeholder="${o.placeholder || '用一句话说清楚，例如：写 MRD 前先做竞品对比'}"><button class="btn acc" data-act="enact" data-role="${role || ''}">立规矩</button></div>`;
  }
  function chatPane(st, role) {
    const msgs = st.chats[role] || [{ me: false, t: `我是 ${short(role)}。想让我今后怎么做？说一句话，我整理成提案放进「等你批的建议」，你点采纳才生效。` }];
    return `<div class="chat"><div class="msgs">${msgs.map((m) => `<div class="msg ${m.me ? 'me' : ''}">${esc(m.t)}</div>`).join('')}</div>`
      + `<div class="composer"><input data-chat-text placeholder="和 ${short(role)} 聊聊怎么调…"><button class="btn sm" data-act="send" data-role="${role}">发送</button></div></div>`;
  }
  function fold(title, inner, open) { return `<details class="fold" ${open ? 'open' : ''}><summary>${title}</summary><div style="margin-top:8px">${inner}</div></details>`; }
  function workRecord() {
    return fold('记录一项具体工作（纠正某次做得不对的地方）', '<div class="meta">选一次真实对话 / 成品 → 写下想改善什么与证据。提交后进「等你批的建议」。</div><div style="margin-top:6px"><button class="btn sm">开始记录一项工作</button></div>');
  }
  function journalFold(st) {
    return fold(`笔记素材 · ${st.journal} 待审 <span class="tag">无需你操作</span>`, '<div class="meta">角色收工纪要，供维护者提炼，老板不用处理。</div>');
  }

  function hqHeader(opts) {
    opts = opts || {};
    return `<div class="hd"><div class="hd-row">${opts.back ? `<button class="back" data-act="${opts.back}">← ${opts.backText || '返回'}</button>` : '<span class="meta">返回对话</span>'}</div>`
      + `<div class="hd-row" style="margin-top:4px"><h2>梦之队总部</h2><p>需要你拍板的事项、正在推进的重点工作、成品与团队管理</p><span class="ws">当前公司盘：company-workspace</span></div>`
      + `<div class="tabs"><span>要务</span><span>决策与成品</span><span>底牌与规矩</span><span class="on">高管班子</span></div></div>`;
  }

  function execCard(st, id, o) {
    o = o || {};
    const nr = rulesOf(st, id).length, np = propsOf(st, id).length;
    const stat = id === (o.active || 'ceo') ? '<span class="tag ok">在线</span>' : '<span class="tag">待命</span>';
    const counts = o.counts ? `<span class="meta">${nr} 条规矩${np ? ` · <b style="color:var(--warn)">${np} 条待你批</b>` : ''}</span>` : (nr ? `<span class="meta">${nr} 条生效规矩</span>` : '');
    return `<article class="exec ${o.hot ? 'hot' : ''}" style="--rc:${ROLES[id].c}"><div class="h">${av(id)}<div><div class="nm">${ROLES[id].n}</div><div>${stat} ${counts}</div></div></div>`
      + `<p class="ch">${ROLES[id].ch}</p><div class="ac">${(o.actions || []).map((a) => `<button class="btn sm ${a[2] || ''}" data-act="${a[0]}" data-role="${id}">${a[1]}</button>`).join('')}</div></article>`;
  }
  const wall = (st, o) => `<section class="sec"><div class="sec-h"><h3>核心高管团队</h3><p>按职能与签字权分工协同，随时点名单聊或发起跨职能会审</p></div><div class="grid">${IDS.map((i) => execCard(st, i, o(i))).join('')}</div></section>`;

  /* 标准动作：采纳 / 拒绝 / 撤回 / 验证 / 立规矩 / 发送 */
  const baseActions = {
    adopt(st, d) { const p = st.props.find((x) => x.id === d.id); if (!p) return; st.props = st.props.filter((x) => x !== p); st.rules.push({ id: 'r' + (st.n++), role: p.role, text: p.text }); toast(`已采纳：${short(p.role)} 今后会按这条做`); },
    reject(st, d) { st.props = st.props.filter((x) => x.id !== d.id); toast('已拒绝'); },
    revoke(st, d) { st.rules = st.rules.filter((x) => x.id !== d.id); toast('已撤回'); },
    verify() { toast('已记录：这条有效'); },
    enact(st, d, root) {
      const t = root.querySelector('[data-enact-text]'); const sel = root.querySelector('[data-enact-role]');
      const role = sel ? sel.value : d.role; const text = t && t.value.trim();
      if (!text) { toast('先写一句话'); return false; }
      st.rules.push({ id: 'r' + (st.n++), role, text }); toast(`已立规矩 → ${short(role)}（可在规矩里撤回）`);
    },
    send(st, d, root) {
      const t = root.querySelector('[data-chat-text]'); const text = t && t.value.trim(); if (!text) return false;
      const role = d.role; const list = st.chats[role] || (st.chats[role] = [{ me: false, t: `我是 ${short(role)}。想让我今后怎么做？说一句话，我整理成提案放进「等你批的建议」，你点采纳才生效。` }]);
      list.push({ me: true, t: text }, { me: false, t: '收到。我整理成一条提案放进「等你批的建议」，你点采纳才生效。' });
      st.props.push({ id: 'p' + (st.n++), role, text, from: `${short(role)} 工坊对话提出` });
    },
  };

  function boot(cfg) {
    const st = Object.assign(seed(), structuredClone(cfg.state || {}));
    const actions = Object.assign({}, baseActions, cfg.actions || {});
    const root = document.getElementById('root');
    const controls = (cfg.controls || []).map((c) => `<div class="grp"><b>${c.label}</b>${c.opts.map((o) => `<button class="chip" data-ctl="${c.key}" data-v="${o[0]}">${o[1]}</button>`).join('')}</div>`).join('');
    root.innerHTML = `<div class="lab"><h1>${cfg.title}</h1><p class="lead">${cfg.lead}</p>`
      + `<div class="toolbar"><div class="grp"><a href="index.html">← 全部方案</a></div>${controls}<div class="grp"><b>主题</b><button class="chip" data-theme-btn="light">浅</button><button class="chip" data-theme-btn="dark">深</button><button class="chip" data-reset>重置</button></div></div>`
      + `<div class="verdict">${(cfg.verdict || []).map((v) => `<div class="${v[2] || ''}"><b>${v[0]}</b>${v[1]}</div>`).join('')}</div>`
      + `<div class="win"><div class="shell"><aside class="side"><div class="brand">DSH 梦之队</div><div class="it">＋ 新会话</div><div class="it on">梦之队总部</div><div class="sep">工作区</div><div class="it">company-workspace</div><div class="it" style="padding-left:20px">介绍你自己</div><div class="it" style="padding-left:20px">调整 CEO 能力的途径</div><div class="it" style="padding-left:20px">委派 CMO 起草 MRD 并评审</div></aside><main class="main" id="app"></main></div></div></div>`;
    const app = document.getElementById('app');
    const sync = () => {
      root.querySelectorAll('[data-ctl]').forEach((b) => b.setAttribute('aria-pressed', String(String(st[b.dataset.ctl]) === b.dataset.v)));
      root.querySelectorAll('[data-theme-btn]').forEach((b) => b.setAttribute('aria-pressed', String(document.documentElement.dataset.theme === b.dataset.themeBtn || (!document.documentElement.dataset.theme && b.dataset.themeBtn === 'light'))));
    };
    const render = () => { app.innerHTML = cfg.render(st); sync(); };
    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-act],[data-ctl],[data-theme-btn],[data-reset],[data-chip]'); if (!t) return;
      if (t.dataset.themeBtn) { document.documentElement.dataset.theme = t.dataset.themeBtn; sync(); return; }
      if (t.hasAttribute('data-reset')) { Object.assign(st, seed(), structuredClone(cfg.state || {})); render(); return; }
      if (t.dataset.ctl) { const v = t.dataset.v; st[t.dataset.ctl] = v; if (cfg.onControl) cfg.onControl(st, t.dataset.ctl, v); render(); return; }
      if (t.dataset.act) { const fn = actions[t.dataset.act]; if (!fn) return; const r = fn(st, t.dataset, app); if (r !== false) render(); }
    });
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const t = e.target; if (t.matches('[data-enact-text]')) app.querySelector('[data-act=enact]').click();
      if (t.matches('[data-chat-text]')) app.querySelector('[data-act=send]').click();
    });
    render();
    return { st, render, app };
  }

  window.P = { ROLES, IDS, av, short, esc, seed, rulesOf, propsOf, toast, ruleRow, propRow, enactBox, chatPane, fold, workRecord, journalFold, hqHeader, execCard, wall, boot, baseActions };
})();

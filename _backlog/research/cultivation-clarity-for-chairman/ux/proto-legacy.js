/* 现状 / 方案 0 共用：复刻今天的左板 + 右栏（药丸 ≠ 活动会话 ⇒ 只读视角）。 */
(function () {
  const { P } = window;
  function legacy(st, fix) {
    const act = st.active, pill = st.pill, ro = pill !== act;
    const cards = P.wall(st, (i) => ({ active: act, actions: [['startRole', '以此角色开会', 'pri'], ['profile', '查看档案', 'ghost'], ['enactCard', '立规矩', 'ghost']] }));
    const pills = `<div class="pills">${P.IDS.map((i) => `<button class="pill" data-act="pill" data-role="${i}" aria-pressed="${i === pill}"><span class="m" style="background:${P.ROLES[i].c}">${P.short(i)[0]}</span>${P.short(i)}</button>`).join('')}<button class="btn sm" data-act="enactCard" data-role="${pill}">一句话立规矩</button></div>`;
    const banner = ro ? (fix
      ? `<div class="banner"><span>要批 <b>${P.short(pill)}</b> 的建议，需要先开一个 ${P.short(pill)} 会话（现在你站在 ${P.short(act)} 会话里）。</span><button class="btn sm" data-act="switchActive" data-role="${pill}">开启 ${P.short(pill)} 会话</button></div>`
      : `<div class="banner"><span>当前以只读视角查看 ${P.short(pill)} 的方法层（活动会话为 ${P.short(act)}，写操作仅在对应角色会话中开放）。</span><button class="btn sm" data-act="switchActive" data-role="${pill}">开启 ${P.short(pill)} 会话以治理</button></div>`) : '';
    const mineProps = P.propsOf(st, pill), mineRules = P.rulesOf(st, pill);
    const board = `<div class="panel">`
      + `<div class="sec"><div class="sec-h"><h3>${ro ? `角色方法层：${P.ROLES[pill].n}` : `我的分身：${P.ROLES[pill].n}`}</h3><p>${ro ? '只读查看：' : ''}${P.ROLES[pill].n}（company-workspace，方法按各自角色独立沉淀）。</p></div></div>`
      + (ro ? '' : `<div class="card sec"><b>让角色今后的工作更好</b><div class="meta">从一项真实工作或改进目标开始，写下下次想看到的做法。</div><div style="margin-top:8px">${P.enactBox(pill)}</div></div>`)
      + `<div class="sec"><div class="sec-h"><h3>${ro ? '待该角色处理' : '需要我处理'}</h3>${ro && !mineProps.length ? '<p>该角色暂无待处理或已处理记录（工作区其它角色共有 2 条）。</p>' : ''}</div>${mineProps.map((p) => P.propRow(p, { readonly: ro })).join('')}</div>`
      + `<div class="sec"><div class="sec-h"><h3>已采纳的方法</h3>${!mineRules.length ? '<p>该角色还没有已采纳的方法。</p>' : ''}</div>${mineRules.map((r) => P.ruleRow(r, { readonly: ro })).join('')}</div>`
      + P.journalFold(st).replace('笔记素材', '工作笔记素材（不用你操作）')
      + `<details class="fold"><summary>怎么养</summary><div class="meta" style="margin-top:6px">点上面「开始记录一项工作」……采纳 = 把做法写进那个角色的方法层……（共 6 条说明）</div></details></div>`;
    const dim = fix && ro;
    const chat = `<div class="panel ${dim ? 'dim' : ''}">`
      + (ro ? `<div class="meta" style="margin-bottom:8px">右侧对话工坊归属：${P.short(act)}（与左侧只读浏览的方法层相互独立）。</div>` : '')
      + (fix ? `<div class="ph">${P.av(act, 'sm')}<b>正在和 ${P.short(act)} 对话${ro ? `——不是 ${P.short(pill)}` : ''}</b></div>` : '')
      + P.chatPane(st, act) + '</div>';
    return `${P.hqHeader()}<div class="body">${cards}${pills}${banner}<div class="split">${board}${chat}</div></div>`;
  }
  const actions = {
    pill(st, d) { st.pill = d.role; },
    switchActive(st, d) { st.active = d.role; P.toast(`已切到 ${P.short(d.role)} 会话（现实中是离开 HQ、新开会话再回来）`); },
    startRole(st, d) { st.active = d.role; P.toast(`已以 ${P.short(d.role)} 开会`); },
    profile() { P.toast('（右栏打开档案）'); return false; },
    enactCard() { P.toast('（弹出「一句话立规矩」小窗）'); return false; },
  };
  P.legacy = legacy; P.legacyActions = actions;
})();

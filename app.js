/* ROTA TN — inicialização, navegação, componentes de interface */
(function () {
  const U = App.U, S = App.Store, E = App.Engine;

  /* ---------- Cache de cálculos ---------- */
  let cache = {};
  App.dirty = () => { cache = {}; S.save(); };
  App.clearCache = () => { cache = {}; };

  /* ---------- Filtros globais ---------- */
  App.F = { grupo: '', rota: '', inicio: '', dias: '', turma: '', escala: '', tipo: '', hora: '', sentido: '', cenario: '', base: '' };
  App.activeFilters = () => Object.entries(App.F).filter(([, v]) => v !== '' && v != null);
  App.ctxOpts = () => {
    const F = App.F; const params = {};
    if (F.grupo) params.escopo = F.grupo; if (F.inicio) params.calInicio = F.inicio; if (F.dias) params.diasCal = +F.dias; if (F.base) params.base = F.base;
    const o = { params };
    if (F.turma) o.paxFilter = (x) => F.turma === 'ADM' ? E.isAdm(x) : x.turma === F.turma;
    if (F.cenario) { const sc = S.current.scenarios.find(s => s.id === F.cenario); if (sc) { const a = E.applyScenario(sc); o.pax = a.pax; o.routes = a.routes; Object.assign(params, a.params); } }
    return o;
  };
  App.tripFilter = (t) => { const F = App.F; return (!F.rota || t.rota === F.rota) && (!F.escala || t.grupo === F.escala) && (!F.tipo || t.tipo === F.tipo) && (!F.hora || t.hora === F.hora) && (!F.sentido || t.sentido === F.sentido); };

  App.get = (k) => {
    if (cache[k]) return cache[k];
    if (k === 'ctx') cache[k] = E.ctx(App.ctxOpts());
    else if (k === 'tripsAll') cache[k] = E.trips(App.get('ctx'));
    else if (k === 'trips') cache[k] = App.get('tripsAll').filter(App.tripFilter);
    else if (k === 'compat') cache[k] = E.compat(App.get('tripsAll'));
    else if (k === 'alerts') cache[k] = E.alerts(App.get('tripsAll'), App.get('compat')).filter(a => !App.F.rota || a.rota === App.F.rota);
    else if (k === 'opt') cache[k] = E.optimize(App.get('tripsAll'), App.get('compat'), { maxGrupo: S.current.params.optMaxGrupo, minIdx: S.current.params.optMinIdx });
    else if (k === 'stats') cache[k] = E.routeStats(App.get('trips'));
    else if (k === 'global') cache[k] = E.globalStats(App.get('trips'));
    else if (k === 'fleet') cache[k] = E.fleet(App.get('trips'));
    else if (k === 'sm') cache[k] = E.scenarioMatrix(App.get('trips'));
    else if (k === 'quality') cache[k] = E.quality();
    else if (k === 'prio') cache[k] = E.priority(App.get('stats'), App.get('quality').porRota);
    else if (k === 'reconcile') cache[k] = E.reconcile();
    else if (k === 'clusters') cache[k] = E.clusterPeople(E.paxBase());
    else if (k === 'base') cache[k] = { trips: App.get('trips'), global: App.get('global'), fleet: App.get('fleet'), stats: App.get('stats') };
    return cache[k];
  };

  /* ---------- Componentes HTML ---------- */
  const H = App.H = {};
  H.esc = U.esc;
  H.card = (title, body, opts) => {
    opts = opts || {};
    return `<section class="card ${opts.cls || ''}">${title ? `<header class="card-h"><div><h3>${title}</h3>${opts.q ? `<p class="q">${opts.q}</p>` : ''}</div>${opts.tools ? `<div class="tools">${opts.tools}</div>` : ''}</header>` : ''}<div class="card-b">${body}</div></section>`;
  };
  H.kpi = (label, value, sub, st, go) => `<div class="kpi ${st || ''} ${go ? 'link' : ''}" ${go ? `data-go="${go}" title="Ver análise detalhada"` : ''}><span class="kl">${label}</span><span class="kv">${value}</span>${sub ? `<span class="ks">${sub}</span>` : ''}</div>`;
  /* Modal */
  H.modal = (title, html) => {
    let m = document.getElementById('modal'); if (m) m.remove();
    m = document.createElement('div'); m.id = 'modal'; m.className = 'modal-bg';
    m.innerHTML = `<div class="modal"><header><h3>${title}</h3><button class="icon m-x" aria-label="Fechar">✕</button></header><div class="modal-b">${html}</div></div>`;
    document.body.appendChild(m);
    m.addEventListener('click', e => { if (e.target === m || e.target.classList.contains('m-x')) m.remove(); });
    return m.querySelector('.modal-b');
  };
  // Registros que originaram um cálculo (somente IDs pseudônimos)
  App.showRecords = (ids, title, note) => {
    const pm = new Map(S.current.passengers.map(x => [x.id, x]));
    const rows = [...new Set(ids)].map(id => pm.get(id)).filter(Boolean);
    const box = H.modal(title + ` <small class="muted">(${rows.length})</small>`, (note ? H.note(note) : '') + H.table(rows, [{ label: 'ID', k: 'id' }, { label: 'Turma', k: 'turma' }, { label: 'Jornada', k: 'jornadaCat' }, { label: 'Rota ida', k: 'rotaIda' }, { label: 'Rota retorno', k: 'rotaRetorno' }, { label: 'Ida no FDS', f: x => E.idaRoute(x, 'FDS').rota }, { label: 'Validação', f: x => H.badge(E.paxValid(x), { Confirmado: 'ok', Provável: 'info', Pendente: 'warn', Inconsistente: 'crit', Excluído: '' }[E.paxValid(x)]) }, { label: 'Bairro', k: 'bairro' }, { label: 'Ponto', k: 'pontoId' }]) + '<div class="row"><button class="btn sm ghost" id="recCsv">Baixar CSV</button></div>');
    box.querySelector('#recCsv').addEventListener('click', () => U.download('registros.csv', '\ufeffid;turma;rota_ida;rota_retorno;bairro\n' + rows.map(x => [x.id, x.turma, x.rotaIda, x.rotaRetorno, x.bairro].join(';')).join('\n'), 'text/csv'));
  };
  /* Gráficos simples (SVG/HTML) */
  H.groupBars = (items, names, opts) => { // items [{label, a, b}]
    opts = opts || {}; const max = Math.max(1, ...items.flatMap(i => [i.a || 0, i.b || 0]));
    return `<div class="legend"><span><i class="sw a"></i>${names[0]}</span><span><i class="sw b"></i>${names[1]}</span></div><div class="gbars">` + items.map(i => `<div class="gb-row" title="${U.esc(i.label)}: ${names[0]} ${opts.fmt ? opts.fmt(i.a) : U.fmt(i.a)} · ${names[1]} ${opts.fmt ? opts.fmt(i.b) : U.fmt(i.b)}"><span class="bl">${U.esc(i.label)}</span><span class="gb"><span class="bf a" style="width:${100 * (i.a || 0) / max}%"></span><span class="bf b" style="width:${100 * (i.b || 0) / max}%"></span></span><span class="bv">${opts.fmt ? opts.fmt(i.a) : U.fmt(i.a)} · ${opts.fmt ? opts.fmt(i.b) : U.fmt(i.b)}</span></div>`).join('') + '</div>';
  };
  H.lineChart = (pts, opts) => { // pts [{x(label), y}]
    opts = opts || {}; if (!pts.length) return H.note('Sem dados.');
    const W = 720, Hh = 200, pl = 44, pb = 26, pt = 10, pr = 10;
    const ys = pts.map(p => p.y).filter(v => v != null); const max = Math.max(opts.max || 0, ...ys) || 1, min = opts.min != null ? opts.min : 0;
    const X = i => pl + (W - pl - pr) * (pts.length === 1 ? 0.5 : i / (pts.length - 1)), Y = v => pt + (Hh - pt - pb) * (1 - (v - min) / (max - min || 1));
    const ticks = [0, 0.5, 1].map(f => min + (max - min) * f);
    const path = pts.map((p, i) => p.y == null ? '' : (i && pts[i - 1].y != null ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join(' ');
    const ref = opts.ref != null ? `<line x1="${pl}" x2="${W - pr}" y1="${Y(opts.ref)}" y2="${Y(opts.ref)}" class="ref"/><text x="${W - pr}" y="${Y(opts.ref) - 4}" text-anchor="end" class="tk">${opts.refLabel || ''}</text>` : '';
    const step = Math.max(1, Math.ceil(pts.length / 10));
    return `<svg viewBox="0 0 ${W} ${Hh}" class="lc" role="img" aria-label="${U.esc(opts.title || 'gráfico de linha')}">
      ${ticks.map(t => `<line x1="${pl}" x2="${W - pr}" y1="${Y(t)}" y2="${Y(t)}" class="grid"/><text x="${pl - 6}" y="${Y(t) + 4}" text-anchor="end" class="tk">${opts.fmt ? opts.fmt(t) : U.fmt(t)}</text>`).join('')}
      ${ref}<path d="${path}" class="ln"/>
      ${pts.map((p, i) => p.y == null ? '' : `<circle cx="${X(i)}" cy="${Y(p.y)}" r="9" class="hit"><title>${U.esc(p.x)}: ${opts.fmt ? opts.fmt(p.y) : U.fmt(p.y)}</title></circle><circle cx="${X(i)}" cy="${Y(p.y)}" r="3" class="pt"/>`).join('')}
      ${pts.map((p, i) => i % step === 0 ? `<text x="${X(i)}" y="${Hh - 8}" text-anchor="middle" class="tk">${U.esc(p.x)}</text>` : '').join('')}
    </svg>`;
  };
  H.badge = (txt, st) => `<span class="badge ${st || ''}">${U.esc(txt)}</span>`;
  H.note = (txt, st) => `<div class="note ${st || ''}">${txt}</div>`;
  H.heat = (v, max) => { // sequencial verde-petróleo
    if (v == null || !isFinite(v)) return '';
    const t = Math.max(0, Math.min(1, max ? v / max : v));
    const l = 96 - t * 62; return `background:hsl(180 ${30 + t * 40}% ${l}%);color:${l < 55 ? '#fff' : '#1f2937'}`;
  };
  H.occStyle = (o, pr) => {
    if (o == null) return '';
    if (o > pr.teto + 1e-9) return 'background:#fde2e1;color:#991b1b;font-weight:600';
    return H.heat(o, 1);
  };
  // Tabela simples: cols [{k,label,f(row)->html, cls, num}]
  H.table = (rows, cols, opts) => {
    opts = opts || {};
    const head = cols.map(c => `<th class="${c.num ? 'num' : ''}" ${c.title ? `title="${U.esc(c.title)}"` : ''}>${c.label}</th>`).join('');
    const body = rows.map((r, i) => `<tr ${opts.rowAttr ? opts.rowAttr(r, i) : ''}>` + cols.map(c => { const v = c.f ? c.f(r, i) : U.esc(r[c.k]); return `<td class="${c.num ? 'num' : ''} ${c.cls || ''}" ${c.style ? `style="${c.style(r)}"` : ''}>${v == null ? '' : v}</td>`; }).join('') + '</tr>').join('');
    const foot = opts.foot ? `<tfoot><tr>${opts.foot.map((f, i) => `<td class="${cols[i] && cols[i].num ? 'num' : ''}">${f == null ? '' : f}</td>`).join('')}</tr></tfoot>` : '';
    return `<div class="tw ${opts.cls || ''}"><table class="t">${opts.caption ? `<caption>${opts.caption}</caption>` : ''}<thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" class="empty">Sem dados — importe planilhas em “Dados”.</td></tr>`}</tbody>${foot}</table></div>`;
  };
  H.bars = (items, opts) => { // barras horizontais: [{label, v, sub, st}]
    opts = opts || {}; const max = opts.max || Math.max(1, ...items.map(i => i.v || 0));
    return `<div class="bars">` + items.map(i => `<div class="bar-row" title="${U.esc(i.label)}: ${U.esc(i.title || U.fmt(i.v, opts.d))}"><span class="bl">${U.esc(i.label)}</span><span class="bt"><span class="bf ${i.st || ''}" style="width:${Math.max(0.5, 100 * (i.v || 0) / max)}%"></span>${opts.mark != null ? `<span class="bm" style="left:${100 * opts.mark / max}%"></span>` : ''}</span><span class="bv">${i.txt != null ? i.txt : U.fmt(i.v, opts.d)}</span></div>`).join('') + `</div>`;
  };
  H.pareto = (items) => { // [{label, v}] ordenado desc → barras + % acumulado
    const tot = U.sum(items.map(i => i.v)) || 1; let acc = 0;
    return H.table(items.map(i => { acc += i.v; return Object.assign({}, i, { acc: acc / tot }); }), [
      { label: 'Item', f: r => U.esc(r.label) },
      { label: 'Valor', num: true, f: r => U.fmt(r.v) },
      { label: '', f: r => `<span class="mini"><span style="width:${100 * r.v / items[0].v}%"></span></span>` },
      { label: '% acumulado', num: true, f: r => `<b class="${r.acc <= 0.8 ? 'txt-teal' : ''}">${U.pct(r.acc)}</b>` }
    ]);
  };
  H.select = (id, opts, val, attrs) => `<select id="${id}" ${attrs || ''}>${opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${U.esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${U.esc(l)}</option>`; }).join('')}</select>`;
  H.field = (label, input, help) => `<label class="fld"><span>${label}</span>${input}${help ? `<small>${help}</small>` : ''}</label>`;
  H.slotLabel = (k) => (E.SLOTS.find(s => s.k === k) || {}).label || k;
  H.cenLabel = (k) => (E.CENARIOS.find(s => s.k === k) || {}).label || k;
  H.method = (txt) => `<details class="method"><summary>Método e fórmulas</summary><div>${txt}</div></details>`;
  H.progress = (items) => `<ol class="progress">${items.map(i => `<li class="${i.st}"><b>${i.q}</b><span>${i.txt}</span></li>`).join('')}</ol>`;

  /* ---------- Grade editável ---------- */
  // cfg: {id, rows (array ref), cols:[{k,label,type:'text'|'num'|'select'|'ro', opts, w}], onChange(row,k,v,old), onDelete(row), onAdd(), pageSize, filterFn}
  H.grid = (el, cfg) => {
    const st = { page: 0, q: '', sort: null, dir: 1 };
    const pageSize = cfg.pageSize || 50;
    const draw = () => {
      let rows = cfg.rows();
      if (st.q) { const q = U.clean(st.q); rows = rows.filter(r => cfg.cols.some(c => U.clean(r[c.k]).includes(q))); }
      if (st.sort) rows = [...rows].sort((a, b) => { const x = a[st.sort], y = b[st.sort]; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x == null ? '' : x).localeCompare(String(y == null ? '' : y), 'pt', { numeric: true })) * st.dir; });
      const pages = Math.max(1, Math.ceil(rows.length / pageSize)); if (st.page >= pages) st.page = pages - 1;
      const view = rows.slice(st.page * pageSize, (st.page + 1) * pageSize);
      el.innerHTML = `<div class="grid-tools"><input type="search" placeholder="Buscar…" value="${U.esc(st.q)}" class="g-q">
        <span class="muted">${U.fmt(rows.length)} registros</span>
        <span class="sp"></span>${cfg.onAdd ? '<button class="btn sm g-add">+ Adicionar</button>' : ''}${cfg.extraTools || ''}
        <button class="btn sm ghost g-prev" ${st.page ? '' : 'disabled'}>‹</button><span class="muted">${st.page + 1}/${pages}</span><button class="btn sm ghost g-next" ${st.page < pages - 1 ? '' : 'disabled'}>›</button></div>
        <div class="tw"><table class="t edit"><thead><tr>${cfg.cols.map(c => `<th data-k="${c.k}" class="sortable" style="${c.w ? 'min-width:' + c.w + 'px' : ''}">${c.label}${st.sort === c.k ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}${cfg.onDelete ? '<th></th>' : ''}</tr></thead>
        <tbody>${view.map(r => `<tr data-id="${U.esc(r[cfg.key || 'id'])}">${cfg.cols.map(c => {
          const v = r[c.k] == null ? '' : r[c.k];
          if (c.type === 'ro') return `<td class="ro">${c.f ? c.f(r) : U.esc(v)}</td>`;
          if (c.type === 'select') return `<td><select data-k="${c.k}">${(typeof c.opts === 'function' ? c.opts(r) : c.opts).map(o => `<option ${String(o) === String(v) ? 'selected' : ''}>${U.esc(o)}</option>`).join('')}${(typeof c.opts === 'function' ? c.opts(r) : c.opts).includes(v) ? '' : `<option selected>${U.esc(v)}</option>`}</select></td>`;
          if (c.type === 'bool') return `<td class="c"><input type="checkbox" data-k="${c.k}" ${v ? 'checked' : ''}></td>`;
          return `<td><input data-k="${c.k}" value="${U.esc(v)}" ${c.type === 'num' ? 'inputmode="decimal" class="num"' : ''}></td>`;
        }).join('')}${cfg.onDelete ? '<td><button class="icon g-del" title="Excluir">✕</button></td>' : ''}</tr>`).join('') || `<tr><td colspan="${cfg.cols.length + 1}" class="empty">Nenhum registro.</td></tr>`}</tbody></table></div>`;
      const all = cfg.rows(); const key = cfg.key || 'id';
      const find = (id) => all.find(r => String(r[key]) === id);
      el.querySelector('.g-q').addEventListener('change', e => { st.q = e.target.value; st.page = 0; draw(); });
      el.querySelectorAll('th.sortable').forEach(th => th.addEventListener('click', () => { const k = th.dataset.k; if (st.sort === k) st.dir *= -1; else { st.sort = k; st.dir = 1; } draw(); }));
      const prev = el.querySelector('.g-prev'), next = el.querySelector('.g-next');
      prev.addEventListener('click', () => { st.page--; draw(); }); next.addEventListener('click', () => { st.page++; draw(); });
      if (cfg.onAdd) el.querySelector('.g-add').addEventListener('click', () => { cfg.onAdd(); st.q = ''; st.page = 0; draw(); });
      el.querySelectorAll('tbody input, tbody select').forEach(inp => inp.addEventListener('change', e => {
        const tr = e.target.closest('tr'); const r = find(tr.dataset.id); if (!r) return;
        const k = e.target.dataset.k; const col = cfg.cols.find(c => c.k === k); const old = r[k];
        let v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
        if (col.type === 'num') v = U.num(v);
        if (col.norm) v = col.norm(v);
        r[k] = v; S.log(cfg.entity || 'registro', r[key], k, old, v);
        if (cfg.onChange) cfg.onChange(r, k, v, old);
        App.dirty();
      }));
      if (cfg.onDelete) el.querySelectorAll('.g-del').forEach(b => b.addEventListener('click', e => {
        const r = find(e.target.closest('tr').dataset.id); if (!r) return;
        if (!confirm('Excluir ' + r[key] + '?')) return;
        cfg.onDelete(r); S.log(cfg.entity || 'registro', r[key], 'exclusão', '', ''); App.dirty(); draw();
      }));
      if (cfg.after) cfg.after(el);
    };
    draw(); return { draw };
  };

  /* ---------- Exportação ---------- */
  App.exportXlsx = (name, sheets) => {
    if (typeof XLSX === 'undefined') { U.toast('Biblioteca de planilhas não carregou.', 'err'); return; }
    const wb = XLSX.utils.book_new();
    Object.entries(sheets).forEach(([n, rows]) => { XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ info: 'sem dados' }]), n.slice(0, 31)); });
    XLSX.writeFile(wb, name);
  };

  /* ---------- Navegação ---------- */
  App.NAV = [
    { sec: 'Torre de controle' },
    { id: 'visao', ic: '◎', label: '1. Visão geral' },
    { id: 'dados', ic: '⇪', label: '2. Base de dados' },
    { id: 'qualidade', ic: '⚑', label: '3. Qualidade dos dados' },
    { id: 'escala', ic: '▦', label: '4. Escalas' },
    { sec: '01 · Quanto precisamos transportar?' },
    { id: 'matriz', ic: '▤', label: '5. Demanda' },
    { id: 'auditoria', ic: '✓', label: 'Auditoria cadastral' },
    { sec: '02 · Quanto conseguimos transportar?' },
    { id: 'capacidade', ic: '▣', label: '6. Capacidade' },
    { sec: '03 · Onde estão as ineficiências?' },
    { id: 'eficiencia', ic: '▲', label: '7. Eficiência e alertas' },
    { id: 'risco', ic: '⚠', label: 'Risco de lotação' },
    { sec: '04 · Quem pode absorver?' },
    { id: 'territorio', ic: '⌖', label: '8. Território' },
    { id: 'paradas', ic: '◫', label: 'Agrupar paradas' },
    { id: 'compat', ic: '⧉', label: '9. Compatibilidade' },
    { id: 'roptn', ic: '⇄', label: '10. Integração ROP × TN' },
    { sec: '05 · Quantos ônibus retirar?' },
    { id: 'simulador', ic: '⟳', label: '11. Simulador' },
    { id: 'otimizacao', ic: '◆', label: '12. Otimização e recomendações' },
    { sec: '06 · Quanto economizar?' },
    { id: 'financeiro', ic: 'R$', label: '13. Financeiro' },
    { sec: 'Gestão' },
    { id: 'plano', ic: '✎', label: '14. Plano de ação (A3 · 5W2H)' },
    { id: 'decisao', ic: '☰', label: 'Matriz mestre de decisão' },
    { id: 'relatorios', ic: '⎙', label: '15. Relatórios' },
    { id: 'params', ic: '⚙', label: '16. Configurações' },
    { id: 'inventario', ic: '≡', label: 'Inventário de dados' },
    { id: 'historico', ic: '⟲', label: 'Histórico / auditoria' }
  ];
  App.current = 'visao';

  App.go = (id) => {
    App.current = id;
    document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.id === id));
    const item = App.NAV.find(n => n.id === id);
    document.getElementById('pageTitle').textContent = item ? item.label : '';
    const main = document.getElementById('view');
    App.renderFilterBar(); App.renderDemoBanner();
    try { main.innerHTML = ''; (App.V[id] || (() => { main.innerHTML = 'Em construção'; }))(main); }
    catch (err) { console.error(err); main.innerHTML = H.note('Erro ao montar esta tela: ' + U.esc(err.message), 'crit'); }
    document.body.classList.remove('nav-open'); main.scrollTop = 0; window.scrollTo(0, 0);
    try { history.replaceState(null, '', '#' + id); } catch (e) { }
  };
  App.refresh = () => App.go(App.current);

  App.renderNav = () => {
    document.getElementById('nav').innerHTML = App.NAV.map(n => n.sec ? `<div class="nav-sec">${n.sec}</div>` : `<a href="#${n.id}" data-id="${n.id}"><i>${n.ic}</i>${n.label}</a>`).join('');
    document.querySelectorAll('.nav a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); App.go(a.dataset.id); }));
  };

  App.renderProjectBar = async () => {
    const list = await S.listProjects();
    const all = await Promise.all(list.map(x => S.peekDemo ? S.peekDemo(x.id) : false));
    const isDemo = S.current && S.current.demo;
    const sel = document.getElementById('projSel');
    sel.innerHTML = list.filter((x, i) => !!all[i] === !!isDemo).map(p => `<option value="${p.id}" ${S.current && p.id === S.current.id ? 'selected' : ''}>${U.esc(p.name)}</option>`).join('');
    document.getElementById('modeSel').value = isDemo ? 'demo' : 'real';
  };
  App.renderDemoBanner = () => { document.body.classList.toggle('is-demo', !!(S.current && S.current.demo)); };

  /* ---------- Barra de filtros globais ---------- */
  App.renderFilterBar = () => {
    const bar = document.getElementById('fbar'); if (!bar || !S.current) return;
    const p = S.current, pr = p.params, F = App.F;
    const groups = [...new Set(p.routes.map(r => r.grupo))].filter(Boolean).sort();
    const rotas = p.routes.filter(r => r.grupo === (F.grupo || pr.escopo)).map(r => r.codigo).sort();
    const act = App.activeFilters();
    bar.innerHTML = `<button class="btn sm ghost f-tog">Filtros${act.length ? ' (' + act.length + ')' : ''} ▾</button>
      <div class="f-items">
      ${H.select('f_grupo', [['', 'Grupo: ' + pr.escopo], ...groups.map(g => [g, 'Grupo: ' + g])], F.grupo, 'data-f="grupo"')}
      ${H.select('f_rota', [['', 'Todas as rotas'], ...rotas], F.rota, 'data-f="rota"')}
      <input type="date" data-f="inicio" value="${F.inicio || pr.calInicio}" title="Início do período">
      ${H.select('f_dias', [['', pr.diasCal + ' dias'], ['7', '7 dias'], ['14', '14 dias'], ['28', '28 dias'], ['56', '56 dias'], ['91', '91 dias'], ['365', '1 ano']], F.dias, 'data-f="dias"')}
      ${H.select('f_turma', [['', 'Todas as turmas'], 'A', 'B', 'C', 'D', 'ADM'], F.turma, 'data-f="turma"')}
      ${H.select('f_escala', [['', 'Grupos AC e BD'], ['AC', 'Grupo AC'], ['BD', 'Grupo BD']], F.escala, 'data-f="escala"')}
      ${H.select('f_tipo', [['', 'Útil e FDS'], ['UTIL', 'Dias úteis'], ['FDS', 'Fim de semana']], F.tipo, 'data-f="tipo"')}
      ${H.select('f_hora', [['', 'Todos os horários'], pr.horaDia, pr.horaNoite], F.hora, 'data-f="hora"')}
      ${H.select('f_sent', [['', 'Ida e retorno'], ['IDA', 'Ida'], ['RETORNO', 'Retorno']], F.sentido, 'data-f="sentido"')}
      ${H.select('f_cen', [['', 'Cenário: atual'], ...p.scenarios.map(s => [s.id, 'Cenário: ' + s.nome])], F.cenario, 'data-f="cenario"')}
      ${H.select('f_base', [['', 'Status: ' + (E.BASES[pr.base] || '')], ...Object.entries(E.BASES)], F.base, 'data-f="base"')}
      ${act.length ? '<button class="btn sm ghost f-clear">Limpar</button>' : ''}</div>`;
    bar.querySelector('.f-tog').addEventListener('click', () => bar.classList.toggle('open'));
    bar.querySelectorAll('[data-f]').forEach(i => i.addEventListener('change', () => { let v = i.value; if (i.dataset.f === 'inicio' && v === pr.calInicio) v = ''; App.F[i.dataset.f] = v; if (i.dataset.f === 'grupo') App.F.rota = ''; cache = {}; App.refresh(); }));
    const c = bar.querySelector('.f-clear'); if (c) c.addEventListener('click', () => { Object.keys(App.F).forEach(k => App.F[k] = ''); cache = {}; App.refresh(); });
    bar.classList.toggle('has', act.length > 0);
  };
  App.filterText = () => { const a = App.activeFilters(); return a.length ? a.map(([k, v]) => k + '=' + (k === 'cenario' ? ((S.current.scenarios.find(s => s.id === v) || {}).nome || v) : v)).join(' · ') : 'sem filtros'; };

  App.init = async () => {
    App.renderNav();
    try { await S.open(); } catch (e) { document.getElementById('view').innerHTML = H.note('Este navegador bloqueou o armazenamento local (IndexedDB). Abra em Chrome/Edge sem modo anônimo.', 'crit'); return; }
    const last = await S.lastId();
    if (last) await S.load(last);
    if (!S.current) { const all = await S.listProjects(); if (all.length) await S.load(all[0].id); else await S.create('Projeto TN'); }
    await App.renderProjectBar();
    document.getElementById('projSel').addEventListener('change', async e => { await S.load(e.target.value); cache = {}; Object.keys(App.F).forEach(k => App.F[k] = ''); await S.save(true); App.refresh(); });
    document.getElementById('modeSel').addEventListener('change', async e => {
      const list = await S.listProjects(); const flags = await Promise.all(list.map(x => S.peekDemo(x.id)));
      const want = e.target.value === 'demo'; const found = list.find((x, i) => !!flags[i] === want);
      if (found) await S.load(found.id); else if (want) { S.current = App.Demo.create(); await S.save(true); U.toast('Base demonstrativa criada'); } else { await S.create('Projeto TN'); }
      cache = {}; Object.keys(App.F).forEach(k => App.F[k] = ''); await S.save(true); await App.renderProjectBar(); App.refresh();
    });
    document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); App.go(g.dataset.go); } });
    document.getElementById('btnNewProj').addEventListener('click', async () => { const n = prompt('Nome do novo projeto/cenário:', 'Projeto TN'); if (!n) return; await S.create(n); cache = {}; await App.renderProjectBar(); App.go('dados'); });
    document.getElementById('btnBackup').addEventListener('click', () => S.exportBackup());
    document.getElementById('btnMenu').addEventListener('click', () => document.body.classList.toggle('nav-open'));
    const h = location.hash.replace('#', '');
    App.go(App.NAV.some(n => n.id === h) ? h : 'visao');
    if (typeof XLSX === 'undefined') U.toast('Atenção: biblioteca de planilhas não carregou. Verifique a internet.', 'err');
  };

  App.V = App.V || {};
  window.addEventListener('DOMContentLoaded', App.init);
})();

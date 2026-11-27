/* ROTA TN — telas da Torre de Controle (versão 2): visão geral, demanda, escalas, eficiência, compatibilidade,
   simulador, otimização, financeiro, plano de ação, decisão, qualidade, relatórios */
(function () {
  const U = App.U, S = App.Store, E = App.Engine, H = App.H;
  const V = App.V;
  const P = () => S.current, prm = () => Object.assign({}, S.current.params, App.ctxOpts().params);
  const conf = () => E.confidence();
  const hypNote = () => { const c = conf(); return c.hipotese ? H.note('Resultados condicionais a premissas não confirmadas: ' + c.pend.join(', ') + '. Confiança: <b>' + c.nivel + '</b>.', 'warn') : ''; };

  /* ====================== 1. VISÃO GERAL ====================== */
  const oldVisao = V.visao;
  V.visao = (el) => {
    const p = P(), pr = prm();
    if (!p.passengers.length && !p.stops.length) return oldVisao(el);
    const trips = App.get('trips'), g = E.globalStats(trips), f = E.fleet(trips), rc = App.get('reconcile'), q = App.get('quality'), stats = E.routeStats(trips), opt = App.get('opt');
    const escalados = new Set(trips.flatMap(t => t.ids)).size;
    const dates = new Set(trips.map(t => t.date)); const occ = p.occupancy.filter(o => dates.has(o.data) && (!App.F.rota || o.rota === App.F.rota));
    const transp = occ.length ? U.sum(occ.map(o => +o.passageiros || 0)) : null;
    const insuf = stats.filter(s => s.acima > 0).length;
    const pot = Math.max(0, f.curMax - opt.total);
    const fin = E.finance({ trips, global: g, fleet: f }, { trips, global: g, fleet: { curMax: opt.total, minMax: opt.total } });
    const hasCost = pr.custo.veiculoMes || pr.custo.km || pr.custo.viagem;
    // gráficos
    const byT = {}; trips.forEach(t => Object.entries(t.turmas).forEach(([k, v]) => byT[k] = (byT[k] || 0) + v));
    const bySlot = E.SLOTS.map(s => ({ label: s.label, v: U.sum(trips.filter(t => t.slot === s.k).map(t => t.demProj)) }));
    const wk = stats.map(s => { const ts = trips.filter(t => t.rota === s.rota && t.capNom); const oc = (fn) => { const x = ts.filter(fn); const c = U.sum(x.map(t => t.capNom)); return c ? U.sum(x.map(t => t.demProj)) / c : 0; }; return { label: s.rota, a: oc(t => t.tipo === 'UTIL'), b: oc(t => t.tipo === 'FDS') }; });
    const byDate = [...U.groupBy(trips.filter(t => t.capNom), t => t.date).entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, ts]) => ({ x: U.fmtDate(d), y: U.sum(ts.map(t => t.demProj)) / U.sum(ts.map(t => t.capNom)) }));
    const bairros = [...U.countBy(E.paxBase(), x => x.bairro || '(sem bairro)').entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const six = sixQuestions({ p, pr, g, f, opt, q, fin, hasCost, insuf });
    el.innerHTML = `${hypNote()}
      <div class="kpis k6">
        ${H.kpi('Rotas ' + pr.escopo, U.fmt(new Set(trips.map(t => t.rota)).size), rc.stopsTN + ' ocorrências de parada', '', 'dados')}
        ${H.kpi('Passageiros cadastrados', U.fmt(rc.registros), U.fmt(rc.unicos) + ' únicos', '', 'auditoria')}
        ${H.kpi('Passageiros escalados', U.fmt(escalados), 'no período e filtros', '', 'escala')}
        ${H.kpi('Passageiros transportados', transp == null ? '—' : U.fmt(transp), transp == null ? 'sem base de ocupação' : 'base de ocupação', transp == null ? 'warn' : '', 'dados')}
        ${H.kpi('Frota atual (simultânea)', U.fmt(f.curMax), p.vehicles.length ? 'frota informada' : 'premissa', p.vehicles.length ? '' : 'warn', 'capacidade')}
        ${H.kpi('Capacidade disponível', U.fmt(g.cap), 'assentos no período', '', 'capacidade')}
        ${H.kpi('Ocupação média ponderada', U.pct(g.ocup), 'ref. ' + U.pct(pr.ocupRef, 0), g.ocup < pr.ocupBaixa ? 'warn' : '', 'eficiencia')}
        ${H.kpi('Assentos ociosos', U.fmt(g.ociosos), '', '', 'eficiencia')}
        ${H.kpi('Rotas com insuficiência', U.fmt(insuf), g.acima + ' viagens acima do teto', insuf ? 'crit' : 'ok', 'eficiencia')}
        ${H.kpi('Potencial de redução', U.fmt(pot) + ' veíc.', f.curMax + ' → ' + opt.total + ' (modelo simplificado)', pot ? 'info' : '', 'otimizacao')}
        ${H.kpi('Economia estimada', hasCost ? U.brl(fin.mensal) + '/mês' : '—', hasCost ? 'potencial, não validada' : 'informe custos', hasCost ? 'info' : 'warn', 'financeiro')}
        ${H.kpi('Qualidade dos dados', U.fmt(q.issues.filter(i => i.gravidade === 'Alta').length) + ' alertas altos', U.fmt(q.issues.length) + ' tipos de problema', q.issues.some(i => i.gravidade === 'Alta') ? 'warn' : 'ok', 'qualidade')}
      </div>
      ${H.card('As seis perguntas', H.table(six, [{ label: 'Pergunta', f: r => `<a href="#${r.go}" data-go="${r.go}"><b>${r.q}</b></a>` }, { label: 'Resultado disponível', f: r => r.res }, { label: 'Qualidade', f: r => H.badge(r.qual, r.qual === 'Alta' ? 'ok' : r.qual === 'Média' ? 'warn' : 'crit') }, { label: 'Pendências', f: r => `<small>${r.pend}</small>` }, { label: 'Próxima ação recomendada', f: r => `<small>${r.prox}</small>` }]))}
      <div class="cols2">
        ${H.card('Demanda por turma', H.bars(['A', 'B', 'C', 'D', 'ADM', '?'].filter(k => byT[k]).map(k => ({ label: 'Turma ' + k, v: byT[k] }))), { q: 'Lugares-viagem demandados no período.' })}
        ${H.card('Demanda por horário', H.bars(bySlot), { q: 'Lugares-viagem por horário e sentido.' })}
      </div>
      <div class="cols2">
        ${H.card('Ocupação por rota', H.bars(stats.map(s => ({ label: s.rota, v: (s.ocupPond || 0) * 100, txt: U.pct(s.ocupPond, 0), st: s.acima ? 'crit' : (s.ocupPond < pr.ocupBaixa ? 'warn' : '') })), { max: 100, mark: pr.teto * 100 }), { q: 'Ponderada pela capacidade. Traço = teto.' })}
        ${H.card('Semana × fim de semana', H.groupBars(wk, ['Dia útil', 'Fim de semana'], { fmt: v => U.pct(v, 0) }), { q: 'Ocupação ponderada por tipo de dia.' })}
      </div>
      <div class="cols2">
        ${H.card('Evolução da ocupação', H.lineChart(byDate, { fmt: v => U.pct(v, 0), ref: pr.ocupRef, refLabel: 'ref. ' + U.pct(pr.ocupRef, 0), max: 1 }), { q: 'Ocupação ponderada por dia (projetada).' })}
        ${H.card('Distribuição territorial', H.bars(bairros.map(([k, v]) => ({ label: k, v }))), { q: 'Pessoas por bairro (base de análise).' })}
      </div>
      <div class="cols2">
        ${H.card('Ranking de ociosidade', H.bars([...stats].sort((a, b) => b.ociosos - a.ociosos).slice(0, 8).map(s => ({ label: s.rota, v: s.ociosos }))), { tools: '<a data-go="eficiencia" href="#">detalhar</a>' })}
        ${H.card('Ranking de sobrecarga', stats.some(s => s.deficit) ? H.bars([...stats].filter(s => s.deficit).sort((a, b) => b.deficit - a.deficit).slice(0, 8).map(s => ({ label: s.rota, v: s.deficit, st: 'crit', txt: s.deficit + ' pax · ' + s.acima + ' viagens' }))) : H.note('Nenhuma viagem acima do teto com a frota configurada.', 'ok'))}
      </div>`;
  };
  function sixQuestions(o) {
    const { p, pr, g, f, opt, q, fin, hasCost, insuf } = o; const c = conf();
    const lvl = (n) => n >= 3 ? 'Alta' : n === 2 ? 'Média' : 'Baixa';
    return [
      { q: '01 Demanda', go: 'matriz', res: `${U.fmt(g.dem)} lugares-viagem projetados`, qual: lvl((p.passengers.length ? 1 : 0) + (pr.refConfirmada ? 1 : 0) + (q.issues.some(i => i.gravidade === 'Alta') ? 0 : 1)), pend: [!pr.refConfirmada && 'data de referência', !p.occupancy.length && 'demanda efetiva'].filter(Boolean).join(', ') || '—', prox: !pr.refConfirmada ? 'Confirmar data de referência da escala' : 'Sanear registros inconsistentes' },
      { q: '02 Capacidade', go: 'capacidade', res: `${U.fmt(f.curMax)} veículos simultâneos · ${U.fmt(g.cap)} assentos`, qual: p.vehicles.length ? 'Alta' : 'Baixa', pend: p.vehicles.length ? '—' : 'frota e capacidade reais', prox: p.vehicles.length ? 'Conferir frota por viagem' : 'Importar planilha de frota' },
      { q: '03 Ineficiências', go: 'eficiencia', res: `ocupação ${U.pct(g.ocup)} · ${insuf} rotas com insuficiência`, qual: c.nivel, pend: c.pend.join(', ') || '—', prox: insuf ? 'Tratar alertas de déficit' : 'Priorizar rotas ociosas no ranking' },
      { q: '04 Compatibilidade', go: 'compat', res: `${App.get('compat').pairs.filter(x => x.apta).length} pares aptos · ${App.get('compat').pairs.filter(x => x.consolidavel).length} consolidáveis`, qual: p.stopGroups.length && p.passengers.some(x => U.validCoord(x.lat, x.lon)) ? 'Média' : 'Baixa', pend: [!p.stopGroups.length && 'pontos físicos', !p.passengers.some(x => U.validCoord(x.lat, x.lon)) && 'coordenadas'].filter(Boolean).join(', ') || 'validação de trajeto', prox: !p.stopGroups.length ? 'Agrupar paradas' : 'Validar pares no mapa' },
      { q: '05 Otimização', go: 'otimizacao', res: `${f.curMax} → ${opt.total} veículos (mín. matemático ${opt.lb})`, qual: p.scenarios.some(s => s.validado) ? 'Média' : 'Baixa', pend: 'roteirização real, tempos de viagem', prox: p.scenarios.length ? 'Validar cenário em campo' : 'Gerar recomendações e cenários' },
      { q: '06 Economia', go: 'financeiro', res: hasCost ? U.brl(fin.mensal) + '/mês potencial' : 'sem custos', qual: hasCost ? (pr.custo.evitavelPct < 1 ? 'Média' : 'Baixa') : 'Baixa', pend: hasCost ? 'custo evitável contratual' : 'modelo de remuneração e custos', prox: hasCost ? 'Validar % evitável com o contrato' : 'Cadastrar custos do contrato' }
    ];
  }

  /* ====================== 4. ESCALAS ====================== */
  let escAno = null, escData = null, escMes = null;
  V.escala = (el) => {
    const p = P(), pr = prm();
    escAno = escAno || +pr.calInicio.slice(0, 4); escMes = escMes == null ? +pr.calInicio.slice(5, 7) - 1 : escMes; escData = escData || pr.calInicio;
    const cal = E.calendar(Object.assign({}, pr, { calInicio: escAno + '-01-01', diasCal: (escAno % 4 === 0 ? 366 : 365) + 1 }));
    const byDate = new Map(cal.map(d => [d.date, d]));
    const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const year = meses.map((m, mi) => {
      const first = `${escAno}-${U.pad(mi + 1, 2)}-01`; const off = U.dow(first); const days = new Date(Date.UTC(escAno, mi + 1, 0)).getUTCDate();
      let cells = ''; for (let i = 0; i < off; i++) cells += '<span></span>';
      for (let d = 1; d <= days; d++) { const ds = `${escAno}-${U.pad(mi + 1, 2)}-${U.pad(d, 2)}`; const c = byDate.get(ds); cells += `<button class="cd ${c.grupo} ${c.tipo} ${c.feriado ? 'hol' : ''} ${c.trans.length ? 'tr' : ''} ${ds === escData ? 'sel' : ''}" data-d="${ds}" title="${U.fmtDate(ds)} ${c.dowName} · ${c.grupo}${c.feriado ? ' · feriado' : ''}${c.trans.length ? ' · ' + c.trans.join(', ') : ''}">${d}</button>`; }
      return `<div class="mcal"><b>${m}</b><div class="dw">${'DSTQQSS'.split('').map(x => `<i>${x}</i>`).join('')}</div><div class="cells">${cells}</div></div>`;
    }).join('');
    // turmas no mês selecionado
    const mdays = cal.filter(d => +d.date.slice(5, 7) === escMes + 1 && +d.date.slice(0, 4) === escAno);
    const work = (t, d) => { const dia = d.entraDia === t, noite = d.entraNoite === t; return dia ? 'D' : noite ? 'N' : ''; };
    // detalhe da data
    const d = byDate.get(escData) || E.calendar(Object.assign({}, pr, { calInicio: escData, diasCal: 1 }))[0];
    const ctx = App.get('ctx'); const dm = E.demandForDate(escData, ctx.pax, ctx.pr);
    const agg = (grp) => { const m = {}; dm.forEach(o => { if (U.routeGroup(o.rota) !== grp) return; const sl = E.slotKey(o.hora, o.sentido, ctx.pr); m[o.rota] = m[o.rota] || { rota: o.rota, ids: {} }; m[o.rota][sl] = (m[o.rota][sl] || 0) + o.n; m[o.rota].ids[sl] = (m[o.rota].ids[sl] || []).concat(o.ids); }); return Object.values(m).sort((a, b) => a.rota.localeCompare(b.rota)); };
    const tn = agg(pr.escopo), rop = agg(pr.grupoInfluencia);
    const tbl = (rows) => H.table(rows, [{ label: 'Rota', k: 'rota' }, ...E.SLOTS.map(s => ({ label: s.label, num: true, f: r => r[s.k] ? `<a href="#" class="drill" data-r="${r.rota}" data-s="${s.k}">${r[s.k]}</a>` : '' }))], { foot: ['Total', ...E.SLOTS.map(s => U.fmt(U.sum(rows.map(r => r[s.k] || 0))))] });
    el.innerHTML = `${pr.refConfirmada ? '' : H.note('Data de referência <b>não confirmada</b> (' + U.fmtDate(pr.refDate) + ' = ' + pr.refGrupo + ', ' + pr.refDiaCiclo + 'º dia). Ajuste em Configurações.', 'warn')}
      ${H.card('Calendário operacional ' + escAno, `<div class="row"><button class="btn sm ghost" id="yPrev">‹ ${escAno - 1}</button><button class="btn sm ghost" id="yNext">${escAno + 1} ›</button><span class="legend"><span><i class="sw ac"></i>A/C trabalham</span><span><i class="sw bd"></i>B/D trabalham</span><span><i class="sw fds"></i>Fim de semana</span><span><i class="sw hol"></i>Feriado</span><span>▪ troca de grupo</span></span></div><div class="year">${year}</div>`, { q: 'Clique em uma data para ver quem entra e quem retorna em cada horário.' })}
      ${H.card('Data selecionada: ' + U.fmtDate(escData) + '/' + escData.slice(0, 4) + ' (' + d.dowName + ')', `
        <div class="kpis">${H.kpi('Grupo', d.grupo === 'AC' ? 'A/C' : 'B/D', d.diaCiclo + 'º dia do bloco')}${H.kpi('Tipo de dia', d.tipo === 'FDS' ? (d.feriado ? 'Feriado' : 'Fim de semana') : 'Dia útil', d.trans.join(' · ') || 'sem transição')}${H.kpi('Entrada 07h', 'Turma ' + d.entraDia)}${H.kpi('Retorno 07h', 'Turma ' + d.saiManha, 'jornada iniciada ' + U.fmtDate(U.addDays(escData, -1)))}${H.kpi('Entrada 19h', 'Turma ' + d.entraNoite)}${H.kpi('Retorno 19h', 'Turma ' + d.saiDia)}</div>
        <div class="cols2"><div><h4>Demanda ${pr.escopo}</h4>${tbl(tn)}</div><div><h4>Demanda ${pr.grupoInfluencia}</h4>${tbl(rop)}</div></div>`, { q: 'Demanda cadastral escalada (clique no número para ver os registros).' })}
      ${H.card('Turmas no mês', `<div class="row">${H.select('escMes', meses.map((m, i) => [i, m + '/' + escAno]), escMes)}</div><div class="tw"><table class="t heat"><thead><tr><th>Turma</th>${mdays.map(x => `<th class="c small ${x.tipo === 'FDS' ? 'fds' : ''}">${x.date.slice(8)}<br>${x.dowName.slice(0, 1)}</th>`).join('')}</tr></thead><tbody>${['A', 'B', 'C', 'D'].map(t => `<tr><th>${t} <small class="muted">${['A', 'B'].includes(t) ? '07–19h' : '19–07h'}</small></th>${mdays.map(x => { const w = work(t, x); return `<td class="c ${w ? 'wk' + w : 'off'}" title="${w ? (w === 'D' ? 'trabalha 07h–19h' : 'trabalha 19h–07h') : 'folga'}">${w || '·'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div><p class="muted small">D = trabalha de dia · N = trabalha à noite (termina 07h do dia seguinte) · · = folga.</p>`)}`;
    el.querySelectorAll('.cd').forEach(b => b.addEventListener('click', () => { escData = b.dataset.d; escMes = +escData.slice(5, 7) - 1; V.escala(el); }));
    el.querySelector('#yPrev').addEventListener('click', () => { escAno--; V.escala(el); }); el.querySelector('#yNext').addEventListener('click', () => { escAno++; V.escala(el); });
    el.querySelector('#escMes').addEventListener('change', e => { escMes = +e.target.value; V.escala(el); });
    el.querySelectorAll('.drill').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const rows = [...tn, ...rop].find(r => r.rota === a.dataset.r); App.showRecords(rows.ids[a.dataset.s], a.dataset.r + ' · ' + H.slotLabel(a.dataset.s) + ' · ' + U.fmtDate(escData)); }));
  };

  /* ====================== 5. DEMANDA ====================== */
  let dmView = 'cenario', dmData = null, dmFilter = { rota: '', tipo: '', sentido: '' };
  V.matriz = (el) => {
    const p = P(), pr = prm(); const trips = App.get('trips'); const sm = E.scenarioMatrix(trips);
    const rotas = [...new Set(trips.map(t => t.rota))].sort();
    const seg = `<div class="seg" id="dmSeg">${[['cenario', 'Cenário × horário'], ['turma', 'Por turma'], ['data', 'Data específica'], ['viagens', 'Todas as viagens'], ['transicoes', 'Transições']].map(([k, l]) => `<button data-v="${k}" class="${dmView === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    let body = '';
    if (dmView === 'cenario') {
      const cell = (r, c, s) => { const o = sm.get(r + '|' + c + '|' + s); if (!o) return '<td class="num muted">—</td>'; const oc = o.capNom ? o.max / o.capNom : null; return `<td class="num click" data-r="${r}" data-c="${c}" data-s="${s}" style="${H.occStyle(oc, pr)}" title="${r} · ${H.cenLabel(c)} · ${H.slotLabel(s)}\nMáx ${o.max} (${U.fmtDate(o.maxTrip.date)}) · méd ${U.fmt(o.avg, 1)} · cap. útil ${o.capUtil} · ocupação ${U.pct(oc)}\nClique para ver os registros">${o.max}</td>`; };
      body = `<div class="tw"><table class="t heat mm"><thead><tr><th rowspan="2">Rota</th>${E.CENARIOS.map(c => `<th colspan="4" class="c">${c.label}</th>`).join('')}</tr><tr>${E.CENARIOS.map(() => E.SLOTS.map(s => `<th class="num small">${s.label.replace('Entrada', 'Ent.').replace('Retorno', 'Ret.')}</th>`).join('')).join('')}</tr></thead>
        <tbody>${rotas.map(r => `<tr><th>${r}</th>${E.CENARIOS.map(c => E.SLOTS.map(s => cell(r, c.k, s.k)).join('')).join('')}</tr>`).join('')}</tbody>
        <tfoot><tr><th>Total</th>${E.CENARIOS.map(c => E.SLOTS.map(s => `<td class="num"><b>${U.fmt(U.sum(rotas.map(r => (sm.get(r + '|' + c.k + '|' + s.k) || {}).max || 0)))}</b></td>`).join('')).join('')}</tr></tfoot></table></div>
        <p class="muted small">Valor = demanda projetada máxima no período. Cor = ocupação sobre a capacidade nominal; vermelho = acima do teto. <b>Clique numa célula</b> para ver os registros que geraram o número.</p>`;
    } else if (dmView === 'turma') {
      const ctx = App.get('ctx'); const pax = ctx.pax;
      const ef = new Map(); trips.forEach(t => { if (t.demEf != null) { const o = ef.get(t.rota) || []; o.push(t.demEf); ef.set(t.rota, o); } });
      const rows = rotas.map(r => {
        const ret = pax.filter(x => x.rotaRetorno === r); const c = U.countBy(ret, x => x.turma);
        const ts = trips.filter(t => t.rota === r);
        const mx = (fn) => { const x = ts.filter(fn).map(t => t.demProj); return x.length ? Math.max(...x) : 0; };
        const ids = (fn) => ts.filter(fn).sort((a, b) => b.demProj - a.demProj)[0];
        const pend = p.passengers.filter(x => (x.rotaRetorno === r || x.rotaIda === r) && ['Pendente', 'Inconsistente'].includes(E.paxValid(x))).length;
        const all = ts.map(t => t.demProj);
        return { rota: r, A: c.get('A') || 0, B: c.get('B') || 0, C: c.get('C') || 0, D: c.get('D') || 0, idaU: mx(t => t.sentido === 'IDA' && t.tipo === 'UTIL'), idaF: mx(t => t.sentido === 'IDA' && t.tipo === 'FDS'), ret: mx(t => t.sentido === 'RETORNO'), util: mx(t => t.tipo === 'UTIL'), fds: mx(t => t.tipo === 'FDS'), max: all.length ? Math.max(...all) : 0, med: U.mean(all), ef: ef.get(r) ? U.mean(ef.get(r)) : null, pend,
          trip: { idaU: ids(t => t.sentido === 'IDA' && t.tipo === 'UTIL'), idaF: ids(t => t.sentido === 'IDA' && t.tipo === 'FDS'), ret: ids(t => t.sentido === 'RETORNO') } };
      });
      const lnk = (r, k) => r.trip[k] ? `<a href="#" class="tdrill" data-r="${r.rota}" data-k="${k}">${r[k]}</a>` : r[k];
      body = H.table(rows, [{ label: 'Rota', f: r => `<b>${r.rota}</b>` }, ...['A', 'B', 'C', 'D'].map(t => ({ label: 'Turma ' + t, num: true, k: t, title: 'pessoas com retorno nesta rota' })), { label: 'Ida semana (máx.)', num: true, f: r => lnk(r, 'idaU') }, { label: 'Ida FDS (máx.)', num: true, f: r => lnk(r, 'idaF') }, { label: 'Retorno (máx.)', num: true, f: r => lnk(r, 'ret') }, { label: 'Dias úteis', num: true, k: 'util' }, { label: 'Fim de semana', num: true, k: 'fds' }, { label: 'Máxima', num: true, f: r => `<b>${r.max}</b>` }, { label: 'Média', num: true, f: r => U.fmt(r.med, 1) }, { label: 'Efetiva (média)', num: true, f: r => r.ef == null ? '—' : U.fmt(r.ef, 1) }, { label: 'Pendentes/inconsist.', num: true, f: r => r.pend ? `<span class="txt-warn">${r.pend}</span>` : 0 }],
        { foot: ['Total', ...['A', 'B', 'C', 'D'].map(t => U.sum(rows.map(r => r[t]))), '', '', '', '', '', '', '', '', U.sum(rows.map(r => r.pend))] }) + '<p class="muted small">Turmas = pessoas cadastradas com retorno na rota (registros, não embarques). Ida/retorno/útil/FDS/máxima/média = demanda projetada por viagem no período. Efetiva = média da base de ocupação.</p>';
      el.__rows = rows;
    } else if (dmView === 'data') {
      dmData = dmData || prm().calInicio; const ctx = App.get('ctx'); const dm = E.demandForDate(dmData, ctx.pax, ctx.pr);
      const d = E.calendar(Object.assign({}, pr, { calInicio: dmData, diasCal: 1 }))[0];
      const m = {}; dm.forEach(o => { if (U.routeGroup(o.rota) !== pr.escopo) return; const sl = E.slotKey(o.hora, o.sentido, ctx.pr); m[o.rota] = m[o.rota] || { rota: o.rota, ids: {} }; m[o.rota][sl] = o.n; m[o.rota].ids[sl] = o.ids; m[o.rota]['m' + sl] = o.migr; });
      const rows = Object.values(m).sort((a, b) => a.rota.localeCompare(b.rota)); el.__drows = rows;
      body = `<div class="row">${H.field('Data', `<input type="date" id="dmDate" value="${dmData}">`)}<span class="muted">${d.dowName} · ${d.grupo === 'AC' ? 'A/C' : 'B/D'} · ${d.tipo === 'FDS' ? 'fim de semana/feriado' : 'dia útil'} · 07h entra ${d.entraDia}, retorna ${d.saiManha} · 19h entra ${d.entraNoite}, retorna ${d.saiDia}</span></div>` +
        H.table(rows, [{ label: 'Rota', k: 'rota' }, ...E.SLOTS.map(s => ({ label: s.label, num: true, f: r => r[s.k] ? `<a href="#" class="ddrill" data-r="${r.rota}" data-s="${s.k}">${r[s.k]}</a>${r['m' + s.k] ? ` <small class="muted" title="migração ROP→TN">(+${r['m' + s.k]} migr.)</small>` : ''}` : '' }))], { foot: ['Total', ...E.SLOTS.map(s => U.fmt(U.sum(rows.map(r => r[s.k] || 0))))] });
    } else if (dmView === 'viagens') {
      let ts = trips; if (dmFilter.rota) ts = ts.filter(t => t.rota === dmFilter.rota); if (dmFilter.tipo) ts = ts.filter(t => t.tipo === dmFilter.tipo); if (dmFilter.sentido) ts = ts.filter(t => t.sentido === dmFilter.sentido);
      el.__ts = ts.slice(0, 1500);
      body = `<div class="row">${H.select('mmRota', [['', 'Todas as rotas'], ...rotas], dmFilter.rota)}${H.select('mmTipo', [['', 'Todos os dias'], ['UTIL', 'Dias úteis'], ['FDS', 'Fim de semana']], dmFilter.tipo)}${H.select('mmSent', [['', 'Ida e retorno'], ['IDA', 'Ida'], ['RETORNO', 'Retorno']], dmFilter.sentido)}<span class="muted">${U.fmt(ts.length)} viagens</span></div>` +
        H.table(el.__ts, [{ label: 'Data', f: t => U.fmtDate(t.date) + ' ' + U.DOW[t.dow] }, { label: 'Tipo', k: 'tipo' }, { label: 'Grupo', k: 'grupo' }, { label: 'Rota', k: 'rota' }, { label: 'Hora', k: 'hora' }, { label: 'Sentido', k: 'sentido' }, { label: 'Turma', f: t => Object.keys(t.turmas).join(',') },
          { label: 'Cadastral', num: true, f: (t, i) => t.demCad ? `<a href="#" class="vdrill" data-i="${i}">${t.demCad}</a>` : 0 }, { label: 'Migr. FDS', num: true, f: t => t.migr || '' }, { label: 'Projetada', num: true, k: 'demProj' }, { label: 'Efetiva', num: true, f: t => t.demEf == null ? '—' : t.demEf }, { label: 'Veíc.', num: true, k: 'veic' }, { label: 'Cap. útil', num: true, k: 'capUtil' }, { label: 'Ocupação', num: true, f: t => U.pct(t.ocup), style: t => H.occStyle(t.ocup, pr) }, { label: 'Classe', f: t => t.classe }, { label: 'Saldo', num: true, f: t => `<span class="${t.saldo < 0 ? 'txt-crit' : ''}">${t.saldo}</span>` }]) + (ts.length > 1500 ? '<p class="muted">Mostrando 1.500 — exporte para ver tudo.</p>' : '');
    } else {
      const tr = trips.filter(t => t.trans); const byD = U.groupBy(tr, t => t.date); const cal = E.calendar(Object.assign({}, pr));
      body = H.table([...byD.entries()].map(([d, ts]) => ({ d, ts, c: cal.find(x => x.date === d) })), [{ label: 'Data', f: r => U.fmtDate(r.d) + ' ' + U.DOW[U.dow(r.d)] }, { label: 'Transição', f: r => r.c ? r.c.trans.join(' · ') : '' }, ...E.SLOTS.map(s => ({ label: s.label, num: true, f: r => U.fmt(U.sum(r.ts.filter(t => t.slot === s.k).map(t => t.demProj))) }))]) + '<p class="muted small">Inclui sexta → sábado e domingo → segunda: o retorno das 07h de sábado é da turma que entrou na sexta (dia útil); a ida de sábado já usa a regra de fim de semana.</p>';
    }
    el.innerHTML = hypNote() + H.card('Demanda — quanto precisamos transportar?', seg + body, { q: 'Demanda cadastrada (pessoas escaladas) ≠ projetada (× taxa de utilização) ≠ efetiva (base de ocupação). Cadastro não é embarque confirmado.', tools: '<button class="btn sm ghost" id="mmExp">Exportar Excel</button>' }) +
      H.method(`Base “${E.BASES[pr.base]}”. Turma do dia entra ${pr.horaDia} e retorna ${pr.horaNoite}; da noite entra ${pr.horaNoite} e retorna ${pr.horaDia} do dia seguinte (rota do dia em que a jornada começou). Ida no fim de semana: turno ${pr.grupoInfluencia}→${pr.escopo} usa a rota de retorno, salvo exceção individual. Projetada = teto(cadastral × ${pr.taxaUtil}).`);
    el.querySelectorAll('#dmSeg button').forEach(b => b.addEventListener('click', () => { dmView = b.dataset.v; V.matriz(el); }));
    el.querySelectorAll('td.click').forEach(td => td.addEventListener('click', () => { const o = sm.get(td.dataset.r + '|' + td.dataset.c + '|' + td.dataset.s); App.showRecords(o.maxTrip.ids, `${td.dataset.r} · ${H.cenLabel(td.dataset.c)} · ${H.slotLabel(td.dataset.s)}`, `Dia de maior demanda: ${U.fmtDate(o.maxTrip.date)} ${U.DOW[o.maxTrip.dow]} · ${o.maxTrip.migr} por migração ROP→TN.`); }));
    el.querySelectorAll('.tdrill').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const r = el.__rows.find(x => x.rota === a.dataset.r); const t = r.trip[a.dataset.k]; App.showRecords(t.ids, `${t.rota} · ${U.fmtDate(t.date)} ${t.hora} ${t.sentido}`); }));
    el.querySelectorAll('.ddrill').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const r = el.__drows.find(x => x.rota === a.dataset.r); App.showRecords(r.ids[a.dataset.s], `${r.rota} · ${H.slotLabel(a.dataset.s)} · ${U.fmtDate(dmData)}`); }));
    el.querySelectorAll('.vdrill').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const t = el.__ts[+a.dataset.i]; App.showRecords(t.ids, `${t.rota} · ${U.fmtDate(t.date)} ${t.hora} ${t.sentido}`); }));
    const dd = el.querySelector('#dmDate'); if (dd) dd.addEventListener('change', e => { dmData = e.target.value; V.matriz(el); });
    ['mmRota', 'mmTipo', 'mmSent'].forEach((id, i) => { const s = el.querySelector('#' + id); if (s) s.addEventListener('change', () => { dmFilter[['rota', 'tipo', 'sentido'][i]] = s.value; V.matriz(el); }); });
    el.querySelector('#mmExp').addEventListener('click', () => App.exportXlsx('demanda_' + pr.escopo + '.xlsx', {
      cenarios: rotas.map(r => { const o = { rota: r }; E.CENARIOS.forEach(c => E.SLOTS.forEach(s => { const x = sm.get(r + '|' + c.k + '|' + s.k); o[c.k + '_' + s.k + '_max'] = x ? x.max : null; o[c.k + '_' + s.k + '_media'] = x ? +x.avg.toFixed(1) : null; })); return o; }),
      viagens: trips.map(t => ({ data: t.date, tipo: t.tipo, grupo: t.grupo, rota: t.rota, hora: t.hora, sentido: t.sentido, turmas: Object.keys(t.turmas).join(','), cadastral: t.demCad, migracao: t.migr, projetada: t.demProj, efetiva: t.demEf, veiculos: t.veic, cap_nominal: t.capNom, cap_util: t.capUtil, ocupacao: t.ocup, classe: t.classe, saldo: t.saldo, frota_min: t.frotaMin })),
      filtros: [{ filtros: App.filterText(), gerado: new Date().toLocaleString('pt-BR') }]
    }));
  };

  /* ====================== 7. EFICIÊNCIA (alertas, classes, mapas de calor) ====================== */
  const oldEf = V.eficiencia;
  V.eficiencia = (el) => {
    oldEf(el);
    const pr = prm(); const trips = App.get('trips'); const alerts = App.get('alerts');
    const rotas = [...new Set(trips.map(t => t.rota))].sort();
    const cls = rotas.map(r => { const ts = trips.filter(t => t.rota === r && t.classe); const c = U.countBy(ts, t => t.classe); return Object.assign({ rota: r, n: ts.length }, Object.fromEntries(E.CLASSES.map(k => [k, c.get(k) || 0]))); });
    const heat = (keyFn, keys, label) => { const m = new Map(); trips.filter(t => t.capNom).forEach(t => { const k = t.rota + '|' + keyFn(t); const o = m.get(k) || { d: 0, c: 0 }; o.d += t.demProj; o.c += t.capNom; m.set(k, o); }); return `<div class="tw"><table class="t heat"><thead><tr><th>Rota</th>${keys.map(k => `<th class="num">${label(k)}</th>`).join('')}</tr></thead><tbody>${rotas.map(r => `<tr><th>${r}</th>${keys.map(k => { const o = m.get(r + '|' + k); const v = o ? o.d / o.c : null; return `<td class="num" style="${H.occStyle(v, pr)}" title="${r} · ${label(k)}: ${U.pct(v)}">${v == null ? '' : Math.round(v * 100)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`; };
    const alertsHtml = H.card('Alertas automáticos', alerts.length ? `<div class="alist">${alerts.slice(0, 40).map((a, i) => `<div class="alert ${a.sev}"><div><b>${a.tipo}</b> · ${a.rota}${a.cenario !== '*' ? ' · ' + H.cenLabel(a.cenario) + ' · ' + H.slotLabel(a.slot) : ''} ${H.badge('confiança ' + a.confianca, a.confianca === 'Alta' ? 'ok' : a.confianca === 'Média' ? 'warn' : 'crit')}${a.hipotese ? ' ' + H.badge('condicional a premissas', 'warn') : ''}</div><p>${a.texto}</p><div class="ad"><span>Demanda <b>${a.demanda}</b></span><span>Capacidade útil <b>${a.capacidade}</b></span>${a.deficit ? `<span>Déficit <b class="txt-crit">${a.deficit}</b></span>` : ''}<span>Compatíveis: ${a.compativeis.length ? a.compativeis.join(', ') : 'nenhuma rota apta com vagas'}</span><span>Ação sugerida: <b>${a.acao}</b></span></div><button class="btn sm ghost mkAct" data-i="${i}">+ Criar ação</button></div>`).join('')}</div>${alerts.length > 40 ? `<p class="muted">+${alerts.length - 40} alertas</p>` : ''}` : H.note('Sem alertas com os filtros atuais.', 'ok'), { q: 'Déficits de capacidade e ociosidade estrutural, com rotas compatíveis e ação sugerida.' });
    el.insertAdjacentHTML('afterbegin', hypNote() + alertsHtml);
    el.insertAdjacentHTML('beforeend', H.card('Classificação das viagens', H.table(cls, [{ label: 'Rota', k: 'rota' }, ...E.CLASSES.map(k => ({ label: k, num: true, f: r => r[k] ? `${r[k]} <small class="muted">${U.pct(r[k] / r.n, 0)}</small>` : '' })), { label: 'Freq. insuficiência', num: true, f: r => U.pct(r['Acima do limite'] / Math.max(1, r.n), 0) }, { label: 'Freq. ociosidade', num: true, f: r => U.pct(r['Baixa ocupação'] / Math.max(1, r.n), 0) }]) + `<p class="muted small">Faixas (ajustáveis em Configurações): baixa < ${U.pct(pr.ocupBaixa, 0)} ≤ intermediária < ${U.pct(pr.faixaInter, 0)} ≤ adequada < ${U.pct(pr.faixaAdequada, 0)} ≤ próxima ao limite ≤ capacidade útil < acima do limite.</p>`) +
      `<div class="cols2">${H.card('Mapa de calor rota × turma', heat(t => t.turmaDom || '?', ['A', 'B', 'C', 'D'], k => 'Turma ' + k), { q: 'Ocupação ponderada pela turma predominante da viagem.' })}${H.card('Mapa de calor rota × horário', heat(t => t.slot, E.SLOTS.map(s => s.k), k => H.slotLabel(k)), { q: 'Ocupação ponderada por horário e sentido.' })}</div>`);
    el.querySelectorAll('.mkAct').forEach(b => b.addEventListener('click', () => { const a = alerts[+b.dataset.i]; App.addAction({ problema: a.tipo + ' — ' + a.rota, evidencia: a.texto + ' Demanda ' + a.demanda + ', capacidade ' + a.capacidade + (a.deficit ? ', déficit ' + a.deficit : ''), causa: 'A investigar', contramedida: a.acao, acao: a.acao, rota: a.rota, cenario: a.cenario, indicador: a.deficit ? 'Viagens acima do teto' : 'Ocupação ponderada', resultado: a.deficit ? 'Déficit zerado' : 'Ocupação ≥ ' + U.pct(prm().faixaInter, 0) }); }));
  };
  App.addAction = (o) => { const p = P(); p.actions.push(Object.assign({ id: U.uid('AC'), problema: '', evidencia: '', causa: '', contramedida: '', acao: '', porque: '', onde: '', resp: '', prazo: '', como: '', quanto: '', indicador: '', resultado: '', status: 'A fazer', pdca: 'Plan', rota: '', cenario: '' }, o)); S.log('ação', '-', 'criação', '', o.problema); App.dirty(); U.toast('Ação criada no plano de ação'); };

  /* ====================== 9. COMPATIBILIDADE ====================== */
  let cpA = '', cpB = '', absOrig2 = '';
  V.compat = (el) => {
    const pr = prm(); const trips = App.get('tripsAll'); const c = App.get('compat'); const rotas = c.rotas;
    if (!cpA || !rotas.includes(cpA)) { cpA = c.pairs[0] ? c.pairs[0].a : rotas[0]; cpB = c.pairs[0] ? c.pairs[0].b : rotas[1]; }
    if (!absOrig2 || !rotas.includes(absOrig2)) { const o = App.get('prio').filter(x => x.tipo !== 'Equilibrada').sort((a, b) => b.score - a.score)[0]; absOrig2 = o ? o.rota : rotas[0]; }
    const pair = c.get(cpA, cpB);
    const abs = E.absorption(trips, absOrig2);
    const absBy = [...U.groupBy(abs, a => a.destino).entries()].map(([d, xs]) => { const pp = c.get(absOrig2, d); return { destino: d, pair: pp, slots: xs.length, totais: xs.filter(x => x.total).length, minTransf: Math.min(...xs.map(x => x.transf)), minVagas: Math.min(...xs.map(x => x.vagas)), minDem: Math.min(...xs.map(x => x.demOrigem)), maxDem: Math.max(...xs.map(x => x.demOrigem)), xs, pontos: pp ? pp.shared.pontos.length : 0 }; })
      .sort((a, b) => ((b.pair && b.pair.apta) - (a.pair && a.pair.apta)) || (b.totais / b.slots - a.totais / a.slots) || ((b.pair || {}).idx || 0) - ((a.pair || {}).idx || 0));
    el.innerHTML = hypNote() + `
      ${H.card('Matriz rota × rota', `<div class="tw"><table class="t heat"><thead><tr><th></th>${rotas.map(r => `<th class="num small">${r}</th>`).join('')}</tr></thead><tbody>${rotas.map(a => `<tr><th>${a}</th>${rotas.map(b => { if (a === b) return '<td class="diag"></td>'; const x = c.get(a, b); return `<td class="num pc ${x.consolidavel ? 'cons' : ''} ${x.apta ? '' : 'blk'}" data-a="${a}" data-b="${b}" style="${x.apta ? H.heat(x.idx, 1) : ''}" title="${a} × ${b} · índice ${Math.round(x.idx * 100)}${x.apta ? '' : '\nBLOQUEADA: ' + x.motivos.join(', ')}${x.consolidavel ? '\n✓ consolidável' : ''}">${x.apta ? Math.round(x.idx * 100) : '✕'}${x.consolidavel ? '<sup>✓</sup>' : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div><p class="muted small">Índice 0–100 (pesos em Configurações). ✕ = falha em restrição obrigatória — não é recomendada, mesmo com alta pontuação territorial. ✓ = soma cabe em um veículo em todos os cenários. Clique numa célula para comparar.</p>`, { q: 'Quais rotas podem absorver demanda umas das outras?' })}
      ${H.card('Comparativo: ' + cpA + ' × ' + cpB, pair ? `<div class="row">${H.select('cpA', rotas, cpA)}${H.select('cpB', rotas, cpB)}</div>
        <div class="kpis">${H.kpi('Índice', Math.round(pair.idx * 100), pair.apta ? 'apta' : 'bloqueada', pair.apta ? 'ok' : 'crit')}${H.kpi('Bairros', U.pct(pair.jb, 0), pair.shared.bairros.length + ' em comum')}${H.kpi('Vias', U.pct(pair.jv, 0), pair.shared.vias.length + ' em comum')}${H.kpi('Pontos físicos', U.pct(pair.jp, 0), pair.shared.pontos.length + ' em comum')}${H.kpi('Grupos de pessoas', U.pct(pair.jc, 0))}${H.kpi('Proximidade', pair.prox == null ? '—' : U.pct(pair.prox, 0), pair.dist == null ? 'sem coordenadas' : U.fmt(pair.dist) + ' m entre centros')}${H.kpi('Turmas em comum', pair.shared.turmas.join(', ') || '—')}${H.kpi('Impacto no trajeto', pair.impacto == null ? '—' : '≈' + U.fmt(pair.impacto) + ' m', 'desvio médio em linha reta')}</div>
        ${pair.motivos.length ? H.note('Restrições obrigatórias não atendidas: ' + pair.motivos.join('; '), 'crit') : H.note('Restrições obrigatórias atendidas: destino, horário/sentido e relação territorial' + (pr.limiteImpacto ? ', desvio ≤ ' + pr.limiteImpacto + ' m' : '') + '.', 'ok')}
        <details><summary>Bairros e vias em comum</summary><p><b>Bairros:</b> ${pair.shared.bairros.join(', ') || '—'}</p><p><b>Vias:</b> ${pair.shared.vias.join(', ') || '—'}</p></details>
        ${H.table(pair.det, [{ label: 'Cenário', f: d => H.cenLabel(d.cenario) }, { label: 'Viagem', f: d => H.slotLabel(d.slot) }, { label: cpA === pair.a ? pair.a : pair.b, num: true, f: d => cpA === pair.a ? d.va : d.vb }, { label: cpB === pair.b ? pair.b : pair.a, num: true, f: d => cpB === pair.b ? d.vb : d.va }, { label: 'Soma', num: true, k: 'soma' }, { label: 'Cabe em 1 veículo (' + pair.util1 + ')', f: d => d.cabe1 ? H.badge('sim', 'ok') : H.badge('não', 'warn') }])}` : 'Selecione duas rotas.')}
      ${H.card('Pares mais compatíveis', H.table(c.pairs.slice(0, 40), [{ label: 'Par', f: x => `<a href="#" class="pp" data-a="${x.a}" data-b="${x.b}"><b>${x.a} × ${x.b}</b></a>` }, { label: 'Status', f: x => x.apta ? H.badge('apta', 'ok') : H.badge('bloqueada', 'crit') }, { label: 'Índice', num: true, f: x => `<b>${Math.round(x.idx * 100)}</b>` }, { label: 'Bairros', num: true, f: x => U.pct(x.jb, 0) }, { label: 'Vias', num: true, f: x => U.pct(x.jv, 0) }, { label: 'Pontos', num: true, f: x => U.pct(x.jp, 0) }, { label: 'Pessoas', num: true, f: x => U.pct(x.jc, 0) }, { label: 'Proximidade', num: true, f: x => x.prox == null ? '—' : U.pct(x.prox, 0) }, { label: 'Turmas', num: true, f: x => U.pct(x.jt, 0) }, { label: 'Capacidade', num: true, f: x => U.pct(x.capScore, 0) }, { label: 'Impacto', num: true, f: x => x.impacto == null ? '—' : U.fmt(x.impacto) + ' m' }, { label: 'Motivo do bloqueio', f: x => `<small>${x.motivos.join('; ')}</small>` }, { label: '', f: x => x.consolidavel ? H.badge('consolidável', 'info') : '' }]) + H.method('Restrições obrigatórias (eliminatórias): destino compatível; ao menos um horário/sentido em comum; alguma relação territorial; desvio estimado dentro do limite configurado. Critérios de pontuação: Jaccard de bairros, vias, pontos físicos e grupos de pessoas; proximidade dos centros (1 − d/' + pr.proxMax + ' m); capacidade (fração de cenários em que a soma cabe em um veículo). Distâncias em linha reta — não substituem roteirização.'))}
      ${H.card('Matriz de absorção', `<div class="row">${H.field('Rota de origem', H.select('absO', rotas, absOrig2))}</div>` + H.table(absBy, [{ label: 'Destino', f: x => `<b>${x.destino}</b>` }, { label: 'Status', f: x => x.pair && x.pair.apta ? H.badge('viável p/ análise', 'ok') : H.badge('bloqueada', 'crit') }, { label: 'Compatibilidade', num: true, f: x => x.pair ? Math.round(x.pair.idx * 100) : '—' }, { label: 'Turmas', f: x => x.pair ? x.pair.shared.turmas.join(',') : '' }, { label: 'Demanda origem', num: true, f: x => x.minDem + '–' + x.maxDem }, { label: 'Vagas úteis mín.', num: true, k: 'minVagas' }, { label: 'Transferível garantido', num: true, f: x => `<b>${x.minTransf}</b>` }, { label: 'Pontos envolvidos', num: true, k: 'pontos' }, { label: 'Impacto', num: true, f: x => x.pair && x.pair.impacto != null ? U.fmt(x.pair.impacto) + ' m' : '—' }, { label: 'Absorção total', f: x => `${x.totais}/${x.slots}` }, { label: 'Cenários', f: x => `<details><summary>ver</summary><small>${x.xs.map(y => `${H.cenLabel(y.cenario)} · ${H.slotLabel(y.slot)}: ${y.demOrigem} → ${y.vagas} vagas`).join('<br>')}</small></details>` }, { label: '', f: x => x.pair && x.pair.apta ? `<button class="btn sm ghost mkSc" data-d="${x.destino}" data-q="${x.minTransf}">Simular</button>` : '' }]), { q: 'Quem pode absorver a demanda desta rota, em que turmas e cenários?' })}`;
    const sel = (a, b) => { cpA = a; cpB = b; V.compat(el); };
    el.querySelectorAll('td.pc').forEach(td => td.addEventListener('click', () => sel(td.dataset.a, td.dataset.b)));
    el.querySelectorAll('.pp').forEach(a => a.addEventListener('click', e => { e.preventDefault(); sel(a.dataset.a, a.dataset.b); window.scrollTo(0, 0); }));
    const ca = el.querySelector('#cpA'); if (ca) { ca.addEventListener('change', e => sel(e.target.value, cpB)); el.querySelector('#cpB').addEventListener('change', e => sel(cpA, e.target.value)); }
    el.querySelector('#absO').addEventListener('change', e => { absOrig2 = e.target.value; V.compat(el); });
    el.querySelectorAll('.mkSc').forEach(b => b.addEventListener('click', () => { const s = { id: U.uid('SC'), nome: `Absorver ${absOrig2} → ${b.dataset.d}`, transfers: [{ de: absOrig2, para: b.dataset.d, turma: '', sentido: 'ambos', qtd: +b.dataset.q || '', quando: 'ALL' }], overrides: {}, params: {}, autoDimensionar: false }; P().scenarios.push(s); App.simSel = s.id; App.dirty(); App.go('simulador'); }));
  };

  /* ====================== 11. SIMULADOR ====================== */
  App.simSel = null; let cmpSel = new Set();
  V.simulador = (el) => {
    const p = P(), pr = prm();
    const rotas = p.routes.filter(r => r.grupo === pr.escopo || r.grupo === pr.grupoInfluencia).map(r => r.codigo);
    if (!App.simSel || !p.scenarios.find(s => s.id === App.simSel)) App.simSel = p.scenarios[0] ? p.scenarios[0].id : null;
    const sc = p.scenarios.find(s => s.id === App.simSel);
    const base = { trips: App.get('tripsAll'), global: E.globalStats(App.get('tripsAll')), fleet: E.fleet(App.get('tripsAll')), stats: E.routeStats(App.get('tripsAll')) };
    let res = null; if (sc) { try { res = E.runScenario(sc, App.ctxOpts()); } catch (e) { console.error(e); } }
    const cmp = (label, a, b, fmt, better) => { const d = b - a; const good = better === 'down' ? d < 0 : d > 0; return `<tr><td>${label}</td><td class="num">${fmt(a)}</td><td class="num"><b>${fmt(b)}</b></td><td class="num ${d === 0 ? '' : good ? 'txt-ok' : 'txt-crit'}">${d > 0 ? '+' : ''}${fmt(d)}</td></tr>`; };
    const pontos = ['', ...p.stopGroups.map(g => g.id)];
    el.innerHTML = `
      ${H.card('Cenários', `<div class="row wrap">${p.scenarios.map(s => `<button class="btn sm ${s.id === App.simSel ? '' : 'ghost'} scBtn" data-id="${s.id}">${U.esc(s.nome)}${s.validado ? ' ✓' : ''}</button>`).join('')}<button class="btn sm ghost" id="scNew">+ Em branco</button>${sc ? '<button class="btn sm ghost" id="scDup">Duplicar</button>' : ''}</div>
        <div class="row wrap"><span class="muted">Gerar:</span>${[['conservador', 'Conservador (85%)'], ['intermediario', 'Intermediário (90%)'], ['agressivo', 'Agressivo (95% + consolidações)'], ['pico', 'Demanda máxima'], ['baixa', 'Baixa utilização (80%)'], ['crescimento', 'Crescimento +10%'], ['indisp', 'Indisponibilidade de 1 veículo']].map(([k, l]) => `<button class="btn sm ghost preset" data-k="${k}">${l}</button>`).join('')}</div>
        ${H.note('A simulação nunca altera a base original. Só “Aplicar à base” grava mudanças, com confirmação e registro no histórico.')}`, { q: 'Quantos ônibus podemos retirar? Monte, salve e compare configurações.' })}
      ${sc ? `<div class="cols2">
        ${H.card('Configuração: ' + U.esc(sc.nome), `
          <div class="row">${H.field('Nome', `<input id="scName" value="${U.esc(sc.nome)}">`)}${H.field('Teto', `<input id="scTeto" type="number" step="0.01" value="${(sc.params || {}).teto != null ? sc.params.teto : ''}" placeholder="${pr.teto}">`)}${H.field('Taxa de utilização / crescimento', `<input id="scTaxa" type="number" step="0.01" value="${(sc.params || {}).taxaUtil != null ? sc.params.taxaUtil : ''}" placeholder="${pr.taxaUtil}">`)}${H.field('Capacidade padrão', `<input id="scCap" type="number" value="${(sc.params || {}).capNominal != null ? sc.params.capNominal : ''}" placeholder="${pr.capNominal}">`)}${H.field('Distância máx. até a parada (m)', `<input id="scRaio" type="number" value="${(sc.params || {}).raioCobertura != null ? sc.params.raioCobertura : ''}" placeholder="${pr.raioCobertura}">`)}</div>
          <label class="chk"><input type="checkbox" id="scAuto" ${sc.autoDimensionar ? 'checked' : ''}> Redimensionar automaticamente cada viagem para a frota mínima</label>
          <h4>Redistribuição de passageiros</h4>
          <div class="tw"><table class="t edit"><thead><tr><th>De</th><th>Para</th><th>Turma</th><th>Sentido</th><th>Quando</th><th>Ponto físico</th><th>Qtd</th><th>IDs (opcional)</th><th></th></tr></thead><tbody>${(sc.transfers || []).map((t, i) => `<tr data-i="${i}"><td>${H.select('', ['', ...rotas], t.de, 'data-t="de"')}</td><td>${H.select('', ['', ...rotas], t.para, 'data-t="para"')}</td><td>${H.select('', ['', 'A', 'B', 'C', 'D', 'ADM'], t.turma, 'data-t="turma"')}</td><td>${H.select('', [['ambos', 'Ida e retorno'], ['IDA', 'Ida'], ['RETORNO', 'Retorno']], t.sentido, 'data-t="sentido"')}</td><td>${H.select('', [['ALL', 'Todos os dias'], ['UTIL', 'Só dias úteis'], ['FDS', 'Só fim de semana']], t.quando || 'ALL', 'data-t="quando"')}</td><td>${H.select('', pontos, t.ponto || '', 'data-t="ponto"')}</td><td><input class="num" data-t="qtd" value="${t.qtd || ''}" placeholder="todos"></td><td><input data-t="ids" value="${U.esc(Array.isArray(t.ids) ? t.ids.join(' ') : (t.ids || ''))}" placeholder="P-… P-…"></td><td><button class="icon trDel">✕</button></td></tr>`).join('')}</tbody></table></div>
          <button class="btn sm ghost" id="trAdd">+ Transferência</button>
          <h4>Frota por rota no cenário</h4>
          <div class="tw"><table class="t edit"><thead><tr><th>Rota</th><th>Desativar</th><th>Lugares</th>${E.SLOTS.map(s => `<th>${s.k}</th>`).join('')}</tr></thead><tbody>${rotas.filter(r => U.routeGroup(r) === pr.escopo).map(r => { const ov = (sc.overrides || {})[r] || {}; const rr = p.routes.find(x => x.codigo === r); return `<tr data-r="${r}"><th>${r}</th><td class="c"><input type="checkbox" data-o="desativar" ${ov.desativar ? 'checked' : ''}></td><td><input class="num" data-o="capacidade" value="${ov.capacidade || ''}" placeholder="${rr.capacidade}"></td>${E.SLOTS.map(s => `<td><input class="num" data-ov="${s.k}" value="${ov.veiculos && ov.veiculos[s.k] != null ? ov.veiculos[s.k] : ''}" placeholder="${rr.veiculos[s.k]}"></td>`).join('')}</tr>`; }).join('')}</tbody></table></div>
          <div class="row"><label class="chk"><input type="checkbox" id="scVal" ${sc.validado ? 'checked' : ''}> Validado em campo</label>${H.select('scStatus', ['Rascunho', 'Em análise', 'Validado', 'Rejeitado'], sc.status || 'Rascunho')}<span class="sp"></span><button class="btn sm ghost danger" id="scDel">Excluir</button></div>
          ${H.field('Premissas, evidências e observações', `<textarea id="scObs" rows="2">${U.esc(sc.obs || '')}</textarea>`)}
          <p class="muted small">Criado em ${sc.criado ? new Date(sc.criado).toLocaleString('pt-BR') : '—'} · versão da base: ${U.esc(sc.versaoBase || '—')}</p>`)}
        ${H.card('Antes × depois', res ? `<table class="t"><thead><tr><th>Indicador</th><th class="num">Atual</th><th class="num">Cenário</th><th class="num">Δ</th></tr></thead><tbody>
          ${cmp('Ocupação ponderada', base.global.ocup, res.global.ocup, v => U.pct(v), 'up')}
          ${cmp('Veículos simultâneos (pico)', base.fleet.curMax, res.fleet.curMax, v => U.fmt(v), 'down')}
          ${cmp('Frota mínima teórica (pico)', base.fleet.minMax, res.fleet.minMax, v => U.fmt(v), 'down')}
          ${cmp('Veículos-viagem no período', base.global.veicViagem, res.global.veicViagem, v => U.fmt(v), 'down')}
          ${cmp('Assentos ociosos', base.global.ociosos, res.global.ociosos, v => U.fmt(v), 'down')}
          ${cmp('Déficit (passageiros-viagem)', U.sum(base.stats.map(s => s.deficit)), U.sum(res.stats.map(s => s.deficit)), v => U.fmt(v), 'down')}
          ${cmp('Viagens acima do teto', base.global.acima, res.global.acima, v => U.fmt(v), 'down')}
          </tbody></table>
          <div class="checks">
            <div class="${res.check.conservacao ? 'ok' : 'crit'}">${res.check.conservacao ? '✓' : '✕'} Conservação da demanda ${res.check.conservacao ? '(nenhum passageiro criado, duplicado ou eliminado)' : '— ' + res.check.diffs + ' horários com total diferente'}</div>
            <div class="${res.check.paxOk ? 'ok' : 'crit'}">${res.check.paxOk ? '✓' : '✕'} Mesmos passageiros da base</div>
            ${res.check.violacoes.map(v => `<div class="crit">✕ ${v.tipo}: ${v.n} <small>${U.esc(v.detalhe)}</small></div>`).join('') || '<div class="ok">✓ Nenhuma restrição modelada violada</div>'}
          </div>
          <p>${U.fmt(res.moved.length)} vínculos realocados · ${U.fmt(new Set(res.moved.map(m => m.id)).size)} passageiros impactados.</p>
          ${H.note('Resultado matemático. A viabilidade depende de validar trajeto, tempo de viagem, horário de chegada, segurança e contrato.', 'warn')}
          <h4>Por rota</h4>${H.table(res.stats.filter(s => U.routeGroup(s.rota) === pr.escopo), [{ label: 'Rota', k: 'rota' }, { label: 'Demanda máx. antes → depois', num: true, f: s => { const b = base.stats.find(x => x.rota === s.rota); return (b ? b.demMax : 0) + ' → ' + s.demMax; } }, { label: 'Ocupação', num: true, f: s => { const b = base.stats.find(x => x.rota === s.rota); return (b ? U.pct(b.ocupPond, 0) : '—') + ' → <b>' + U.pct(s.ocupPond, 0) + '</b>'; } }, { label: 'Veíc.-viagem', num: true, f: s => { const b = base.stats.find(x => x.rota === s.rota); return (b ? b.veicViagem : 0) + ' → ' + s.veicViagem; } }, { label: 'Frota necessária (viagens)', num: true, k: 'frotaMinViagem' }, { label: 'Déficit', num: true, f: s => s.deficit ? `<b class="txt-crit">${s.deficit}</b>` : 0 }])}
          <div class="row"><button class="btn sm ghost" id="scExp">Exportar realocações</button><button class="btn sm" id="scApply">Aplicar à base…</button></div>` : 'Erro ao simular.')}
      </div>` : H.note('Crie um cenário ou gere um automático.')}
      ${p.scenarios.length > 1 ? H.card('Comparar cenários', compareTable(base), { q: 'Marque os cenários para comparar lado a lado.' }) : ''}`;

    el.querySelectorAll('.scBtn').forEach(b => b.addEventListener('click', () => { App.simSel = b.dataset.id; V.simulador(el); }));
    const newSc = (o) => { const s = Object.assign({ id: U.uid('SC'), nome: 'Cenário ' + (p.scenarios.length + 1), transfers: [], overrides: {}, params: {}, autoDimensionar: false, criado: new Date().toISOString(), versaoBase: (p.sources.slice(-1)[0] || {}).name || '—', status: 'Rascunho' }, o); p.scenarios.push(s); App.simSel = s.id; S.log('cenário', s.id, 'criação', '', s.nome); App.dirty(); V.simulador(el); };
    el.querySelector('#scNew').addEventListener('click', () => newSc({}));
    const dup = el.querySelector('#scDup'); if (dup) dup.addEventListener('click', () => { const c = JSON.parse(JSON.stringify(sc)); delete c.id; c.nome = sc.nome + ' (cópia)'; c.validado = false; c.status = 'Rascunho'; newSc(c); });
    el.querySelectorAll('.preset').forEach(b => b.addEventListener('click', () => newSc(preset(b.dataset.k))));
    el.querySelectorAll('.cmpC').forEach(c => c.addEventListener('change', () => { c.checked ? cmpSel.add(c.value) : cmpSel.delete(c.value); V.simulador(el); }));
    if (!sc) return;
    const save = () => { App.dirty(); V.simulador(el); };
    const numOr = (v) => v === '' ? undefined : U.num(v);
    el.querySelector('#scName').addEventListener('change', e => { sc.nome = e.target.value; save(); });
    [['scTeto', 'teto'], ['scTaxa', 'taxaUtil'], ['scCap', 'capNominal'], ['scRaio', 'raioCobertura']].forEach(([id, k]) => el.querySelector('#' + id).addEventListener('change', e => { sc.params = sc.params || {}; const v = numOr(e.target.value); if (v == null) delete sc.params[k]; else sc.params[k] = v; save(); }));
    el.querySelector('#scAuto').addEventListener('change', e => { sc.autoDimensionar = e.target.checked; save(); });
    el.querySelector('#scVal').addEventListener('change', e => { sc.validado = e.target.checked; if (sc.validado) sc.status = 'Validado'; save(); });
    el.querySelector('#scStatus').addEventListener('change', e => { sc.status = e.target.value; sc.validado = e.target.value === 'Validado'; save(); });
    el.querySelector('#scObs').addEventListener('change', e => { sc.obs = e.target.value; App.dirty(); });
    el.querySelector('#trAdd').addEventListener('click', () => { sc.transfers = sc.transfers || []; sc.transfers.push({ de: '', para: '', turma: '', sentido: 'ambos', qtd: '', quando: 'ALL', ponto: '', ids: '' }); save(); });
    el.querySelectorAll('tr[data-i]').forEach(tr => { const t = sc.transfers[+tr.dataset.i]; tr.querySelectorAll('[data-t]').forEach(i => i.addEventListener('change', () => { t[i.dataset.t] = i.value; save(); })); tr.querySelector('.trDel').addEventListener('click', () => { sc.transfers.splice(+tr.dataset.i, 1); save(); }); });
    el.querySelectorAll('tr[data-r]').forEach(tr => { const r = tr.dataset.r; const ov = () => { sc.overrides = sc.overrides || {}; sc.overrides[r] = sc.overrides[r] || {}; return sc.overrides[r]; };
      tr.querySelectorAll('[data-o]').forEach(i => i.addEventListener('change', () => { ov()[i.dataset.o] = i.type === 'checkbox' ? i.checked : numOr(i.value); save(); }));
      tr.querySelectorAll('[data-ov]').forEach(i => i.addEventListener('change', () => { const o = ov(); o.veiculos = o.veiculos || {}; const v = numOr(i.value); if (v == null) delete o.veiculos[i.dataset.ov]; else o.veiculos[i.dataset.ov] = v; save(); })); });
    el.querySelector('#scDel').addEventListener('click', () => { if (!confirm('Excluir cenário?')) return; p.scenarios.splice(p.scenarios.indexOf(sc), 1); App.simSel = null; save(); });
    const ex = el.querySelector('#scExp'); if (ex) ex.addEventListener('click', () => App.exportXlsx('realocacoes_' + U.clean(sc.nome).replace(/ /g, '_') + '.xlsx', { REALOCACOES: res.moved.map(m => { const x = p.passengers.find(y => y.id === m.id) || {}; return { cenario: sc.nome, passageiro: m.id, sentido: m.sentido, quando: m.quando, rota_original: m.de, rota_proposta: m.para, ponto_original: x.pontoId || '', ponto_proposto: '', justificativa: sc.obs || '', status: sc.status || 'Rascunho' }; }), ROTAS: res.stats, VERIFICACOES: [{ conservacao: res.check.conservacao, passageiros_ok: res.check.paxOk }, ...res.check.violacoes] }));
    const apb = el.querySelector('#scApply'); if (apb) apb.addEventListener('click', async () => {
      if (!res.check.conservacao || !res.check.paxOk) return U.toast('Cenário não conserva a demanda — revise antes de aplicar.', 'err');
      if (!confirm('Aplicar as realocações e a frota deste cenário à BASE? Uma versão de segurança será salva antes.')) return;
      await S.snapshot('Antes de aplicar cenário ' + sc.nome);
      const pm = new Map(p.passengers.map(x => [x.id, x]));
      res.moved.forEach(m => { const x = pm.get(m.id); if (!x) return; if (m.quando === 'ALL') { const k = m.sentido === 'IDA' ? 'rotaIda' : 'rotaRetorno'; S.log('passageiro', x.id, k, x[k], m.para); x[k] = m.para; } else { x.ovr = x.ovr || {}; x.ovr[m.quando] = Object.assign({}, x.ovr[m.quando] || {}, m.sentido === 'IDA' ? { ida: m.para } : { ret: m.para }); S.log('passageiro', x.id, 'regra ' + m.quando + ' ' + m.sentido, m.de, m.para); } });
      res.routes.forEach(r => { const o = p.routes.find(x => x.codigo === r.codigo); if (o) { o.veiculos = Object.assign({}, r.veiculos); if (r._capOverride && (sc.overrides || {})[r.codigo] && sc.overrides[r.codigo].capacidade) o.capacidade = r.capacidade; o.status = r.status; } });
      sc.status = 'Aplicado'; App.dirty(); U.toast('Cenário aplicado à base'); App.refresh();
    });

    function compareTable(base) {
      const list = p.scenarios.filter(s => cmpSel.has(s.id));
      const results = list.map(s => ({ s, r: E.runScenario(s, App.ctxOpts()) }));
      const rows = [['Ocupação ponderada', r => U.pct(r.global.ocup), U.pct(base.global.ocup)], ['Veículos simultâneos', r => r.fleet.curMax, base.fleet.curMax], ['Frota mínima teórica', r => r.fleet.minMax, base.fleet.minMax], ['Veículos-viagem', r => U.fmt(r.global.veicViagem), U.fmt(base.global.veicViagem)], ['Assentos ociosos', r => U.fmt(r.global.ociosos), U.fmt(base.global.ociosos)], ['Viagens acima do teto', r => r.global.acima, base.global.acima], ['Passageiros impactados', r => new Set(r.moved.map(m => m.id)).size, 0], ['Conservação', r => r.check.conservacao ? '✓' : '✕', '✓'], ['Restrições violadas', r => r.check.violacoes.length, '—'], ['Economia/mês', r => { const f = E.finance(base, r); return f.mensal ? U.brl(f.mensal) : '—'; }, '—']];
      return `<div class="chips">${p.scenarios.map(s => `<label class="chip"><input type="checkbox" class="cmpC" value="${s.id}" ${cmpSel.has(s.id) ? 'checked' : ''}> ${U.esc(s.nome)}</label>`).join('')}</div>` +
        (list.length ? `<div class="tw"><table class="t"><thead><tr><th>Indicador</th><th class="num">Atual</th>${list.map(s => `<th class="num">${U.esc(s.nome)}</th>`).join('')}</tr></thead><tbody>${rows.map(([l, f, b]) => `<tr><td>${l}</td><td class="num">${b}</td>${results.map(x => `<td class="num">${f(x.r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '');
    }
    function preset(k) {
      const s = { transfers: [], overrides: {}, params: {}, autoDimensionar: true };
      if (k === 'conservador') { s.nome = 'Conservador (teto 85%)'; s.params.teto = 0.85; }
      if (k === 'intermediario') { s.nome = 'Intermediário (teto 90%)'; s.params.teto = 0.90; }
      if (k === 'pico') { s.nome = 'Demanda máxima (100%)'; s.params.taxaUtil = 1; }
      if (k === 'baixa') { s.nome = 'Baixa utilização (80%)'; s.params.taxaUtil = 0.8; }
      if (k === 'crescimento') { s.nome = 'Crescimento +10%'; s.params.taxaUtil = (pr.taxaUtil || 1) * 1.1; }
      if (k === 'indisp') {
        s.nome = 'Indisponibilidade de 1 veículo'; s.autoDimensionar = false;
        const st = [...App.get('prio')].sort((a, b) => b.demMax - a.demMax)[0];
        if (st) { const r = p.routes.find(x => x.codigo === st.rota); s.overrides[st.rota] = { veiculos: {} }; E.SLOTS.forEach(sl => s.overrides[st.rota].veiculos[sl.k] = Math.max(0, r.veiculos[sl.k] - 1)); s.obs = 'Retira 1 veículo da rota de maior demanda (' + st.rota + ').'; }
      }
      if (k === 'agressivo') { const o = E.optToScenario(App.get('opt')); Object.assign(s, o); delete s.id; s.nome = 'Agressivo (95% + consolidações)'; s.params = { teto: 0.95 }; }
      return s;
    }
  };

  /* ====================== 12. OTIMIZAÇÃO E RECOMENDAÇÕES ====================== */
  let recCache = null;
  V.otimizacao = (el) => {
    const p = P(), pr = prm(); const trips = App.get('tripsAll'); const f = E.fleet(trips);
    const opt = App.get('opt'); const g = E.globalStats(trips);
    const cons = opt.groups.filter(x => x.tipo === 'Consolidada'), red = opt.groups.filter(x => x.tipo === 'Redimensionada'), mant = opt.groups.filter(x => x.tipo === 'Mantida'), ref = opt.groups.filter(x => x.tipo === 'Reforçada');
    const capNomProp = U.sum(opt.groups.map(x => x.veic * (x.util / pr.teto)));
    el.innerHTML = hypNote() + `
      ${H.card('Parâmetros do modelo', `<div class="row">${H.field('Máx. de rotas por grupo', `<input type="number" min="1" max="5" id="oMax" value="${pr.optMaxGrupo}">`)}${H.field('Índice mínimo de compatibilidade', `<input type="number" step="0.05" min="0" max="1" id="oIdx" value="${pr.optMinIdx}">`)}<span class="muted small">Método: <b>${opt.metodo}</b></span></div>`, { q: 'Quantos ônibus podemos retirar? Modelo simplificado de capacidade e atribuição — sem roteirização (CVRP/VRPTW), pois faltam trajetos e tempos reais.' })}
      <div class="kpis">${H.kpi('Configuração atual', U.fmt(opt.atual) + ' veíc.', 'dedicados por rota no pico')}${H.kpi('Frota mínima matemática', U.fmt(opt.lb) + ' veíc.', 'limite inferior: ônibus compartilhados, sem restrição territorial', 'info')}${H.kpi('Frota operacionalmente viável (modelo)', U.fmt(opt.total) + ' veíc.', 'respeitando restrições obrigatórias', opt.total < opt.atual ? 'ok' : '')}${H.kpi('Redução potencial', U.fmt(Math.max(0, opt.atual - opt.total)) + ' veíc.', opt.atual ? U.pct(Math.max(0, opt.atual - opt.total) / opt.atual, 0) + ' da frota dedicada' : '')}${H.kpi('Passageiros realocados', U.fmt(opt.movidos), 'vínculos que mudam de rota')}${H.kpi('Veículos simultâneos hoje', U.fmt(f.curMax), 'com compartilhamento de horário')}</div>
      <div class="cols2">
        ${H.card('Configuração proposta', H.table(opt.groups, [{ label: 'Grupo', f: x => x.rotas.join(' + ') }, { label: 'Rota operadora', k: 'lider' }, { label: 'Decisão', f: x => H.badge(x.tipo, { Consolidada: 'info', Redimensionada: 'ok', Mantida: '', Reforçada: 'crit' }[x.tipo]) }, { label: 'Veículos atual → proposto', num: true, f: x => x.atual + ' → <b>' + x.veic + '</b>' }, { label: 'Pico de demanda', num: true, k: 'pico' }, { label: 'Ocupação no pico', num: true, f: x => U.pct(x.ocupPico, 0) }, { label: 'Realocados', num: true, k: 'movidos' }]) + `<p class="muted small">${cons.length} consolidações · ${red.length} redimensionadas · ${mant.length} mantidas · ${ref.length} reforçadas.</p><div class="row"><button class="btn" id="oSc">Criar cenário com esta configuração</button></div>`)}
        ${H.card('Restrições e limitações', `<h4>Atendidas pelo modelo</h4><ul class="clean">${opt.restricoes.map(r => `<li class="ok">✓ ${r}</li>`).join('')}</ul><h4>Não modeladas — validação pendente</h4><ul class="clean">${opt.naoModelado.map(r => `<li class="warn">⚠ ${r}</li>`).join('')}</ul>${H.note('Ótimo apenas para o modelo simplificado (partição exata das rotas). Não é solução ótima de roteirização comprovada.', 'warn')}`)}
      </div>
      ${H.method(`Variáveis: partição das rotas ${pr.escopo} em grupos. Custo do grupo = máx. sobre (data × horário × sentido) de teto(Σ demanda projetada ÷ capacidade útil). Objetivo: minimizar Σ veículos; desempate: menos passageiros realocados. Restrição: todas as rotas de um grupo são aptas entre si e têm índice ≥ ${pr.optMinIdx}. Resolução: programação dinâmica sobre subconjuntos (exata até 20 rotas). Limite inferior = teto(maior demanda simultânea total ÷ ${Math.floor(pr.capNominal * pr.teto)}).`)}
      ${H.card('Motor de recomendações', `<div class="row"><button class="btn" id="recRun">Gerar recomendações</button><span class="muted small">Encadeia: déficit → cenário → rotas com vagas → compatibilidade → horários e sentidos → transferência → nova ocupação → restrições → frota → finanças. Nada é aplicado sem aprovação.</span></div><div id="recBox">${recCache ? recHtml(recCache) : ''}</div>`)}`;
    el.querySelector('#oMax').addEventListener('change', e => { P().params.optMaxGrupo = Math.max(1, Math.min(5, +e.target.value || 3)); App.dirty(); App.refresh(); });
    el.querySelector('#oIdx').addEventListener('change', e => { P().params.optMinIdx = U.num(e.target.value) || 0; App.dirty(); App.refresh(); });
    el.querySelector('#oSc').addEventListener('click', () => { const s = E.optToScenario(opt); s.criado = new Date().toISOString(); p.scenarios.push(s); App.simSel = s.id; App.dirty(); App.go('simulador'); });
    el.querySelector('#recRun').addEventListener('click', () => { const b = el.querySelector('#recBox'); b.innerHTML = '<p class="muted">Calculando…</p>'; setTimeout(() => { recCache = E.recommendations(trips); b.innerHTML = recHtml(recCache); bindRec(); }, 30); });
    bindRec();
    function recHtml(R) {
      if (!R.recs.length) return H.note('Nenhuma recomendação: sem déficits e sem consolidações vantajosas com os dados atuais.', 'ok');
      return R.recs.map((r, i) => `<div class="rec"><div class="rec-h">${H.badge(r.tipo, r.tipo === 'Déficit' ? 'crit' : 'info')} ${H.badge('confiança ' + r.confianca, r.confianca === 'Alta' ? 'ok' : r.confianca === 'Média' ? 'warn' : 'crit')}</div>
        <p><b>Problema:</b> ${r.problema}</p><p><b>Solução proposta:</b> ${r.solucao}</p>
        <div class="rec-g"><div><h4>Evidências</h4><ul>${r.evidencias.map(x => `<li>${x}</li>`).join('')}</ul></div><div><h4>Benefícios</h4><ul>${r.beneficios.map(x => `<li>${x}</li>`).join('')}</ul></div><div><h4>Riscos</h4><ul>${r.riscos.map(x => `<li>${x}</li>`).join('')}</ul></div><div><h4>Premissas</h4><ul>${r.premissas.map(x => `<li>${x}</li>`).join('')}</ul></div><div><h4>Validações pendentes</h4><ul>${r.validacoes.map(x => `<li>${x}</li>`).join('')}</ul></div></div>
        <div class="row"><button class="btn sm recSc" data-i="${i}">Salvar como cenário</button><button class="btn sm ghost recAc" data-i="${i}">Criar ação</button></div></div>`).join('');
    }
    function bindRec() {
      el.querySelectorAll('.recSc').forEach(b => b.addEventListener('click', () => { const r = recCache.recs[+b.dataset.i]; const s = JSON.parse(JSON.stringify(r.sc)); s.id = U.uid('SC'); s.criado = new Date().toISOString(); s.obs = r.solucao; p.scenarios.push(s); App.simSel = s.id; App.dirty(); App.go('simulador'); }));
      el.querySelectorAll('.recAc').forEach(b => b.addEventListener('click', () => { const r = recCache.recs[+b.dataset.i]; App.addAction({ problema: r.problema, evidencia: r.evidencias.join(' | '), causa: 'A validar', contramedida: r.solucao, acao: r.solucao, indicador: r.tipo === 'Déficit' ? 'Viagens acima do teto' : 'Veículos simultâneos', resultado: r.beneficios.join(' | '), rota: r.rota || '', cenario: r.sc.nome }); }));
    }
  };

  /* ====================== 13. FINANCEIRO ====================== */
  let finSc2 = '';
  V.financeiro = (el) => {
    const p = P(), pr = prm(); const c = P().params.custo; const trips = App.get('tripsAll');
    const base = { trips, global: E.globalStats(trips), fleet: E.fleet(trips) };
    const opt = App.get('opt'); const scs = p.scenarios; const sc = scs.find(s => s.id === finSc2);
    const prop = sc ? E.runScenario(sc, App.ctxOpts()) : { trips, global: base.global, fleet: { curMax: opt.total, minMax: opt.total } };
    const f = E.finance(base, prop);
    const costs = p.costs || []; const evit = costs.filter(x => x.evitavel), fixo = costs.filter(x => !x.evitavel);
    const sens = [0.25, 0.5, 0.75, 1].map(cap => ({ cap, vals: [0.8, 1, 1.2].map(m => f.bruto * cap * m) }));
    const has = c.veiculoMes || c.km || c.viagem;
    el.innerHTML = `${has ? '' : H.note('Sem custos do contrato a economia é só potencial. Informe o modelo de remuneração.', 'warn')}${sc && !sc.validado ? H.note('Cenário não validado em campo — economia é estimativa.', 'warn') : ''}
      <div class="cols2">
      ${H.card('Premissas financeiras', `
        ${H.field('Modelo de remuneração', H.select('', [['veiculo', 'Por veículo (mensal)'], ['disponibilidade', 'Por disponibilidade de veículo'], ['viagem', 'Por viagem'], ['km', 'Por quilômetro'], ['misto', 'Misto (veículo + viagem + km)']], c.modelo, 'data-c="modelo"'))}
        <div class="row">${H.field('Custo por veículo/mês (R$)', `<input type="number" data-c="veiculoMes" value="${c.veiculoMes}">`)}${H.field('Custo por viagem (R$)', `<input type="number" data-c="viagem" value="${c.viagem}">`)}${H.field('Custo por km (R$)', `<input type="number" step="0.01" data-c="km" value="${c.km}">`)}</div>
        <div class="row">${H.field('Parcela fixa do contrato/mês (não evitável)', `<input type="number" data-c="contratoFixo" value="${c.contratoFixo || 0}">`)}${H.field('% evitável da redução', `<input type="number" step="0.05" min="0" max="1" data-c="evitavelPct" value="${c.evitavelPct}">`, 'mínimos contratuais e multas reduzem este %')}${H.field('Custo de implantação (R$)', `<input type="number" data-c="implantacao" value="${c.implantacao}">`)}${H.field('Dias/mês', `<input type="number" data-c="diasMes" value="${c.diasMes}">`)}</div>
        ${costs.length ? `<p class="small">Custos importados: ${costs.length} itens · evitáveis ${U.brl(U.sum(evit.map(x => x.valor)))} · fixos ${U.brl(U.sum(fixo.map(x => x.valor)))}</p><button class="btn sm ghost" id="useCosts">Usar custos importados (média por veículo e parcela fixa)</button>` : '<p class="muted small">Importe a planilha “Custos contratuais” em Base de dados para detalhar por item.</p>'}`)}
      ${H.card('Business case', `${H.field('Configuração proposta', H.select('finSc', [['', 'Otimização (' + opt.total + ' veículos)'], ...scs.map(s => [s.id, s.nome])], finSc2))}
        <div class="kpis">${H.kpi('Custo atual/mês', U.brl(f.custoAtualMes))}${H.kpi('Custo proposto/mês', U.brl(f.custoPropMes))}${H.kpi('Economia mensal', U.brl(f.mensal), 'evitável')}${H.kpi('Economia anual', U.brl(f.anual))}${H.kpi('Redução percentual', U.pct(f.pctRed))}${H.kpi('Payback', f.payback == null ? '—' : U.fmt(f.payback, 1) + ' meses')}${H.kpi('ROI 12 meses', f.roi == null ? '—' : U.pct(f.roi, 0))}${H.kpi('Custo por passageiro-viagem', f.custoPax == null ? '—' : U.brl(f.custoPax))}</div>
        ${H.groupBars([{ label: 'Custo/mês', a: f.custoAtualMes, b: f.custoPropMes }], ['Atual', 'Proposto'], { fmt: U.brl })}`, { q: 'Quanto podemos economizar de fato?' })}
      </div>
      <div class="cols2">
        ${H.card('Tipos de redução (não são equivalentes)', H.table([{ k: 'Veículos físicos simultâneos', a: f.veicA, b: f.veicP, d: f.vRed }, { k: 'Veículos-viagem / mês', a: f.viagA, b: f.viagP, d: f.viagensRed }, { k: 'Quilômetros / mês', a: f.kmA, b: f.kmP, d: f.kmRed }], [{ label: 'Redução', k: 'k' }, { label: 'Atual', num: true, f: r => U.fmt(r.a) }, { label: 'Proposto', num: true, f: r => U.fmt(r.b) }, { label: 'Δ', num: true, f: r => U.fmt(r.d) }]) + '<p class="muted small">Veículos contratados só diminuem se o contrato permitir; a economia depende do modelo de remuneração.</p>')}
        ${H.card('Economia acumulada', H.table(f.acum, [{ label: 'Meses', k: 'meses' }, { label: 'Economia', num: true, f: r => U.brl(r.economia) }, { label: 'Líquida (− implantação)', num: true, f: r => `<b class="${r.liquido < 0 ? 'txt-crit' : 'txt-ok'}">${U.brl(r.liquido)}</b>` }]) + H.lineChart(f.acum.map(r => ({ x: r.meses + 'm', y: r.liquido })), { fmt: U.brl, min: Math.min(0, -c.implantacao) }))}
      </div>
      ${H.card('Sensibilidade (economia mensal)', H.table(sens, [{ label: 'Captura da redução', f: r => U.pct(r.cap, 0) }, { label: 'Custo −20%', num: true, f: r => U.brl(r.vals[0]) }, { label: 'Custo base', num: true, f: r => `<b>${U.brl(r.vals[1])}</b>` }, { label: 'Custo +20%', num: true, f: r => U.brl(r.vals[2]) }]) + H.method('Custo = veículos × custo/veículo (modelos por veículo/disponibilidade) + veículos-viagem × custo/viagem + km × custo/km, conforme o modelo; + parcela fixa. Economia mensal = (custo variável atual − proposto) × % evitável. Payback = implantação ÷ economia mensal. Eliminar uma rota não gera automaticamente a economia de um ônibus contratado.'))}`;
    el.querySelectorAll('[data-c]').forEach(i => i.addEventListener('change', () => { const k = i.dataset.c; const old = c[k]; c[k] = k === 'modelo' ? i.value : (U.num(i.value) || 0); S.log('custo', k, k, old, c[k]); App.dirty(); App.refresh(); }));
    el.querySelector('#finSc').addEventListener('change', e => { finSc2 = e.target.value; App.refresh(); });
    const uc = el.querySelector('#useCosts'); if (uc) uc.addEventListener('click', () => { const veh = evit.filter(x => /veic|onibus|ônibus|carro|v-|onb/i.test(x.item + ' ' + x.tipo)); c.veiculoMes = veh.length ? Math.round(U.mean(veh.map(x => x.valor))) : Math.round(U.sum(evit.map(x => x.valor)) / Math.max(1, base.fleet.curMax)); c.contratoFixo = Math.round(U.sum(fixo.map(x => x.valor))); S.log('custo', 'importados', 'aplicação', '', c.veiculoMes); App.dirty(); App.refresh(); });
  };

  /* ====================== 14. PLANO DE AÇÃO ====================== */
  V.plano = (el) => {
    const p = P();
    const A3 = [['contexto', 'Contexto'], ['condicao', 'Condição atual'], ['objetivo', 'Objetivo'], ['causas', 'Análise de causas (hipóteses)'], ['contramedidas', 'Contramedidas'], ['verificacao', 'Verificação (antes × depois)'], ['padronizacao', 'Padronização e expansão']];
    const st = U.countBy(p.actions, a => a.status); const ph = U.countBy(p.actions, a => a.pdca || 'Plan');
    el.innerHTML = `<div class="kpis">${['A fazer', 'Em andamento', 'Concluída', 'Cancelada'].map(s => H.kpi(s, U.fmt(st.get(s) || 0))).join('')}${['Plan', 'Do', 'Check', 'Act'].map(s => H.kpi('PDCA · ' + s, U.fmt(ph.get(s) || 0))).join('')}</div>
      ${H.card('Plano de ação (5W2H · PDCA)', '<div id="actGrid"></div><div class="row"><button class="btn sm ghost" id="actGen">Gerar ações a partir dos alertas e diagnósticos</button><button class="btn sm ghost" id="actExp">Exportar</button></div>', { q: 'O quê (ação), por quê, onde (rota/cenário), quem, quando, como, quanto custa — com evidência, indicador e resultado esperado.' })}
      ${H.card('A3', `<div class="a3">${A3.map(([k, l]) => `<label><span>${l}</span><textarea data-a3="${k}" rows="4">${U.esc(p.a3[k] || '')}</textarea></label>`).join('')}</div><div class="row"><button class="btn sm ghost" id="a3Fill">Preencher condição atual com os números</button></div>`)}`;
    const rotas = ['', ...p.routes.map(r => r.codigo).sort()];
    const cols = [{ k: 'problema', label: 'Problema', w: 170 }, { k: 'evidencia', label: 'Evidência', w: 170 }, { k: 'causa', label: 'Causa', w: 130 }, { k: 'contramedida', label: 'Contramedida', w: 150 }, { k: 'acao', label: 'O quê (ação)', w: 160 }, { k: 'porque', label: 'Por quê', w: 120 }, { k: 'rota', label: 'Onde: rota', type: 'select', opts: rotas }, { k: 'cenario', label: 'Cenário', w: 110 }, { k: 'resp', label: 'Quem', w: 100 }, { k: 'prazo', label: 'Quando', w: 95 }, { k: 'como', label: 'Como', w: 130 }, { k: 'quanto', label: 'Quanto custa', w: 90 }, { k: 'indicador', label: 'Indicador', w: 120 }, { k: 'resultado', label: 'Resultado esperado', w: 130 }, { k: 'pdca', label: 'PDCA', type: 'select', opts: ['Plan', 'Do', 'Check', 'Act'] }, { k: 'status', label: 'Status', type: 'select', opts: ['A fazer', 'Em andamento', 'Concluída', 'Cancelada'] }];
    H.grid(el.querySelector('#actGrid'), { entity: 'ação', rows: () => p.actions, cols, onAdd: () => p.actions.unshift({ id: U.uid('AC'), status: 'A fazer', pdca: 'Plan' }), onDelete: r => p.actions.splice(p.actions.indexOf(r), 1) });
    el.querySelectorAll('[data-a3]').forEach(t => t.addEventListener('change', () => { p.a3[t.dataset.a3] = t.value; App.dirty(); }));
    el.querySelector('#actExp').addEventListener('click', () => App.exportXlsx('plano_de_acao.xlsx', { plano: p.actions, A3: [p.a3] }));
    el.querySelector('#a3Fill').addEventListener('click', () => { const t = App.get('tripsAll'), g = E.globalStats(t), f = E.fleet(t), rc = App.get('reconcile'), pr = prm(); p.a3.condicao = `${rc.registrosBase} pessoas na base (${E.BASES[pr.base]}); ${new Set(t.map(x => x.rota)).size} rotas ${pr.escopo}; ocupação ponderada ${U.pct(g.ocup)} em ${pr.diasCal} dias; ${U.fmt(g.ociosos)} assentos ociosos; ${g.acima} viagens acima do teto; ${f.curMax} veículos simultâneos (modelo otimizado: ${App.get('opt').total}). Premissas: ${E.confidence().pend.join(', ') || 'confirmadas'}.`; App.dirty(); App.refresh(); });
    el.querySelector('#actGen').addEventListener('click', () => {
      const pr = prm(); const add = (o) => p.actions.push(Object.assign({ id: U.uid('AC'), resp: '', prazo: '', status: 'A fazer', pdca: 'Plan' }, o));
      if (!pr.refConfirmada) add({ problema: 'Data de referência da escala não confirmada', evidencia: 'Configurações', causa: 'Informação operacional pendente', acao: 'Confirmar com a operação o grupo e o dia do ciclo de uma data', indicador: 'Data confirmada', resultado: 'Calendário real' });
      if (!p.vehicles.length) add({ problema: 'Frota real desconhecida', evidencia: 'Sem planilha de frota', causa: 'Base não recebida', acao: 'Obter frota por rota, viagem e capacidade', indicador: '% rotas com frota real', resultado: 'Capacidade real' });
      if (!p.occupancy.length) add({ problema: 'Sem demanda efetiva', evidencia: 'Sem embarques', causa: 'Sem histórico', acao: 'Contar passageiros por viagem por 4 semanas', indicador: 'Viagens com contagem', resultado: 'Taxa real de utilização' });
      App.get('quality').issues.filter(i => i.gravidade === 'Alta').forEach(i => add({ problema: i.tipo + ' (' + i.n + ')', evidencia: 'Qualidade dos dados', causa: 'Cadastro desatualizado (hipótese)', acao: 'Saneamento cadastral', indicador: 'Registros corrigidos', resultado: 'Zero pendências altas' }));
      App.get('alerts').slice(0, 10).forEach(a => add({ problema: a.tipo + ' — ' + a.rota, evidencia: a.texto, causa: 'A investigar', contramedida: a.acao, acao: a.acao, rota: a.rota, cenario: a.cenario, indicador: a.deficit ? 'Viagens acima do teto' : 'Ocupação ponderada', resultado: a.deficit ? 'Déficit zerado' : 'Ocupação ≥ ' + U.pct(pr.faixaInter, 0) }));
      App.dirty(); App.refresh();
    });
  };

  /* ====================== MATRIZ MESTRE DE DECISÃO ====================== */
  let decMode = 'rota';
  V.decisao = (el) => {
    const p = P(), pr = prm(); const trips = App.get('tripsAll'); const prio = App.get('prio'); const comp = App.get('compat'); const opt = App.get('opt'); const sm = comp.sm;
    const DEC = ['', 'Manter', 'Investigar', 'Absorver', 'Redistribuir', 'Consolidar', 'Redimensionar', 'Reconfigurar', 'Eliminar mediante validação'];
    const grpOf = (r) => opt.groups.find(g => g.rotas.includes(r));
    const fin = E.finance({ trips, global: E.globalStats(trips), fleet: E.fleet(trips) }, { trips, global: E.globalStats(trips), fleet: { curMax: opt.total } });
    const sug = (s, g) => { if (s.acima > 0) { const al = App.get('alerts').find(a => a.rota === s.rota && a.tipo === 'Déficit'); return al && al.compativeis.length ? 'Redistribuir' : 'Redimensionar'; } if (g && g.rotas.length > 1) return g.lider === s.rota ? 'Absorver' : 'Consolidar'; if (g && g.veic < g.atual) return 'Redimensionar'; if (s.ocupPond < pr.ocupBaixa) return 'Investigar'; return 'Manter'; };
    const seg = `<div class="seg" id="decSeg">${[['rota', 'Por rota'], ['det', 'Rota × cenário × horário']].map(([k, l]) => `<button data-v="${k}" class="${decMode === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    let body;
    if (decMode === 'rota') {
      const rows = prio.map(s => { const g = grpOf(s.rota); const compat = comp.pairs.filter(x => x.apta && (x.a === s.rota || x.b === s.rota)).slice(0, 3).map(x => x.a === s.rota ? x.b : x.a); const d = p.decisions[s.rota] || {}; return { s, g, compat, d, rec: sug(s, g) }; });
      el.__rows = rows;
      body = `<div class="tw"><table class="t edit"><thead><tr><th>Rota</th><th class="num">Demanda máx.</th><th class="num">Ocupação</th><th class="num">Ociosos</th><th class="num">Déficit</th><th>Rotas compatíveis (aptas)</th><th class="num">Transferíveis</th><th class="num">Nova demanda (pico)</th><th class="num">Nova ocupação</th><th class="num">Frota atual → proposta</th><th class="num">Economia</th><th>Recomendação</th><th>Decisão</th><th>Risco</th><th>Validação</th><th>Obs.</th></tr></thead><tbody>
        ${rows.map(({ s, g, compat, d, rec }) => `<tr data-r="${s.rota}"><th>${s.rota}</th><td class="num">${s.demMax}</td><td class="num" style="${H.occStyle(s.ocupPond, pr)}">${U.pct(s.ocupPond, 0)}</td><td class="num">${U.fmt(s.ociosos)}</td><td class="num">${s.deficit ? `<b class="txt-crit">${s.deficit}</b>` : 0}</td><td>${compat.join(', ')}</td><td class="num">${g && g.lider !== s.rota ? U.fmt(p.passengers.filter(x => x.rotaRetorno === s.rota || x.rotaIda === s.rota).length) : '—'}</td><td class="num">${g ? (g.lider === s.rota ? g.pico : '→ ' + g.lider) : '—'}</td><td class="num">${g && g.lider === s.rota ? U.pct(g.ocupPico, 0) : '—'}</td><td class="num">${g ? (g.lider === s.rota ? g.atual + ' → ' + g.veic : (Math.max(...trips.filter(t => t.rota === s.rota).map(t => t.veic), 0)) + ' → 0') : '—'}</td><td class="num">${fin.mensal && g && g.atual > g.veic && g.lider === s.rota ? U.brl((g.atual - g.veic) * (pr.custo.veiculoMes || 0) * pr.custo.evitavelPct) : '—'}</td><td>${H.badge(rec, { Consolidar: 'info', Redimensionar: 'warn', Redistribuir: 'crit', Absorver: 'info', Investigar: 'warn' }[rec] || '')}</td>
        <td>${H.select('', DEC, d.decisao || '', 'data-d="decisao"')}</td><td>${H.select('', ['', 'Baixo', 'Médio', 'Alto'], d.risco || '', 'data-d="risco"')}</td><td>${H.select('', ['', 'Hipótese', 'Em validação', 'Validado', 'Rejeitado'], d.status || '', 'data-d="status"')}</td><td><input data-d="obs" value="${U.esc(d.obs || '')}"></td></tr>`).join('')}</tbody></table></div>`;
    } else {
      const rows = []; sm.forEach(o => { if (App.F.rota && o.rota !== App.F.rota) return; const cands = comp.rotas.filter(r => r !== o.rota).map(r => ({ r, d: sm.get(r + '|' + o.cenario + '|' + o.slot), pair: comp.get(o.rota, r) })).filter(x => x.d && x.pair && x.pair.apta && x.d.capUtil > x.d.max); rows.push({ o, oc: o.capNom ? o.max / o.capNom : null, def: Math.max(0, o.max - o.capUtil), ocio: Math.max(0, o.capNom - o.max), cands, transf: cands.length ? Math.min(o.max, Math.max(...cands.map(c => c.d.capUtil - c.d.max))) : 0 }); });
      rows.sort((a, b) => a.o.rota.localeCompare(b.o.rota) || a.o.cenario.localeCompare(b.o.cenario));
      body = H.table(rows, [{ label: 'Rota', f: r => r.o.rota }, { label: 'Cenário', f: r => H.cenLabel(r.o.cenario) }, { label: 'Turma', f: r => Object.keys(r.o.turmas).join('/') }, { label: 'Horário/sentido', f: r => H.slotLabel(r.o.slot) }, { label: 'Demanda', num: true, f: r => r.o.max }, { label: 'Capacidade útil', num: true, f: r => r.o.capUtil }, { label: 'Ocupação', num: true, f: r => U.pct(r.oc, 0), style: r => H.occStyle(r.oc, pr) }, { label: 'Ociosidade', num: true, k: 'ocio' }, { label: 'Déficit', num: true, f: r => r.def ? `<b class="txt-crit">${r.def}</b>` : 0 }, { label: 'Rotas compatíveis c/ vagas', f: r => r.cands.slice(0, 3).map(c => c.r + ' (' + (c.d.capUtil - c.d.max) + ')').join(', ') }, { label: 'Transferível', num: true, k: 'transf' }, { label: 'Frota atual', num: true, f: r => r.o.veic }, { label: 'Frota mínima', num: true, f: r => r.o.utilVeh ? Math.ceil(r.o.max / r.o.utilVeh) : 0 }, { label: 'Recomendação', f: r => r.def ? (r.cands.length ? 'Redistribuir' : 'Redimensionar') : (r.oc != null && r.oc < pr.ocupBaixa ? 'Investigar' : 'Manter') }]);
    }
    el.innerHTML = hypNote() + H.card('Matriz mestre de decisão', seg + body + '<div class="row"><button class="btn sm ghost" id="decExp">Exportar</button></div>', { q: 'Núcleo de decisão: demanda, capacidade, compatibilidade, otimização e economia por rota. A decisão final é humana.' }) + H.method('Recomendação automática: déficit com rota compatível com vagas → Redistribuir; déficit sem opção → Redimensionar; rota que entra num grupo da otimização → Consolidar (operadora: Absorver); frota acima do necessário → Redimensionar; ocupação baixa sem opção → Investigar; demais → Manter. Nenhuma rota é eliminada só por baixa demanda.');
    el.querySelectorAll('#decSeg button').forEach(b => b.addEventListener('click', () => { decMode = b.dataset.v; V.decisao(el); }));
    el.querySelectorAll('tr[data-r]').forEach(tr => tr.querySelectorAll('[data-d]').forEach(i => i.addEventListener('change', () => { const r = tr.dataset.r; p.decisions[r] = p.decisions[r] || {}; const old = p.decisions[r][i.dataset.d]; p.decisions[r][i.dataset.d] = i.value; S.log('decisão', r, i.dataset.d, old, i.value); App.dirty(); })));
    el.querySelector('#decExp').addEventListener('click', () => App.exportXlsx('matriz_decisao.xlsx', { decisao: (el.__rows || []).map(({ s, g, compat, d, rec }) => ({ rota: s.rota, demanda_max: s.demMax, ocupacao: s.ocupPond, ociosos: s.ociosos, deficit: s.deficit, compativeis: compat.join(', '), grupo_otimizacao: g ? g.rotas.join('+') : '', frota_atual: g ? g.atual : '', frota_proposta: g ? g.veic : '', recomendacao: rec, decisao: d.decisao || '', risco: d.risco || '', validacao: d.status || '', obs: d.obs || '' })) }));
  };

  /* ====================== 3. QUALIDADE DOS DADOS ====================== */
  V.qualidade = (el) => {
    const q = App.get('quality'); const pr = P().params;
    const cmp = Object.keys(E.BASES).map(b => { const t = E.trips(E.ctx({ base: b, params: { base: b } })); const g = E.globalStats(t); return { b, n: E.paxBase(b).length, dem: g.dem, ocup: g.ocup, acima: g.acima, frota: E.fleet(t).minMax }; });
    el.innerHTML = `<div class="kpis">${['Confirmado', 'Provável', 'Pendente', 'Inconsistente', 'Excluído'].map(k => H.kpi(k, U.fmt(q.valid.get(k) || 0), U.pct((q.valid.get(k) || 0) / Math.max(1, P().passengers.length), 0), { Confirmado: 'ok', Provável: 'info', Pendente: 'warn', Inconsistente: 'crit', Excluído: '' }[k])).join('')}</div>
      <div class="cols2">${H.card('Problemas encontrados', H.table(q.issues, [{ label: 'Tipo', k: 'tipo' }, { label: 'Gravidade', f: r => H.badge(r.gravidade, r.gravidade === 'Alta' ? 'crit' : r.gravidade === 'Média' ? 'warn' : '') }, { label: 'Registros', num: true, f: (r, i) => `<a href="#" class="qd" data-i="${i}">${U.fmt(r.n)}</a>` }, { label: 'Descrição', f: r => `<small>${U.esc(r.desc)}</small>` }, { label: '', f: (r, i) => `<button class="btn sm ghost qExp" data-i="${i}">CSV</button>` }]), { q: 'Nenhum registro é excluído automaticamente: a classificação é editável em Base de dados → Status.' })}
      ${H.card('Confiabilidade por rota', H.bars([...q.porRota.entries()].filter(([r]) => U.routeGroup(r) === pr.escopo).sort((a, b) => a[1] - b[1]).map(([r, v]) => ({ label: r, v: v * 100, txt: U.pct(v, 0), st: v < 0.6 ? 'crit' : v < 0.8 ? 'warn' : '' })), { max: 100 }) + '<p class="muted small">1 − (% de registros sem turma, pendentes ou duplicados); −20 pts sem rotograma; −10 pts sem base de ocupação.</p>')}</div>
      ${H.card('Antes × depois dos filtros de status', H.table(cmp, [{ label: 'Base', f: r => E.BASES[r.b] + (r.b === pr.base ? ' ' + H.badge('em uso', 'ok') : '') }, { label: 'Pessoas', num: true, f: r => U.fmt(r.n) }, { label: 'Lugares-viagem', num: true, f: r => U.fmt(r.dem) }, { label: 'Ocupação ponderada', num: true, f: r => U.pct(r.ocup) }, { label: 'Viagens acima do teto', num: true, k: 'acima' }, { label: 'Frota mínima (pico)', num: true, k: 'frota' }]), { q: 'Quanto cada critério de saneamento muda o resultado.' })}`;
    el.querySelectorAll('.qExp').forEach(b => b.addEventListener('click', () => { const it = q.issues[+b.dataset.i]; U.download('ids_' + U.clean(it.tipo).replace(/ /g, '_') + '.csv', 'id\n' + it.ids.join('\n'), 'text/csv'); }));
    el.querySelectorAll('.qd').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const it = q.issues[+a.dataset.i]; if (P().passengers.some(x => x.id === it.ids[0])) App.showRecords(it.ids, it.tipo); else H.modal(it.tipo, '<p>' + it.ids.slice(0, 500).map(U.esc).join(', ') + '</p>'); }));
  };

  /* ====================== 10. ROP × TN (seleções e diferença entre cenários) ====================== */
  const oldRop = V.roptn; let rtR = '', rtT = '';
  V.roptn = (el) => {
    oldRop(el);
    const pr = prm(); const r = E.ropTn(App.F.base || undefined); const trips = App.get('tripsAll'); const sm = E.scenarioMatrix(trips);
    rtR = rtR || r.rops[0] || ''; rtT = rtT || r.tns[0] || '';
    const fromR = r.tns.map(t => ({ t, n: r.cell.get(rtR + '|' + t) || 0 })).filter(x => x.n).sort((a, b) => b.n - a.n);
    const toT = r.rops.map(o => ({ o, n: r.cell.get(o + '|' + rtT) || 0 })).filter(x => x.n).sort((a, b) => b.n - a.n);
    const diff = r.tns.map(t => { const idaU = Math.max(0, ...['UTIL-AC', 'UTIL-BD'].flatMap(c => ['I07', 'I19'].map(s => (sm.get(t + '|' + c + '|' + s) || {}).max || 0))); const idaF = Math.max(0, ...['FDS-AC', 'FDS-BD'].flatMap(c => ['I07', 'I19'].map(s => (sm.get(t + '|' + c + '|' + s) || {}).max || 0))); return { t, idaU, idaF, d: idaF - idaU, pct: idaU ? (idaF - idaU) / idaU : null }; }).sort((a, b) => b.d - a.d);
    const jor = U.countBy(r.xs, x => x.jornadaCat || '(sem)');
    el.insertAdjacentHTML('beforeend', `<div class="cols2">
      ${H.card('De uma ROP para quais TN', `<div class="row">${H.select('rtR', r.rops, rtR)}</div>` + H.bars(fromR.map(x => ({ label: x.t, v: x.n }))))}
      ${H.card('Para uma TN, de quais ROP', `<div class="row">${H.select('rtT', r.tns, rtT)}</div>` + H.bars(toT.map(x => ({ label: x.o, v: x.n }))))}</div>
      <div class="cols2">${H.card('Rotas TN mais impactadas no fim de semana', H.table(diff, [{ label: 'Rota', k: 't' }, { label: 'Ida máx. dia útil', num: true, k: 'idaU' }, { label: 'Ida máx. FDS', num: true, k: 'idaF' }, { label: 'Diferença', num: true, f: x => `<b>${x.d > 0 ? '+' : ''}${x.d}</b>` }, { label: '%', num: true, f: x => x.pct == null ? '—' : U.pct(x.pct, 0) }]), { q: 'Demanda adicional de ida gerada pela migração ROP→TN (alimenta a matriz de demanda automaticamente).' })}
      ${H.card('Distribuição por jornada', H.table([...jor.entries()].map(([k, v]) => ({ k, v })), [{ label: 'Jornada', k: 'k' }, { label: 'Pessoas', num: true, k: 'v' }]) + '<p class="muted small">Regra aplicada só a turno escalado; ADM e exceções individuais (Base de dados → Passageiros → Regra) ficam de fora.</p>')}</div>`);
    el.querySelector('#rtR').addEventListener('change', e => { rtR = e.target.value; V.roptn(el); });
    el.querySelector('#rtT').addEventListener('change', e => { rtT = e.target.value; V.roptn(el); });
  };

  /* ====================== 15. RELATÓRIOS ====================== */
  let repType = 'executivo', repResp = '';
  const REPS = { executivo: 'Executivo', operacional: 'Operacional', demanda: 'Demanda', capacidade: 'Capacidade', eficiencia: 'Eficiência', compatibilidade: 'Compatibilidade', roptn: 'Integração ROP/TN', otimizacao: 'Otimização', financeiro: 'Financeiro', qualidade: 'Qualidade dos dados' };
  V.relatorios = (el) => {
    const rep = buildReport(repType);
    el.innerHTML = `${H.card('Gerar relatório', `<div class="row">${H.field('Tipo', H.select('repT', Object.entries(REPS), repType))}${H.field('Responsável', `<input id="repR" value="${U.esc(repResp)}" placeholder="nome ou área">`)}<button class="btn" id="repPdf">Imprimir / salvar PDF</button><button class="btn ghost" id="repXls">Excel</button><button class="btn ghost" id="repCsv">CSV</button></div>`)}
      <article class="report" id="report">${rep.html}</article>`;
    el.querySelector('#repT').addEventListener('change', e => { repType = e.target.value; V.relatorios(el); });
    el.querySelector('#repR').addEventListener('change', e => { repResp = e.target.value; V.relatorios(el); });
    el.querySelector('#repPdf').addEventListener('click', () => { document.body.classList.add('printing'); window.print(); setTimeout(() => document.body.classList.remove('printing'), 500); });
    el.querySelector('#repXls').addEventListener('click', () => App.exportXlsx('relatorio_' + repType + '.xlsx', Object.assign({ CABECALHO: [rep.meta] }, rep.sheets)));
    el.querySelector('#repCsv').addEventListener('click', () => { const [name, rows] = Object.entries(rep.sheets)[0] || ['vazio', []]; const cols = rows.length ? Object.keys(rows[0]) : []; U.download('relatorio_' + repType + '_' + name + '.csv', '﻿' + [cols.join(';'), ...rows.map(r => cols.map(c => String(r[c] == null ? '' : r[c]).replace(/;/g, ',')).join(';'))].join('\n'), 'text/csv'); });
  };
  function buildReport(type) {
    const p = P(), pr = prm(); const trips = App.get('trips'); const all = App.get('tripsAll'); const g = E.globalStats(trips), f = E.fleet(trips); const stats = E.routeStats(trips); const c = E.confidence();
    const meta = { relatorio: REPS[type], projeto: p.name + (p.demo ? ' (DEMONSTRAÇÃO)' : ''), gerado: new Date().toLocaleString('pt-BR'), responsavel: repResp || '—', versao_bases: p.sources.map(s => s.name + ' (' + new Date(s.date).toLocaleDateString('pt-BR') + ')').join('; ') || '—', filtros: App.filterText(), premissas: `base ${E.BASES[pr.base]}; capacidade ${pr.capNominal}; teto ${pr.teto}; taxa ${pr.taxaUtil}; escala ${pr.refDate} ${pr.refGrupo}${pr.refConfirmada ? '' : ' (não confirmada)'}; período ${pr.calInicio} + ${pr.diasCal} dias`, limitacoes: c.pend.length ? 'pendente: ' + c.pend.join(', ') : 'premissas principais confirmadas', confianca: c.nivel };
    const head = `<header class="rep-h"><h2>Relatório ${REPS[type]} — Transporte fretado ${pr.escopo}</h2>${p.demo ? '<p class="demo-tag">DADOS DEMONSTRATIVOS — NÃO USAR EM DECISÕES</p>' : ''}<table class="t meta"><tbody>${Object.entries(meta).map(([k, v]) => `<tr><th>${k.replace('_', ' ')}</th><td>${U.esc(v)}</td></tr>`).join('')}</tbody></table></header>`;
    let body = '', sheets = {};
    const stTable = H.table(stats, [{ label: 'Rota', k: 'rota' }, { label: 'Viagens', num: true, k: 'viagens' }, { label: 'Demanda máx.', num: true, k: 'demMax' }, { label: 'Ocupação', num: true, f: s => U.pct(s.ocupPond, 0) }, { label: 'Ociosos', num: true, f: s => U.fmt(s.ociosos) }, { label: 'Acima teto', num: true, k: 'acima' }, { label: 'Veíc.-viagem → mín.', num: true, f: s => s.veicViagem + ' → ' + s.frotaMinViagem }]);
    const kp = `<div class="kpis">${H.kpi('Ocupação ponderada', U.pct(g.ocup))}${H.kpi('Assentos ociosos', U.fmt(g.ociosos))}${H.kpi('Viagens acima do teto', U.fmt(g.acima))}${H.kpi('Veículos simultâneos', f.curMax + ' → mín. ' + f.minMax)}</div>`;
    const formula = (t) => `<section><h3>Fórmulas</h3><p class="small">${t}</p></section>`;
    if (type === 'executivo') { const opt = App.get('opt'); const fin = E.finance({ trips: all, global: E.globalStats(all), fleet: E.fleet(all) }, { trips: all, global: E.globalStats(all), fleet: { curMax: opt.total } }); body = kp + `<section><h3>Resultados</h3><ul><li>Frota atual (dedicada no pico): ${opt.atual}; viável pelo modelo: ${opt.total}; limite matemático: ${opt.lb}.</li><li>Economia potencial: ${fin.mensal ? U.brl(fin.mensal) + '/mês' : 'sem custos informados'}.</li><li>Alertas: ${App.get('alerts').length} (${App.get('alerts').filter(a => a.tipo === 'Déficit').length} de déficit).</li></ul></section><section><h3>Por rota</h3>${stTable}</section>` + formula('Ocupação ponderada = Σ demanda projetada ÷ Σ assentos nominais. Frota mínima = teto(demanda ÷ capacidade útil).'); sheets = { rotas: stats }; }
    if (type === 'operacional' || type === 'capacidade') { const sm = E.scenarioMatrix(trips); const rows = [...sm.values()].map(o => ({ rota: o.rota, cenario: o.cenario, viagem: o.slot, demanda_max: o.max, veiculos: o.veic, cap_util: o.capUtil, saldo: o.capUtil - o.max, frota_min: o.utilVeh ? Math.ceil(o.max / o.utilVeh) : 0 })); body = kp + `<section><h3>Viagens por cenário</h3>${H.table(rows, Object.keys(rows[0] || {}).map(k => ({ label: k, k, num: typeof (rows[0] || {})[k] === 'number' })))}</section>` + formula('Saldo útil = capacidade útil − demanda. Capacidade útil = Σ piso(assentos × teto).'); sheets = { viagens: rows }; }
    if (type === 'demanda') { const rows = trips.map(t => ({ data: t.date, rota: t.rota, hora: t.hora, sentido: t.sentido, turmas: Object.keys(t.turmas).join(','), cadastral: t.demCad, migracao: t.migr, projetada: t.demProj, efetiva: t.demEf })); const rc = App.get('reconcile'); body = `<section><h3>Reconciliação</h3><ul><li>Registros: ${rc.registros}; únicos: ${rc.unicos}; base de análise: ${rc.registrosBase}.</li><li>${pr.grupoInfluencia}→${pr.escopo}: ${rc.ropTn} (turno ${rc.ropTnTurno}, ADM ${rc.ropTnAdm}).</li></ul></section><section><h3>Demanda por viagem (primeiras 300)</h3>${H.table(rows.slice(0, 300), Object.keys(rows[0] || {}).map(k => ({ label: k, k })))}</section>` + formula('Cadastrada = escalados pela 2×2; projetada = teto(cadastrada × taxa); efetiva = base de ocupação.'); sheets = { demanda: rows }; }
    if (type === 'eficiencia') { const al = App.get('alerts'); body = kp + `<section><h3>Ranking</h3>${stTable}</section><section><h3>Alertas</h3><ul>${al.slice(0, 50).map(a => `<li>${a.texto} Ação: ${a.acao}. Confiança: ${a.confianca}.</li>`).join('')}</ul></section>`; sheets = { rotas: stats, alertas: al.map(a => ({ tipo: a.tipo, rota: a.rota, cenario: a.cenario, viagem: a.slot, demanda: a.demanda, capacidade: a.capacidade, deficit: a.deficit, compativeis: a.compativeis.join(', '), acao: a.acao, confianca: a.confianca })) }; }
    if (type === 'compatibilidade') { const pr2 = App.get('compat').pairs; const rows = pr2.map(x => ({ par: x.a + ' × ' + x.b, apta: x.apta ? 'sim' : 'não', indice: Math.round(x.idx * 100), bairros: Math.round(x.jb * 100), vias: Math.round(x.jv * 100), pontos: Math.round(x.jp * 100), capacidade: Math.round(x.capScore * 100), motivos: x.motivos.join('; ') })); body = `<section><h3>Pares</h3>${H.table(rows.slice(0, 80), Object.keys(rows[0] || {}).map(k => ({ label: k, k })))}</section>` + formula('Índice ponderado de Jaccard (bairros, vias, pontos, pessoas), proximidade e capacidade; restrições obrigatórias eliminatórias.'); sheets = { pares: rows }; }
    if (type === 'roptn') { const r = E.ropTn(); body = `<section><h3>Migração no fim de semana</h3>${H.table(r.migr, [{ label: 'Rota', k: 'rota' }, ...['A', 'B', 'C', 'D'].map(t => ({ label: t, num: true, k: t })), { label: 'Total', num: true, k: 'total' }, { label: 'ADM', num: true, k: 'adm' }])}</section>`; sheets = { migracao: r.migr }; }
    if (type === 'otimizacao') { const o = App.get('opt'); const rows = o.groups.map(x => ({ grupo: x.rotas.join('+'), operadora: x.lider, decisao: x.tipo, atual: x.atual, proposto: x.veic, pico: x.pico, realocados: x.movidos })); body = `<section><h3>Configuração proposta (${o.metodo})</h3><p>Atual ${o.atual} → proposta ${o.total} veículos (limite ${o.lb}).</p>${H.table(rows, Object.keys(rows[0] || {}).map(k => ({ label: k, k })))}<h4>Não modelado</h4><ul>${o.naoModelado.map(x => `<li>${x}</li>`).join('')}</ul></section>`; sheets = { otimizacao: rows }; }
    if (type === 'financeiro') { const o = App.get('opt'); const fin = E.finance({ trips: all, global: E.globalStats(all), fleet: E.fleet(all) }, { trips: all, global: E.globalStats(all), fleet: { curMax: o.total } }); const rows = [{ indicador: 'Custo atual/mês', valor: fin.custoAtualMes }, { indicador: 'Custo proposto/mês', valor: fin.custoPropMes }, { indicador: 'Economia mensal', valor: fin.mensal }, { indicador: 'Economia anual', valor: fin.anual }, { indicador: 'Payback (meses)', valor: fin.payback }, { indicador: 'ROI', valor: fin.roi }]; body = `<section><h3>Business case</h3>${H.table(rows, [{ label: 'Indicador', k: 'indicador' }, { label: 'Valor', num: true, f: r => r.indicador.startsWith('Payback') ? U.fmt(r.valor, 1) : r.indicador === 'ROI' ? U.pct(r.valor, 0) : U.brl(r.valor) }])}</section>` + formula('Economia = (custo variável atual − proposto) × % evitável. Payback = implantação ÷ economia mensal.'); sheets = { financeiro: rows }; }
    if (type === 'qualidade') { const q = App.get('quality'); const rows = q.issues.map(i => ({ tipo: i.tipo, gravidade: i.gravidade, registros: i.n, descricao: i.desc })); body = `<section><h3>Problemas</h3>${H.table(rows, Object.keys(rows[0] || { tipo: 1 }).map(k => ({ label: k, k })))}</section>`; sheets = { qualidade: rows }; }
    return { html: head + body + `<footer class="rep-f">ROTA TN · ${meta.gerado} · ${meta.limitacoes}</footer>`, sheets, meta };
  }
})();

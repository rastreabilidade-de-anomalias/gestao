/* ROTA TN — telas: visão geral, eficiência, território, compatibilidade, simulação, financeiro, gestão */
(function () {
  const U = App.U, S = App.Store, E = App.Engine, H = App.H;
  const V = App.V = App.V || {};
  const P = () => S.current, prm = () => S.current.params;

  /* ====================== VISÃO GERAL ====================== */
  V.visao = (el) => {
    const p = P(), pr = prm();
    if (!p.passengers.length && !p.stops.length) {
      el.innerHTML = H.card('Comece por aqui', `<ol class="steps"><li><b>Importe o cadastro</b> (só IDs, rotas e turmas) e o <b>rotograma</b> em <a href="#dados" onclick="App.go('dados');return false">Dados e importação</a>. Pode subir várias planilhas.</li><li>Confira a <b>data de referência da escala</b> em <a href="#params" onclick="App.go('params');return false">Parâmetros</a>.</li><li>Siga as perguntas do menu, de 01 a 06: demanda → capacidade → ineficiência → compatibilidade → otimização → economia.</li></ol>${H.note('Nenhum dado sai deste aparelho. Colunas de nome, CPF e matrícula são descartadas na importação.', 'ok')}`);
      return;
    }
    const g = App.get('global'), f = App.get('fleet'), q = App.get('quality'), prio = App.get('prio'), rc = App.get('reconcile');
    const alerts = [];
    if (!pr.refConfirmada) alerts.push(['warn', 'Data de referência da escala não confirmada — calendário é hipótese.']);
    if (!p.vehicles.length) alerts.push(['warn', 'Frota real não informada — capacidade usa premissa de ' + pr.capNominal + ' lugares e 1 veículo por viagem.']);
    if (!p.occupancy.length) alerts.push(['info', 'Sem base de ocupação: demanda efetiva e taxa real de utilização indisponíveis.']);
    if (g.acima) alerts.push(['crit', g.acima + ' viagens acima do teto de ' + U.pct(pr.teto, 0) + '.']);
    q.issues.filter(i => i.gravidade === 'Alta').forEach(i => alerts.push(['warn', i.tipo + ': ' + U.fmt(i.n) + ' registros.']));
    const st = (ok, part) => ok ? 'done' : part ? 'part' : 'todo';
    const mods = [
      { q: '01 Demanda', st: st(p.passengers.length && pr.refConfirmada, p.passengers.length), txt: p.passengers.length ? `${U.fmt(rc.registrosBase)} pessoas na base · ${U.fmt(g.dem)} lugares-viagem demandados` : 'importar cadastro' },
      { q: '02 Capacidade', st: st(p.vehicles.length, true), txt: p.vehicles.length ? `${p.vehicles.length} veículos cadastrados` : 'premissa de frota (hipótese)' },
      { q: '03 Ineficiências', st: st(g.viagens && p.occupancy.length && p.vehicles.length, g.viagens), txt: `ocupação ponderada ${U.pct(g.ocup)} · ${U.fmt(g.ociosos)} assentos ociosos` },
      { q: '04 Compatibilidade', st: st(p.stopGroups.length && p.passengers.some(x => U.validCoord(x.lat, x.lon)), p.stopGroups.length || p.stops.length), txt: `${p.stopGroups.length} pontos físicos · ${p.passengers.filter(x => U.validCoord(x.lat, x.lon)).length} pessoas com coordenada` },
      { q: '05 Otimização', st: st(p.scenarios.some(s => s.validado), p.scenarios.length), txt: `${p.scenarios.length} cenários · potencial matemático: ${f.curMax - f.minMax} veículos simultâneos` },
      { q: '06 Economia', st: st(pr.custo.veiculoMes || pr.custo.km || pr.custo.viagem, false), txt: pr.custo.veiculoMes || pr.custo.km ? 'custos informados (validar custo evitável)' : 'falta modelo de remuneração' }
    ];
    el.innerHTML = `
      <div class="kpis">
        ${H.kpi('Pessoas na base', U.fmt(rc.registrosBase), E.BASES[pr.base])}
        ${H.kpi('Rotas ' + pr.escopo, U.fmt(p.routes.filter(r => r.grupo === pr.escopo).length), rc.stopsTN + ' ocorrências de parada')}
        ${H.kpi('Ocupação ponderada', U.pct(g.ocup), 'Σ passageiros ÷ Σ assentos · ref. ' + U.pct(pr.ocupRef, 0), g.ocup != null && g.ocup < pr.ocupBaixa ? 'warn' : '')}
        ${H.kpi('Assentos ociosos', U.fmt(g.ociosos), 'no período de ' + pr.diasCal + ' dias')}
        ${H.kpi('Viagens acima do teto', U.fmt(g.acima), 'de ' + U.fmt(g.viagens), g.acima ? 'crit' : 'ok')}
        ${H.kpi('Veículos simultâneos', U.fmt(f.curMax) + ' → ' + U.fmt(f.minMax), 'atual → mínimo teórico (potencial, não validado)', f.curMax > f.minMax ? 'info' : '')}
      </div>
      <div class="cols2">
        ${H.card('Andamento das 6 perguntas', H.progress(mods) + '<p class="muted small">Critério: concluído quando há dado real e validado; parcial quando há premissa ou dado incompleto.</p>')}
        ${H.card('Alertas', alerts.length ? `<ul class="alerts">${alerts.map(([s, t]) => `<li class="${s}">${t}</li>`).join('')}</ul>` : H.note('Sem alertas.', 'ok'))}
      </div>
      <div class="cols2">
        ${H.card('Maiores oportunidades (ociosidade)', H.bars(prio.filter(x => x.tipo !== 'Sobrecarga').sort((a, b) => b.score - a.score).slice(0, 8).map(x => ({ label: x.rota, v: x.score, txt: U.fmt(x.score) + ' · ' + U.pct(x.ocupPond, 0) }))), { q: 'Pontuação de prioridade (0–100). Detalhe em Eficiência.' })}
        ${H.card('Maiores pressões (sobrecarga)', prio.some(x => x.pressao > 0) ? H.bars(prio.filter(x => x.pressao > 0).sort((a, b) => b.pressao - a.pressao).slice(0, 8).map(x => ({ label: x.rota, v: x.pressao, st: 'crit', txt: x.acima + ' viagens acima' }))) : H.note('Nenhuma viagem acima do teto com a frota informada.', 'ok'))}
      </div>`;
  };

  /* ====================== EFICIÊNCIA ====================== */
  V.eficiencia = (el) => {
    const pr = prm(); const prio = App.get('prio'); const trips = App.get('trips');
    const rotas = prio.map(x => x.rota);
    const cal = E.calendar();
    // pior dia: ocupação máxima por rota × data
    const md = new Map(); trips.forEach(t => { if (t.ocup == null) return; const k = t.rota + '|' + t.date; md.set(k, Math.max(md.get(k) || 0, t.ocup)); });
    // ida × retorno, útil × fds
    const comp = rotas.map(r => { const ts = trips.filter(t => t.rota === r && t.capNom); const oc = (fn) => { const x = ts.filter(fn); const c = U.sum(x.map(t => t.capNom)); return c ? U.sum(x.map(t => t.demProj)) / c : null; }; return { rota: r, ida: oc(t => t.sentido === 'IDA'), ret: oc(t => t.sentido === 'RETORNO'), util: oc(t => t.tipo === 'UTIL'), fds: oc(t => t.tipo === 'FDS'), d07: oc(t => t.hora === pr.horaDia), d19: oc(t => t.hora === pr.horaNoite) }; });
    const pctCell = (v) => `<span style="${H.occStyle(v, pr)};padding:2px 6px;border-radius:4px">${U.pct(v, 0)}</span>`;
    const par = [...prio].sort((a, b) => b.ociosos - a.ociosos).map(x => ({ label: x.rota, v: x.ociosos }));
    el.innerHTML = `
      ${H.card('Ranking de prioridade', H.table([...prio].sort((a, b) => b.score - a.score), [
        { label: 'Rota', f: r => `<b>${r.rota}</b>` }, { label: 'Diagnóstico', f: r => H.badge(r.tipo, r.tipo === 'Sobrecarga' ? 'crit' : r.tipo === 'Ociosidade' ? 'warn' : 'ok') },
        { label: 'Prioridade', num: true, f: r => `<b>${U.fmt(r.score)}</b>` }, { label: 'Ocup. pond.', num: true, f: r => pctCell(r.ocupPond) }, { label: 'Mín.', num: true, f: r => U.pct(r.ocupMin, 0) }, { label: 'Máx.', num: true, f: r => U.pct(r.ocupMax, 0) },
        { label: 'Assentos ociosos', num: true, f: r => U.fmt(r.ociosos) }, { label: 'Viagens baixa', num: true, f: r => r.baixa + '/' + r.viagens }, { label: 'Acima teto', num: true, f: r => r.acima ? `<b class="txt-crit">${r.acima}</b>` : 0 },
        { label: 'Déficit', num: true, k: 'deficit' }, { label: 'Variab. (CV)', num: true, f: r => U.pct(r.cv, 0), title: 'desvio-padrão ÷ média da demanda por viagem' }, { label: 'Veíc.-viagem atual → mín.', num: true, f: r => r.veicViagem + ' → ' + r.frotaMinViagem },
        { label: 'Taxa real', num: true, f: r => r.taxaReal == null ? '—' : U.pct(r.taxaReal, 0), title: 'ocupação real ÷ demanda cadastral' }, { label: 'Qualidade', num: true, f: r => U.pct(r.qual, 0) }
      ]), { q: 'Onde estão as ineficiências? Prioridade = 35% magnitude da ociosidade + 25% frequência de baixa ocupação + 25% veículos-viagem excedentes + 15% qualidade dos dados.' })}
      <div class="cols2">
        ${H.card('Pareto dos assentos ociosos', H.pareto(par), { q: 'Quais rotas concentram 80% da ociosidade?' })}
        ${H.card('Diferenças por sentido, dia e horário', H.table(comp, [{ label: 'Rota', k: 'rota' }, { label: 'Ida', num: true, f: r => pctCell(r.ida) }, { label: 'Retorno', num: true, f: r => pctCell(r.ret) }, { label: 'Dia útil', num: true, f: r => pctCell(r.util) }, { label: 'Fim de semana', num: true, f: r => pctCell(r.fds) }, { label: pr.horaDia, num: true, f: r => pctCell(r.d07) }, { label: pr.horaNoite, num: true, f: r => pctCell(r.d19) }]), { q: 'Uma rota vazia na ida da semana pode lotar no fim de semana.' })}
      </div>
      ${H.card('Pior dia do ciclo — ocupação máxima por dia', `<div class="tw"><table class="t heat cal"><thead><tr><th>Rota</th>${cal.map(d => `<th class="c small ${d.tipo === 'FDS' ? 'fds' : ''}" title="${d.date} ${d.grupo}">${U.fmtDate(d.date)}<br>${d.dowName.slice(0, 1)}${d.grupo === 'AC' ? 'ᴬᶜ' : 'ᴮᴰ'}</th>`).join('')}</tr></thead><tbody>${rotas.map(r => `<tr><th>${r}</th>${cal.map(d => { const v = md.get(r + '|' + d.date); return `<td class="c" style="${H.occStyle(v, pr)}" title="${r} ${U.fmtDate(d.date)}: ${U.pct(v)}">${v == null ? '' : Math.round(v * 100)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div><p class="muted small">Valor = maior ocupação (%) entre as viagens do dia. Dimensione pela coluna mais escura, não pela média. Vermelho = acima do teto.</p>`)}
      ${H.method('Ocupação global ponderada = Σ demanda projetada ÷ Σ assentos nominais (não é média de percentuais). Viagem de baixa ocupação: ocupação < ' + U.pct(pr.ocupBaixa, 0) + '. Acima do teto: demanda > capacidade útil. Os valores usam a frota informada em Capacidade; sem frota real, são condicionais à premissa.')}`;
  };

  /* ====================== RISCO ====================== */
  V.risco = (el) => {
    const pr = prm(); const r = E.risk(App.get('trips'));
    const rows = r.filter(x => x.n > 0).sort((a, b) => b.risco - a.risco);
    el.innerHTML = H.card('Risco de lotação se os ausentes comparecerem juntos', H.table(rows.slice(0, 400), [
      { label: 'Rota', k: 'rota' }, { label: 'Cenário', f: x => H.cenLabel(x.cenario) }, { label: 'Viagem', f: x => H.slotLabel(x.slot) },
      { label: 'Escalados (n)', num: true, k: 'n' }, { label: 'Taxa (p)', num: true, f: x => U.pct(x.p, 0) }, { label: 'Média esperada', num: true, f: x => U.fmt(x.media, 1) },
      { label: 'Cap. útil atual', num: true, k: 'capUtil' }, { label: 'P(lotar)', num: true, f: x => `<b class="${x.risco > pr.alfaRisco ? 'txt-crit' : 'txt-ok'}">${U.pct(x.risco, 1)}</b>` },
      { label: 'Demanda a ' + U.pct(1 - pr.alfaRisco, 0), num: true, k: 'demQ' }, { label: 'Veículos necessários', num: true, f: x => `${x.veicNec}${x.veicNec !== x.veic ? ` <small class="${x.veicNec > x.veic ? 'txt-crit' : 'txt-teal'}">(atual ${x.veic})</small>` : ''}` }
    ]) + H.method(`Cada escalado embarca com probabilidade p (taxa de utilização ${pr.usarTaxaReal ? 'real da base de ocupação quando houver, senão ' : ''}${U.pct(pr.taxaUtil, 0)}). Número de embarques ~ Binomial(n, p). P(lotar) = P(embarques > capacidade útil). Veículos necessários = teto(quantil ${U.pct(1 - pr.alfaRisco, 0)} ÷ capacidade útil por veículo). Evita dimensionar só pela média de assiduidade. Com p = 100% o risco é 0 ou 1 (todos embarcam).`), { q: 'Quantos veículos garantem atendimento com ' + U.pct(1 - pr.alfaRisco, 0) + ' de confiança?' });
  };

  /* ====================== TERRITÓRIO / MAPA ====================== */
  let terr = { rota: '', turma: '', cen: '', layers: { paradas: true, pessoas: true, grupos: true, calor: false, proposta: false }, setMode: '' };
  V.territorio = (el) => {
    const p = P(), pr = prm(); const pax = E.paxBase(); const cl = App.get('clusters');
    const cvs = E.clustersVsStops(pax, cl); const cov = E.coverage(pax);
    const rotas = p.routes.filter(r => r.grupo === pr.escopo || r.grupo === pr.grupoInfluencia).map(r => r.codigo);
    const semCoordP = pax.filter(x => !U.validCoord(x.lat, x.lon)), semCoordS = p.stops.filter(s => !E.stopCoord(s));
    el.innerHTML = `
      <div class="kpis">${H.kpi('Pessoas com coordenada', U.fmt(cl.comCoord), U.fmt(cl.semCoord) + ' sem', cl.semCoord ? 'warn' : '')}${H.kpi('Grupos de pessoas', U.fmt(cl.clusters.length), 'raio ' + pr.raioCluster + ' m')}${H.kpi('Paradas com coordenada', U.fmt(cov.stopsComCoord), U.fmt(cov.stopsSemCoord) + ' sem')}${H.kpi('Pessoas sem cobertura', U.fmt(cov.rows.filter(r => r.semCobertura).length), '> ' + pr.raioCobertura + ' m da parada da própria rota', 'warn')}${H.kpi('Mais perto de outra parada', U.fmt(cov.rows.filter(r => r.longeAtrib).length), 'ponto atribuído > 200 m mais longe')}</div>
      ${(!cl.comCoord && !cov.stopsComCoord) ? H.note('Sem georreferenciamento: o mapa fica vazio. Use a matriz territorial textual abaixo e importe coordenadas (ou clique no mapa) para completar. Pendência registrada no inventário.', 'warn') : ''}
      ${H.card('Mapa', `<div class="row wrap">${H.select('mRota', [['', 'Todas as rotas'], ...rotas], terr.rota)}${H.select('mTurma', [['', 'Todas as turmas'], 'A', 'B', 'C', 'D', 'ADM'], terr.turma)}${H.select('mCen', [['', 'Proposta: nenhum cenário'], ...p.scenarios.map(s => [s.id, 'Proposta: ' + s.nome])], terr.cen)}
          ${Object.keys(terr.layers).map(k => `<label class="chk"><input type="checkbox" class="mLay" value="${k}" ${terr.layers[k] ? 'checked' : ''}> ${k}</label>`).join('')}
          <span class="sp"></span>${H.select('mSet', [['', 'Definir coordenada no mapa…'], ...semCoordS.slice(0, 300).map(s => [s.id, s.id + ' · ' + s.rotaId + ' · ' + (s.via || s.endereco).slice(0, 30)]), ...semCoordP.slice(0, 300).map(x => [x.id, x.id + ' · pessoa · ' + (x.bairro || '')])], terr.setMode)}</div>
        <div id="map" class="map"></div>
        <p class="muted small">Distâncias em linha reta (aproximação). Tempo de percurso só com dado de trajeto real. Coordenadas vêm das suas planilhas ou do clique no mapa — o app não inventa coordenadas.</p>`, { q: 'Onde estão as pessoas e onde estão as paradas?' })}
      ${H.card('Grupos de pessoas × paradas do rotograma × ocupação', H.table(cvs, [{ label: 'Rota', k: 'rota' }, { label: 'Ocorrências de parada', num: true, k: 'ocorrencias' }, { label: 'Pontos físicos', num: true, k: 'fisicos' }, { label: 'Grupos de pessoas (lat/long)', num: true, k: 'gruposPessoas' }, { label: 'Saldo pontos − grupos', num: true, f: r => `<b class="${r.saldoPontos > 0 ? 'txt-warn' : r.saldoPontos < 0 ? 'txt-crit' : ''}">${r.saldoPontos > 0 ? '+' : ''}${r.saldoPontos}</b>` }, { label: 'Pessoas', num: true, k: 'pessoas' }, { label: 'Com coord.', num: true, k: 'comCoord' }, { label: 'Pessoas/ponto', num: true, f: r => U.fmt(r.pessoasPorPonto, 1) }, { label: 'Ocupação média (base)', num: true, f: r => r.ocupMedia == null ? '—' : U.fmt(r.ocupMedia, 1) + ` <small class="muted">(${r.ocupRegistros})</small>` }]) + '<p class="muted small">Saldo positivo: mais paradas que grupos de pessoas (possível redundância). Negativo: pessoas espalhadas em mais grupos que paradas (possível falta de cobertura). Só considera pessoas com coordenada.</p>', { q: 'A quantidade de paradas condiz com onde as pessoas estão?' })}
      <div class="cols2">
        ${H.card('Paradas sem demanda no raio', H.table(cov.stopDemand.filter(s => s.noRaio === 0).slice(0, 200), [{ label: 'Parada', k: 'id' }, { label: 'Rota', k: 'rota' }, { label: 'Local', f: s => U.esc(s.nome) }, { label: 'Pessoas no raio', num: true, k: 'noRaio' }, { label: 'Atribuídas', num: true, k: 'atribuidos' }]), { q: 'Candidatas a corte ou fusão (validar em campo).' })}
        ${H.card('Pessoas mais perto de outra parada', H.table(cov.rows.filter(r => r.longeAtrib || r.semCobertura).slice(0, 200), [{ label: 'ID', k: 'id' }, { label: 'Rota', k: 'rota' }, { label: 'Atribuída', f: r => r.atrib + (r.dAtrib != null ? ` <small>${U.fmt(r.dAtrib)} m</small>` : '') }, { label: 'Mais próxima (mesma rota)', f: r => r.prox + (r.dProx != null ? ` <small>${U.fmt(r.dProx)} m</small>` : '') }, { label: 'Outra rota mais perto', f: r => r.outra ? r.outra + ` <small>${U.fmt(r.dOutra)} m</small>` : '' }, { label: '', f: r => r.semCobertura ? H.badge('sem cobertura', 'warn') : '' }]), { q: 'Reatribuir ponto pode encurtar trajeto e liberar paradas.' })}
      </div>`;
    el.querySelector('#mRota').addEventListener('change', e => { terr.rota = e.target.value; drawMap(); });
    el.querySelector('#mTurma').addEventListener('change', e => { terr.turma = e.target.value; drawMap(); });
    el.querySelector('#mCen').addEventListener('change', e => { terr.cen = e.target.value; terr.layers.proposta = !!terr.cen; V.territorio(el); });
    el.querySelectorAll('.mLay').forEach(c => c.addEventListener('change', () => { terr.layers[c.value] = c.checked; drawMap(); }));
    const scopeR = p.routes.filter(r => r.grupo === pr.escopo).map(r => r.codigo).sort();
    const bairroM = new Map(); p.stops.filter(s => scopeR.includes(s.rotaId)).forEach(s => { const b = s.bairro || '(sem bairro)'; if (!bairroM.has(b)) bairroM.set(b, {}); bairroM.get(b)[s.rotaId] = (bairroM.get(b)[s.rotaId] || 0) + 1; });
    const paxB = U.countBy(pax.filter(x => scopeR.includes(x.rotaRetorno)), x => (x.bairro || '(sem bairro)') + '|' + x.rotaRetorno);
    const bairros = [...bairroM.keys()].sort((a, b) => Object.keys(bairroM.get(b)).length - Object.keys(bairroM.get(a)).length);
    const vias = new Map(); p.stops.filter(s => scopeR.includes(s.rotaId) && s.viaN).forEach(s => { if (!vias.has(s.viaN)) vias.set(s.viaN, { nome: s.via, rotas: new Set(), n: 0 }); const v = vias.get(s.viaN); v.rotas.add(s.rotaId); v.n++; });
    const corr = [...vias.values()].filter(v => v.rotas.size > 1).sort((a, b) => b.rotas.size - a.rotas.size);
    el.insertAdjacentHTML('beforeend', `<div class="cols2">${H.card('Matriz territorial textual: bairro × rota', `<div class="tw"><table class="t heat"><thead><tr><th>Bairro</th>${scopeR.map(r => `<th class="num small">${r}</th>`).join('')}<th class="num">Rotas</th></tr></thead><tbody>${bairros.slice(0, 80).map(b => { const o = bairroM.get(b); return `<tr><th>${U.esc(b)}</th>${scopeR.map(r => { const v = o[r] || 0, pp = paxB.get(b + '|' + r) || 0; return `<td class="num" style="${v ? H.heat(v, 6) : ''}" title="${b} · ${r}: ${v} paradas, ${pp} pessoas">${v ? v + (pp ? `<small>/${pp}</small>` : '') : ''}</td>`; }).join('')}<td class="num"><b>${Object.keys(o).length}</b></td></tr>`; }).join('')}</tbody></table></div><p class="muted small">Paradas/pessoas por bairro e rota. Bairros atendidos por várias rotas indicam possível sobreposição — confirmar por via e ponto, não só pelo bairro.</p>`, { q: 'Funciona mesmo sem coordenadas.' })}
      ${H.card('Corredores compartilhados (vias com 2+ rotas)', H.table(corr.slice(0, 60), [{ label: 'Via', f: v => U.esc(v.nome) }, { label: 'Rotas', f: v => [...v.rotas].sort().join(', ') }, { label: 'Nº de rotas', num: true, f: v => v.rotas.size }, { label: 'Paradas', num: true, k: 'n' }]))}</div>`);
    el.querySelector('#mSet').addEventListener('change', e => { terr.setMode = e.target.value; if (terr.setMode) U.toast('Clique no mapa para posicionar ' + terr.setMode); });
    setTimeout(drawMap, 30);

    function drawMap() {
      const box = document.getElementById('map'); if (!box) return;
      if (typeof L === 'undefined') { box.innerHTML = H.note('Mapa indisponível (biblioteca não carregou — precisa de internet).', 'warn'); return; }
      if (App._map) { App._map.remove(); App._map = null; }
      const m = App._map = L.map(box, { preferCanvas: true }).setView([-2.53, -44.28], 12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
      const bounds = [];
      const color = (r) => (p.routes.find(x => x.codigo === r) || {}).cor || '#64748b';
      if (terr.layers.paradas) {
        const ss = p.stops.filter(s => (!terr.rota || s.rotaId === terr.rota) && (U.routeGroup(s.rotaId) === pr.escopo || U.routeGroup(s.rotaId) === pr.grupoInfluencia));
        U.groupBy(ss, s => s.rotaId).forEach((list, r) => {
          const pts = list.sort((a, b) => a.seq - b.seq).map(s => ({ s, c: E.stopCoord(s) })).filter(o => o.c);
          if (pts.length > 1) L.polyline(pts.map(o => o.c), { color: color(r), weight: 2, opacity: 0.7 }).addTo(m);
          pts.forEach(o => { bounds.push(o.c); L.circleMarker(o.c, { radius: 5, color: '#fff', weight: 1.5, fillColor: color(r), fillOpacity: 1 }).bindTooltip(`<b>${o.s.id}</b> · ${r} #${o.s.seq}<br>${U.esc(o.s.via)} ${U.esc(o.s.referencia || o.s.endereco)}<br>${U.esc(o.s.bairro)} ${o.s.horario || ''}${o.s.grupoId ? '<br>Ponto físico ' + o.s.grupoId : ''}`).addTo(m); });
        });
      }
      const px = pax.filter(x => U.validCoord(x.lat, x.lon) && (!terr.rota || x.rotaRetorno === terr.rota || x.rotaIda === terr.rota) && (!terr.turma || x.turma === terr.turma));
      if (terr.layers.calor) { // quadrícula de densidade (~250 m)
        const cell = 250 / 111320; const gm = new Map(); px.forEach(x => { const k = Math.floor(x.lat / cell) + ':' + Math.floor(x.lon / cell); gm.set(k, (gm.get(k) || 0) + 1); });
        const mx = Math.max(1, ...gm.values()); gm.forEach((n, k) => { const [a, b] = k.split(':').map(Number); const t = n / mx; L.rectangle([[a * cell, b * cell], [(a + 1) * cell, (b + 1) * cell]], { stroke: false, fillColor: `hsl(${180 - t * 180} 70% 45%)`, fillOpacity: 0.25 + t * 0.5 }).bindTooltip(n + ' pessoas').addTo(m); });
      }
      if (terr.layers.proposta && terr.cen) { const sc = p.scenarios.find(s => s.id === terr.cen); if (sc) { const a = E.applyScenario(sc); const moved = new Set(a.moved.map(x => x.id)); a.pax.filter(x => moved.has(x.id) && U.validCoord(x.lat, x.lon)).forEach(x => { L.circleMarker([x.lat, x.lon], { radius: 5, color: '#111', weight: 1.5, fillColor: color(x.rotaRetorno), fillOpacity: 1 }).bindTooltip(`${x.id} → ${x.rotaIda} / ${x.rotaRetorno} (proposta)`).addTo(m); }); (sc.transfers || []).forEach(t => { const st = p.stops.filter(z => z.rotaId === t.para).sort((q, w) => q.seq - w.seq).map(E.stopCoord).filter(Boolean); if (st.length > 1) L.polyline(st, { color: color(t.para), weight: 4, dashArray: '6 6' }).bindTooltip('Trajeto atual da rota de destino ' + t.para + ' (proposta: incluir realocados)').addTo(m); }); } }
      if (terr.layers.pessoas) px.forEach(x => { bounds.push([x.lat, x.lon]); L.circleMarker([x.lat, x.lon], { radius: 2.5, stroke: false, fillColor: color(x.rotaRetorno), fillOpacity: 0.6 }).bindTooltip(`${x.id} · ${x.turma} · ${x.rotaIda}→${x.rotaRetorno}`).addTo(m); });
      if (terr.layers.grupos) cl.clusters.filter(c => !terr.rota || c.members.some(y => y.rotaRetorno === terr.rota || y.rotaIda === terr.rota)).forEach(c => {
        L.circle([c.lat, c.lon], { radius: pr.raioCluster, color: '#0f6e6e', weight: 1, fillOpacity: 0.06 }).addTo(m);
        L.marker([c.lat, c.lon], { icon: L.divIcon({ className: 'cl-ic', html: `<span>${c.n}</span>`, iconSize: [26, 26] }) }).bindTooltip(`<b>${c.id}</b> · ${c.n} pessoas<br>${c.rotas.slice(0, 4).map(([r, n]) => r + ': ' + n).join('<br>')}<br>Turmas: ${Object.entries(c.turmas).map(([k, v]) => k + ' ' + v).join(' · ')}`).addTo(m);
      });
      if (bounds.length) m.fitBounds(bounds, { padding: [20, 20], maxZoom: 15 });
      m.on('click', ev => {
        if (!terr.setMode) return;
        const id = terr.setMode; const t = p.stops.find(s => s.id === id) || p.passengers.find(x => x.id === id);
        if (!t) return;
        S.log('coordenada', id, 'lat/lon', [t.lat, t.lon].join(','), [ev.latlng.lat.toFixed(6), ev.latlng.lng.toFixed(6)].join(','));
        t.lat = +ev.latlng.lat.toFixed(6); t.lon = +ev.latlng.lng.toFixed(6); terr.setMode = ''; App.dirty(); U.toast('Coordenada salva para ' + id); App.refresh();
      });
    }
  };

  /* ====================== AGRUPAR PARADAS ====================== */
  let sugs = null, stopFilter = '', stopSel = new Set();
  V.paradas = (el) => {
    const p = P(), pr = prm();
    const scope = p.stops.filter(s => U.routeGroup(s.rotaId) === pr.escopo);
    const fis = new Set(scope.map(E.physId)).size;
    let list = scope; if (stopFilter) { const q = U.clean(stopFilter); list = list.filter(s => U.clean([s.id, s.rotaId, s.bairro, s.via, s.endereco, s.referencia, s.grupoId].join(' ')).includes(q)); }
    el.innerHTML = `
      <div class="kpis">${H.kpi('Ocorrências de parada ' + pr.escopo, U.fmt(scope.length))}${H.kpi('Pontos físicos distintos', U.fmt(fis), 'após agrupamento')}${H.kpi('Agrupadas', U.fmt(scope.filter(s => s.grupoId).length))}${H.kpi('Redução de pontos', U.pct(scope.length ? 1 - fis / scope.length : 0), 'ocorrências → pontos físicos')}</div>
      ${H.card('Sugestões automáticas', `<p class="muted small">Critérios: ${pr.exigirMesmoBairro ? 'mesmo bairro, ' : ''}similaridade de via/endereço/referência ≥ ${pr.simTextoMin} (texto normalizado: abreviações, acentos, erros comuns) e, quando houver coordenadas, até ${pr.distMaxGrupo} m. Mesmo bairro ou mesma avenida não bastam sozinhos. Ajuste em Parâmetros.</p>
        <div class="row"><button class="btn" id="btnSug">Gerar sugestões</button>${sugs ? `<button class="btn ghost" id="btnApplySel">Aplicar marcadas</button><button class="btn ghost" id="btnApplyAll">Aplicar todas (incl. únicas)</button>` : ''}<button class="btn ghost danger" id="btnClearG">Desfazer todos os agrupamentos</button></div>
        <div id="sugBox">${sugs ? renderSugs() : ''}</div>`, { q: 'Quais ocorrências do rotograma são o mesmo ponto físico?' })}
      ${H.card('Agrupamento manual', `<div class="row"><input type="search" id="stopQ" placeholder="Filtrar por rota, bairro, via…" value="${U.esc(stopFilter)}"><button class="btn sm" id="btnGroupSel">Agrupar selecionadas (${stopSel.size})</button><button class="btn sm ghost" id="btnUngroupSel">Desagrupar selecionadas</button><span class="muted">${list.length} paradas</span></div>
        ${H.table(list.slice(0, 600).sort((a, b) => (a.bairroN || '').localeCompare(b.bairroN || '') || (a.viaN || '').localeCompare(b.viaN || '')), [
          { label: '', f: s => `<input type="checkbox" class="sSel" value="${s.id}" ${stopSel.has(s.id) ? 'checked' : ''}>` }, { label: 'Ponto físico', f: s => s.grupoId ? `<b>${s.grupoId}</b>` : '<span class="muted">—</span>' }, { label: 'ID', k: 'id' }, { label: 'Rota', k: 'rotaId' }, { label: 'Seq', num: true, k: 'seq' }, { label: 'Bairro', k: 'bairro' }, { label: 'Via', k: 'via' }, { label: 'Endereço', k: 'endereco' }, { label: 'Referência', k: 'referencia' }, { label: 'Normalizado', f: s => `<small class="muted">${U.esc((s.tok || []).join(' '))}</small>` }])}`)}`;
    el.querySelector('#btnSug').addEventListener('click', () => { sugs = E.suggestStopGroups(true); sugs.forEach(g => g.sel = g.size > 1); V.paradas(el); });
    const ap = (fn) => { const chosen = sugs.filter(fn); const ids = new Set(chosen.flatMap(g => g.members)); P().stops.forEach(s => { if (ids.has(s.id)) s.grupoId = ''; }); E.applyStopGroups(chosen); S.log('ponto físico', '-', 'agrupamento', '', chosen.length + ' grupos'); sugs = null; App.dirty(); App.refresh(); };
    const bs = el.querySelector('#btnApplySel'); if (bs) bs.addEventListener('click', () => { el.querySelectorAll('.gSel').forEach(c => { sugs[+c.value].sel = c.checked; }); ap(g => g.sel); });
    const ba = el.querySelector('#btnApplyAll'); if (ba) ba.addEventListener('click', () => ap(() => true));
    el.querySelector('#btnClearG').addEventListener('click', () => { if (!confirm('Remover todos os pontos físicos?')) return; P().stops.forEach(s => s.grupoId = ''); P().stopGroups = []; App.dirty(); App.refresh(); });
    el.querySelector('#stopQ').addEventListener('change', e => { stopFilter = e.target.value; V.paradas(el); });
    el.querySelectorAll('.sSel').forEach(c => c.addEventListener('change', () => { c.checked ? stopSel.add(c.value) : stopSel.delete(c.value); el.querySelector('#btnGroupSel').textContent = 'Agrupar selecionadas (' + stopSel.size + ')'; }));
    el.querySelector('#btnGroupSel').addEventListener('click', () => {
      if (stopSel.size < 1) return U.toast('Selecione paradas', 'err');
      const ms = P().stops.filter(s => stopSel.has(s.id)); const nome = prompt('Nome do ponto físico:', E.groupName(ms)); if (nome == null) return;
      ms.forEach(s => s.grupoId = ''); E.applyStopGroups([{ members: ms.map(s => s.id), size: ms.length, nome, bairro: ms[0].bairro }]);
      const g = P().stopGroups[P().stopGroups.length - 1]; g.status = 'Validado'; stopSel.clear(); App.dirty(); App.refresh();
    });
    el.querySelector('#btnUngroupSel').addEventListener('click', () => { P().stops.forEach(s => { if (stopSel.has(s.id)) s.grupoId = ''; }); E.cleanGroups(); stopSel.clear(); App.dirty(); App.refresh(); });

    function renderSugs() {
      const multi = sugs.map((g, i) => Object.assign({ i }, g)).filter(g => g.size > 1);
      const sm = new Map(P().stops.map(s => [s.id, s]));
      return `<p><b>${multi.length}</b> grupos com 2+ ocorrências · ${sugs.length} pontos físicos no total (de ${sugs.reduce((a, g) => a + g.size, 0)} ocorrências).</p>` +
        H.table(multi.slice(0, 300), [{ label: '', f: g => `<input type="checkbox" class="gSel" value="${g.i}" ${g.sel ? 'checked' : ''}>` }, { label: 'Nome sugerido', f: g => U.esc(g.nome) }, { label: 'Bairro', f: g => U.esc(g.bairro) }, { label: 'Ocorr.', num: true, k: 'size' }, { label: 'Rotas', f: g => g.rotas.join(', ') }, { label: 'Similaridade', num: true, f: g => U.pct(g.simMed, 0) }, { label: 'Paradas', f: g => `<small>${g.members.map(id => { const s = sm.get(id); return U.esc(s.rotaId + '#' + s.seq + ' ' + (s.via || '') + ' ' + (s.referencia || s.endereco || '')); }).join('<br>')}</small>` }]);
    }
  };

  /* ====================== INVENTÁRIO ====================== */
  V.inventario = (el) => {
    const inv = E.inventory();
    el.innerHTML = H.card('Inventário mestre de informações', H.table(inv, [{ label: 'Informação', k: 'inf' }, { label: 'Fonte', k: 'fonte' }, { label: 'Finalidade', k: 'fin' }, { label: 'Disponibilidade', f: r => H.badge(r.disp, /^Disponível$/.test(r.disp) ? 'ok' : /Ausente/.test(r.disp) ? 'crit' : 'warn') }, { label: 'Confiabilidade', k: 'conf' }, { label: 'Prioridade', k: 'prio' }, { label: 'Módulo', k: 'mod' }]), { q: 'O que temos, o que falta e o que depende de confirmação operacional.', tools: '<button class="btn sm ghost" id="invExp">Excel</button>' });
    el.querySelector('#invExp').addEventListener('click', () => App.exportXlsx('inventario_dados.xlsx', { inventario: inv }));
  };

  /* ====================== HISTÓRICO ====================== */
  V.historico = (el) => {
    const p = P(); const log = [...p.log].reverse();
    el.innerHTML = H.card('Histórico de alterações', H.table(log.slice(0, 1000), [{ label: 'Quando', f: r => new Date(r.ts).toLocaleString('pt-BR') }, { label: 'Entidade', k: 'entity' }, { label: 'ID', k: 'id' }, { label: 'Campo', k: 'field' }, { label: 'Antes', f: r => U.esc(typeof r.old === 'object' ? JSON.stringify(r.old) : r.old) }, { label: 'Depois', f: r => U.esc(typeof r.new === 'object' ? JSON.stringify(r.new) : r.new) }]), { q: U.fmt(log.length) + ' alterações registradas.', tools: '<button class="btn sm ghost" id="logExp">Excel</button>' });
    el.querySelector('#logExp').addEventListener('click', () => App.exportXlsx('historico.xlsx', { historico: p.log }));
  };
})();

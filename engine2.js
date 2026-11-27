/* ROTA TN — motor ampliado: restrições, alertas, otimização exata, recomendações, financeiro, qualidade */
(function () {
  const U = App.U, S = App.Store, E = App.Engine;
  const P = () => S.current, prm = () => S.current.params;

  /* ---------- Confiança dos resultados ---------- */
  E.confidence = () => {
    const p = P(), pr = prm(); const pend = [];
    if (!p.vehicles.length) pend.push('frota real'); if (!pr.refConfirmada) pend.push('data de referência da escala'); if (!p.occupancy.length) pend.push('base de ocupação/embarques');
    const n = 3 - pend.length;
    return { nivel: n === 3 ? 'Alta' : n === 2 ? 'Média' : 'Baixa', pend, hipotese: pend.length > 0 };
  };

  /* ---------- Conservação e restrições de um cenário ---------- */
  E.demandSignature = (ctxOpts) => {
    const ctx = E.ctx(Object.assign({}, ctxOpts, { scope: '*' })); const m = new Map();
    ctx.cal.forEach(d => { E.demandForDate(d.date, ctx.pax, ctx.pr).forEach(o => { const k = o.date + '|' + o.hora + '|' + o.sentido; m.set(k, (m.get(k) || 0) + o.n); }); });
    return m;
  };
  E.checkScenario = (res, extra) => {
    const p = P(), pr = Object.assign({}, prm(), (res.sc && res.sc.params) || {});
    const v = [];
    const base = E.demandSignature(Object.assign({}, extra || {}, { params: Object.assign({}, (extra || {}).params || {}, (res.sc && res.sc.params) || {}) }));
    const scen = E.demandSignature(Object.assign({}, extra || {}, { pax: res.pax, routes: res.routes, params: Object.assign({}, (extra || {}).params || {}, (res.sc && res.sc.params) || {}) }));
    let diffs = 0; new Set([...base.keys(), ...scen.keys()]).forEach(k => { if ((base.get(k) || 0) !== (scen.get(k) || 0)) diffs++; });
    const ids = res.pax.map(x => x.id); const paxOk = ids.length === p.passengers.length && new Set(ids).size === new Set(p.passengers.map(x => x.id)).size;
    const acima = res.trips.filter(t => t.saldo < 0);
    if (acima.length) v.push({ tipo: 'Capacidade útil excedida', n: acima.length, detalhe: [...new Set(acima.map(t => t.rota))].join(', ') });
    const rmap = new Map(res.routes.map(r => [r.codigo, r]));
    const toOff = res.moved.filter(m => (rmap.get(m.para) || {}).status === 'Desativada');
    if (toOff.length) v.push({ tipo: 'Passageiro enviado para rota desativada', n: toOff.length, detalhe: [...new Set(toOff.map(m => m.para))].join(', ') });
    const semPar = res.moved.filter(m => !p.stops.some(s => s.rotaId === m.para));
    if (semPar.length) v.push({ tipo: 'Rota de destino sem paradas no rotograma', n: semPar.length, detalhe: [...new Set(semPar.map(m => m.para))].join(', ') });
    // distância até a parada mais próxima da nova rota
    const pm = new Map(p.passengers.map(x => [x.id, x])); let longe = 0, med = 0;
    const stopsBy = U.groupBy(p.stops.map(s => ({ s, c: E.stopCoord(s) })).filter(o => o.c), o => o.s.rotaId);
    res.moved.forEach(m => { const x = pm.get(m.id); if (!x || !U.validCoord(x.lat, x.lon)) return; const st = stopsBy.get(m.para); if (!st) return; const d = Math.min(...st.map(o => U.haversine(x.lat, x.lon, o.c[0], o.c[1]))); med++; if (d > pr.raioCobertura) longe++; });
    if (longe) v.push({ tipo: 'Deslocamento até a parada acima do limite (' + pr.raioCobertura + ' m, linha reta)', n: longe, detalhe: 'de ' + med + ' realocados com coordenada' });
    return { conservacao: diffs === 0, diffs, paxOk, violacoes: v, ok: diffs === 0 && paxOk && !v.length };
  };

  /* ---------- Compatibilidade com restrições obrigatórias ---------- */
  E.compat = (trips) => {
    const p = P(), pr = prm(); const W = Object.assign({ proximidade: 0.10 }, pr.pesos);
    const rotas = [...new Set(trips.map(t => t.rota))].filter(r => { const x = p.routes.find(y => y.codigo === r); return !x || x.status !== 'Desativada'; }).sort();
    const pax = E.paxBase(); const cl = E.clusterPeople(pax);
    const sets = new Map(); const tripBy = U.groupBy(trips, t => t.rota);
    rotas.forEach(r => {
      const rr = p.routes.find(x => x.codigo === r) || {};
      const ss = p.stops.filter(s => s.rotaId === r); const ps = pax.filter(x => x.rotaRetorno === r || x.rotaIda === r);
      const sc = ss.map(E.stopCoord).filter(Boolean); const pc = ps.filter(x => U.validCoord(x.lat, x.lon)).map(x => [x.lat, x.lon]);
      const all = sc.length ? sc : pc;
      const ts = tripBy.get(r) || [];
      sets.set(r, {
        bairro: new Set([...ss.map(s => s.bairroN), ...ps.map(x => x.bairroNorm || U.normAddr(x.bairro))].filter(Boolean)),
        via: new Set(ss.map(s => s.viaN).filter(Boolean)), ponto: new Set(ss.filter(s => s.grupoId).map(s => s.grupoId)),
        cluster: new Set(ps.map(x => cl.assigned.get(x.id)).filter(Boolean)),
        destino: new Set([...ss.map(s => U.clean(s.destino)), U.clean(rr.destino)].filter(Boolean)),
        turmas: new Set(ps.map(x => x.turma).filter(t => ['A', 'B', 'C', 'D'].includes(t))),
        slots: new Set(ts.filter(t => t.demProj > 0).map(t => t.slot)),
        cent: all.length ? [U.mean(all.map(c => c[0])), U.mean(all.map(c => c[1]))] : null, stopsC: sc,
        cap: rr.capacidade || pr.capNominal
      });
    });
    const sm = E.scenarioMatrix(trips);
    const J = (a, b) => U.jaccard([...a], [...b]);
    const pairs = [];
    for (let i = 0; i < rotas.length; i++) for (let j = i + 1; j < rotas.length; j++) {
      const a = rotas[i], b = rotas[j], A = sets.get(a), B = sets.get(b);
      const jb = J(A.bairro, B.bairro), jv = J(A.via, B.via), jp = J(A.ponto, B.ponto), jc = J(A.cluster, B.cluster), jt = J(A.turmas, B.turmas);
      const dist = A.cent && B.cent ? U.haversine(A.cent[0], A.cent[1], B.cent[0], B.cent[1]) : null;
      const prox = dist == null ? null : Math.max(0, 1 - dist / (pr.proxMax || 5000));
      // impacto no trajeto: distância média das paradas de B até a parada mais próxima de A (linha reta)
      let impacto = null; if (A.stopsC.length && B.stopsC.length) impacto = U.mean(B.stopsC.map(c => Math.min(...A.stopsC.map(d => U.haversine(c[0], c[1], d[0], d[1])))));
      let ok = 0, tot = 0, maxSoma = 0; const util1 = Math.floor(Math.max(A.cap, B.cap) * pr.teto + 1e-9);
      let absAB = Infinity, absBA = Infinity; const det = [];
      E.CENARIOS.forEach(c => E.SLOTS.forEach(s => {
        const da = sm.get(a + '|' + c.k + '|' + s.k), db = sm.get(b + '|' + c.k + '|' + s.k);
        if (!da && !db) return; tot++;
        const va = da ? da.max : 0, vb = db ? db.max : 0; const soma = va + vb; maxSoma = Math.max(maxSoma, soma);
        if (soma <= util1) ok++;
        const vagB = db ? db.capUtil - vb : 0, vagA = da ? da.capUtil - va : 0;
        absAB = Math.min(absAB, va === 0 ? Infinity : Math.max(0, vagB) / va); absBA = Math.min(absBA, vb === 0 ? Infinity : Math.max(0, vagA) / vb);
        det.push({ cenario: c.k, slot: s.k, va, vb, soma, capA: da ? da.capUtil : 0, capB: db ? db.capUtil : 0, cabe1: soma <= util1 });
      }));
      const capScore = tot ? ok / tot : 0;
      // restrições obrigatórias
      const motivos = [];
      if (A.destino.size && B.destino.size && ![...A.destino].some(d => B.destino.has(d))) motivos.push('destinos diferentes');
      if (A.slots.size && B.slots.size && ![...A.slots].some(s => B.slots.has(s))) motivos.push('sem horário/sentido em comum');
      const terr = jb + jv + jp + jc + (prox || 0);
      if (terr === 0) motivos.push('sem relação territorial identificada');
      if (pr.limiteImpacto && impacto != null && impacto > pr.limiteImpacto) motivos.push('desvio estimado > ' + pr.limiteImpacto + ' m');
      const comps = { bairro: jb, via: jv, ponto: jp, cluster: jc, capacidade: capScore, proximidade: prox };
      let num = 0, den = 0; Object.entries(comps).forEach(([k, v]) => { if (v == null) return; num += (W[k] || 0) * v; den += (W[k] || 0); });
      const idx = den ? num / den : 0;
      pairs.push({ a, b, jb, jv, jp, jc, jt, prox, dist, impacto, capScore, idx, apta: motivos.length === 0, motivos, consolidavel: motivos.length === 0 && tot > 0 && ok === tot, maxSoma, util1, destConf: motivos.includes('destinos diferentes'), absAB: absAB === Infinity ? 1 : Math.min(1, absAB), absBA: absBA === Infinity ? 1 : Math.min(1, absBA), det,
        shared: { bairros: [...A.bairro].filter(x => B.bairro.has(x)), vias: [...A.via].filter(x => B.via.has(x)), pontos: [...A.ponto].filter(x => B.ponto.has(x)), turmas: [...A.turmas].filter(x => B.turmas.has(x)) } });
    }
    return { rotas, pairs: pairs.sort((x, y) => (y.apta - x.apta) || (y.idx - x.idx)), sets, sm, get: (a, b) => pairs.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a)) };
  };

  /* ---------- Alertas automáticos ---------- */
  E.alerts = (trips, comp) => {
    const pr = prm(); const sm = E.scenarioMatrix(trips); const conf = E.confidence(); const out = [];
    comp = comp || E.compat(trips);
    sm.forEach(o => {
      if (o.max <= o.capUtil) return;
      const def = o.max - o.capUtil;
      const cands = comp.rotas.filter(r => r !== o.rota).map(r => { const d = sm.get(r + '|' + o.cenario + '|' + o.slot); const pair = comp.get(o.rota, r); return { r, vagas: d ? d.capUtil - d.max : 0, pair }; })
        .filter(x => x.vagas > 0 && x.pair && x.pair.apta).sort((a, b) => (b.pair.idx - a.pair.idx) || (b.vagas - a.vagas));
      const vagasComp = U.sum(cands.map(c => c.vagas));
      const turmas = Object.keys(o.turmas).join('/');
      out.push({ tipo: 'Déficit', sev: 'crit', rota: o.rota, cenario: o.cenario, slot: o.slot, turmas, demanda: o.max, capacidade: o.capUtil, deficit: def,
        compativeis: cands.slice(0, 3).map(c => c.r + ' (' + c.vagas + ' vagas, ' + Math.round(c.pair.idx * 100) + ')'),
        acao: vagasComp >= def ? 'Redistribuir ' + def + ' passageiros para rota compatível' : 'Redimensionar: incluir veículo ou aumentar capacidade',
        confianca: conf.nivel, hipotese: conf.hipotese,
        texto: `A rota ${o.rota} apresenta demanda (${o.max}) superior à capacidade útil configurada (${o.capUtil}) em ${E.CENARIOS.find(c => c.k === o.cenario).label}, ${E.SLOTS.find(s => s.k === o.slot).label.toLowerCase()} (turma ${turmas || '—'}).` });
    });
    // ociosidade estrutural: rota que nunca passa da faixa de baixa ocupação
    const byR = U.groupBy([...sm.values()], o => o.rota);
    byR.forEach((os, r) => {
      const withCap = os.filter(o => o.capNom > 0); if (!withCap.length) return;
      const maxOc = Math.max(...withCap.map(o => o.max / o.capNom));
      if (maxOc >= pr.ocupBaixa) return;
      const parc = comp.pairs.filter(x => (x.a === r || x.b === r) && x.consolidavel).map(x => x.a === r ? x.b : x.a);
      out.push({ tipo: 'Ociosidade estrutural', sev: 'warn', rota: r, cenario: '*', slot: '*', turmas: '', demanda: Math.max(...os.map(o => o.max)), capacidade: Math.max(...os.map(o => o.capUtil)), deficit: 0,
        compativeis: parc.slice(0, 3), acao: parc.length ? 'Avaliar consolidação com ' + parc[0] : 'Investigar redimensionamento (veículo menor ou menos viagens)', confianca: conf.nivel, hipotese: conf.hipotese,
        texto: `A rota ${r} não passa de ${Math.round(maxOc * 100)}% de ocupação em nenhum cenário do calendário.` });
    });
    return out.sort((a, b) => (a.sev === 'crit' ? 0 : 1) - (b.sev === 'crit' ? 0 : 1) || b.deficit - a.deficit);
  };

  /* ---------- Otimização: partição de rotas (programação dinâmica exata) ---------- */
  // Modelo simplificado de capacidade e atribuição: agrupa rotas aptas entre si; cada grupo opera com veículos dedicados;
  // custo do grupo = pico (por data × horário × sentido) de teto(Σ demanda ÷ capacidade útil). Minimiza Σ veículos; desempate: menos passageiros movidos.
  E.optimize = (trips, comp, opts) => {
    opts = Object.assign({ maxGrupo: 3, minIdx: 0.10 }, opts || {}); const pr = prm(); const p = P();
    comp = comp || E.compat(trips);
    const rotas = comp.rotas; const n = rotas.length;
    const keys = [...new Set(trips.map(t => t.date + '|' + t.hora + '|' + t.sentido))];
    const kix = new Map(keys.map((k, i) => [k, i]));
    const dem = rotas.map(() => new Float64Array(keys.length));
    const ri = new Map(rotas.map((r, i) => [r, i]));
    trips.forEach(t => { const i = ri.get(t.rota); if (i != null) dem[i][kix.get(t.date + '|' + t.hora + '|' + t.sentido)] += t.demProj; });
    const capR = rotas.map(r => (p.routes.find(x => x.codigo === r) || {}).capacidade || pr.capNominal);
    const paxR = rotas.map(r => p.passengers.filter(x => x.rotaRetorno === r || x.rotaIda === r).length);
    const curVeh = rotas.map(r => { const ts = trips.filter(t => t.rota === r); return ts.length ? Math.max(...ts.map(t => t.veic)) : 0; });
    const okPair = (a, b) => { const x = comp.get(rotas[a], rotas[b]); return x && x.apta && x.idx >= opts.minIdx; };
    const costOf = (members) => {
      const cap = Math.max(...members.map(i => capR[i])); const util = Math.floor(cap * pr.teto + 1e-9); let v = 0, pico = 0;
      for (let k = 0; k < keys.length; k++) { let s = 0; members.forEach(i => s += dem[i][k]); if (s > pico) pico = s; }
      v = Math.ceil(pico / util - 1e-9);
      const lider = members.reduce((a, b) => paxR[a] >= paxR[b] ? a : b);
      const movidos = members.filter(i => i !== lider).reduce((s, i) => s + paxR[i], 0);
      return { v, pico, util, lider, movidos, cap };
    };
    let metodo, groups;
    if (n === 0) return { groups: [], metodo: '—', total: 0, atual: 0, lb: 0 };
    if (n <= 20) {
      metodo = 'Exato (programação dinâmica sobre partições de rotas)';
      // subconjuntos válidos (todos os pares aptos), por menor bit
      const valid = Array.from({ length: n }, () => []);
      const rec = (start, members) => {
        if (members.length) { const c = costOf(members); let mask = 0; members.forEach(i => mask |= (1 << i)); valid[members[0]].push({ mask, members: [...members], c }); }
        if (members.length >= opts.maxGrupo) return;
        for (let j = start; j < n; j++) { if (members.every(i => okPair(i, j))) { members.push(j); rec(j + 1, members); members.pop(); } }
      };
      for (let i = 0; i < n; i++) rec(i + 1, [i]);
      const full = (1 << n) - 1; const f = new Float64Array(1 << n).fill(Infinity); const choice = new Int32Array(1 << n).fill(-1); const chIdx = new Int32Array(1 << n);
      f[0] = 0;
      const W = 100000;
      for (let mask = 1; mask <= full; mask++) {
        let low = 0; while (!(mask & (1 << low))) low++;
        const list = valid[low];
        for (let q = 0; q < list.length; q++) { const s = list[q]; if ((s.mask & mask) !== s.mask) continue; const val = f[mask ^ s.mask] + s.c.v * W + s.c.movidos; if (val < f[mask]) { f[mask] = val; choice[mask] = low; chIdx[mask] = q; } }
      }
      groups = []; let m = full; while (m) { const s = valid[choice[m]][chIdx[m]]; groups.push(s); m ^= s.mask; }
    } else {
      metodo = 'Heurístico guloso (mais de 20 rotas)';
      const used = new Set(); groups = [];
      comp.pairs.filter(x => x.consolidavel && x.idx >= opts.minIdx).forEach(x => { const a = ri.get(x.a), b = ri.get(x.b); if (used.has(a) || used.has(b)) return; const c = costOf([a, b]); if (c.v < costOf([a]).v + costOf([b]).v) { groups.push({ members: [a, b], c }); used.add(a); used.add(b); } });
      rotas.forEach((r, i) => { if (!used.has(i)) groups.push({ members: [i], c: costOf([i]) }); });
    }
    // limite inferior: todos os ônibus compartilhados, sem restrição territorial
    const capG = Math.floor(pr.capNominal * pr.teto + 1e-9); let lbPico = 0;
    for (let k = 0; k < keys.length; k++) { let s = 0; for (let i = 0; i < n; i++) s += dem[i][k]; lbPico = Math.max(lbPico, s); }
    const out = groups.map(g => ({ rotas: g.members.map(i => rotas[i]), lider: rotas[g.c.lider], veic: g.c.v, atual: U.sum(g.members.map(i => curVeh[i])), pico: g.c.pico, util: g.c.util, ocupPico: g.c.v ? g.c.pico / (g.c.v * g.c.cap) : null, movidos: g.c.movidos, tipo: g.members.length > 1 ? 'Consolidada' : (g.c.v < curVeh[g.members[0]] ? 'Redimensionada' : (g.c.v > curVeh[g.members[0]] ? 'Reforçada' : 'Mantida')) }))
      .sort((a, b) => b.rotas.length - a.rotas.length || a.lider.localeCompare(b.lider));
    return { groups: out, metodo, total: U.sum(out.map(g => g.veic)), atual: U.sum(curVeh), lb: Math.ceil(lbPico / capG - 1e-9), movidos: U.sum(out.map(g => g.movidos)), opts,
      restricoes: ['Atendimento integral (toda a demanda do grupo é somada)', 'Capacidade útil por veículo (' + capG + ' com ' + pr.capNominal + ' lugares)', 'Passageiros inteiros', 'Escala 2×2, fim de semana e transições (demanda por data e horário)', 'Mesmo horário e sentido; destino compatível', 'Grupo só com rotas aptas entre si (índice ≥ ' + Math.round(opts.minIdx * 100) + ')', 'Máximo de ' + opts.maxGrupo + ' rotas por grupo'],
      naoModelado: ['Trajeto real e tempo de viagem (sem roteirização CVRP/VRPTW)', 'Tempo máximo de deslocamento do passageiro', 'Segurança dos pontos', 'Compartilhamento de veículos entre rotas em horários diferentes', 'Regras contratuais'] };
  };
  E.optToScenario = (opt) => {
    const s = { id: U.uid('SC'), nome: 'Otimização — ' + opt.total + ' veículos', transfers: [], overrides: {}, params: {}, autoDimensionar: true, origem: 'otimizacao' };
    opt.groups.filter(g => g.rotas.length > 1).forEach(g => g.rotas.filter(r => r !== g.lider).forEach(r => { s.transfers.push({ de: r, para: g.lider, turma: '', sentido: 'ambos', qtd: '', quando: 'ALL' }); s.overrides[r] = { desativar: true }; }));
    s.obs = 'Gerado pela otimização (' + opt.metodo + '). Ótimo apenas para o modelo simplificado de capacidade; validar trajeto, tempo, horário de chegada e segurança.';
    return s;
  };

  /* ---------- Motor de recomendações ---------- */
  E.recommendations = (trips) => {
    const comp = E.compat(trips); const alerts = E.alerts(trips, comp); const conf = E.confidence(); const base = { global: E.globalStats(trips), fleet: E.fleet(trips), trips };
    const recs = [];
    const byRoute = U.groupBy(alerts.filter(a => a.tipo === 'Déficit'), a => a.rota);
    [...byRoute.entries()].slice(0, 10).forEach(([rota, als]) => {
      const sm = comp.sm; const worst = als.reduce((a, b) => b.deficit > a.deficit ? b : a);
      // destino: rota apta com mais vagas mínimas nos cenários/horários com déficit
      const cands = comp.rotas.filter(r => r !== rota).map(r => { const pair = comp.get(rota, r); const vg = als.map(a => { const d = sm.get(r + '|' + a.cenario + '|' + a.slot); return d ? d.capUtil - d.max : 0; }); return { r, pair, minV: Math.min(...vg) }; })
        .filter(x => x.pair && x.pair.apta && x.minV > 0).sort((a, b) => (b.pair.idx - a.pair.idx) || (b.minV - a.minV));
      const cand = cands[0];
      let sc, sol;
      if (cand) {
        const transfers = []; let vagas = cand.minV;
        ['A', 'B', 'C', 'D'].forEach(t => { const d = Math.max(0, ...als.filter(a => a.turmas.split('/').includes(t)).map(a => a.deficit)); if (!d) return; const q = Math.min(d, vagas); if (q > 0) transfers.push({ de: rota, para: cand.r, turma: t, sentido: 'ambos', qtd: q, quando: 'ALL' }); });
        sc = { id: U.uid('SC'), nome: `Redistribuir ${rota} → ${cand.r}`, transfers, overrides: {}, params: {}, autoDimensionar: false, origem: 'recomendacao' };
        sol = `Transferir ${transfers.map(t => t.qtd + ' da turma ' + t.turma).join(', ')} de ${rota} para ${cand.r} (índice ${Math.round(cand.pair.idx * 100)}; menor sobra de vagas úteis nos cenários críticos: ${cand.minV}).`;
      } else {
        const r = P().routes.find(x => x.codigo === rota); const ov = { veiculos: {} }; E.SLOTS.forEach(s => ov.veiculos[s.k] = r.veiculos[s.k]);
        [...new Set(als.map(a => a.slot))].forEach(sl => { const need = Math.max(...als.filter(a => a.slot === sl).map(a => Math.ceil(a.demanda / (sm.get(rota + '|' + a.cenario + '|' + a.slot).utilVeh || 45)))); ov.veiculos[sl] = Math.max(ov.veiculos[sl] || 0, need); });
        sc = { id: U.uid('SC'), nome: `Reforçar ${rota}`, transfers: [], overrides: { [rota]: ov }, params: {}, autoDimensionar: false, origem: 'recomendacao' };
        sol = `Ajustar a frota de ${rota} (${Object.entries(ov.veiculos).map(([k, v]) => k + ': ' + v).join(', ')}); não há rota apta com vagas suficientes nos cenários críticos.`;
      }
      const res = E.runScenario(sc); const fin = E.finance(base, res);
      recs.push({ id: sc.id, tipo: 'Déficit', rota, problema: worst.texto + (als.length > 1 ? ` O déficit aparece em ${als.length} combinações de cenário × horário.` : ''), evidencias: [`Maior déficit: ${worst.deficit} (demanda ${worst.demanda} × capacidade útil ${worst.capacidade})`, `Cenários: ${[...new Set(als.map(a => a.cenario))].join(', ')} · horários: ${[...new Set(als.map(a => a.slot))].join(', ')}`, cand ? `${rota}×${cand.r}: ${cand.pair.motivos.length ? cand.pair.motivos.join(', ') : 'restrições obrigatórias atendidas'}; bairros ${Math.round(cand.pair.jb * 100)}%, vias ${Math.round(cand.pair.jv * 100)}%` : 'Nenhuma rota apta com vagas'],
        solucao: sol, premissas: premissas(), beneficios: [`Viagens acima do teto: ${base.trips.filter(t => t.saldo < 0).length} → ${res.trips.filter(t => t.saldo < 0).length}`, `Veículos simultâneos: ${base.fleet.curMax} → ${res.fleet.curMax}`, fin.mensal ? 'Impacto financeiro: ' + U.brl(fin.mensal) + '/mês' : ''].filter(Boolean),
        riscos: riscos(res), confianca: conf.nivel, validacoes: validacoes(), sc, check: res.check });
    });
    // consolidação por otimização
    const opt = E.optimize(trips, comp);
    opt.groups.filter(g => g.rotas.length > 1).forEach(g => {
      const sc = { id: U.uid('SC'), nome: 'Consolidar ' + g.rotas.join(' + '), transfers: [], overrides: {}, params: {}, autoDimensionar: false, origem: 'recomendacao' };
      g.rotas.filter(r => r !== g.lider).forEach(r => { sc.transfers.push({ de: r, para: g.lider, turma: '', sentido: 'ambos', qtd: '', quando: 'ALL' }); sc.overrides[r] = { desativar: true }; });
      // dimensiona só a rota operadora (as demais rotas da rede ficam como estão)
      const pre = E.runScenario(sc); const smL = E.scenarioMatrix(pre.trips.filter(t => t.rota === g.lider)); const ov = { veiculos: {} };
      E.SLOTS.forEach(sl => { let mx = 0; E.CENARIOS.forEach(cn => { const o = smL.get(g.lider + '|' + cn.k + '|' + sl.k); if (o && o.utilVeh) mx = Math.max(mx, Math.ceil(o.max / o.utilVeh)); }); ov.veiculos[sl.k] = mx; });
      sc.overrides[g.lider] = ov;
      const res = E.runScenario(sc); const fin = E.finance(base, res);
      const pairs = g.rotas.slice(1).map(r => comp.get(g.rotas[0], r)).filter(Boolean);
      recs.push({ id: sc.id, tipo: 'Consolidação', problema: `Baixa ocupação em ${g.rotas.join(', ')}: ${g.atual} veículos dedicados para um pico somado de ${g.pico} passageiros.`, evidencias: [`Pico conjunto ${g.pico} ≤ ${g.veic} × ${g.util} úteis`, ...pairs.map(x => `${x.a}×${x.b}: índice ${Math.round(x.idx * 100)}, bairros ${Math.round(x.jb * 100)}%, vias ${Math.round(x.jv * 100)}%`)],
        solucao: `Atender ${g.rotas.join(', ')} com a rota ${g.lider} redimensionada (${g.veic} veículo(s) no pico); ${g.movidos} vínculos de passageiros mudam de rota.`, premissas: premissas(),
        beneficios: [`Veículos simultâneos: ${base.fleet.curMax} → ${res.fleet.curMax}`, `Ocupação ponderada: ${U.pct(base.global.ocup)} → ${U.pct(res.global.ocup)}`, fin.mensal ? 'Economia estimada: ' + U.brl(fin.mensal) + '/mês (evitável)' : 'Economia: informe custos no Financeiro'],
        riscos: riscos(res).concat(['Aumento do tempo de viagem dos passageiros transferidos (não medido)']), confianca: conf.nivel === 'Alta' ? 'Média' : 'Baixa', validacoes: validacoes(), sc, check: res.check });
    });
    return { recs, alerts, opt };
    function premissas() { const pr = prm(); return [`Base: ${E.BASES[pr.base]}`, `Capacidade ${pr.capNominal} lugares, teto ${Math.round(pr.teto * 100)}%`, `Taxa de utilização ${Math.round(pr.taxaUtil * 100)}%`, `Escala ref. ${pr.refDate} ${pr.refGrupo}${pr.refConfirmada ? '' : ' (não confirmada)'}`, P().vehicles.length ? 'Frota informada' : 'Frota hipotética (1 veículo/viagem)']; }
    function riscos(res) { const ba = base.trips.filter(t => t.saldo < 0).length; const r = res.check.violacoes.filter(v => !(/Capacidade/.test(v.tipo) && v.n <= ba)).map(v => v.tipo + ' (' + v.n + ')'); if (!res.check.conservacao) r.push('Demanda não conservada — revisar transferências'); return r.length ? r : ['Nenhuma restrição modelada violada']; }
    function validacoes() { return ['Trajeto e tempo de viagem', 'Horário de chegada ao trabalho', 'Segurança dos pontos', 'Contrato e custo evitável', 'Comunicação aos passageiros']; }
  };

  /* ---------- Financeiro (ampliado) ---------- */
  E.finance = (base, prop) => {
    const c = prm().custo; const dias = c.diasMes || 30; const per = prm().diasCal || 28;
    const routes = P().routes;
    const kmMes = (trips) => U.sum(trips.map(t => t.veic * ((routes.find(r => r.codigo === t.rota) || {}).kmViagem || 0))) * dias / per;
    const veicA = base.fleet.curMax, veicP = prop.fleet.curMax;
    const viagA = base.global.veicViagem * dias / per, viagP = prop.global.veicViagem * dias / per;
    const kmA = kmMes(base.trips), kmP = kmMes(prop.trips);
    const custo = (veic, viag, km) => {
      let v = 0; const m = c.modelo;
      if (m === 'veiculo' || m === 'disponibilidade' || m === 'misto') v += veic * c.veiculoMes;
      if (m === 'viagem' || m === 'misto') v += viag * c.viagem;
      if (m === 'km' || m === 'misto') v += km * c.km;
      return v;
    };
    const variavelA = custo(veicA, viagA, kmA), variavelP = custo(veicP, viagP, kmP);
    const bruto = Math.max(0, variavelA - variavelP);
    const mensal = bruto * c.evitavelPct; const anual = mensal * 12;
    const custoAtualMes = variavelA + (c.contratoFixo || 0); const custoPropMes = custoAtualMes - mensal;
    const acum = [3, 6, 12, 24, 36].map(m => ({ meses: m, economia: mensal * m, liquido: mensal * m - c.implantacao }));
    return { vRed: Math.max(0, veicA - veicP), viagensRed: Math.max(0, viagA - viagP), kmRed: Math.max(0, kmA - kmP), bruto, mensal, anual, acum,
      payback: mensal > 0 ? c.implantacao / mensal : null, roi: c.implantacao > 0 ? (anual - c.implantacao) / c.implantacao : null, custoAtualMes, custoPropMes, pctRed: custoAtualMes ? mensal / custoAtualMes : null,
      custoPax: custoAtualMes && base.global.dem ? custoAtualMes / (base.global.dem * dias / per) : null, veicA, veicP, viagA, viagP, kmA, kmP };
  };

  /* ---------- Qualidade (ampliada) ---------- */
  const q0 = E.quality;
  E.quality = () => {
    const r = q0(); const p = P(), pr = prm(); const pax = p.passengers;
    const add = (tipo, gravidade, ids, desc) => { if (ids.length) r.issues.push({ tipo, gravidade, n: ids.length, ids: ids.slice(0, 2000), desc }); };
    const byBase = U.groupBy(pax, x => String(x.id).split('#')[0]);
    add('Pessoa com múltiplas rotas', 'Média', [...byBase.entries()].filter(([, xs]) => new Set(xs.map(x => x.rotaIda + '>' + x.rotaRetorno)).size > 1).map(([k]) => k), 'Mesmo ID com combinações de rota diferentes.');
    add('Estado de emprego ausente', 'Média', pax.filter(x => !x.status).map(x => x.id), '');
    add('Endereço de parada incompleto', 'Baixa', p.stops.filter(s => !s.via && !s.endereco).map(s => s.id), 'Sem via e sem endereço no rotograma.');
    add('Parada sem sequência', 'Baixa', p.stops.filter(s => s.seq == null).map(s => s.id), '');
    add('Ponto físico com bairros diferentes', 'Média', p.stopGroups.filter(g => new Set(p.stops.filter(s => s.grupoId === g.id).map(s => s.bairroN)).size > 1).map(g => g.id), 'Agrupamento a revisar.');
    if (p.vehicles.length) add('Rota sem veículo vinculado', 'Média', p.routes.filter(x => x.grupo === pr.escopo && x.status !== 'Desativada' && !p.vehicles.some(v => v.rotaId === x.codigo)).map(x => x.codigo), 'Capacidade dessas rotas usa a premissa padrão.');
    add('Coordenada fora da região', 'Média', pax.filter(x => U.validCoord(x.lat, x.lon) && (Math.abs(x.lat + 2.55) > 1.5 || Math.abs(x.lon + 44.25) > 1.5)).map(x => x.id), 'Lat/long distante de São Luís — possível inversão ou erro.');
    r.valid = U.countBy(pax, E.paxValid);
    return r;
  };
})();

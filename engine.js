/* ROTA TN — motor de cálculo: escala, demanda, capacidade, eficiência, território, compatibilidade, simulação */
App.Engine = (function () {
  const U = App.U, S = App.Store;
  const E = {};
  const P = () => S.current;
  const prm = () => P().params;

  /* ---------- Paradas: normalização ---------- */
  E.normalizeStops = () => {
    P().stops.forEach(s => {
      s.bairroN = U.normAddr(s.bairro); s.viaN = U.normAddr(s.via);
      s.tok = U.tokens([s.via, s.endereco, s.referencia].join(' '));
    });
  };

  /* ---------- Escala 2×2 e calendário ---------- */
  E.other = (g) => g === 'AC' ? 'BD' : 'AC';
  E.group = (date, pr) => {
    pr = pr || prm();
    const d = U.diffDays(pr.refDate, date) + (pr.refDiaCiclo - 1);
    const k = ((d % 4) + 4) % 4;
    return k < 2 ? pr.refGrupo : E.other(pr.refGrupo);
  };
  E.cycleDay = (date, pr) => { pr = pr || prm(); const d = U.diffDays(pr.refDate, date) + (pr.refDiaCiclo - 1); return (((d % 2) + 2) % 2) + 1; };
  E.isHoliday = (date, pr) => (pr || prm()).feriados.includes(date);
  E.dayType = (date, pr) => {
    pr = pr || prm();
    if (pr.fds.includes(U.dow(date))) return 'FDS';
    if (pr.feriadoComoFds && E.isHoliday(date, pr)) return 'FDS';
    return 'UTIL';
  };
  E.shiftTurmas = (g) => g === 'AC' ? { dia: 'A', noite: 'C' } : { dia: 'B', noite: 'D' };

  E.calendar = (pr) => {
    pr = pr || prm(); const out = [];
    for (let i = 0; i < pr.diasCal; i++) {
      const d = U.addDays(pr.calInicio, i), prev = U.addDays(d, -1);
      const g = E.group(d, pr), gp = E.group(prev, pr), dt = E.dayType(d, pr), dtp = E.dayType(prev, pr);
      const t = E.shiftTurmas(g), tp = E.shiftTurmas(gp);
      const trans = [];
      if (g !== gp) trans.push('Troca de grupo (' + gp + '→' + g + ')');
      if (dt !== dtp) trans.push(dtp === 'UTIL' ? 'Início fim de semana/feriado' : 'Retorno a dia útil');
      out.push({ date: d, dow: U.dow(d), dowName: U.DOW[U.dow(d)], grupo: g, diaCiclo: E.cycleDay(d, pr), tipo: dt, feriado: E.isHoliday(d, pr),
        entraDia: t.dia, saiDia: t.dia, entraNoite: t.noite, saiManha: tp.noite, cenario: dt + '-' + g, trans });
    }
    return out;
  };

  /* ---------- Base de passageiros ---------- */
  E.BASES = { integral: 'Base cadastral integral', confirmada: 'Base confirmada', provavel: 'Base provável (confirmado + provável)', consistente: 'Base provável sem inconsistentes', pendente: 'Somente pendentes', inconsistente: 'Somente inconsistentes', excluida: 'Somente excluídos' };
  // Validação individual: Confirmado | Provável | Pendente | Inconsistente | Excluído
  E.paxValid = (x) => {
    const c = E.statusCat(x);
    if (c === 'Excluído') return 'Excluído';
    if (!x.turma || !x.rotaRetorno || String(x.id).includes('#') || (x.jornadaCat === 'ADM' && ['A', 'B', 'C', 'D'].includes(x.turma)) || (x.turma && !['A', 'B', 'C', 'D', 'ADM'].includes(x.turma))) return 'Inconsistente';
    return c;
  };
  E.statusCat = (x) => P().statusMap[x.status || '(vazio)'] || 'Pendente';
  E.paxBase = (base, pax) => {
    pax = pax || P().passengers; base = base || prm().base || 'provavel';
    return pax.filter(x => {
      if (x.ignorar) return false;
      const c = E.statusCat(x);
      if (base === 'integral') return true;
      if (base === 'confirmada') return c === 'Confirmado';
      if (base === 'provavel') return c === 'Confirmado' || c === 'Provável' || c === 'Pendente' && prm().pendenteNaProvavel;
      if (base === 'pendente') return c === 'Pendente';
      if (base === 'inconsistente') return E.paxValid(x) === 'Inconsistente';
      if (base === 'consistente') { const v = E.paxValid(x); return v === 'Confirmado' || v === 'Provável' || (v === 'Pendente' && prm().pendenteNaProvavel); }
      if (base === 'excluida') return c === 'Excluído';
      return true;
    });
  };
  E.isTurno = (x) => x.jornadaCat === 'TURNO' || (x.jornadaCat !== 'ADM' && ['A', 'B', 'C', 'D'].includes(x.turma));
  E.isAdm = (x) => x.jornadaCat === 'ADM' || x.turma === 'ADM';

  // Rota usada na ida (aplica regra ROP→TN de fim de semana)
  E.REGRAS = ['', 'Sem migração FDS', 'Migra no FDS (forçar)'];
  E.idaRoute = (x, dt, pr) => {
    pr = pr || prm();
    if (x.regra === 'Sem migração FDS') return { rota: x.rotaIda, origem: 'cadastro' };
    if (x.regra === 'Migra no FDS (forçar)' && dt === 'FDS' && x.rotaRetorno) return { rota: x.rotaRetorno, origem: 'migracao' };
    if (dt === 'FDS' && pr.regraFds && E.isTurno(x) && U.routeGroup(x.rotaIda) === pr.grupoInfluencia && U.routeGroup(x.rotaRetorno) === pr.escopo)
      return { rota: x.rotaRetorno, origem: 'migracao' };
    return { rota: x.rotaIda, origem: 'cadastro' };
  };

  // Rotas efetivas de um passageiro num tipo de dia (regra ROP→TN + realocações de cenário)
  E.routesFor = (x, dt, pr) => {
    const r = E.idaRoute(x, dt, pr); let ida = r.rota, ret = x.rotaRetorno, origem = r.origem;
    const o = x.ovr && (x.ovr[dt] || x.ovr.ALL);
    if (o) { if (o.ret) ret = o.ret; if (o.ida) { ida = o.ida; } else if (origem === 'migracao' && o.ret) ida = o.ret; }
    return { ida, ret, origem };
  };

  /* ---------- Demanda por viagem ---------- */
  // devolve Map key "data|hora|sentido|rota" -> {n, turmas:{}, migr, ids:[]}
  E.demandForDate = (date, pax, pr) => {
    pr = pr || prm(); const m = new Map();
    const g = E.group(date, pr), gp = E.group(U.addDays(date, -1), pr), dt = E.dayType(date, pr);
    const t = E.shiftTurmas(g), tp = E.shiftTurmas(gp);
    const add = (hora, sentido, rota, x, origem) => {
      if (!rota) return;
      const k = date + '|' + hora + '|' + sentido + '|' + rota;
      let o = m.get(k); if (!o) { o = { date, hora, sentido, rota, n: 0, turmas: {}, migr: 0, ids: [] }; m.set(k, o); }
      o.n++; o.turmas[x.turma || '?'] = (o.turmas[x.turma || '?'] || 0) + 1; if (origem === 'migracao') o.migr++; o.ids.push(x.id);
    };
    pax.forEach(x => {
      if (E.isTurno(x)) {
        if (x.turma === t.dia) { const r = E.routesFor(x, dt, pr); add(pr.horaDia, 'IDA', r.ida, x, r.origem); add(pr.horaNoite, 'RETORNO', r.ret, x); }
        if (x.turma === t.noite) { const r = E.routesFor(x, dt, pr); add(pr.horaNoite, 'IDA', r.ida, x, r.origem); }
        if (x.turma === tp.noite) { const r = E.routesFor(x, E.dayType(U.addDays(date, -1), pr), pr); add(pr.horaDia, 'RETORNO', r.ret, x); }
      } else if (E.isAdm(x) && pr.incluirAdm && dt === 'UTIL') {
        const r = E.routesFor(x, dt, pr); add(pr.admIda, 'IDA', r.ida, x); add(pr.admVolta, 'RETORNO', r.ret, x);
      }
    });
    return m;
  };

  E.slotKey = (hora, sentido, pr) => {
    pr = pr || prm();
    if (hora === pr.horaDia) return sentido === 'IDA' ? 'I07' : 'R07';
    if (hora === pr.horaNoite) return sentido === 'IDA' ? 'I19' : 'R19';
    if (hora === pr.admIda && sentido === 'IDA') return 'I07';
    return sentido === 'IDA' ? 'I07' : 'R19';
  };
  E.SLOTS = [{ k: 'I07', label: 'Entrada 07h', hora: 'dia', sentido: 'IDA' }, { k: 'R07', label: 'Retorno 07h', hora: 'dia', sentido: 'RETORNO' }, { k: 'I19', label: 'Entrada 19h', hora: 'noite', sentido: 'IDA' }, { k: 'R19', label: 'Retorno 19h', hora: 'noite', sentido: 'RETORNO' }];
  E.CENARIOS = [{ k: 'UTIL-AC', label: 'Dias úteis — A/C' }, { k: 'UTIL-BD', label: 'Dias úteis — B/D' }, { k: 'FDS-AC', label: 'Fim de semana — A/C' }, { k: 'FDS-BD', label: 'Fim de semana — B/D' }];

  E.routeCap = (rota, slot, ctx) => {
    const pr = ctx.pr; const r = ctx.routes.get(rota);
    const cap = r ? (r.capacidade || pr.capNominal) : pr.capNominal;
    const v = r ? (r.status === 'Desativada' ? 0 : (r.veiculos && r.veiculos[slot] != null ? +r.veiculos[slot] : 1)) : 0;
    const util = Math.floor(cap * pr.teto + 1e-9);
    const vb = ctx.vehBy && ctx.vehBy.get(rota);
    if (vb && vb.length && r && !r._capOverride) { // frota mista: usa os veículos reais vinculados, maiores primeiro
      let nom = 0, ut = 0; for (let i = 0; i < v; i++) { const c = i < vb.length ? vb[i] : cap; nom += c; ut += Math.floor(c * pr.teto + 1e-9); }
      return { veic: v, cap: v ? nom / v : cap, capNom: nom, capUtil: ut, utilVeh: v ? Math.floor(ut / v) : util, mista: true };
    }
    return { veic: v, cap, capNom: v * cap, capUtil: v * util, utilVeh: util };
  };

  // Índice da base de ocupação: "data|hora|sentido|rota" -> passageiros
  E.occIndex = () => {
    const m = new Map(); const pr = prm();
    P().occupancy.forEach(o => {
      if (!o.rota) return;
      const k = (o.data || '*') + '|' + (o.horario || '*') + '|' + (o.sentido || '*') + '|' + o.rota;
      m.set(k, (m.get(k) || 0) + (+o.passageiros || 0));
    });
    return m;
  };

  E.ctx = (opts) => {
    opts = opts || {};
    const p = P(); const pr = Object.assign({}, p.params, opts.params || {});
    const routes = new Map((opts.routes || p.routes).map(r => [r.codigo, r]));
    let pax = E.paxBase(opts.base || pr.base, opts.pax || p.passengers);
    if (opts.paxFilter) pax = pax.filter(opts.paxFilter);
    const vehBy = new Map(); (opts.vehicles || p.vehicles).filter(v => v.rotaId && !/inativ|reserva/i.test(v.status || '')).forEach(v => { if (!vehBy.has(v.rotaId)) vehBy.set(v.rotaId, []); vehBy.get(v.rotaId).push(+v.capacidade || pr.capNominal); });
    vehBy.forEach(a => a.sort((x, y) => y - x));
    return { pr, routes, pax, vehBy, cal: E.calendar(pr), scope: opts.scope || pr.escopo };
  };

  // Lista de viagens no calendário para as rotas do escopo
  E.trips = (ctx) => {
    ctx = ctx || E.ctx(); const pr = ctx.pr; const occ = E.occIndex(); const out = [];
    const scopeRoutes = [...ctx.routes.values()].filter(r => ctx.scope === '*' || r.grupo === ctx.scope);
    ctx.cal.forEach(day => {
      const dm = E.demandForDate(day.date, ctx.pax, pr);
      const horas = [[pr.horaDia, 'IDA'], [pr.horaDia, 'RETORNO'], [pr.horaNoite, 'IDA'], [pr.horaNoite, 'RETORNO']];
      if (pr.incluirAdm && day.tipo === 'UTIL') { if (!horas.some(h => h[0] === pr.admIda && h[1] === 'IDA')) horas.push([pr.admIda, 'IDA']); if (!horas.some(h => h[0] === pr.admVolta && h[1] === 'RETORNO')) horas.push([pr.admVolta, 'RETORNO']); }
      scopeRoutes.forEach(r => {
        horas.forEach(([hora, sent]) => {
          const d = dm.get(day.date + '|' + hora + '|' + sent + '|' + r.codigo);
          const slot = E.slotKey(hora, sent, pr); const c = E.routeCap(r.codigo, slot, ctx);
          const isAdmSlot = (hora === pr.admIda || hora === pr.admVolta) && hora !== pr.horaDia && hora !== pr.horaNoite;
          if (!d && (c.veic === 0 || isAdmSlot)) return;
          const n = d ? d.n : 0;
          const ef = occ.get(day.date + '|' + hora + '|' + sent + '|' + r.codigo);
          const proj = Math.max(0, Math.ceil(n * pr.taxaUtil - 1e-9));
          out.push({
            date: day.date, dow: day.dow, tipo: day.tipo, grupo: day.grupo, cenario: day.cenario, trans: day.trans.length > 0,
            hora, sentido: sent, slot, rota: r.codigo, turmas: d ? d.turmas : {}, migr: d ? d.migr : 0,
            demCad: n, demProj: proj, demEf: ef != null ? ef : null,
            veic: c.veic, cap: c.cap, capNom: c.capNom, capUtil: c.capUtil, utilVeh: c.utilVeh,
            ocup: c.capNom ? proj / c.capNom : null, saldo: c.capUtil - proj, ociosos: Math.max(0, c.capNom - proj),
            frotaMin: c.utilVeh ? Math.ceil(proj / c.utilVeh) : 0, ids: d ? d.ids : [], mista: !!c.mista,
            turmaDom: d ? Object.entries(d.turmas).sort((a, b) => b[1] - a[1])[0][0] : '', classe: E.classify(c.capNom ? proj / c.capNom : null, c.capUtil - proj, pr)
          });
        });
      });
    });
    return out;
  };

  /* ---------- Matriz por cenário (máximo e média no calendário) ---------- */
  E.scenarioMatrix = (trips) => {
    const m = new Map();
    trips.forEach(t => {
      const k = t.rota + '|' + t.cenario + '|' + t.slot;
      let o = m.get(k); if (!o) { o = { rota: t.rota, cenario: t.cenario, slot: t.slot, vals: [], capUtil: t.capUtil, capNom: t.capNom, veic: t.veic, utilVeh: t.utilVeh, maxTrip: t, turmas: {} }; m.set(k, o); }
      o.vals.push(t.demProj); if (t.demProj > o.maxTrip.demProj) o.maxTrip = t;
      Object.keys(t.turmas).forEach(k2 => { o.turmas[k2] = Math.max(o.turmas[k2] || 0, t.turmas[k2]); });
    });
    m.forEach(o => { o.max = Math.max(...o.vals); o.avg = U.mean(o.vals); o.min = Math.min(...o.vals); });
    return m;
  };

  E.CLASSES = ['Baixa ocupação', 'Intermediária', 'Adequada', 'Próxima ao limite', 'Acima do limite'];
  E.classify = (oc, saldo, pr) => {
    if (oc == null) return '';
    if (saldo < 0) return 'Acima do limite';
    if (oc < pr.ocupBaixa) return 'Baixa ocupação';
    if (oc < (pr.faixaInter || 0.8)) return 'Intermediária';
    if (oc < (pr.faixaAdequada || 0.9)) return 'Adequada';
    return 'Próxima ao limite';
  };

  /* ---------- Reconciliação cadastral ---------- */
  E.reconcile = (base) => {
    const p = P(), pr = prm(); const all = p.passengers; const pax = E.paxBase(base);
    const baseId = (id) => String(id).split('#')[0];
    const uniq = new Set(all.map(x => baseId(x.id)));
    const esc = pr.escopo, inf = pr.grupoInfluencia;
    const g = (r) => U.routeGroup(r) || '(vazio)';
    const flows = U.countBy(pax, x => g(x.rotaIda) + '→' + g(x.rotaRetorno));
    const fl = (a, b) => pax.filter(x => g(x.rotaIda) === a && g(x.rotaRetorno) === b);
    const ropTn = fl(inf, esc);
    const retTN = pax.filter(x => g(x.rotaRetorno) === esc), idaTN = pax.filter(x => g(x.rotaIda) === esc);
    const turmaKey = x => ['A', 'B', 'C', 'D'].includes(x.turma) ? x.turma : (E.isAdm(x) ? 'ADM' : 'Sem turma');
    const retByTurma = U.countBy(retTN, turmaKey);
    const routesTN = [...new Set([...retTN.map(x => x.rotaRetorno), ...idaTN.map(x => x.rotaIda)])].sort();
    const matRet = routesTN.map(r => { const xs = retTN.filter(x => x.rotaRetorno === r); const c = U.countBy(xs, turmaKey); return { rota: r, A: c.get('A') || 0, B: c.get('B') || 0, C: c.get('C') || 0, D: c.get('D') || 0, ADM: c.get('ADM') || 0, ST: c.get('Sem turma') || 0, total: xs.length }; });
    const tnOutros = pax.filter(x => g(x.rotaIda) === esc && g(x.rotaRetorno) !== esc).length;
    const outrosTn = pax.filter(x => g(x.rotaRetorno) === esc && g(x.rotaIda) !== esc && g(x.rotaIda) !== inf).length;
    return {
      registros: all.length, registrosBase: pax.length, unicos: uniq.size, duplicados: all.filter(x => String(x.id).includes('#')).length,
      retTN: retTN.length, idaTN: idaTN.length, unicosTN: new Set([...retTN, ...idaTN].map(x => baseId(x.id))).size,
      flows: [...flows.entries()].sort((a, b) => b[1] - a[1]),
      ropTn: ropTn.length, ropTnTurno: ropTn.filter(E.isTurno).length, ropTnAdm: ropTn.filter(E.isAdm).length,
      ropTnOutros: ropTn.filter(x => !E.isTurno(x) && !E.isAdm(x)).length,
      tnTn: fl(esc, esc).length, tnOutros, outrosTn,
      retByTurma: ['A', 'B', 'C', 'D', 'ADM', 'Sem turma'].map(k => [k, retByTurma.get(k) || 0]),
      matRet, routesTN,
      stopsTN: p.stops.filter(s => U.routeGroup(s.rotaId) === esc).length,
      routesTNStops: [...new Set(p.stops.filter(s => U.routeGroup(s.rotaId) === esc).map(s => s.rotaId))].length
    };
  };

  /* ---------- ROP × TN ---------- */
  E.ropTn = (base) => {
    const pr = prm(); const pax = E.paxBase(base);
    const xs = pax.filter(x => U.routeGroup(x.rotaIda) === pr.grupoInfluencia && U.routeGroup(x.rotaRetorno) === pr.escopo);
    const rops = [...new Set(xs.map(x => x.rotaIda))].sort(), tns = [...new Set(xs.map(x => x.rotaRetorno))].sort();
    const cell = new Map(); xs.forEach(x => { const k = x.rotaIda + '|' + x.rotaRetorno; cell.set(k, (cell.get(k) || 0) + 1); });
    const migr = tns.map(tn => {
      const ys = xs.filter(x => x.rotaRetorno === tn && E.isTurno(x)); const c = U.countBy(ys, x => x.turma);
      return { rota: tn, A: c.get('A') || 0, B: c.get('B') || 0, C: c.get('C') || 0, D: c.get('D') || 0, total: ys.length, adm: xs.filter(x => x.rotaRetorno === tn && E.isAdm(x)).length };
    });
    const bairros = [...U.countBy(xs, x => x.bairro || '(sem bairro)').entries()].sort((a, b) => b[1] - a[1]);
    const status = [...U.countBy(xs, x => E.statusCat(x)).entries()];
    const inconsist = xs.filter(x => !E.isTurno(x) && !E.isAdm(x));
    return { xs, rops, tns, cell, migr, bairros, status, inconsist };
  };

  /* ---------- Eficiência por rota ---------- */
  E.routeStats = (trips) => {
    const by = U.groupBy(trips, t => t.rota); const pr = prm(); const out = [];
    by.forEach((ts, rota) => {
      const withCap = ts.filter(t => t.capNom > 0);
      const dem = U.sum(withCap.map(t => t.demProj)), cap = U.sum(withCap.map(t => t.capNom));
      const ocs = withCap.map(t => t.ocup);
      const ef = ts.filter(t => t.demEf != null);
      out.push({
        rota, viagens: ts.length, dem, cap, ocupPond: cap ? dem / cap : null,
        ocupMax: ocs.length ? Math.max(...ocs) : null, ocupMin: ocs.length ? Math.min(...ocs) : null,
        demMax: Math.max(...ts.map(t => t.demProj)), demMed: U.mean(ts.map(t => t.demProj)), demStd: U.std(ts.map(t => t.demProj)),
        cv: U.mean(ts.map(t => t.demProj)) ? U.std(ts.map(t => t.demProj)) / U.mean(ts.map(t => t.demProj)) : 0,
        ociosos: U.sum(withCap.map(t => t.ociosos)), deficit: U.sum(ts.map(t => Math.max(0, -t.saldo))),
        baixa: withCap.filter(t => t.ocup < pr.ocupBaixa).length, acima: ts.filter(t => t.saldo < 0).length,
        veicViagem: U.sum(ts.map(t => t.veic)), frotaMinViagem: U.sum(ts.map(t => t.frotaMin)),
        efDem: ef.length ? U.sum(ef.map(t => t.demEf)) : null, efCad: ef.length ? U.sum(ef.map(t => t.demCad)) : null, efN: ef.length
      });
    });
    out.forEach(r => { r.taxaReal = r.efCad ? r.efDem / r.efCad : null; });
    return out.sort((a, b) => a.rota.localeCompare(b.rota));
  };

  E.globalStats = (trips) => {
    const w = trips.filter(t => t.capNom > 0);
    const dem = U.sum(w.map(t => t.demProj)), cap = U.sum(w.map(t => t.capNom));
    return { viagens: trips.length, dem, cap, ocup: cap ? dem / cap : null, ociosos: U.sum(w.map(t => t.ociosos)), acima: trips.filter(t => t.saldo < 0).length, baixa: w.filter(t => t.ocup < prm().ocupBaixa).length, veicViagem: U.sum(trips.map(t => t.veic)), frotaMinViagem: U.sum(trips.map(t => t.frotaMin)) };
  };

  // Priorização: pontuação 0-100 (pesos documentados na tela)
  E.priority = (stats, quality) => {
    const maxOc = Math.max(1, ...stats.map(s => s.ociosos)), maxDef = Math.max(1, ...stats.map(s => s.deficit));
    return stats.map(s => {
      const mag = s.ociosos / maxOc, freq = s.viagens ? s.baixa / s.viagens : 0, def = s.deficit / maxDef;
      const q = quality && quality.get(s.rota) != null ? quality.get(s.rota) : 1;
      const potVeic = Math.max(0, s.veicViagem - s.frotaMinViagem) / Math.max(1, s.veicViagem);
      const score = 100 * (0.35 * mag + 0.25 * freq + 0.25 * potVeic + 0.15 * q);
      const pressao = 100 * (0.6 * def + 0.4 * (s.viagens ? s.acima / s.viagens : 0));
      const tipo = s.acima > 0 && s.deficit > 0 ? 'Sobrecarga' : (s.ocupPond != null && s.ocupPond < prm().ocupBaixa ? 'Ociosidade' : 'Equilibrada');
      return Object.assign({}, s, { score, pressao, tipo, qual: q, potVeic });
    });
  };

  /* ---------- Frota simultânea / física ---------- */
  E.fleet = (trips) => {
    const pr = prm(); const share = pr.compartilharMesmoHorario;
    const byDH = U.groupBy(trips, t => t.date + '|' + t.hora);
    let curMax = 0, minMax = 0, peakCur = null, peakMin = null; const series = [];
    byDH.forEach((ts, k) => {
      const byR = U.groupBy(ts, t => t.rota); let cur = 0, mn = 0;
      byR.forEach(rs => {
        const c = rs.map(t => t.veic), m = rs.map(t => t.frotaMin);
        cur += share ? Math.max(...c) : U.sum(c); mn += share ? Math.max(...m) : U.sum(m);
      });
      series.push({ k, cur, mn });
      if (cur > curMax) { curMax = cur; peakCur = k; }
      if (mn > minMax) { minMax = mn; peakMin = k; }
    });
    return { curMax, minMax, peakCur, peakMin, series, reducaoFisica: curMax - minMax };
  };

  /* ---------- Risco de lotação (binomial) ---------- */
  E.risk = (trips, ctx) => {
    const pr = prm(); const stats = E.routeStats(trips); const real = new Map(stats.map(s => [s.rota, s.taxaReal]));
    const sm = E.scenarioMatrix(trips.map(t => Object.assign({}, t, { demProj: t.demCad })));
    const out = [];
    sm.forEach(o => {
      const n = o.max; const pTaxa = pr.usarTaxaReal && real.get(o.rota) != null ? Math.min(1, real.get(o.rota)) : pr.taxaUtil;
      const pr_ = U.binomTail(n, pTaxa, o.capUtil);
      const q = U.binomQuantile(n, pTaxa, pr.alfaRisco);
      out.push({ rota: o.rota, cenario: o.cenario, slot: o.slot, n, p: pTaxa, capUtil: o.capUtil, veic: o.veic, risco: pr_, demQ: q, veicNec: o.utilVeh ? Math.ceil(q / o.utilVeh) : 0, media: n * pTaxa });
    });
    return out;
  };

  /* ---------- Território: agrupamento de paradas por informações afins ---------- */
  E.suggestStopGroups = (scopeOnly) => {
    const pr = prm(); E.normalizeStops();
    let stops = P().stops; if (scopeOnly) stops = stops.filter(s => U.routeGroup(s.rotaId) === pr.escopo);
    const parent = new Map(stops.map(s => [s.id, s.id]));
    const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const unite = (a, b) => { a = find(a); b = find(b); if (a !== b) parent.set(a, b); };
    const buckets = pr.exigirMesmoBairro ? U.groupBy(stops, s => s.bairroN || '__') : new Map([['*', stops]]);
    const pairs = [];
    buckets.forEach(bs => {
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i], b = bs[j];
        let sim = U.jaccard(a.tok, b.tok);
        if (a.viaN && a.viaN === b.viaN) sim = Math.max(sim, 0.5) + 0.1;
        let dist = null;
        if (U.validCoord(a.lat, a.lon) && U.validCoord(b.lat, b.lon)) {
          dist = U.haversine(a.lat, a.lon, b.lat, b.lon);
          if (dist <= pr.distMaxGrupo) sim = Math.max(sim, 0.9); else if (dist > pr.distMaxGrupo * 3) sim = 0;
        }
        sim = Math.min(1, sim);
        if (sim >= pr.simTextoMin) { unite(a.id, b.id); pairs.push({ a: a.id, b: b.id, sim, dist }); }
      }
    });
    const groups = U.groupBy(stops, s => find(s.id));
    const res = [];
    groups.forEach((ms) => {
      const ps = pairs.filter(x => ms.some(m => m.id === x.a));
      res.push({ members: ms.map(m => m.id), size: ms.length, rotas: [...new Set(ms.map(m => m.rotaId))], simMed: ps.length ? U.mean(ps.map(x => x.sim)) : 1, nome: E.groupName(ms), bairro: ms[0].bairro });
    });
    return res.sort((a, b) => b.size - a.size);
  };
  E.groupName = (ms) => {
    const c = U.countBy(ms, m => [m.via, m.referencia || m.endereco].filter(Boolean).join(' — '));
    return [...c.entries()].sort((a, b) => b[1] - a[1])[0][0] || ms[0].endereco || ms[0].id;
  };
  E.applyStopGroups = (sugs) => {
    const p = P(); const sm = new Map(p.stops.map(s => [s.id, s]));
    let n = p.stopGroups.length;
    sugs.forEach(g => {
      const ms = g.members.map(id => sm.get(id)).filter(Boolean);
      const coords = ms.filter(m => U.validCoord(m.lat, m.lon));
      const id = 'PF-' + U.pad(++n, 4);
      p.stopGroups.push({ id, nome: g.nome, bairro: g.bairro || '', lat: coords.length ? U.mean(coords.map(c => c.lat)) : null, lon: coords.length ? U.mean(coords.map(c => c.lon)) : null, status: g.size > 1 ? 'Sugerido' : 'Único' });
      ms.forEach(m => { m.grupoId = id; });
    });
    E.cleanGroups();
  };
  E.cleanGroups = () => { const p = P(); const used = new Set(p.stops.map(s => s.grupoId).filter(Boolean)); p.stopGroups = p.stopGroups.filter(g => used.has(g.id)); };
  E.physId = (s) => s.grupoId || s.id;
  E.stopCoord = (s) => {
    if (U.validCoord(s.lat, s.lon)) return [s.lat, s.lon];
    if (s.grupoId) { const g = P().stopGroups.find(x => x.id === s.grupoId); if (g && U.validCoord(g.lat, g.lon)) return [g.lat, g.lon]; }
    return null;
  };

  /* ---------- Agrupamento de pessoas por lat/long ---------- */
  E.clusterPeople = (pax, radius) => {
    radius = radius || prm().raioCluster;
    const pts = pax.filter(x => U.validCoord(x.lat, x.lon));
    const cell = radius / 111320; const grid = new Map(); const gk = (la, lo) => Math.floor(la / cell) + ':' + Math.floor(lo / cell);
    pts.forEach(x => { const k = gk(x.lat, x.lon); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(x); });
    const neigh = (x) => { const a = Math.floor(x.lat / cell), b = Math.floor(x.lon / cell); const r = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const g = grid.get((a + i) + ':' + (b + j)); if (g) g.forEach(y => { if (U.haversine(x.lat, x.lon, y.lat, y.lon) <= radius) r.push(y); }); } return r; };
    const dens = new Map(pts.map(x => [x.id, neigh(x).length]));
    const order = [...pts].sort((a, b) => dens.get(b.id) - dens.get(a.id));
    const assigned = new Map(); const clusters = [];
    order.forEach(x => {
      if (assigned.has(x.id)) return;
      const members = neigh(x).filter(y => !assigned.has(y.id));
      const c = { id: 'GP-' + U.pad(clusters.length + 1, 4), lat: 0, lon: 0, members: [] };
      members.forEach(y => { assigned.set(y.id, c.id); c.members.push(y); });
      c.lat = U.mean(c.members.map(y => y.lat)); c.lon = U.mean(c.members.map(y => y.lon)); c.n = c.members.length;
      c.rotas = [...U.countBy(c.members, y => y.rotaRetorno || y.rotaIda).entries()].sort((a, b) => b[1] - a[1]);
      c.turmas = Object.fromEntries(U.countBy(c.members, y => y.turma || '?'));
      clusters.push(c);
    });
    return { clusters, assigned, comCoord: pts.length, semCoord: pax.length - pts.length };
  };

  /* ---------- Cobertura: pessoa × parada ---------- */
  E.coverage = (pax) => {
    const pr = prm(); const p = P();
    pax = pax || E.paxBase();
    const stopsC = p.stops.map(s => ({ s, c: E.stopCoord(s) })).filter(o => o.c);
    const byRoute = U.groupBy(stopsC, o => o.s.rotaId);
    const stopById = new Map(p.stops.map(s => [s.id, s]));
    const rows = [];
    pax.filter(x => U.validCoord(x.lat, x.lon)).forEach(x => {
      const rota = x.rotaRetorno || x.rotaIda; const cand = byRoute.get(rota) || [];
      let best = null, bd = Infinity; cand.forEach(o => { const d = U.haversine(x.lat, x.lon, o.c[0], o.c[1]); if (d < bd) { bd = d; best = o.s; } });
      let anyBest = null, ad = Infinity; stopsC.forEach(o => { const d = U.haversine(x.lat, x.lon, o.c[0], o.c[1]); if (d < ad) { ad = d; anyBest = o.s; } });
      const atrib = x.pontoId ? stopById.get(x.pontoId) || p.stops.find(s => s.grupoId === x.pontoId) : null;
      const atribC = atrib ? E.stopCoord(atrib) : null;
      const da = atribC ? U.haversine(x.lat, x.lon, atribC[0], atribC[1]) : null;
      rows.push({ id: x.id, rota, turma: x.turma, bairro: x.bairro, prox: best ? best.id : '', dProx: best ? bd : null, outra: anyBest && anyBest.rotaId !== rota ? anyBest.rotaId : '', dOutra: anyBest && anyBest.rotaId !== rota ? ad : null, atrib: atrib ? atrib.id : (x.pontoId || ''), dAtrib: da,
        semCobertura: !best || bd > pr.raioCobertura, longeAtrib: da != null && best && da - bd > 200 });
    });
    // paradas sem demanda no raio
    const paxC = pax.filter(x => U.validCoord(x.lat, x.lon));
    const stopDemand = stopsC.map(o => {
      const same = paxC.filter(x => (x.rotaRetorno === o.s.rotaId || x.rotaIda === o.s.rotaId) && U.haversine(x.lat, x.lon, o.c[0], o.c[1]) <= pr.raioCobertura).length;
      const atr = pax.filter(x => x.pontoId && (x.pontoId === o.s.id || x.pontoId === o.s.grupoId)).length;
      return { id: o.s.id, rota: o.s.rotaId, seq: o.s.seq, nome: [o.s.via, o.s.referencia || o.s.endereco].filter(Boolean).join(' — '), bairro: o.s.bairro, noRaio: same, atribuidos: atr };
    });
    return { rows, stopDemand, stopsComCoord: stopsC.length, stopsSemCoord: p.stops.length - stopsC.length };
  };

  // Grupos de pessoas × paradas do rotograma por rota
  E.clustersVsStops = (pax, cl) => {
    const p = P(); const pr = prm(); cl = cl || E.clusterPeople(pax);
    const rotas = [...new Set(p.routes.filter(r => r.grupo === pr.escopo).map(r => r.codigo))].sort();
    const occ = U.groupBy(p.occupancy, o => o.rota);
    return rotas.map(r => {
      const ss = p.stops.filter(s => s.rotaId === r);
      const fis = new Set(ss.map(E.physId));
      const mine = pax.filter(x => x.rotaRetorno === r || x.rotaIda === r);
      const cls = new Set(mine.map(x => cl.assigned.get(x.id)).filter(Boolean));
      const oc = occ.get(r) || [];
      const ocMed = oc.length ? U.mean(oc.map(o => +o.passageiros || 0)) : null;
      return { rota: r, ocorrencias: ss.length, fisicos: fis.size, gruposPessoas: cls.size, pessoas: mine.length, comCoord: mine.filter(x => U.validCoord(x.lat, x.lon)).length, ocupMedia: ocMed, ocupRegistros: oc.length, saldoPontos: fis.size - cls.size, pessoasPorPonto: fis.size ? mine.length / fis.size : null };
    });
  };

  /* ---------- Compatibilidade entre rotas ---------- */
  E.compat = (trips) => {
    const p = P(), pr = prm(); const W = pr.pesos;
    const rotas = p.routes.filter(r => r.grupo === pr.escopo && r.status !== 'Desativada').map(r => r.codigo).sort();
    const pax = E.paxBase(); const cl = E.clusterPeople(pax);
    const sets = new Map();
    rotas.forEach(r => {
      const ss = p.stops.filter(s => s.rotaId === r); const ps = pax.filter(x => x.rotaRetorno === r || x.rotaIda === r);
      sets.set(r, {
        bairro: new Set([...ss.map(s => s.bairroN), ...ps.map(x => x.bairroNorm || U.normAddr(x.bairro))].filter(Boolean)),
        via: new Set(ss.map(s => s.viaN).filter(Boolean)), ponto: new Set(ss.filter(s => s.grupoId).map(s => s.grupoId)),
        cluster: new Set(ps.map(x => cl.assigned.get(x.id)).filter(Boolean)), destino: new Set(ss.map(s => U.clean(s.destino)).filter(Boolean)).add(U.clean((p.routes.find(x => x.codigo === r) || {}).destino)),
        cap: (p.routes.find(x => x.codigo === r) || {}).capacidade || pr.capNominal
      });
    });
    const sm = E.scenarioMatrix(trips);
    const J = (a, b) => U.jaccard([...a], [...b]);
    const pairs = [];
    for (let i = 0; i < rotas.length; i++) for (let j = i + 1; j < rotas.length; j++) {
      const a = rotas[i], b = rotas[j], A = sets.get(a), B = sets.get(b);
      const jb = J(A.bairro, B.bairro), jv = J(A.via, B.via), jp = J(A.ponto, B.ponto), jc = J(A.cluster, B.cluster);
      // capacidade: em quantas combinações cenário×horário a soma cabe em um veículo
      let ok = 0, tot = 0, maxSoma = 0; const util1 = Math.floor(Math.max(A.cap, B.cap) * pr.teto + 1e-9);
      let absAB = Infinity, absBA = Infinity;
      E.CENARIOS.forEach(c => E.SLOTS.forEach(s => {
        const da = sm.get(a + '|' + c.k + '|' + s.k), db = sm.get(b + '|' + c.k + '|' + s.k);
        if (!da && !db) return; tot++;
        const va = da ? da.max : 0, vb = db ? db.max : 0; const soma = va + vb; maxSoma = Math.max(maxSoma, soma);
        if (soma <= util1) ok++;
        const vagB = db ? db.capUtil - vb : 0, vagA = da ? da.capUtil - va : 0;
        absAB = Math.min(absAB, va === 0 ? Infinity : Math.max(0, vagB) / va);
        absBA = Math.min(absBA, vb === 0 ? Infinity : Math.max(0, vagA) / vb);
      }));
      const capScore = tot ? ok / tot : 0;
      const destConf = A.destino.size > 1 && B.destino.size > 1 && ![...A.destino].some(d => d && B.destino.has(d));
      const sumW = W.bairro + W.via + W.ponto + W.cluster + W.capacidade || 1;
      let idx = (W.bairro * jb + W.via * jv + W.ponto * jp + W.cluster * jc + W.capacidade * capScore) / sumW;
      if (destConf) idx *= 0.5;
      pairs.push({ a, b, jb, jv, jp, jc, capScore, idx, consolidavel: tot > 0 && ok === tot, maxSoma, util1, destConf, absAB: absAB === Infinity ? 1 : Math.min(1, absAB), absBA: absBA === Infinity ? 1 : Math.min(1, absBA) });
    }
    return { rotas, pairs: pairs.sort((x, y) => y.idx - x.idx), sets, sm };
  };

  // Matriz de absorção: origem → destino, por cenário e horário
  E.absorption = (trips, origem) => {
    const sm = E.scenarioMatrix(trips); const pr = prm();
    const rotas = [...new Set(trips.map(t => t.rota))].filter(r => r !== origem);
    const out = [];
    rotas.forEach(dst => {
      E.CENARIOS.forEach(c => E.SLOTS.forEach(s => {
        const o = sm.get(origem + '|' + c.k + '|' + s.k), d = sm.get(dst + '|' + c.k + '|' + s.k);
        if (!o || !o.max) return;
        const vagas = d ? Math.max(0, d.capUtil - d.max) : 0;
        out.push({ origem, destino: dst, cenario: c.k, slot: s.k, demOrigem: o.max, vagas, transf: Math.min(o.max, vagas), resto: vagas - Math.min(o.max, vagas), total: vagas >= o.max });
      }));
    });
    return out;
  };

  /* ---------- Simulação de cenários ---------- */
  E.applyScenario = (sc) => {
    const p = P();
    const pax = p.passengers.map(x => Object.assign({}, x));
    const routes = p.routes.map(r => Object.assign({}, r, { veiculos: Object.assign({}, r.veiculos) }));
    const rm = new Map(routes.map(r => [r.codigo, r]));
    const moved = [];
    const stopById = new Map(p.stops.map(s => [s.id, s]));
    (sc.transfers || []).forEach(t => {
      if (!t.de || !t.para) return;
      let cand = pax.filter(x => (t.sentido !== 'RETORNO' && x.rotaIda === t.de) || (t.sentido !== 'IDA' && x.rotaRetorno === t.de));
      if (t.turma) cand = cand.filter(x => x.turma === t.turma);
      const ids = typeof t.ids === 'string' ? t.ids.split(/[\s,;]+/).filter(Boolean) : (t.ids || []);
      if (ids.length) cand = cand.filter(x => ids.includes(x.id));
      if (t.ponto) cand = cand.filter(x => x.pontoId === t.ponto || (stopById.get(x.pontoId) || {}).grupoId === t.ponto || (U.validCoord(x.lat, x.lon) && t._clIds && t._clIds.has(x.id)));
      if (t.qtd) cand = cand.slice(0, +t.qtd);
      const quando = t.quando || 'ALL';
      cand.forEach(x => {
        if (quando === 'ALL') {
          if (t.sentido !== 'RETORNO' && x.rotaIda === t.de) { x.rotaIda = t.para; moved.push({ id: x.id, de: t.de, para: t.para, sentido: 'IDA', quando }); }
          if (t.sentido !== 'IDA' && x.rotaRetorno === t.de) { x.rotaRetorno = t.para; moved.push({ id: x.id, de: t.de, para: t.para, sentido: 'RETORNO', quando }); }
        } else {
          x.ovr = Object.assign({}, x.ovr || {}); const o = x.ovr[quando] = Object.assign({}, x.ovr[quando] || {});
          if (t.sentido !== 'RETORNO' && x.rotaIda === t.de) { o.ida = t.para; moved.push({ id: x.id, de: t.de, para: t.para, sentido: 'IDA', quando }); }
          if (t.sentido !== 'IDA' && x.rotaRetorno === t.de) { o.ret = t.para; moved.push({ id: x.id, de: t.de, para: t.para, sentido: 'RETORNO', quando }); }
        }
      });
      if (!rm.has(t.para)) { const nr = App.Importer.newRoute(t.para); routes.push(nr); rm.set(t.para, nr); }
    });
    Object.entries(sc.overrides || {}).forEach(([cod, ov]) => {
      const r = rm.get(cod); if (!r) return;
      if (ov.capacidade) { r.capacidade = +ov.capacidade; r._capOverride = true; }
      if (ov.veiculos) Object.keys(ov.veiculos).forEach(k => { if (ov.veiculos[k] !== '' && ov.veiculos[k] != null) r.veiculos[k] = +ov.veiculos[k]; });
      if (ov.desativar) r.status = 'Desativada';
    });
    return { pax, routes, moved, params: sc.params || {}, vehicles: sc.ignorarFrotaReal ? [] : p.vehicles };
  };
  E.autoSize = (routes, trips) => { // ajusta veículos de cada viagem para a frota mínima
    const sm = E.scenarioMatrix(trips); const rm = new Map(routes.map(r => [r.codigo, r]));
    rm.forEach(r => { E.SLOTS.forEach(s => { let mx = 0; E.CENARIOS.forEach(c => { const o = sm.get(r.codigo + '|' + c.k + '|' + s.k); if (o && o.utilVeh) mx = Math.max(mx, Math.ceil(o.max / o.utilVeh)); }); r.veiculos[s.k] = mx; }); });
  };
  E.runScenario = (sc, extra) => {
    const a = E.applyScenario(sc); extra = extra || {};
    const mk = () => E.ctx(Object.assign({}, extra, { pax: a.pax, routes: a.routes, params: Object.assign({}, extra.params || {}, a.params), vehicles: sc.autoDimensionar ? [] : a.vehicles }));
    let ctx = mk(); let trips = E.trips(ctx);
    if (sc.autoDimensionar) { a.routes.forEach(r => { r._capOverride = true; }); E.autoSize(a.routes, trips); ctx = mk(); trips = E.trips(ctx); }
    const res = { sc, trips, ctx, global: E.globalStats(trips), fleet: E.fleet(trips), stats: E.routeStats(trips), moved: a.moved, routes: a.routes, pax: a.pax };
    res.check = E.checkScenario(res, extra);
    return res;
  };

  /* ---------- Financeiro ---------- */
  E.finance = (base, prop) => {
    const c = prm().custo; const dias = c.diasMes || 30; const per = prm().diasCal || 28;
    const vRed = Math.max(0, base.fleet.curMax - prop.fleet.minMax);
    const viagensRed = Math.max(0, (base.global.veicViagem - prop.global.veicViagem)) * dias / per;
    const kmMes = (trips) => U.sum(trips.map(t => t.veic * ((P().routes.find(r => r.codigo === t.rota) || {}).kmViagem || 0))) * dias / per;
    const kmRed = Math.max(0, kmMes(base.trips) - kmMes(prop.trips));
    let bruto = 0;
    if (c.modelo === 'veiculo') bruto = vRed * c.veiculoMes;
    else if (c.modelo === 'viagem') bruto = viagensRed * c.viagem;
    else if (c.modelo === 'km') bruto = kmRed * c.km;
    else bruto = vRed * c.veiculoMes + viagensRed * c.viagem + kmRed * c.km;
    const mensal = bruto * c.evitavelPct; const anual = mensal * 12;
    const custoAtualMes = c.modelo === 'veiculo' ? base.fleet.curMax * c.veiculoMes : c.modelo === 'viagem' ? base.global.veicViagem * dias / per * c.viagem : c.modelo === 'km' ? kmMes(base.trips) * c.km : base.fleet.curMax * c.veiculoMes + base.global.veicViagem * dias / per * c.viagem + kmMes(base.trips) * c.km;
    return { vRed, viagensRed, kmRed, bruto, mensal, anual, payback: mensal > 0 ? c.implantacao / mensal : null, roi: c.implantacao > 0 ? (anual - c.implantacao) / c.implantacao : null, custoAtualMes, pctRed: custoAtualMes ? mensal / custoAtualMes : null,
      custoPax: custoAtualMes && base.global.dem ? custoAtualMes / (base.global.dem * dias / per) : null };
  };

  /* ---------- Qualidade dos dados ---------- */
  E.quality = () => {
    const p = P(), pr = prm(); const pax = p.passengers;
    const codes = new Set(p.routes.map(r => r.codigo)); const stopRoutes = new Set(p.stops.map(s => s.rotaId));
    const issues = [];
    const add = (tipo, gravidade, ids, desc) => { if (ids.length) issues.push({ tipo, gravidade, n: ids.length, ids: ids.slice(0, 2000), desc }); };
    add('ID duplicado', 'Alta', pax.filter(x => String(x.id).includes('#')).map(x => x.id), 'Mesmo ID aparece mais de uma vez na mesma planilha (registro extra guardado com sufixo #).');
    add('ID provisório', 'Média', pax.filter(x => String(x.id).startsWith('P-SEMID')).map(x => x.id), 'Linha sem ID na origem.');
    add('Sem turma', 'Alta', pax.filter(x => !x.turma).map(x => x.id), 'Não entra na escala 2×2.');
    add('Turma fora do padrão', 'Média', pax.filter(x => x.turma && !['A', 'B', 'C', 'D', 'ADM'].includes(x.turma)).map(x => x.id), 'Valor de turma não reconhecido.');
    add('Jornada × turma divergente', 'Média', pax.filter(x => x.jornadaCat === 'ADM' && ['A', 'B', 'C', 'D'].includes(x.turma)).map(x => x.id), 'Jornada administrativa com turma de turno.');
    add('Sem rota de ida', 'Média', pax.filter(x => !x.rotaIda).map(x => x.id), '');
    add('Sem rota de retorno', 'Alta', pax.filter(x => !x.rotaRetorno).map(x => x.id), '');
    add('Rota sem paradas no rotograma', 'Média', p.routes.filter(r => !stopRoutes.has(r.codigo) && (r.grupo === pr.escopo || r.grupo === pr.grupoInfluencia)).map(r => r.codigo), 'Rota citada no cadastro, mas ausente no rotograma.');
    add('Status pendente', 'Média', pax.filter(x => E.statusCat(x) === 'Pendente').map(x => x.id), 'Estado de emprego ausente ou não classificado — não excluído automaticamente.');
    add('Status excluído', 'Baixa', pax.filter(x => E.statusCat(x) === 'Excluído').map(x => x.id), 'Classificado como desligado/inativo.');
    add('Sem coordenada (pessoa)', 'Baixa', pax.filter(x => !U.validCoord(x.lat, x.lon)).map(x => x.id), 'Necessário só para análises territoriais.');
    add('Parada sem coordenada', 'Baixa', p.stops.filter(s => !E.stopCoord(s)).map(s => s.id), '');
    add('Parada sem agrupamento físico', 'Baixa', p.stops.filter(s => !s.grupoId).map(s => s.id), 'Ocorrência do rotograma ainda não ligada a um ponto físico.');
    add('Ponto de embarque não encontrado', 'Média', pax.filter(x => x.pontoId && !p.stops.some(s => s.id === x.pontoId || s.grupoId === x.pontoId)).map(x => x.id), 'Ponto informado não corresponde a ID de parada.');
    // nota por rota (0-1)
    const qr = new Map();
    p.routes.forEach(r => {
      const ps = pax.filter(x => x.rotaRetorno === r.codigo || x.rotaIda === r.codigo); if (!ps.length) { qr.set(r.codigo, stopRoutes.has(r.codigo) ? 0.7 : 0.3); return; }
      const bad = ps.filter(x => !x.turma || E.statusCat(x) === 'Pendente' || String(x.id).includes('#')).length / ps.length;
      let q = 1 - bad; if (!stopRoutes.has(r.codigo)) q -= 0.2; if (!p.occupancy.some(o => o.rota === r.codigo)) q -= 0.1;
      qr.set(r.codigo, Math.max(0, Math.min(1, q)));
    });
    return { issues, porRota: qr };
  };

  /* ---------- Inventário de dados ---------- */
  E.inventory = () => {
    const p = P(), pr = prm(); const has = (n) => n > 0;
    const pax = p.passengers;
    const st = (ok, part) => ok ? 'Disponível' : (part ? 'Disponível parcialmente' : 'Ausente');
    const f = (fn) => pax.filter(fn).length;
    const r = (inf, fonte, fin, disp, conf, prio, mod) => ({ inf, fonte, fin, disp, conf, prio, mod });
    const tot = pax.length || 1;
    return [
      r('Cadastro de passageiros (IDs)', 'Cadastro', 'Demanda', st(has(pax.length)), pax.length ? 'Média' : '—', 'Alta', '01'),
      r('Rotas de ida e retorno', 'Cadastro', 'Demanda / ROP×TN', st(f(x => x.rotaIda && x.rotaRetorno) === tot && pax.length, f(x => x.rotaRetorno) > 0), 'Média', 'Alta', '01'),
      r('Turmas', 'Cadastro', 'Escala 2×2', st(f(x => x.turma) === tot && pax.length, f(x => x.turma) > 0), 'Média', 'Alta', '01'),
      r('Jornada (turno × ADM)', 'Cadastro', 'Regra ROP/TN', st(f(x => x.jornadaCat) === tot && pax.length, f(x => x.jornadaCat) > 0), 'Média', 'Alta', '01'),
      r('Estado de emprego', 'Cadastro', 'Bases confirmada/provável', st(f(x => x.status) === tot && pax.length, f(x => x.status) > 0), 'Baixa', 'Alta', '01'),
      r('Rotograma (paradas)', 'Rotograma', 'Território', st(has(p.stops.length)), 'Média', 'Alta', '04'),
      r('Pontos físicos agrupados', 'Derivável', 'Território', st(p.stops.length && p.stops.every(s => s.grupoId), p.stops.some(s => s.grupoId)), 'Depende de validação', 'Média', '04'),
      r('Coordenadas de pessoas', 'Coordenadas', 'Agrupamento lat/long', st(f(x => U.validCoord(x.lat, x.lon)) === tot && pax.length, f(x => U.validCoord(x.lat, x.lon)) > 0), 'Validar', 'Média', '04'),
      r('Coordenadas de paradas', 'Coordenadas/Rotograma', 'Cobertura', st(p.stops.length && p.stops.every(s => E.stopCoord(s)), p.stops.some(s => E.stopCoord(s))), 'Validar', 'Média', '04'),
      r('Data de referência da escala', 'Parâmetro', 'Calendário', pr.refConfirmada ? 'Disponível' : 'Dependente de confirmação operacional', pr.refConfirmada ? 'Alta' : 'Hipótese', 'Alta', '01'),
      r('Frota efetiva por rota e viagem', 'Frota', 'Capacidade', st(has(p.vehicles.length)) === 'Ausente' ? 'Ausente (usando premissa)' : 'Disponível', p.vehicles.length ? 'Média' : 'Hipótese', 'Alta', '02'),
      r('Capacidade real de cada veículo', 'Frota', 'Capacidade', p.vehicles.length ? 'Disponível' : 'Ausente (48 lugares hipotético)', p.vehicles.length ? 'Média' : 'Hipótese', 'Alta', '02'),
      r('Base de ocupação / embarques', 'Ocupação', 'Demanda efetiva', st(has(p.occupancy.length)), p.occupancy.length ? 'Média' : '—', 'Alta', '01/03'),
      r('Feriados', 'Parâmetro', 'Calendário', pr.feriados.length ? 'Disponível' : 'Dependente de confirmação operacional', '—', 'Média', '01'),
      r('Tempos reais de percurso', '—', 'Validação', 'Ausente', '—', 'Média', '05'),
      r('Limites aceitáveis de deslocamento', 'Parâmetro', 'Validação', 'Dependente de confirmação operacional', 'Hipótese (' + pr.raioCobertura + ' m)', 'Média', '04/05'),
      r('Km por viagem', 'Rotas', 'Financeiro', p.routes.some(x => x.kmViagem > 0) ? 'Disponível parcialmente' : 'Ausente', '—', 'Média', '06'),
      r('Custos e modelo de remuneração', 'Contrato', 'Financeiro', pr.custo.veiculoMes || pr.custo.km || pr.custo.viagem ? 'Disponível, mas não validado' : 'Ausente', '—', 'Alta', '06')
    ];
  };

  return E;
})();

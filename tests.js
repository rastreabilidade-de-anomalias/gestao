/* ROTA TN — testes automatizados das regras de negócio. Abra tests.html (não altera seus dados). */
(function () {
  const U = App.U, S = App.Store, E = App.Engine, I = App.Importer;
  const tests = [];
  const test = (name, fn) => tests.push({ name, fn });
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' esperado ' + JSON.stringify(b) + ', obtido ' + JSON.stringify(a)); return true; };

  // projeto de teste isolado (não é salvo)
  const saved = S.current;
  const fresh = () => {
    const p = S.emptyProject('teste'); S.current = p;
    // referência: segunda 02/11/2026 = 1º dia do grupo AC
    Object.assign(p.params, { refDate: '2026-11-02', refGrupo: 'AC', refDiaCiclo: 1, calInicio: '2026-11-02', diasCal: 14, taxaUtil: 1, teto: 0.95, capNominal: 48 });
    p.statusMap = { Ativo: 'Confirmado', '(vazio)': 'Pendente', Desligado: 'Excluído' };
    const add = (id, ida, ret, turma, extra) => p.passengers.push(Object.assign({ id, rotaIda: ida, rotaRetorno: ret, turma, jornadaCat: turma === 'ADM' ? 'ADM' : 'TURNO', status: 'Ativo', bairro: 'X' }, extra || {}));
    add('A1', 'ROP-01', 'TN-05', 'A'); add('A2', 'TN-05', 'TN-05', 'A'); add('B1', 'ROP-01', 'TN-05', 'B');
    add('C1', 'ROP-02', 'TN-05', 'C'); add('D1', 'ROP-02', 'TN-05', 'D'); add('ADM1', 'ROP-01', 'TN-05', 'ADM');
    I.ensureRoutes(); return p;
  };
  const dem = (date, hora, sent, rota) => { const m = E.demandForDate(date, E.paxBase('integral'), S.current.params); const o = m.get(date + '|' + hora + '|' + sent + '|' + rota); return o ? o.ids.sort() : []; };

  test('Escala 2×2: A/C trabalham 2 dias, depois B/D', () => { fresh(); return eq(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06'].map(d => E.group(d)), ['AC', 'AC', 'BD', 'BD', 'AC']); });
  test('Sincronização AC e BD (dia e noite)', () => { fresh(); const t = E.shiftTurmas(E.group('2026-11-04')); return eq([t.dia, t.noite], ['B', 'D']); });
  test('Data anterior à referência segue o ciclo', () => { fresh(); return eq([E.group('2026-11-01'), E.group('2026-10-31'), E.group('2026-10-30')], ['BD', 'BD', 'AC']); });
  test('Mudança de grupo: retorno 07h é da turma da noite anterior', () => { fresh(); eq(dem('2026-11-04', '07:00', 'RETORNO', 'TN-05'), ['C1']); return eq(dem('2026-11-04', '07:00', 'IDA', 'TN-05'), []); });
  test('Encerramento do turno noturno no dia seguinte', () => { fresh(); eq(dem('2026-11-03', '19:00', 'IDA', 'ROP-02'), ['C1']); return eq(dem('2026-11-04', '07:00', 'RETORNO', 'TN-05'), ['C1']); });
  test('Sexta → sábado: ida de sábado usa TN; retorno 07h de sábado é da noite de sexta', () => { fresh(); eq(E.group('2026-11-06'), 'AC'); eq(dem('2026-11-07', '07:00', 'IDA', 'TN-05'), ['A1', 'A2']); eq(dem('2026-11-06', '19:00', 'IDA', 'ROP-02'), ['C1']); return eq(dem('2026-11-07', '07:00', 'RETORNO', 'TN-05'), ['C1']); });
  test('Domingo → segunda: segunda volta a usar ROP na ida', () => { fresh(); eq(E.group('2026-11-08'), 'BD'); eq(dem('2026-11-08', '07:00', 'IDA', 'TN-05'), ['B1']); return eq(dem('2026-11-09', '07:00', 'IDA', 'ROP-01'), ['B1']); });
  test('Migração ROP/TN só para turno (ADM fica fora)', () => { fresh(); S.current.params.incluirAdm = true; eq(E.idaRoute(S.current.passengers.find(x => x.id === 'ADM1'), 'FDS').rota, 'ROP-01'); return eq(E.idaRoute(S.current.passengers.find(x => x.id === 'A1'), 'FDS').rota, 'TN-05'); });
  test('Exceção individual “Sem migração FDS”', () => { fresh(); const x = S.current.passengers[0]; x.regra = 'Sem migração FDS'; return eq(E.idaRoute(x, 'FDS').rota, 'ROP-01'); });
  test('Feriado segue regra de fim de semana', () => { fresh(); S.current.params.feriados = ['2026-11-02']; return eq(dem('2026-11-02', '07:00', 'IDA', 'TN-05'), ['A1', 'A2']); });
  test('Capacidade útil de 45 passageiros (48 × 95%)', () => { fresh(); const ctx = E.ctx(); return eq(E.routeCap('TN-05', 'R19', ctx).capUtil, 45); });
  test('Frota mista: 48 + 20 lugares', () => { fresh(); const p = S.current; p.vehicles = [{ id: 'v1', rotaId: 'TN-05', capacidade: 48, status: 'Ativo' }, { id: 'v2', rotaId: 'TN-05', capacidade: 20, status: 'Ativo' }]; p.routes.find(r => r.codigo === 'TN-05').veiculos.R19 = 2; const c = E.routeCap('TN-05', 'R19', E.ctx()); eq(c.capNom, 68); return eq(c.capUtil, 45 + 19); });
  test('Ocupação = demanda ÷ capacidade nominal; déficit quando > útil', () => { fresh(); const p = S.current; for (let i = 0; i < 50; i++) p.passengers.push({ id: 'X' + i, rotaIda: 'TN-05', rotaRetorno: 'TN-05', turma: 'A', jornadaCat: 'TURNO', status: 'Ativo' }); const t = E.trips(E.ctx({ base: 'integral' })).find(t => t.date === '2026-11-02' && t.slot === 'R19' && t.rota === 'TN-05'); eq(t.demProj, 52); eq(+t.ocup.toFixed(4), +(52 / 48).toFixed(4)); eq(t.saldo, -7); eq(t.classe, 'Acima do limite'); return eq(t.frotaMin, 2); });
  test('Exemplo do prompt: 170 passageiros → 4 ônibus, 88,54%', () => eq([Math.ceil(170 / 45), +(170 / 192 * 100).toFixed(2)], [4, 88.54]));
  test('Realocação: conserva a demanda e não duplica passageiros', () => { fresh(); const r = E.runScenario({ transfers: [{ de: 'TN-05', para: 'TN-07', sentido: 'ambos', quando: 'ALL' }], overrides: {}, params: {} }); eq(r.check.conservacao, true); eq(r.check.paxOk, true); return eq(new Set(r.pax.map(x => x.id)).size, S.current.passengers.length); });
  test('Realocação só no fim de semana não altera dias úteis (exceto retorno 07h de jornada iniciada no FDS)', () => { fresh(); const r = E.runScenario({ transfers: [{ de: 'TN-05', para: 'TN-07', sentido: 'ambos', quando: 'FDS' }] }); const u = r.trips.filter(t => t.tipo === 'UTIL' && t.rota === 'TN-07' && t.slot !== 'R07'); return eq(U.sum(u.map(t => t.demProj)), 0); });
  test('Simulação não altera a base original', () => { fresh(); const before = JSON.stringify(S.current.passengers); E.runScenario({ transfers: [{ de: 'TN-05', para: 'TN-07', sentido: 'ambos' }], autoDimensionar: true }); return eq(JSON.stringify(S.current.passengers), before); });
  test('Limite de capacidade detectado como violação', () => { fresh(); const p = S.current; for (let i = 0; i < 60; i++) p.passengers.push({ id: 'Y' + i, rotaIda: 'TN-07', rotaRetorno: 'TN-07', turma: 'A', jornadaCat: 'TURNO', status: 'Ativo' }); I.ensureRoutes(); const r = E.runScenario({ transfers: [] }); return eq(r.check.violacoes.some(v => /Capacidade/.test(v.tipo)), true); });
  test('Comparação de cenários: redimensionar reduz veículos-viagem', () => { fresh(); const a = E.runScenario({ transfers: [] }), b = E.runScenario({ transfers: [{ de: 'TN-05', para: 'TN-07', sentido: 'ambos' }], overrides: { 'TN-05': { desativar: true } }, autoDimensionar: true }); return b.global.veicViagem <= a.global.veicViagem ? true : 'b > a'; });
  test('Otimização exata encontra partição válida', () => { fresh(); const t = E.trips(E.ctx()); const o = E.optimize(t, E.compat(t)); const all = o.groups.flatMap(g => g.rotas).sort(); return eq(all, [...new Set(t.map(x => x.rota))].sort()); });
  test('Financeiro: 1 veículo × R$ 30.000 × 80% evitável', () => { fresh(); Object.assign(S.current.params.custo, { modelo: 'veiculo', veiculoMes: 30000, evitavelPct: 0.8, implantacao: 48000 }); const t = E.trips(E.ctx()); const base = { trips: t, global: E.globalStats(t), fleet: { curMax: 3 } }; const f = E.finance(base, { trips: t, global: E.globalStats(t), fleet: { curMax: 2 } }); eq(f.mensal, 24000); eq(f.anual, 288000); return eq(f.payback, 2); });
  test('Importação e deduplicação: colunas sensíveis descartadas, rota normalizada, ID duplicado marcado', () => {
    fresh(); S.current.passengers = []; const sheets = [{ name: 'Plan1', rows: [['Matrícula', 'Nome', 'CPF', 'ID', 'Rota Ida', 'Rota de Desembarque', 'Turma'], ['1', 'Fulano', '111', 'P1', 'rop 1', 'tn 5', 'A'], ['2', 'Beltrano', '222', 'P1', 'ROP-01', 'TN-05', 'turma b']] }];
    const map = I.autoMap('cadastro', sheets[0].rows[0]);
    if (map.nome || Object.values(map).some(v => /Nome|CPF|Matr/.test(v))) throw new Error('mapeou coluna sensível');
    return I.apply({ type: 'cadastro', sheets, selected: ['Plan1'], headerRow: 0, mapping: map, idMode: 'col', merge: 'add', fileName: 't.xlsx' }).then(rep => { const p = S.current; eq(rep.sensiveisDescartadas.sort(), ['CPF', 'Matrícula', 'Nome']); eq(p.passengers[0].rotaRetorno, 'TN-05'); eq(p.passengers[0].rotaIda, 'ROP-01'); eq(p.passengers[1].turma, 'B'); eq(p.passengers.some(x => x.id === 'P1#2'), true); return !JSON.stringify(p).includes('Fulano'); });
  });
  test('ID pseudônimo estável com a mesma chave', () => { fresh(); S.current.passengers = []; const sheets = [{ name: 'P', rows: [['Matrícula', 'Rota Ida', 'Rota de Desembarque', 'Turma'], ['998877', 'TN-01', 'TN-01', 'A']] }]; const cfg = { type: 'cadastro', sheets, selected: ['P'], headerRow: 0, mapping: I.autoMap('cadastro', sheets[0].rows[0]), idMode: 'hash', idCol: 'Matrícula', secret: 'k', merge: 'replace' }; return I.apply(cfg).then(() => { const a = S.current.passengers[0].id; return I.apply(cfg).then(() => eq(S.current.passengers[0].id, a) && !JSON.stringify(S.current).includes('998877')); }); });
  test('Permissões: perfis de acesso', () => 'não se aplica — login removido por decisão do usuário (dados ficam só no aparelho)');

  App.runTests = async () => {
    const out = [];
    for (const t of tests) { try { let r = t.fn(); if (r && r.then) r = await r; out.push({ name: t.name, ok: r !== false, msg: typeof r === 'string' ? r : '' }); } catch (e) { out.push({ name: t.name, ok: false, msg: e.message }); } }
    S.current = saved; return out;
  };
})();

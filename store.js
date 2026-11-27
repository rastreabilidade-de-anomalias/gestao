/* ROTA TN — armazenamento local (IndexedDB) e estado do projeto */
App.Store = (function () {
  const U = App.U;
  const DB_NAME = 'rotatn_db', DB_VER = 2;
  let db = null;
  const S = {};

  S.defaultParams = () => ({
    escopo: 'TN',                 // grupo de rotas em análise
    base: 'provavel',             // base de passageiros usada nas análises
    pendenteNaProvavel: true,     // pendentes entram na base provável (não excluir automaticamente)
    usarTaxaReal: false,          // usar taxa real (ocupação/cadastro) no risco de lotação
    refConfirmada: false,         // data de referência da escala confirmada pela operação?
    grupoInfluencia: 'ROP',       // grupo cuja ida migra no fim de semana
    regraFds: true,               // aplica regra ROP→TN no fim de semana
    capNominal: 48,
    teto: 0.95,
    ocupRef: 0.70,
    taxaUtil: 1.0,                // taxa hipotética de utilização (demanda projetada)
    alfaRisco: 0.05,              // risco aceitável de lotação
    refDate: U.ymd(new Date()),   // data de referência da escala
    refGrupo: 'AC',               // grupo trabalhando na data de referência
    refDiaCiclo: 1,               // 1º ou 2º dia do bloco de 2 dias
    diasCal: 28,
    calInicio: U.ymd(new Date()),
    fds: [0, 6],
    feriados: [],                 // lista YYYY-MM-DD
    feriadoComoFds: true,
    horaDia: '07:00', horaNoite: '19:00',
    incluirAdm: false, admIda: '07:00', admVolta: '17:00',
    compartilharMesmoHorario: true, // mesmo ônibus faz entrada e retorno no mesmo horário
    raioCluster: 300,             // m — agrupamento de pessoas
    raioCobertura: 500,           // m — distância aceitável até a parada
    simTextoMin: 0.6,             // similaridade mínima de texto para agrupar paradas
    exigirMesmoBairro: true,
    distMaxGrupo: 150,            // m — distância máxima para mesmo ponto físico (se houver coordenada)
    ocupBaixa: 0.60, ocupAlta: 0.9375, faixaInter: 0.80, faixaAdequada: 0.90,
    proxMax: 5000,                // m — distância entre centros em que a proximidade vira 0
    limiteImpacto: 0,             // m — desvio máximo aceito (0 = sem limite)
    optMaxGrupo: 3, optMinIdx: 0.10,
    pesos: { bairro: 0.15, via: 0.15, ponto: 0.20, cluster: 0.15, proximidade: 0.15, capacidade: 0.20 },
    custo: { modelo: 'veiculo', veiculoMes: 0, km: 0, viagem: 0, contratoFixo: 0, evitavelPct: 1.0, implantacao: 0, diasMes: 30 }
  });

  S.emptyProject = (name) => ({
    id: U.uid('PRJ'), name: name || 'Projeto TN', created: new Date().toISOString(), updated: new Date().toISOString(),
    params: S.defaultParams(),
    sources: [],
    passengers: [],   // {id, rotaIda, rotaRetorno, turma, jornada, status, bairro, pontoId, lat, lon, empresa, obs, src}
    routes: [],       // {id, codigo, grupo, destino, status, cor, veiculos:{I07,R07,I19,R19}, capacidade, kmViagem, obs}
    stops: [],        // {id, rotaId, seq, bairro, via, endereco, referencia, horario, sentido, lat, lon, grupoId, src}
    stopGroups: [],   // {id, nome, bairro, lat, lon, status}
    vehicles: [],     // {id, rotaId, capacidade, tipo, custoMes, status}
    costs: [],        // {id, item, tipo, valor, periodo, evitavel}
    demo: false,
    occupancy: [],    // {id, data, rota, horario, sentido, passageiros, capacidade}
    statusMap: {},    // valor original de status -> Confirmado | Provável | Pendente | Excluído
    scenarios: [],    // {id, nome, transfers:[{de, para, turma, sentido, qtd}], overrides:{}}
    actions: [],      // plano de ação
    a3: { contexto: '', condicao: '', objetivo: '', causas: '', contramedidas: '', verificacao: '', padronizacao: '' },
    decisions: {},    // rota -> {decisao, risco, status, obs}
    log: []
  });

  S.current = null;

  S.open = () => new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('IndexedDB indisponível'));
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => { const d = r.result; ['projects', 'versions', 'raw'].forEach(n => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: 'id' }); }); if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); };
    r.onsuccess = () => { db = r.result; res(db); };
    r.onerror = () => rej(r.error);
  });

  const tx = (store, mode, fn) => new Promise((res, rej) => {
    const t = db.transaction(store, mode); const st = t.objectStore(store); let out;
    const r = fn(st); if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error);
  });

  S.listProjects = () => tx('projects', 'readonly', st => st.getAll()).then(a => (a || []).map(p => ({ id: p.id, name: p.name, updated: p.updated, n: (p.passengers || []).length })));
  S.load = (id) => tx('projects', 'readonly', st => st.get(id)).then(p => { if (p) { S.current = S.migrate(p); } return S.current; });
  S.migrate = (p) => {
    const base = S.emptyProject(p.name);
    Object.keys(base).forEach(k => { if (p[k] == null) p[k] = base[k]; });
    p.params = Object.assign(S.defaultParams(), p.params || {});
    p.params.pesos = Object.assign(S.defaultParams().pesos, (p.params || {}).pesos || {});
    p.params.custo = Object.assign(S.defaultParams().custo, (p.params || {}).custo || {});
    return p;
  };
  let saveTimer = null;
  S.save = (immediate) => {
    if (!S.current) return Promise.resolve();
    S.current.updated = new Date().toISOString();
    const doit = () => tx('projects', 'readwrite', st => st.put(S.current)).then(() => tx('kv', 'readwrite', st => st.put(S.current.id, 'last'))).then(() => { const el = document.getElementById('saveState'); if (el) el.textContent = 'Salvo ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); });
    clearTimeout(saveTimer);
    if (immediate) return doit();
    return new Promise(res => { saveTimer = setTimeout(() => doit().then(res), 400); });
  };
  S.peekDemo = (id) => tx('projects', 'readonly', st => st.get(id)).then(p => !!(p && p.demo));
  S.lastId = () => tx('kv', 'readonly', st => st.get('last'));
  S.remove = (id) => tx('projects', 'readwrite', st => st.delete(id));
  S.create = (name) => { S.current = S.emptyProject(name); return S.save(true).then(() => S.current); };
  S.duplicate = () => { const c = JSON.parse(JSON.stringify(S.current)); c.id = U.uid('PRJ'); c.name = S.current.name + ' (cópia)'; S.current = c; return S.save(true); };

  S.log = (entity, id, field, oldV, newV) => {
    const p = S.current; if (!p) return;
    p.log.push({ ts: new Date().toISOString(), entity, id, field, old: oldV, new: newV });
    if (p.log.length > 5000) p.log.splice(0, p.log.length - 5000);
  };

  /* Versões da base (instantâneo antes de cada importação) e dados originais das fontes */
  S.snapshot = async (label) => {
    const p = S.current; if (!p) return;
    const v = { id: U.uid('VER'), projId: p.id, ts: new Date().toISOString(), label, n: p.passengers.length, data: JSON.stringify(p) };
    await tx('versions', 'readwrite', st => st.put(v));
    const all = (await tx('versions', 'readonly', st => st.getAll())).filter(x => x.projId === p.id).sort((a, b) => b.ts.localeCompare(a.ts));
    for (const old of all.slice(12)) await tx('versions', 'readwrite', st => st.delete(old.id));
  };
  S.listVersions = async () => ((await tx('versions', 'readonly', st => st.getAll())) || []).filter(x => S.current && x.projId === S.current.id).sort((a, b) => b.ts.localeCompare(a.ts)).map(v => ({ id: v.id, ts: v.ts, label: v.label, n: v.n }));
  S.restoreVersion = async (id) => {
    const v = await tx('versions', 'readonly', st => st.get(id)); if (!v) throw new Error('Versão não encontrada');
    await S.snapshot('Antes de restaurar ' + new Date(v.ts).toLocaleString('pt-BR'));
    S.current = S.migrate(JSON.parse(v.data)); S.log('versão', id, 'restauração', '', v.label); return S.save(true);
  };
  S.saveRaw = (srcId, headers, rows) => tx('raw', 'readwrite', st => st.put({ id: srcId, headers, rows }));
  S.getRaw = (srcId) => tx('raw', 'readonly', st => st.get(srcId));

  S.exportBackup = () => {
    const p = S.current; const name = 'backup_' + U.clean(p.name).replace(/ /g, '_') + '_' + U.ymd(new Date()) + '.json';
    U.download(name, JSON.stringify({ app: 'ROTA-TN', v: 1, project: p }), 'application/json');
  };
  S.importBackup = (file) => file.text().then(t => {
    const j = JSON.parse(t); const p = j.project || j;
    if (!p.passengers || !p.params) throw new Error('Arquivo de backup inválido');
    p.id = p.id || U.uid('PRJ'); S.current = S.migrate(p); return S.save(true).then(() => S.current);
  });

  return S;
})();

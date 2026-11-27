/* ROTA TN — base DEMONSTRATIVA (dados fictícios, nunca misturados com dados reais) */
App.Demo = (function () {
  const U = App.U, S = App.Store, I = App.Importer, E = App.Engine;
  // gerador pseudoaleatório com semente, para a demonstração ser sempre igual
  const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

  const create = () => {
    const r = rng(20261127); const pick = (a) => a[Math.floor(r() * a.length)]; const gauss = () => (r() + r() + r() - 1.5) / 1.5;
    const p = S.emptyProject('DEMONSTRAÇÃO — dados fictícios'); p.demo = true;
    const today = U.ymd(new Date());
    p.params.refDate = today; p.params.calInicio = today;
    const tns = ['TN-01', 'TN-02', 'TN-03', 'TN-04', 'TN-05', 'TN-07', 'TN-08', 'TN-09', 'TN-10', 'TN-11', 'TN-12', 'TN-13', 'TN-15'];
    // formato inspirado na matriz preliminar do projeto (NÃO auditada) — apenas para demonstrar o funcionamento
    const shape = { 'TN-01': [58, 53, 35, 32], 'TN-02': [26, 18, 24, 12], 'TN-03': [18, 35, 16, 22], 'TN-04': [20, 19, 14, 9], 'TN-05': [27, 27, 12, 19], 'TN-07': [32, 39, 15, 18], 'TN-08': [39, 29, 26, 20], 'TN-09': [33, 27, 18, 27], 'TN-10': [46, 23, 35, 21], 'TN-11': [18, 18, 10, 9], 'TN-12': [24, 14, 18, 14], 'TN-13': [26, 31, 15, 23], 'TN-15': [80, 68, 41, 42] };
    const bairros = ['Cohatrac', 'Anil', 'Cidade Operária', 'Maiobão', 'Vinhais', 'Turu', 'São Cristóvão', 'Coroadinho', 'Bequimão', 'Cohab', 'Vila Embratel', 'Sá Viana', 'Anjo da Guarda', 'Jardim São Cristóvão', 'Forquilha', 'Cohama'];
    const vias = ['Av. Jerônimo de Albuquerque', 'Av. Guajajaras', 'Av. dos Africanos', 'Av. Daniel de La Touche', 'Rua 10', 'Rua 25', 'Av. Principal', 'Estrada da Vitória', 'Av. Lourenço Vieira da Silva', 'BR-135'];
    const refs = ['Em frente ao mercado', 'Próx. à praça', 'Esquina com a escola', 'Ponto da farmácia', 'Em frente à igreja', 'Próx. ao posto', 'Terminal'];
    const ctr = {}; tns.forEach((t, i) => { const a = (i / tns.length) * Math.PI * 2; ctr[t] = [-2.55 + Math.sin(a) * 0.045, -44.24 + Math.cos(a) * 0.05]; });
    // paradas fictícias (coordenadas fictícias, marcadas como demonstração)
    tns.forEach((t, i) => {
      const bs = [pick(bairros), pick(bairros), pick(bairros)]; const c = ctr[t];
      for (let s = 1; s <= 10 + Math.floor(r() * 6); s++) {
        const near = i > 0 && s <= 2 ? ctr[tns[i - 1]] : c; // primeiras paradas perto da rota vizinha (sobreposição)
        p.stops.push({ id: 'PT-' + U.pad(p.stops.length + 1, 5), rotaId: t, seq: s, bairro: s <= 2 && i > 0 ? p.stops.find(x => x.rotaId === tns[i - 1] && x.seq === 1).bairro : bs[s % 3], via: pick(vias), endereco: '', referencia: pick(refs), horario: '05:' + U.pad(10 + s * 3, 2), sentido: 'IDA', destino: 'Usina', lat: +(near[0] + gauss() * 0.012).toFixed(6), lon: +(near[1] + gauss() * 0.012).toFixed(6), grupoId: '', src: 'demo' });
      }
    });
    E.normalizeStops && (S.current = p, E.normalizeStops());
    const rops = ['ROP-01', 'ROP-02', 'ROP-03', 'ROP-04', 'ROP-05', 'ROP-06'];
    let n = 0; const status = ['ACTIVE', 'ACTIVE', 'ACTIVE', 'ACTIVE', 'ACTIVE', 'ACTIVE', '', '', 'Desligado'];
    tns.forEach(t => {
      const st = p.stops.filter(x => x.rotaId === t);
      ['A', 'B', 'C', 'D'].forEach((tu, k) => {
        for (let i = 0; i < shape[t][k]; i++) {
          n++; const s0 = pick(st);
          const viaRop = r() < 0.5; const adm = r() < 0.06; const turma = adm ? 'ADM' : (r() < 0.012 ? '' : tu);
          p.passengers.push({ id: 'DEMO-' + U.pad(n, 5), rotaIda: viaRop ? pick(rops) : t, rotaRetorno: t, turma, jornada: adm ? 'ADM 08:00 às 17:00' : (['A', 'B'].includes(tu) ? 'Turno 07:00 às 19:00' : 'Turno 19:00 às 07:00'), jornadaCat: adm ? 'ADM' : 'TURNO', status: pick(status), bairro: s0.bairro, bairroNorm: U.normAddr(s0.bairro), pontoId: r() < 0.7 ? s0.id : '', lat: +(s0.lat + gauss() * 0.004).toFixed(6), lon: +(s0.lon + gauss() * 0.004).toFixed(6), empresa: 'Demo', obs: '', src: 'demo' });
        }
      });
    });
    // alguns duplicados para a auditoria
    for (let i = 0; i < 6; i++) { const x = Object.assign({}, p.passengers[i * 37]); x.id = x.id + '#2'; x.dup = x.id; p.passengers.push(x); }
    p.passengers.forEach(x => { const k = x.status || '(vazio)'; if (!(k in p.statusMap)) p.statusMap[k] = I.guessStatusCat(k); });
    S.current = p; I.ensureRoutes();
    // frota fictícia: 1 ônibus de 48 por TN; TN-15 com 2 no retorno 19h; um micro-ônibus de 28 na TN-11
    tns.forEach(t => p.vehicles.push({ id: 'DEMO-V' + t.slice(3), rotaId: t, capacidade: t === 'TN-11' ? 28 : 48, tipo: t === 'TN-11' ? 'Micro-ônibus' : 'Ônibus', custoMes: 32000, status: 'Ativo', src: 'demo' }));
    p.vehicles.push({ id: 'DEMO-V15b', rotaId: 'TN-15', capacidade: 48, tipo: 'Ônibus', custoMes: 32000, status: 'Ativo', src: 'demo' });
    const r15 = p.routes.find(x => x.codigo === 'TN-15'); r15.veiculos.R19 = 2; r15.veiculos.I07 = 2;
    p.routes.forEach(x => { if (x.grupo === 'TN') { x.destino = 'Usina'; x.kmViagem = 25 + Math.round(r() * 20); } });
    // ocupação fictícia: 4 semanas de retorno 19h e ida 07h
    for (let d = -28; d < 0; d++) {
      const date = U.addDays(today, d);
      tns.forEach(t => ['19:00|RETORNO', '07:00|IDA'].forEach(hs => { const [h, sent] = hs.split('|'); const tot = shape[t][0] + shape[t][1]; p.occupancy.push({ id: U.uid('OC'), data: date, rota: t, horario: h, sentido: sent, passageiros: Math.max(0, Math.round((tot / 2) * (0.55 + r() * 0.35))), capacidade: 48, turma: '', pid: '', src: 'demo' }); }));
    }
    p.params.custo = Object.assign(p.params.custo, { modelo: 'veiculo', veiculoMes: 32000, evitavelPct: 0.8, implantacao: 40000 });
    p.sources.push({ id: 'demo', name: 'Base demonstrativa (fictícia)', type: 'demo', file: '', date: new Date().toISOString(), rows: p.passengers.length, merge: 'replace', discarded: [] });
    p.a3.contexto = 'DEMONSTRAÇÃO — dados fictícios para conhecer o sistema. Não usar em decisões.';
    S.log('projeto', p.id, 'criação', '', 'base demonstrativa');
    return p;
  };
  return { create };
})();

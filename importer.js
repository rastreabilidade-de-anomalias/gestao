/* ROTA TN — importação de planilhas com mapeamento de colunas e bloqueio de dados sensíveis */
App.Importer = (function () {
  const U = App.U, S = App.Store;
  const I = {};

  I.TYPES = {
    cadastro: {
      label: 'Cadastro de passageiros (IDs)',
      fields: {
        id: { label: 'ID do usuário', syn: ['id', 'id usuario', 'id_usuario', 'id colaborador', 'codigo', 'cod', 'identificador', 'id passageiro'], req: true },
        rotaIda: { label: 'Rota de ida', syn: ['rota ida', 'rota de ida', 'ida', 'rota embarque', 'embarque', 'linha ida', 'rota entrada'] },
        rotaRetorno: { label: 'Rota de retorno', syn: ['rota retorno', 'rota de retorno', 'retorno', 'volta', 'rota volta', 'desembarque', 'rota desembarque', 'rota de desembarque', 'linha volta', 'rota saida'] },
        turma: { label: 'Turma', syn: ['turma', 'letra', 'equipe', 'grupo turno'] },
        jornada: { label: 'Jornada / horário de trabalho', syn: ['jornada', 'horario de trabalho', 'horario trabalho', 'horario', 'escala', 'regime', 'turno'] },
        status: { label: 'Situação / estado de emprego', syn: ['status', 'situacao', 'estado de emprego', 'estado emprego', 'situacao cadastral', 'employment status', 'ativo'] },
        bairro: { label: 'Bairro', syn: ['bairro', 'localidade', 'regiao'] },
        pontoId: { label: 'Ponto de embarque', syn: ['ponto', 'ponto de embarque', 'ponto embarque', 'parada', 'local embarque', 'ponto referencia'] },
        lat: { label: 'Latitude', syn: ['lat', 'latitude', 'y'] },
        lon: { label: 'Longitude', syn: ['lon', 'lng', 'long', 'longitude', 'x'] },
        empresa: { label: 'Empresa / vínculo', syn: ['empresa', 'vinculo', 'contratada', 'tipo vinculo', 'area', 'gerencia'] },
        obs: { label: 'Observação', syn: ['obs', 'observacao', 'observacoes', 'comentario'] }
      }
    },
    rotograma: {
      label: 'Rotograma (paradas das rotas)',
      fields: {
        rota: { label: 'Rota', syn: ['rota', 'linha', 'codigo rota', 'id rota', 'cod rota'] },
        seq: { label: 'Sequência', syn: ['seq', 'sequencia', 'ordem', 'n', 'no', 'item', 'parada n'] },
        bairro: { label: 'Bairro', syn: ['bairro', 'localidade', 'regiao'] },
        via: { label: 'Rua / avenida / via', syn: ['rua', 'avenida', 'via', 'logradouro', 'rua avenida', 'trajeto', 'itinerario'] },
        endereco: { label: 'Endereço do ponto', syn: ['endereco', 'endereco ponto', 'local', 'ponto', 'parada', 'ponto de parada', 'pontos'] },
        referencia: { label: 'Referência', syn: ['referencia', 'ponto de referencia', 'ref', 'proximo a'] },
        horario: { label: 'Horário programado', syn: ['horario', 'hora', 'horario previsto', 'horario programado', 'saida', 'passagem'] },
        sentido: { label: 'Sentido', syn: ['sentido', 'direcao', 'tipo viagem', 'ida volta'] },
        destino: { label: 'Destino', syn: ['destino', 'chegada', 'portaria', 'unidade'] },
        lat: { label: 'Latitude', syn: ['lat', 'latitude'] },
        lon: { label: 'Longitude', syn: ['lon', 'lng', 'long', 'longitude'] }
      }
    },
    ocupacao: {
      label: 'Base de ocupação / embarques',
      fields: {
        data: { label: 'Data', syn: ['data', 'dia', 'date'] },
        rota: { label: 'Rota', syn: ['rota', 'linha'], req: true },
        horario: { label: 'Horário', syn: ['horario', 'hora', 'viagem'] },
        sentido: { label: 'Sentido', syn: ['sentido', 'direcao', 'tipo'] },
        passageiros: { label: 'Passageiros transportados', syn: ['passageiros', 'qtd', 'quantidade', 'embarques', 'pax', 'ocupacao', 'total'], req: true },
        capacidade: { label: 'Capacidade do veículo', syn: ['capacidade', 'lugares', 'assentos', 'lotacao'] },
        turma: { label: 'Turma', syn: ['turma'] },
        id: { label: 'ID do usuário (se for embarque individual)', syn: ['id', 'id usuario', 'id_usuario'] }
      }
    },
    frota: {
      label: 'Frota / veículos',
      fields: {
        id: { label: 'ID / prefixo do veículo', syn: ['id', 'veiculo', 'prefixo', 'placa', 'carro', 'onibus'] },
        rota: { label: 'Rota', syn: ['rota', 'linha'] },
        capacidade: { label: 'Capacidade (assentos)', syn: ['capacidade', 'lugares', 'assentos', 'lotacao'] },
        tipo: { label: 'Tipo', syn: ['tipo', 'modelo', 'categoria'] },
        custoMes: { label: 'Custo mensal', syn: ['custo', 'custo mensal', 'valor', 'valor mensal', 'preco'] },
        status: { label: 'Status', syn: ['status', 'situacao'] }
      }
    },
    custos: {
      label: 'Custos contratuais',
      fields: {
        item: { label: 'Item (veículo, rota ou contrato)', syn: ['item', 'veiculo', 'rota', 'descricao', 'contrato'], req: true },
        tipo: { label: 'Tipo de custo', syn: ['tipo', 'modalidade', 'base'] },
        valor: { label: 'Valor (R$)', syn: ['valor', 'custo', 'preco', 'total'], req: true },
        periodo: { label: 'Período', syn: ['periodo', 'mes', 'competencia'] },
        evitavel: { label: 'Evitável? (sim/não)', syn: ['evitavel', 'evitável', 'variavel'] }
      }
    },
    coordenadas: {
      label: 'Coordenadas (ID + lat/long)',
      fields: {
        id: { label: 'ID (usuário ou parada)', syn: ['id', 'id usuario', 'id parada', 'codigo'], req: true },
        lat: { label: 'Latitude', syn: ['lat', 'latitude'], req: true },
        lon: { label: 'Longitude', syn: ['lon', 'lng', 'long', 'longitude'], req: true }
      }
    }
  };

  // Colunas que nunca entram no app
  const SENS = /\bnome\b|nome completo|colaborador nome|\bcpf\b|matr|\brg\b|identidade|telefone|celular|\bfone\b|whats|e ?mail|nascimento|\bcep\b|\bpis\b|ctps|salario|\bsexo\b|genero|\bmae\b|\bpai\b/;
  const SENS_CADASTRO_EXTRA = /endereco|logradouro|\brua\b|numero|complemento/;
  I.isSensitive = (header, type) => { const h = U.clean(header); return SENS.test(h) || (type === 'cadastro' && SENS_CADASTRO_EXTRA.test(h)); };

  I.parseFile = async (file) => {
    if (typeof XLSX === 'undefined') throw new Error('Biblioteca de planilhas não carregou (verifique a internet na primeira abertura).');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array', cellDates: false, raw: false });
    return wb.SheetNames.map(name => {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true, blankrows: false });
      return { name, rows };
    }).filter(s => s.rows.length);
  };

  // Encontra a linha de cabeçalho: a linha (entre as 20 primeiras) com mais textos que batem com sinônimos
  I.guessHeader = (rows, type) => {
    const syn = new Set(); Object.values(I.TYPES[type].fields).forEach(f => f.syn.forEach(s => syn.add(s)));
    let best = 0, bestScore = -1;
    for (let r = 0; r < Math.min(20, rows.length); r++) {
      const cells = rows[r].map(c => U.clean(c)).filter(Boolean);
      let sc = 0; cells.forEach(c => { if (syn.has(c)) sc += 3; else if ([...syn].some(s => s.length > 3 && c.includes(s))) sc += 1; });
      sc += cells.filter(c => isNaN(+c)).length * 0.1;
      if (sc > bestScore) { bestScore = sc; best = r; }
    }
    return best;
  };

  I.autoMap = (type, headers) => {
    const map = {}; const used = new Set();
    const H = headers.map(h => U.clean(h));
    Object.entries(I.TYPES[type].fields).forEach(([k, f]) => {
      let idx = H.findIndex((h, i) => !used.has(i) && f.syn.includes(h));
      if (idx < 0) idx = H.findIndex((h, i) => !used.has(i) && h && f.syn.some(s => s.length > 3 && h.includes(s)));
      if (idx >= 0 && !I.isSensitive(headers[idx], type)) { map[k] = headers[idx]; used.add(idx); }
    });
    return map;
  };

  const jornadaCat = (raw, turma) => {
    const j = U.clean(raw);
    if (/adm|comercial|administrativ|horario adm/.test(j)) return 'ADM';
    if (/turno|revez|12 ?h|12x36|2x2|07 00 (a|as|ate) 19|19 00 (a|as|ate) 07|7 (a|as) 19|19 (a|as) 7/.test(j)) return 'TURNO';
    if (/0?8 ?(00)? ?(a|as|ate) ?1[67]|07 30|17 ?00|18 ?00/.test(j)) return 'ADM';
    if (['A', 'B', 'C', 'D'].includes(turma)) return 'TURNO';
    if (turma === 'ADM') return 'ADM';
    return '';
  };
  I.jornadaCat = jornadaCat;

  const normSentido = (v) => {
    const s = U.clean(v);
    if (!s) return '';
    if (/^i|entrada|ida|chegada|vinda/.test(s)) return 'IDA';
    if (/^v|^r|retorno|volta|saida|desembarque/.test(s)) return 'RETORNO';
    return s.toUpperCase();
  };
  I.normSentido = normSentido;

  // cfg: {type, sheets:[{name, rows}], selected:[names], headerRow (-1 auto), mapping, routeFromSheet, ffillRoute, idMode, idCol, secret, merge, sourceName, coordTarget}
  I.apply = async (cfg) => {
    const p = S.current; const type = cfg.type; const out = []; const rep = { lidas: 0, importadas: 0, ignoradas: 0, sensiveisDescartadas: [], avisos: [] };
    const fields = Object.keys(I.TYPES[type].fields);
    for (const sh of cfg.sheets.filter(s => cfg.selected.includes(s.name))) {
      const hr = cfg.headerRow >= 0 ? cfg.headerRow : I.guessHeader(sh.rows, type);
      const headers = (sh.rows[hr] || []).map(h => String(h));
      headers.forEach(h => { if (h && I.isSensitive(h, type) && !rep.sensiveisDescartadas.includes(h)) rep.sensiveisDescartadas.push(h); });
      const idx = {};
      fields.forEach(f => { const name = cfg.mapping[f]; if (!name) return; const i = headers.findIndex(h => U.clean(h) === U.clean(name)); if (i >= 0) idx[f] = i; });
      const idSrcIdx = cfg.idMode === 'hash' ? headers.findIndex(h => U.clean(h) === U.clean(cfg.idCol)) : -1;
      let lastRoute = '';
      const sheetRoute = cfg.routeFromSheet ? U.normRoute(sh.name) : '';
      for (let r = hr + 1; r < sh.rows.length; r++) {
        const row = sh.rows[r]; rep.lidas++;
        if (!row.some(c => String(c).trim() !== '')) { rep.ignoradas++; continue; }
        const o = {}; fields.forEach(f => { if (idx[f] != null) o[f] = row[idx[f]]; });
        if (idSrcIdx >= 0) o.__idsrc = row[idSrcIdx];
        if (type === 'rotograma') {
          let rt = U.normRoute(o.rota);
          if (!rt && cfg.ffillRoute) rt = lastRoute;
          if (!rt && sheetRoute) rt = sheetRoute;
          if (rt) lastRoute = rt; o.rota = rt;
          if (!o.rota || !(o.endereco || o.via || o.bairro || o.referencia)) { rep.ignoradas++; continue; }
        }
        out.push(o);
      }
    }
    rep.validacao = I.validate(type, out);
    if (S.snapshot && typeof indexedDB !== 'undefined') { try { await S.snapshot('Antes de importar ' + (cfg.sourceName || cfg.fileName || type)); } catch (e) { console.warn(e); } }
    // IDs
    if (type === 'cadastro') {
      if (cfg.idMode === 'hash' && !cfg.secret) throw new Error('Informe a chave secreta para gerar IDs pseudônimos.');
      let seq = p.passengers.length;
      for (const o of out) {
        if (cfg.idMode === 'hash') { const v = String(o.__idsrc == null ? '' : o.__idsrc).trim(); o.id = v ? 'P-' + (await U.sha256(cfg.secret + '|' + v)).slice(0, 10).toUpperCase() : ''; }
        else if (cfg.idMode === 'seq') { o.id = 'P-' + U.pad(++seq, 5); }
        else o.id = String(o.id == null ? '' : o.id).trim();
        delete o.__idsrc;
      }
    }
    const src = { id: U.uid('SRC'), name: cfg.sourceName || (cfg.fileName || type), type, file: cfg.fileName || '', date: new Date().toISOString(), rows: out.length, merge: cfg.merge, discarded: rep.sensiveisDescartadas, mapping: cfg.mapping };
    p.sources.push(src);
    if (S.saveRaw && typeof indexedDB !== 'undefined') { try { await S.saveRaw(src.id, fields.filter(f => cfg.mapping[f] || f === 'id'), out.map(o => Object.assign({}, o))); } catch (e) { console.warn(e); } }
    src.validacao = rep.validacao.map(v => v.campo + ': ' + v.problema + ' (' + v.n + ')');
    I['apply_' + type](out, cfg, src, rep);
    I.ensureRoutes();
    S.log('fonte', src.id, 'importação', '', src.name + ' (' + out.length + ' linhas)');
    return rep;
  };

  // Validação de tipos e valores (não altera os dados; gera relatório)
  I.validate = (type, rows) => {
    const res = []; const chk = (campo, problema, fn) => { const bad = rows.map((r, i) => ({ r, i })).filter(o => o.r[campo] != null && String(o.r[campo]).trim() !== '' && fn(o.r[campo])); if (bad.length) res.push({ campo, problema, n: bad.length, exemplos: bad.slice(0, 5).map(o => 'linha ' + (o.i + 1) + ': ' + String(o.r[campo]).slice(0, 30)) }); };
    const miss = (campo, label) => { const n = rows.filter(r => r[campo] == null || String(r[campo]).trim() === '').length; if (n && rows.some(r => campo in r)) res.push({ campo, problema: label || 'vazio', n, exemplos: [] }); };
    const notNum = v => U.num(v) == null;
    if (type === 'cadastro') {
      chk('turma', 'turma não reconhecida', v => !['A', 'B', 'C', 'D', 'ADM'].includes(U.normTurma(v)));
      chk('lat', 'latitude inválida', v => { const n = U.num(v); return n == null || Math.abs(n) > 90; }); chk('lon', 'longitude inválida', v => { const n = U.num(v); return n == null || Math.abs(n) > 180; });
      chk('rotaIda', 'código de rota fora do padrão', v => !/^[A-Z]+-\d{2}[A-Z]?$/.test(U.normRoute(v))); chk('rotaRetorno', 'código de rota fora do padrão', v => !/^[A-Z]+-\d{2}[A-Z]?$/.test(U.normRoute(v)));
      miss('turma', 'turma vazia'); miss('rotaRetorno', 'rota de retorno vazia'); miss('status', 'estado de emprego vazio');
    }
    if (type === 'rotograma') { chk('seq', 'sequência não numérica', notNum); chk('horario', 'horário inválido', v => !/^\d{2}:\d{2}$/.test(U.normHora(v))); chk('lat', 'latitude inválida', notNum); chk('lon', 'longitude inválida', notNum); }
    if (type === 'ocupacao') { chk('passageiros', 'quantidade não numérica', notNum); chk('data', 'data inválida', v => !U.parseDate(v)); chk('horario', 'horário inválido', v => !/^\d{2}:\d{2}$/.test(U.normHora(v))); miss('data', 'data vazia'); }
    if (type === 'frota') { chk('capacidade', 'capacidade não numérica', notNum); chk('custoMes', 'custo não numérico', notNum); }
    if (type === 'coordenadas') { chk('lat', 'latitude inválida', notNum); chk('lon', 'longitude inválida', notNum); }
    return res;
  };

  I.apply_cadastro = (rows, cfg, src, rep) => {
    const p = S.current;
    if (cfg.merge === 'replace') p.passengers = [];
    const byId = new Map(p.passengers.map(x => [x.id, x]));
    let semId = 0;
    rows.forEach(o => {
      if (!o.id) { semId++; o.id = 'P-SEMID-' + U.pad(p.passengers.length + semId, 5); }
      const turma = U.normTurma(o.turma);
      const rec = {
        id: o.id, rotaIda: U.normRoute(o.rotaIda), rotaRetorno: U.normRoute(o.rotaRetorno), turma,
        jornada: String(o.jornada == null ? '' : o.jornada).trim(), jornadaCat: jornadaCat(o.jornada, turma),
        status: String(o.status == null ? '' : o.status).trim(), bairro: String(o.bairro == null ? '' : o.bairro).trim(),
        bairroNorm: U.normAddr(o.bairro), pontoId: String(o.pontoId == null ? '' : o.pontoId).trim(),
        lat: U.num(o.lat), lon: U.num(o.lon), empresa: String(o.empresa == null ? '' : o.empresa).trim(), obs: String(o.obs == null ? '' : o.obs).trim(), src: src.id
      };
      if (byId.has(rec.id) && cfg.merge !== 'replace') {
        const ex = byId.get(rec.id);
        // registro duplicado: guarda como vínculo adicional para auditoria
        if (ex.src === src.id) { rec.id = rec.id + '#' + (p.passengers.filter(x => x.id.startsWith(o.id + '#')).length + 2); rec.dup = o.id; p.passengers.push(rec); rep.avisos.push('ID repetido na mesma planilha: ' + o.id); }
        else { Object.keys(rec).forEach(k => { if (rec[k] !== '' && rec[k] != null) ex[k] = rec[k]; }); }
      } else { p.passengers.push(rec); byId.set(rec.id, rec); }
      rep.importadas++;
    });
    if (semId) rep.avisos.push(semId + ' linhas sem ID receberam ID provisório (P-SEMID-…).');
    // classificação inicial de status
    p.passengers.forEach(x => { const k = x.status || '(vazio)'; if (!(k in p.statusMap)) p.statusMap[k] = I.guessStatusCat(k); });
  };

  I.guessStatusCat = (s) => {
    const c = U.clean(s);
    if (!c || c === 'vazio') return 'Pendente';
    if (/desligad|inativ|terminat|demitid|withdrawn|retired|cancel|excluid|baixad/.test(c)) return 'Excluído';
    if (/ferias|afastad|licenc|leave|suspen/.test(c)) return 'Provável';
    if (/ativ|active|ok|regular|confirmad/.test(c)) return 'Confirmado';
    return 'Pendente';
  };

  I.apply_rotograma = (rows, cfg, src, rep) => {
    const p = S.current;
    if (cfg.merge === 'replace') { p.stops = []; }
    const seqBy = {};
    rows.forEach(o => {
      const rota = o.rota; seqBy[rota] = (seqBy[rota] || 0) + 1;
      const sq = U.num(o.seq);
      p.stops.push({
        id: 'PT-' + U.pad(p.stops.length + 1, 5), rotaId: rota, seq: sq != null ? sq : seqBy[rota],
        bairro: String(o.bairro || '').trim(), via: String(o.via || '').trim(), endereco: String(o.endereco || '').trim(), referencia: String(o.referencia || '').trim(),
        horario: U.normHora(o.horario), sentido: normSentido(o.sentido), destino: String(o.destino || '').trim(),
        lat: U.num(o.lat), lon: U.num(o.lon), grupoId: '', src: src.id
      });
      rep.importadas++;
    });
    // renumera IDs únicos se houve substituição/mistura
    const seen = new Set(); p.stops.forEach((s, i) => { if (seen.has(s.id)) s.id = 'PT-' + U.pad(i + 1, 5) + 'b'; seen.add(s.id); });
    App.Engine.normalizeStops();
  };

  I.apply_ocupacao = (rows, cfg, src, rep) => {
    const p = S.current;
    if (cfg.merge === 'replace') p.occupancy = [];
    rows.forEach(o => {
      const n = U.num(o.passageiros);
      if (n == null && !o.id) { rep.ignoradas++; return; }
      p.occupancy.push({ id: U.uid('OC'), data: U.parseDate(o.data) || '', rota: U.normRoute(o.rota), horario: U.normHora(o.horario), sentido: normSentido(o.sentido), passageiros: n == null ? 1 : n, capacidade: U.num(o.capacidade), turma: U.normTurma(o.turma), pid: o.id ? String(o.id) : '', src: src.id });
      rep.importadas++;
    });
  };

  I.apply_frota = (rows, cfg, src, rep) => {
    const p = S.current;
    if (cfg.merge === 'replace') p.vehicles = [];
    rows.forEach((o, i) => {
      p.vehicles.push({ id: String(o.id || ('V-' + U.pad(p.vehicles.length + 1, 3))), rotaId: U.normRoute(o.rota), capacidade: U.num(o.capacidade) || p.params.capNominal, tipo: String(o.tipo || ''), custoMes: U.num(o.custoMes) || 0, status: String(o.status || 'Ativo'), src: src.id });
      rep.importadas++;
    });
    // atualiza capacidade/frota das rotas a partir dos veículos ativos
    const by = U.groupBy(p.vehicles.filter(v => v.rotaId && !/inativ|reserva/i.test(v.status)), v => v.rotaId);
    by.forEach((vs, rota) => {
      const r = p.routes.find(x => x.codigo === rota);
      if (r) { r.capacidade = Math.round(U.mean(vs.map(v => v.capacidade))); ['I07', 'R07', 'I19', 'R19'].forEach(k => r.veiculos[k] = vs.length); }
    });
  };

  I.apply_coordenadas = (rows, cfg, src, rep) => {
    const p = S.current;
    const pm = new Map(p.passengers.map(x => [x.id, x])), sm = new Map(p.stops.map(x => [x.id, x])), gm = new Map(p.stopGroups.map(x => [x.id, x]));
    rows.forEach(o => {
      const id = String(o.id || '').trim(); const lat = U.num(o.lat), lon = U.num(o.lon);
      const t = pm.get(id) || sm.get(id) || gm.get(id);
      if (!t || !U.validCoord(lat, lon)) { rep.ignoradas++; return; }
      t.lat = lat; t.lon = lon; rep.importadas++;
    });
  };

  I.apply_custos = (rows, cfg, src, rep) => {
    const p = S.current; p.costs = p.costs || [];
    if (cfg.merge === 'replace') p.costs = [];
    rows.forEach(o => { const v = U.num(o.valor); if (v == null) { rep.ignoradas++; return; } p.costs.push({ id: U.uid('CU'), item: String(o.item || '').trim(), tipo: String(o.tipo || '').trim(), valor: v, periodo: String(o.periodo || '').trim(), evitavel: /^s|sim|yes|1|true/i.test(String(o.evitavel || '')), src: src.id }); rep.importadas++; });
  };

  // Cria registros de rota para todo código visto
  I.ensureRoutes = () => {
    const p = S.current; const codes = new Set();
    p.passengers.forEach(x => { if (x.rotaIda) codes.add(x.rotaIda); if (x.rotaRetorno) codes.add(x.rotaRetorno); });
    p.stops.forEach(x => x.rotaId && codes.add(x.rotaId));
    p.occupancy.forEach(x => x.rota && codes.add(x.rota));
    const have = new Set(p.routes.map(r => r.codigo));
    [...codes].sort().forEach(c => {
      if (have.has(c)) return;
      p.routes.push(I.newRoute(c));
    });
  };
  I.newRoute = (c) => {
    const p = S.current;
    return { id: 'R-' + c, codigo: c, grupo: U.routeGroup(c), destino: '', status: 'Ativa', cor: U.PALETTE[p.routes.length % U.PALETTE.length], capacidade: p.params.capNominal, veiculos: { I07: 1, R07: 1, I19: 1, R19: 1 }, kmViagem: 0, obs: '' };
  };

  // Modelos CSV para download
  I.template = (type) => {
    const f = I.TYPES[type].fields; const head = Object.values(f).map(x => x.syn[0]);
    const ex = {
      cadastro: [['P-00001', 'ROP-01', 'TN-05', 'A', 'Turno 07h-19h', 'Ativo', 'Cohatrac', 'PT-00012', '', '', 'Vale', ''], ['P-00002', 'TN-03', 'TN-03', 'C', 'Turno 19h-07h', 'Ativo', 'Anil', '', '-2.5307', '-44.2302', 'Vale', '']],
      rotograma: [['TN-05', 1, 'Cohatrac', 'Avenida Principal', 'Em frente ao mercado', 'Praça central', '05:40', 'IDA', 'Portaria', '', '']],
      ocupacao: [['2026-11-02', 'TN-05', '19:00', 'RETORNO', 38, 48, 'A', '']],
      frota: [['ONB-101', 'TN-05', 48, 'Ônibus', 0, 'Ativo']],
      coordenadas: [['P-00001', '-2.5521', '-44.2105'], ['PT-00012', '-2.5530', '-44.2110']],
      custos: [['ONB-101', 'Por veículo', 32000, '2026-11', 'sim'], ['Contrato TN', 'Fixo', 15000, '2026-11', 'não']]
    }[type] || [];
    return [head, ...ex].map(r => r.map(c => /[;,"]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(';')).join('\n');
  };

  return I;
})();

/* ROTA TN — telas: dados, parâmetros, demanda, capacidade */
(function () {
  const U = App.U, S = App.Store, E = App.Engine, I = App.Importer, H = App.H;
  const V = App.V = App.V || {};
  const P = () => S.current, prm = () => S.current.params;

  /* ====================== DADOS E IMPORTAÇÃO ====================== */
  let dataTab = 'passageiros';
  let imp = null; // estado da importação em andamento

  V.dados = (el) => {
    const p = P();
    el.innerHTML = `
    <div class="cols2">
      ${H.card('Importar planilhas', `
        <div class="row">
          ${H.field('Tipo de dado', H.select('impType', Object.entries(I.TYPES).map(([k, t]) => [k, t.label]), imp ? imp.type : 'cadastro'))}
          ${H.field('Arquivos (.xlsx, .xls, .csv)', '<label class="drop" id="dropZone"><input type="file" id="impFile" accept=".xlsx,.xls,.xlsm,.csv,.txt" multiple><span>Arraste e solte as planilhas aqui<br><small>ou toque para escolher</small></span></label>')}
        </div>
        <div class="row">
          ${H.field('Nome da fonte', `<input id="impName" placeholder="ex.: Cadastro nov/26">`)}
          ${H.field('Modo', H.select('impMerge', [['add', 'Somar / atualizar existentes'], ['replace', 'Substituir tudo deste tipo']], 'add'))}
        </div>
        <div id="impStage"></div>
        <p class="muted small">Colunas com nome, CPF, matrícula, telefone, e-mail, nascimento ou endereço residencial são <b>descartadas automaticamente</b> e nunca ficam salvas.</p>
        <div class="row wrap">${Object.keys(I.TYPES).map(k => `<button class="btn sm ghost tpl" data-t="${k}">Modelo ${k}</button>`).join('')}</div>
      `, { q: 'Suba quantas planilhas quiser. Cada importação vira uma fonte rastreável.' })}
      ${H.card('Adicionar IDs manualmente', `
        <p class="muted small">Uma pessoa por linha, separado por ponto e vírgula:<br><code>ID;rota ida;rota retorno;turma;jornada;status;bairro;ponto;lat;lon</code></p>
        <textarea id="manualPax" rows="7" placeholder="P-00001;ROP-01;TN-05;A;Turno;Ativo;Cohatrac;;-2.55;-44.21"></textarea>
        <div class="row"><button class="btn" id="btnManual">Adicionar</button></div>
        <hr>
        <div class="row wrap">
          <button class="btn ghost" id="btnExportAll">Exportar tudo (Excel auditável)</button>
          <button class="btn ghost" id="btnBackup2">Backup (.json)</button>
          <label class="btn ghost">Restaurar backup<input type="file" id="restoreFile" accept=".json" hidden></label>
        </div>
        <div class="row wrap">
          <button class="btn ghost" id="btnRename">Renomear projeto</button>
          <button class="btn ghost" id="btnDup">Duplicar projeto (novo cenário)</button>
          <button class="btn danger ghost" id="btnDelProj">Excluir projeto</button>
        </div>
        <p class="muted small">Os dados ficam só neste navegador. Faça backup com frequência — limpar o cache apaga tudo.</p>
      `)}
    </div>
    <div class="cols2">
      ${H.card('Versões da base', '<div id="verBox" class="muted small">Carregando…</div>', { q: 'Uma versão de segurança é salva antes de cada importação, restauração ou aplicação de cenário (últimas 12).' })}
      ${H.card('Fichas', `<div class="row">${H.field('Rota', H.select('fichaR', ['', ...p.routes.map(r => r.codigo).sort()], ''))}${H.field('Passageiro (ID)', '<input id="fichaP" placeholder="P-…" list="paxList"><datalist id="paxList">' + p.passengers.slice(0, 3000).map(x => `<option value="${U.esc(x.id)}">`).join('') + '</datalist>')}</div><div id="fichaBox"></div>`, { q: 'Todos os registros relacionados a uma rota ou a um passageiro.' })}
    </div>
    ${H.card('Bases do projeto', `<div class="tabs" id="dataTabs">${[['passageiros', 'Passageiros', p.passengers.length], ['rotas', 'Rotas', p.routes.length], ['paradas', 'Paradas (rotograma)', p.stops.length], ['pontos', 'Pontos físicos', p.stopGroups.length], ['veiculos', 'Veículos', p.vehicles.length], ['escalas', 'Escalas', prm().diasCal], ['viagens', 'Viagens', App.get('tripsAll').length], ['ocupacao', 'Embarques / ocupação', p.occupancy.length], ['custos', 'Custos', (p.costs || []).length], ['status', 'Status', Object.keys(p.statusMap).length], ['fontes', 'Fontes', p.sources.length]].map(([k, l, n]) => `<button data-t="${k}" class="${dataTab === k ? 'on' : ''}">${l} <small>${U.fmt(n)}</small></button>`).join('')}</div><div id="dataGrid"></div>`)}`;

    el.querySelectorAll('.tpl').forEach(b => b.addEventListener('click', () => U.download('modelo_' + b.dataset.t + '.csv', '﻿' + I.template(b.dataset.t), 'text/csv')));
    el.querySelector('#impFile').addEventListener('change', async e => {
      const files = [...e.target.files]; if (!files.length) return;
      imp = { type: el.querySelector('#impType').value, queue: files, idx: 0 };
      await loadNextFile(el);
    });
    el.querySelector('#impType').addEventListener('change', e => { if (imp) { imp.type = e.target.value; buildMapping(el); } });
    const dz = el.querySelector('#dropZone');
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', async e => { const files = [...e.dataTransfer.files]; if (!files.length) return; imp = { type: el.querySelector('#impType').value, queue: files, idx: 0 }; await loadNextFile(el); });
    S.listVersions().then(vs => { const b = el.querySelector('#verBox'); if (!b) return; b.innerHTML = vs.length ? H.table(vs, [{ label: 'Quando', f: v => new Date(v.ts).toLocaleString('pt-BR') }, { label: 'Descrição', f: v => U.esc(v.label) }, { label: 'Passageiros', num: true, k: 'n' }, { label: '', f: v => `<button class="btn sm ghost vRes" data-id="${v.id}">Restaurar</button>` }]) : 'Nenhuma versão salva ainda.'; b.querySelectorAll('.vRes').forEach(x => x.addEventListener('click', async () => { if (!confirm('Restaurar esta versão? A situação atual também será salva como versão.')) return; await S.restoreVersion(x.dataset.id); App.dirty(); U.toast('Versão restaurada'); App.refresh(); })); }).catch(() => { });
    const ficha = () => {
      const box = el.querySelector('#fichaBox'); const r = el.querySelector('#fichaR').value, id = el.querySelector('#fichaP').value.trim();
      if (r) {
        const rr = p.routes.find(x => x.codigo === r); const px = p.passengers.filter(x => x.rotaIda === r || x.rotaRetorno === r || E.idaRoute(x, 'FDS').rota === r); const st = p.stops.filter(x => x.rotaId === r).sort((a, b) => a.seq - b.seq); const vs = p.vehicles.filter(v => v.rotaId === r); const oc = p.occupancy.filter(o => o.rota === r); const s1 = E.routeStats(App.get('tripsAll').filter(t => t.rota === r))[0] || {};
        box.innerHTML = `<div class="kpis">${H.kpi('Passageiros vinculados', px.length)}${H.kpi('Paradas', st.length, new Set(st.map(E.physId)).size + ' pontos físicos')}${H.kpi('Veículos', vs.length || '—', 'capacidade ' + rr.capacidade)}${H.kpi('Ocupação', U.pct(s1.ocupPond), (s1.acima || 0) + ' viagens acima do teto')}${H.kpi('Registros de ocupação', oc.length)}${H.kpi('Decisão', (p.decisions[r] || {}).decisao || '—')}</div><details><summary>Passageiros (${px.length})</summary>${H.table(px.slice(0, 300), [{ label: 'ID', k: 'id' }, { label: 'Turma', k: 'turma' }, { label: 'Ida', k: 'rotaIda' }, { label: 'Retorno', k: 'rotaRetorno' }, { label: 'Ida FDS', f: x => E.idaRoute(x, 'FDS').rota }, { label: 'Bairro', k: 'bairro' }])}</details><details><summary>Paradas (${st.length})</summary>${H.table(st, [{ label: 'Seq', k: 'seq' }, { label: 'ID', k: 'id' }, { label: 'Bairro', k: 'bairro' }, { label: 'Via', k: 'via' }, { label: 'Referência', k: 'referencia' }, { label: 'Horário', k: 'horario' }, { label: 'Ponto físico', k: 'grupoId' }])}</details><details><summary>Veículos (${vs.length})</summary>${H.table(vs, [{ label: 'ID', k: 'id' }, { label: 'Assentos', k: 'capacidade' }, { label: 'Tipo', k: 'tipo' }, { label: 'Status', k: 'status' }])}</details>`;
      } else if (id) {
        const x = p.passengers.find(y => y.id === id); if (!x) { box.innerHTML = H.note('ID não encontrado.', 'warn'); return; }
        const hist = p.log.filter(l => l.id === id);
        box.innerHTML = `<div class="kpis">${H.kpi('Turma', x.turma || '—', x.jornadaCat || '')}${H.kpi('Ida (dia útil)', x.rotaIda || '—')}${H.kpi('Retorno', x.rotaRetorno || '—')}${H.kpi('Ida no fim de semana', E.idaRoute(x, 'FDS').rota || '—', E.idaRoute(x, 'FDS').origem === 'migracao' ? 'regra ROP→TN' : 'cadastro')}${H.kpi('Ponto', x.pontoId || '—', x.bairro || '')}${H.kpi('Validação', E.paxValid(x), x.status || 'sem status')}</div>${x.regra ? H.note('Exceção individual: ' + U.esc(x.regra)) : ''}${H.table(hist, [{ label: 'Quando', f: l => new Date(l.ts).toLocaleString('pt-BR') }, { label: 'Campo', k: 'field' }, { label: 'Antes', f: l => U.esc(l.old) }, { label: 'Depois', f: l => U.esc(l.new) }], { caption: 'Histórico do passageiro' })}`;
      } else box.innerHTML = '';
    };
    el.querySelector('#fichaR').addEventListener('change', () => { el.querySelector('#fichaP').value = ''; ficha(); });
    el.querySelector('#fichaP').addEventListener('change', () => { el.querySelector('#fichaR').value = ''; ficha(); });
    el.querySelector('#btnManual').addEventListener('click', () => {
      const lines = el.querySelector('#manualPax').value.split(/\n/).map(l => l.trim()).filter(Boolean);
      let n = 0;
      lines.forEach(l => {
        const c = l.split(/[;\t]/).map(x => x.trim());
        if (!c[0]) return; if (/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(c[0])) { U.toast('Linha ignorada: o ID parece um CPF', 'err'); return; }
        const ex = p.passengers.find(x => x.id === c[0]); const turma = U.normTurma(c[3]);
        const rec = { id: c[0], rotaIda: U.normRoute(c[1]), rotaRetorno: U.normRoute(c[2]), turma, jornada: c[4] || '', jornadaCat: I.jornadaCat(c[4], turma), status: c[5] || '', bairro: c[6] || '', bairroNorm: U.normAddr(c[6]), pontoId: c[7] || '', lat: U.num(c[8]), lon: U.num(c[9]), empresa: '', obs: '', src: 'manual' };
        if (ex) Object.assign(ex, rec); else p.passengers.push(rec); n++;
        const k = rec.status || '(vazio)'; if (!(k in p.statusMap)) p.statusMap[k] = I.guessStatusCat(k);
      });
      I.ensureRoutes(); S.log('passageiro', 'manual', 'inclusão', '', n + ' registros'); App.dirty(); U.toast(n + ' passageiros adicionados/atualizados'); App.refresh();
    });
    el.querySelector('#btnExportAll').addEventListener('click', exportAll);
    el.querySelector('#btnBackup2').addEventListener('click', () => S.exportBackup());
    el.querySelector('#restoreFile').addEventListener('change', async e => { try { await S.importBackup(e.target.files[0]); App.dirty(); await App.renderProjectBar(); U.toast('Backup restaurado'); App.refresh(); } catch (err) { U.toast(err.message, 'err'); } });
    el.querySelector('#btnRename').addEventListener('click', async () => { const n = prompt('Novo nome:', p.name); if (!n) return; p.name = n; await S.save(true); App.renderProjectBar(); });
    el.querySelector('#btnDup').addEventListener('click', async () => { await S.duplicate(); await App.renderProjectBar(); App.dirty(); U.toast('Projeto duplicado — você está na cópia'); App.refresh(); });
    el.querySelector('#btnDelProj').addEventListener('click', async () => { if (!confirm('Excluir o projeto "' + p.name + '" deste navegador? Faça backup antes.')) return; await S.remove(p.id); S.current = null; location.reload(); });
    el.querySelectorAll('#dataTabs button').forEach(b => b.addEventListener('click', () => { dataTab = b.dataset.t; el.querySelectorAll('#dataTabs button').forEach(x => x.classList.toggle('on', x === b)); drawDataGrid(el.querySelector('#dataGrid')); }));
    if (imp && imp.sheets) buildMapping(el);
    drawDataGrid(el.querySelector('#dataGrid'));
  };

  async function loadNextFile(el) {
    const f = imp.queue[imp.idx];
    try {
      imp.fileName = f.name; imp.sheets = await I.parseFile(f);
      imp.selected = imp.sheets.map(s => s.name); imp.headerRow = -1;
      const nm = el.querySelector('#impName'); if (nm && !nm.value) nm.value = f.name.replace(/\.[^.]+$/, '');
      imp.mapping = null; buildMapping(el);
    } catch (err) { U.toast('Erro lendo ' + f.name + ': ' + err.message, 'err'); }
  }

  function buildMapping(el) {
    const st = el.querySelector('#impStage'); if (!st || !imp || !imp.sheets) return;
    const type = imp.type; const T = I.TYPES[type];
    const first = imp.sheets.find(s => imp.selected.includes(s.name)) || imp.sheets[0];
    const hr = imp.headerRow >= 0 ? imp.headerRow : I.guessHeader(first.rows, type);
    const headers = (first.rows[hr] || []).map(String);
    if (!imp.mapping || imp.mappingType !== type) { imp.mapping = I.autoMap(type, headers); imp.mappingType = type; }
    const safe = headers.filter(h => h && !I.isSensitive(h, type));
    const sens = headers.filter(h => h && I.isSensitive(h, type));
    const prev = first.rows.slice(hr + 1, hr + 6);
    st.innerHTML = `
      <div class="imp-box">
        <div class="row"><b>${U.esc(imp.fileName)}</b><span class="muted">${imp.queue.length > 1 ? `arquivo ${imp.idx + 1} de ${imp.queue.length}` : ''}</span></div>
        <div class="chips">${imp.sheets.map(s => `<label class="chip"><input type="checkbox" class="shSel" value="${U.esc(s.name)}" ${imp.selected.includes(s.name) ? 'checked' : ''}> ${U.esc(s.name)} <small>${s.rows.length}</small></label>`).join('')}</div>
        <div class="row">${H.field('Linha do cabeçalho', `<input type="number" id="impHr" min="1" value="${hr + 1}">`, 'Detectada automaticamente; ajuste se necessário. Vale para todas as abas marcadas.')}</div>
        ${sens.length ? H.note('🔒 Colunas sensíveis que serão descartadas: ' + sens.map(U.esc).join(', '), 'warn') : ''}
        <div class="map-grid">${Object.entries(T.fields).map(([k, f]) => `<label><span>${f.label}${f.req ? ' *' : ''}</span>${H.select('map_' + k, [['', '— não usar —'], ...safe.map(h => [h, h])], imp.mapping[k] || '', 'class="mapSel" data-k="' + k + '"')}</label>`).join('')}</div>
        ${type === 'cadastro' ? `<div class="imp-id">
          ${H.field('Como gerar o ID do usuário', H.select('idMode', [['col', 'Usar a coluna mapeada em “ID do usuário” (já é um ID sem dado sensível)'], ['hash', 'Gerar ID pseudônimo a partir de uma coluna (ex.: matrícula) — a coluna original NÃO é salva'], ['seq', 'Gerar IDs sequenciais (P-00001…)']], imp.idMode || 'col'))}
          <div id="hashBox" class="${(imp.idMode || 'col') === 'hash' ? '' : 'hide'} row">
            ${H.field('Coluna de origem', H.select('idCol', headers.filter(Boolean).map(h => [h, h]), imp.idCol || sens[0] || ''))}
            ${H.field('Chave secreta', `<input id="idSecret" type="password" value="${U.esc(imp.secret || '')}" placeholder="guarde esta chave">`, 'A mesma chave gera sempre o mesmo ID. Ela não é salva no app.')}
          </div></div>` : ''}
        ${type === 'rotograma' ? `<div class="row wrap">
          <label class="chk"><input type="checkbox" id="ffill" ${imp.ffill !== false ? 'checked' : ''}> Repetir a rota nas linhas abaixo quando a célula estiver vazia</label>
          <label class="chk"><input type="checkbox" id="fromSheet" ${imp.fromSheet !== false ? 'checked' : ''}> Usar o nome da aba como rota quando não houver coluna de rota</label></div>` : ''}
        ${type === 'coordenadas' ? H.note('O ID pode ser de um passageiro (P-…), de uma parada (PT-…) ou de um ponto físico (PF-…).') : ''}
        <details><summary>Pré-visualização (5 linhas)</summary>${H.table(prev.map(r => r), headers.map((h, i) => ({ label: U.esc(h) + (I.isSensitive(h, type) ? ' 🔒' : ''), f: r => I.isSensitive(h, type) ? '<span class="muted">•••</span>' : U.esc(r[i]) })))}</details>
        <div class="row"><button class="btn" id="btnDoImport">Importar ${imp.queue.length > 1 ? 'este arquivo' : ''}</button><button class="btn ghost" id="btnCancelImp">Cancelar</button></div>
        <div id="impRep"></div>
      </div>`;
    st.querySelectorAll('.shSel').forEach(c => c.addEventListener('change', () => { imp.selected = [...st.querySelectorAll('.shSel:checked')].map(x => x.value); buildMapping(el); }));
    st.querySelector('#impHr').addEventListener('change', e => { imp.headerRow = Math.max(0, (+e.target.value || 1) - 1); imp.mapping = null; buildMapping(el); });
    st.querySelectorAll('.mapSel').forEach(s => s.addEventListener('change', () => { imp.mapping[s.dataset.k] = s.value; }));
    const idm = st.querySelector('#idMode'); if (idm) idm.addEventListener('change', () => { imp.idMode = idm.value; st.querySelector('#hashBox').classList.toggle('hide', idm.value !== 'hash'); });
    st.querySelector('#btnCancelImp').addEventListener('click', () => { imp = null; App.refresh(); });
    st.querySelector('#btnDoImport').addEventListener('click', async () => {
      const cfg = { type, sheets: imp.sheets, selected: imp.selected, headerRow: imp.headerRow, mapping: imp.mapping, fileName: imp.fileName, sourceName: el.querySelector('#impName').value, merge: el.querySelector('#impMerge').value };
      if (type === 'cadastro') { cfg.idMode = st.querySelector('#idMode').value; cfg.idCol = (st.querySelector('#idCol') || {}).value; cfg.secret = (st.querySelector('#idSecret') || {}).value; imp.secret = cfg.secret; imp.idCol = cfg.idCol; if (cfg.idMode === 'col' && !cfg.mapping.id) return U.toast('Mapeie a coluna de ID ou escolha outra forma de gerar ID.', 'err'); }
      if (type === 'rotograma') { cfg.ffillRoute = st.querySelector('#ffill').checked; cfg.routeFromSheet = st.querySelector('#fromSheet').checked; imp.ffill = cfg.ffillRoute; imp.fromSheet = cfg.routeFromSheet; }
      const req = Object.entries(I.TYPES[type].fields).filter(([k, f]) => f.req && k !== 'id').map(([k]) => k).filter(k => !cfg.mapping[k]);
      if (req.length) return U.toast('Campos obrigatórios sem coluna: ' + req.join(', '), 'err');
      if (cfg.merge === 'replace' && !confirm('Substituir TODOS os dados de "' + I.TYPES[type].label + '" por este arquivo? Uma versão de segurança será salva antes.')) return;
      try {
        const rep = await I.apply(cfg); App.dirty();
        const msg = `${rep.importadas} registros importados · ${rep.ignoradas} linhas ignoradas · ${rep.sensiveisDescartadas.length} colunas sensíveis descartadas` + (rep.validacao && rep.validacao.length ? '<br><b>Validação:</b> ' + rep.validacao.map(v => U.esc(v.campo + ' — ' + v.problema + ': ' + v.n + (v.exemplos.length ? ' (ex.: ' + v.exemplos.slice(0, 2).join('; ') + ')' : ''))).join('<br>') : '<br>Validação de tipos: sem problemas.');
        U.toast(rep.importadas + ' registros importados');
        if (imp.idx < imp.queue.length - 1) { imp.idx++; el.querySelector('#impName').value = ''; await loadNextFile(el); st.querySelector('#impRep').innerHTML = H.note(msg + (rep.avisos.length ? '<br>' + rep.avisos.slice(0, 5).map(U.esc).join('<br>') : ''), 'ok'); }
        else { imp = null; App.refresh(); setTimeout(() => { const r = document.querySelector('#impStage'); if (r) r.innerHTML = H.note(msg + (rep.avisos.length ? '<br>' + rep.avisos.slice(0, 5).map(U.esc).join('<br>') : ''), 'ok'); }, 50); }
      } catch (err) { console.error(err); U.toast(err.message, 'err'); }
    });
  }

  const routeCodes = () => ['', ...P().routes.map(r => r.codigo).sort()];
  function drawDataGrid(box) {
    const p = P();
    const normRoute = v => U.normRoute(v);
    const cfgs = {
      passageiros: { entity: 'passageiro', rows: () => p.passengers, cols: [
        { k: 'id', label: 'ID', type: 'ro' }, { k: 'rotaIda', label: 'Rota ida', norm: normRoute, w: 90 }, { k: 'rotaRetorno', label: 'Rota retorno', norm: normRoute, w: 90 },
        { k: 'turma', label: 'Turma', type: 'select', opts: ['', 'A', 'B', 'C', 'D', 'ADM'] }, { k: 'jornadaCat', label: 'Jornada', type: 'select', opts: ['', 'TURNO', 'ADM'] }, { k: 'jornada', label: 'Jornada (original)', w: 120 },
        { k: 'status', label: 'Status', w: 90 }, { k: 'valid', label: 'Validação', type: 'ro', f: r => E.paxValid(r) }, { k: 'bairro', label: 'Bairro', w: 110 }, { k: 'pontoId', label: 'Ponto', w: 90 }, { k: 'lat', label: 'Lat', type: 'num', w: 80 }, { k: 'lon', label: 'Lon', type: 'num', w: 80 }, { k: 'regra', label: 'Regra / exceção', type: 'select', opts: E.REGRAS }, { k: 'ignorar', label: 'Ignorar', type: 'bool' }, { k: 'obs', label: 'Obs.', w: 120 }],
        onChange: (r, k) => { if (k === 'bairro') r.bairroNorm = U.normAddr(r.bairro); if (k === 'status' && !(r.status in p.statusMap)) p.statusMap[r.status || '(vazio)'] = I.guessStatusCat(r.status); if (k.startsWith('rota')) I.ensureRoutes(); },
        onDelete: r => { p.passengers.splice(p.passengers.indexOf(r), 1); },
        onAdd: () => { const id = prompt('ID do novo usuário (sem matrícula/CPF):', 'P-' + U.pad(p.passengers.length + 1, 5)); if (!id) return; if (p.passengers.some(x => x.id === id)) return U.toast('ID já existe', 'err'); p.passengers.unshift({ id, rotaIda: '', rotaRetorno: '', turma: '', jornada: '', jornadaCat: '', status: '', bairro: '', pontoId: '', lat: null, lon: null, src: 'manual' }); S.log('passageiro', id, 'inclusão', '', ''); App.dirty(); },
        extraTools: '<button class="btn sm ghost" data-exp="passageiros">Excel</button>' },
      rotas: { entity: 'rota', key: 'codigo', rows: () => p.routes, cols: [
        { k: 'codigo', label: 'Código', type: 'ro', f: r => `<span class="dot" style="background:${r.cor}"></span>${U.esc(r.codigo)}` }, { k: 'grupo', label: 'Grupo', w: 60, norm: v => String(v).toUpperCase() },
        { k: 'destino', label: 'Destino', w: 110 }, { k: 'status', label: 'Status', type: 'select', opts: ['Ativa', 'Em análise', 'Reserva', 'Desativada'] }, { k: 'capacidade', label: 'Lugares/veíc.', type: 'num', w: 70 },
        { k: 'kmViagem', label: 'Km/viagem', type: 'num', w: 70 }, { k: 'cor', label: 'Cor', w: 80 }, { k: 'obs', label: 'Obs.', w: 140 }],
        onDelete: r => { p.routes.splice(p.routes.indexOf(r), 1); },
        onAdd: () => { const c = U.normRoute(prompt('Código da rota (ex.: TN-16):') || ''); if (!c) return; if (p.routes.some(r => r.codigo === c)) return U.toast('Rota já existe', 'err'); p.routes.unshift(I.newRoute(c)); App.dirty(); },
        extraTools: '<button class="btn sm ghost" data-exp="rotas">Excel</button>' },
      paradas: { entity: 'parada', rows: () => p.stops, cols: [
        { k: 'id', label: 'ID', type: 'ro' }, { k: 'rotaId', label: 'Rota', norm: normRoute, w: 80 }, { k: 'seq', label: 'Seq', type: 'num', w: 50 }, { k: 'bairro', label: 'Bairro', w: 110 }, { k: 'via', label: 'Via', w: 140 },
        { k: 'endereco', label: 'Endereço do ponto', w: 160 }, { k: 'referencia', label: 'Referência', w: 140 }, { k: 'horario', label: 'Horário', w: 60 }, { k: 'sentido', label: 'Sentido', type: 'select', opts: ['', 'IDA', 'RETORNO'] },
        { k: 'lat', label: 'Lat', type: 'num', w: 80 }, { k: 'lon', label: 'Lon', type: 'num', w: 80 }, { k: 'grupoId', label: 'Ponto físico', w: 80 }],
        onChange: () => { E.normalizeStops(); I.ensureRoutes(); }, onDelete: r => { p.stops.splice(p.stops.indexOf(r), 1); },
        onAdd: () => { p.stops.unshift({ id: 'PT-' + U.pad(p.stops.length + 1, 5) + 'm', rotaId: '', seq: null, bairro: '', via: '', endereco: '', referencia: '', horario: '', sentido: '', lat: null, lon: null, grupoId: '', src: 'manual' }); App.dirty(); },
        extraTools: '<button class="btn sm ghost" data-exp="paradas">Excel</button>' },
      pontos: { entity: 'ponto físico', rows: () => p.stopGroups, cols: [
        { k: 'id', label: 'ID', type: 'ro' }, { k: 'nome', label: 'Nome', w: 200 }, { k: 'bairro', label: 'Bairro', w: 110 }, { k: 'status', label: 'Validação', type: 'select', opts: ['Sugerido', 'Validado', 'Único', 'Rejeitado'] },
        { k: 'lat', label: 'Lat', type: 'num', w: 80 }, { k: 'lon', label: 'Lon', type: 'num', w: 80 }, { k: 'n', label: 'Ocorrências', type: 'ro', f: r => p.stops.filter(s => s.grupoId === r.id).length }],
        onDelete: r => { p.stops.forEach(s => { if (s.grupoId === r.id) s.grupoId = ''; }); p.stopGroups.splice(p.stopGroups.indexOf(r), 1); } },
      veiculos: { entity: 'veículo', rows: () => p.vehicles, cols: [
        { k: 'id', label: 'ID / prefixo', type: 'ro' }, { k: 'rotaId', label: 'Rota', norm: normRoute, w: 80 }, { k: 'capacidade', label: 'Assentos', type: 'num', w: 70 }, { k: 'tipo', label: 'Tipo', w: 100 }, { k: 'custoMes', label: 'Custo mensal', type: 'num', w: 90 }, { k: 'status', label: 'Status', type: 'select', opts: ['Ativo', 'Reserva', 'Inativo'] }],
        onDelete: r => { p.vehicles.splice(p.vehicles.indexOf(r), 1); },
        onAdd: () => { const id = prompt('Prefixo/ID do veículo:', 'V-' + U.pad(p.vehicles.length + 1, 3)); if (!id) return; p.vehicles.unshift({ id, rotaId: '', capacidade: prm().capNominal, tipo: 'Ônibus', custoMes: 0, status: 'Ativo' }); App.dirty(); },
        extraTools: '<button class="btn sm ghost" id="syncVeh">Aplicar veículos nas rotas</button>' },
      ocupacao: { entity: 'ocupação', rows: () => p.occupancy, cols: [
        { k: 'data', label: 'Data', w: 90 }, { k: 'rota', label: 'Rota', norm: normRoute, w: 80 }, { k: 'horario', label: 'Horário', w: 60 }, { k: 'sentido', label: 'Sentido', type: 'select', opts: ['', 'IDA', 'RETORNO'] }, { k: 'passageiros', label: 'Passageiros', type: 'num', w: 70 }, { k: 'capacidade', label: 'Capacidade', type: 'num', w: 70 }, { k: 'turma', label: 'Turma', w: 50 }],
        onDelete: r => { p.occupancy.splice(p.occupancy.indexOf(r), 1); },
        onAdd: () => { p.occupancy.unshift({ id: U.uid('OC'), data: U.ymd(new Date()), rota: '', horario: prm().horaNoite, sentido: 'RETORNO', passageiros: 0, capacidade: null, turma: '' }); App.dirty(); } },
      escalas: { entity: 'escala', key: 'date', rows: () => E.calendar(prm()).map(d => Object.assign({}, d, { tipoTxt: d.tipo === 'FDS' ? (d.feriado ? 'Feriado' : 'Fim de semana') : 'Dia útil', transTxt: d.trans.join(' · ') })), cols: [
        { k: 'date', label: 'Data', type: 'ro' }, { k: 'dowName', label: 'Dia', type: 'ro' }, { k: 'tipoTxt', label: 'Tipo', type: 'ro' }, { k: 'grupo', label: 'Grupo', type: 'ro' }, { k: 'diaCiclo', label: 'Dia do ciclo', type: 'ro' }, { k: 'entraDia', label: 'Entra 07h (início)', type: 'ro' }, { k: 'saiManha', label: 'Retorna 07h (jornada do dia anterior)', type: 'ro' }, { k: 'entraNoite', label: 'Entra 19h (fim 07h seguinte)', type: 'ro' }, { k: 'saiDia', label: 'Retorna 19h', type: 'ro' }, { k: 'transTxt', label: 'Transição', type: 'ro' }] },
      viagens: { entity: 'viagem', key: 'k', rows: () => App.get('tripsAll').map((t, i) => Object.assign({ k: 'V' + i, turmasTxt: Object.keys(t.turmas).join(','), ocupTxt: U.pct(t.ocup, 0) }, t)), cols: [
        { k: 'date', label: 'Data', type: 'ro' }, { k: 'rota', label: 'Rota', type: 'ro' }, { k: 'hora', label: 'Hora', type: 'ro' }, { k: 'sentido', label: 'Sentido', type: 'ro' }, { k: 'turmasTxt', label: 'Turmas', type: 'ro' }, { k: 'demProj', label: 'Demanda', type: 'ro' }, { k: 'veic', label: 'Veículos', type: 'ro' }, { k: 'capNom', label: 'Capacidade', type: 'ro' }, { k: 'ocupTxt', label: 'Ocupação', type: 'ro' }, { k: 'classe', label: 'Classe', type: 'ro' }] },
      custos: { entity: 'custo', rows: () => (p.costs = p.costs || []), cols: [
        { k: 'item', label: 'Item', w: 140 }, { k: 'tipo', label: 'Tipo', w: 110 }, { k: 'valor', label: 'Valor (R$)', type: 'num', w: 90 }, { k: 'periodo', label: 'Período', w: 80 }, { k: 'evitavel', label: 'Evitável', type: 'bool' }],
        onDelete: r => { p.costs.splice(p.costs.indexOf(r), 1); }, onAdd: () => { p.costs = p.costs || []; p.costs.unshift({ id: U.uid('CU'), item: '', tipo: '', valor: 0, periodo: '', evitavel: true }); App.dirty(); } },
      status: { entity: 'status', key: 'v', rows: () => Object.keys(p.statusMap).map(v => ({ v, cat: p.statusMap[v], n: p.passengers.filter(x => (x.status || '(vazio)') === v).length })), cols: [
        { k: 'v', label: 'Valor original', type: 'ro' }, { k: 'n', label: 'Registros', type: 'ro' }, { k: 'cat', label: 'Classificação', type: 'select', opts: ['Confirmado', 'Provável', 'Pendente', 'Inconsistente', 'Excluído'] }],
        onChange: (r) => { p.statusMap[r.v] = r.cat; } },
      fontes: { entity: 'fonte', rows: () => p.sources, cols: [
        { k: 'name', label: 'Fonte', w: 160 }, { k: 'type', label: 'Tipo', type: 'ro' }, { k: 'file', label: 'Arquivo', type: 'ro' }, { k: 'date', label: 'Importado em', type: 'ro', f: r => new Date(r.date).toLocaleString('pt-BR') }, { k: 'rows', label: 'Linhas', type: 'ro' }, { k: 'merge', label: 'Modo', type: 'ro' }, { k: 'discarded', label: 'Colunas sensíveis descartadas', type: 'ro', f: r => U.esc((r.discarded || []).join(', ')) }, { k: 'validacao', label: 'Validação', type: 'ro', f: r => `<small>${U.esc((r.validacao || []).join('; ') || '—')}</small>` }, { k: 'raw', label: 'Original', type: 'ro', f: r => `<button class="btn sm ghost rawDl" data-id="${r.id}">Baixar</button>` }],
        onDelete: r => { if (confirm('Remover também os registros desta fonte?')) { p.passengers = p.passengers.filter(x => x.src !== r.id); p.stops = p.stops.filter(x => x.src !== r.id); p.occupancy = p.occupancy.filter(x => x.src !== r.id); p.vehicles = p.vehicles.filter(x => x.src !== r.id); } p.sources.splice(p.sources.indexOf(r), 1); } }
    };
    const cfg = cfgs[dataTab];
    cfg.after = (g) => {
      g.querySelectorAll('[data-exp]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.exp; const data = { passageiros: p.passengers, rotas: p.routes.map(r => Object.assign({}, r, { veiculos: JSON.stringify(r.veiculos) })), paradas: p.stops.map(s => { const o = Object.assign({}, s); delete o.tok; return o; }) }[k]; App.exportXlsx(k + '.xlsx', { [k]: data }); }));
      g.querySelectorAll('.rawDl').forEach(b => b.addEventListener('click', async () => { const raw = await S.getRaw(b.dataset.id); if (!raw) return U.toast('Original não disponível para esta fonte', 'err'); const cols = raw.headers; U.download('original_' + b.dataset.id + '.csv', '\ufeff' + [cols.join(';'), ...raw.rows.map(r => cols.map(c => String(r[c] == null ? '' : r[c]).replace(/;/g, ',')).join(';'))].join('\n'), 'text/csv'); }));
      const sv = g.querySelector('#syncVeh'); if (sv) sv.addEventListener('click', () => { I.apply_frota([], { merge: 'add' }, {}, { importadas: 0 }); App.dirty(); U.toast('Capacidade e quantidade de veículos atualizadas nas rotas'); });
    };
    H.grid(box, cfg);
  }

  function exportAll() {
    const p = P(); const trips = App.get('trips');
    App.exportXlsx('ROTA-TN_' + U.clean(p.name).replace(/ /g, '_') + '_' + U.ymd(new Date()) + '.xlsx', {
      LEIA_ME: [{ projeto: p.name, gerado: new Date().toLocaleString('pt-BR'), base: E.BASES[prm().base], escala_ref: prm().refDate + ' ' + prm().refGrupo + ' dia ' + prm().refDiaCiclo + (prm().refConfirmada ? ' (confirmada)' : ' (HIPÓTESE)'), capacidade: prm().capNominal, teto: prm().teto, taxa_utilizacao: prm().taxaUtil, obs: 'Demanda cadastral ≠ passageiros transportados. Ver aba DICIONARIO.' }],
      DIM_PASSAGEIROS: p.passengers.map(x => ({ id: x.id, turma: x.turma, jornada: x.jornadaCat, jornada_original: x.jornada, status: x.status, categoria_status: E.statusCat(x), bairro: x.bairro, ponto: x.pontoId, lat: x.lat, lon: x.lon, ignorar: !!x.ignorar, fonte: x.src })),
      REL_PASSAGEIRO_ROTA: p.passengers.map(x => ({ id: x.id, rota_ida: x.rotaIda, rota_retorno: x.rotaRetorno, rota_fds_ida: E.idaRoute(x, 'FDS').rota, regra: E.idaRoute(x, 'FDS').origem === 'migracao' ? 'ROP→TN fim de semana' : 'cadastro' })),
      DIM_ROTAS: p.routes.map(r => ({ codigo: r.codigo, grupo: r.grupo, destino: r.destino, status: r.status, capacidade: r.capacidade, veic_I07: r.veiculos.I07, veic_R07: r.veiculos.R07, veic_I19: r.veiculos.I19, veic_R19: r.veiculos.R19, km_viagem: r.kmViagem })),
      REL_ROTA_PONTO: p.stops.map(s => ({ id: s.id, rota: s.rotaId, seq: s.seq, ponto_fisico: s.grupoId, bairro: s.bairro, via: s.via, endereco: s.endereco, referencia: s.referencia, horario: s.horario, sentido: s.sentido, lat: s.lat, lon: s.lon })),
      DIM_PONTOS: p.stopGroups,
      DIM_VEICULOS: p.vehicles,
      DIM_CALENDARIO: E.calendar().map(d => ({ data: d.date, dia: d.dowName, tipo: d.tipo, feriado: d.feriado, grupo: d.grupo, dia_ciclo: d.diaCiclo, entrada_07: d.entraDia, retorno_07: d.saiManha, entrada_19: d.entraNoite, retorno_19: d.saiDia, transicao: d.trans.join(' | ') })),
      FATO_DEMANDA: trips.map(t => ({ data: t.date, dia: U.DOW[t.dow], tipo: t.tipo, grupo: t.grupo, cenario: t.cenario, rota: t.rota, horario: t.hora, sentido: t.sentido, turmas: Object.entries(t.turmas).map(([k, v]) => k + ':' + v).join(' '), demanda_cadastral: t.demCad, migracao_fds: t.migr, demanda_projetada: t.demProj, demanda_efetiva: t.demEf, veiculos: t.veic, cap_nominal: t.capNom, cap_util: t.capUtil, ocupacao: t.ocup, saldo_util: t.saldo, frota_minima: t.frotaMin })),
      FATO_OCUPACAO: p.occupancy, EFICIENCIA_ROTAS: App.get('prio'),
      QUALIDADE: App.get('quality').issues.map(i => ({ tipo: i.tipo, gravidade: i.gravidade, registros: i.n, descricao: i.desc, exemplos: i.ids.slice(0, 30).join(', ') })),
      INVENTARIO: E.inventory(), PLANO_ACAO: p.actions, HISTORICO: p.log,
      DICIONARIO: [
        { campo: 'demanda_cadastral', def: 'Pessoas da base selecionada escaladas para a viagem pelas regras 2×2 e ROP/TN.' },
        { campo: 'demanda_projetada', def: 'teto(demanda_cadastral × taxa de utilização).' },
        { campo: 'cap_util', def: 'veículos × piso(capacidade × teto de ocupação).' },
        { campo: 'ocupacao', def: 'demanda_projetada ÷ cap_nominal.' },
        { campo: 'saldo_util', def: 'cap_util − demanda_projetada. Negativo = acima do teto.' },
        { campo: 'frota_minima', def: 'teto(demanda_projetada ÷ capacidade útil de um veículo).' },
        { campo: 'retorno_07', def: 'Turma noturna que iniciou a jornada às 19h do dia anterior.' }]
    });
  }

  /* ====================== PARÂMETROS ====================== */
  V.params = (el) => {
    const pr = prm();
    const cal = E.calendar(Object.assign({}, pr, { diasCal: 8 }));
    const groups = [...new Set(P().routes.map(r => r.grupo))].filter(Boolean).sort();
    el.innerHTML = `<div class="cols2">
      ${H.card('Escala 2×2', `
        ${pr.refConfirmada ? '' : H.note('A data de referência ainda é uma <b>hipótese</b>. Confirme com a operação qual grupo trabalhava em qual dia.', 'warn')}
        <div class="row">${H.field('Data de referência', `<input type="date" data-p="refDate" value="${pr.refDate}">`)}${H.field('Grupo nessa data', H.select('', [['AC', 'A/C trabalhando'], ['BD', 'B/D trabalhando']], pr.refGrupo, 'data-p="refGrupo"'))}${H.field('Dia do bloco', H.select('', [[1, '1º dia'], [2, '2º dia']], pr.refDiaCiclo, 'data-p="refDiaCiclo" data-num="1"'))}</div>
        <label class="chk"><input type="checkbox" data-p="refConfirmada" ${pr.refConfirmada ? 'checked' : ''}> Data de referência confirmada pela operação</label>
        <div class="row">${H.field('Início do calendário', `<input type="date" data-p="calInicio" value="${pr.calInicio}">`)}${H.field('Dias simulados', `<input type="number" min="4" max="120" data-p="diasCal" data-num="1" value="${pr.diasCal}">`)}</div>
        <div class="row">${H.field('Horário turno dia (entrada/retorno noite)', `<input data-p="horaDia" value="${pr.horaDia}">`)}${H.field('Horário turno noite', `<input data-p="horaNoite" value="${pr.horaNoite}">`)}</div>
        ${H.field('Feriados (um por linha, AAAA-MM-DD)', `<textarea data-p="feriados" rows="3">${pr.feriados.join('\n')}</textarea>`)}
        <label class="chk"><input type="checkbox" data-p="feriadoComoFds" ${pr.feriadoComoFds ? 'checked' : ''}> Feriado segue a regra de fim de semana</label>
        <div class="mini-cal">${cal.map(d => `<div class="${d.grupo} ${d.tipo}"><b>${U.fmtDate(d.date)} ${d.dowName}</b><span>${d.grupo === 'AC' ? 'A/C' : 'B/D'} · ${d.tipo === 'FDS' ? 'FDS' : 'útil'}</span><small>07h ret.: ${d.saiManha}</small></div>`).join('')}</div>
      `, { q: 'Define quem trabalha em cada data. Base de todo o dimensionamento.' })}
      ${H.card('Regras de demanda', `
        <div class="row">${H.field('Grupo em análise (escopo)', H.select('', groups.length ? groups : ['TN'], pr.escopo, 'data-p="escopo"'))}${H.field('Grupo de influência', H.select('', groups.length ? groups : ['ROP'], pr.grupoInfluencia, 'data-p="grupoInfluencia"'))}</div>
        <label class="chk"><input type="checkbox" data-p="regraFds" ${pr.regraFds ? 'checked' : ''}> No fim de semana, colaboradores de turno ${pr.grupoInfluencia}→${pr.escopo} fazem a ida pela rota de retorno</label>
        ${H.field('Base de passageiros usada nas análises', H.select('', Object.entries(E.BASES), pr.base, 'data-p="base"'))}
        <label class="chk"><input type="checkbox" data-p="pendenteNaProvavel" ${pr.pendenteNaProvavel ? 'checked' : ''}> Status pendente/vazio entra na base provável (não excluir automaticamente)</label>
        <label class="chk"><input type="checkbox" data-p="incluirAdm" ${pr.incluirAdm ? 'checked' : ''}> Incluir administrativos (somente dias úteis)</label>
        <div class="row">${H.field('Ida ADM', `<input data-p="admIda" value="${pr.admIda}">`)}${H.field('Retorno ADM', `<input data-p="admVolta" value="${pr.admVolta}">`)}</div>
        <div class="row">${H.field('Taxa hipotética de utilização', `<input type="number" step="0.01" min="0" max="1" data-p="taxaUtil" data-num="1" value="${pr.taxaUtil}">`, '1 = todos os escalados embarcam')}${H.field('Risco aceitável de lotação (α)', `<input type="number" step="0.01" min="0.001" max="0.5" data-p="alfaRisco" data-num="1" value="${pr.alfaRisco}">`)}</div>
        <label class="chk"><input type="checkbox" data-p="usarTaxaReal" ${pr.usarTaxaReal ? 'checked' : ''}> No risco de lotação, usar a taxa real (ocupação ÷ cadastro) quando houver base de ocupação</label>
      `, { q: 'Regras operacionais editáveis.' })}
      ${H.card('Capacidade e limites', `
        <div class="row">${H.field('Capacidade nominal padrão', `<input type="number" data-p="capNominal" data-num="1" value="${pr.capNominal}">`)}${H.field('Teto de ocupação', `<input type="number" step="0.01" data-p="teto" data-num="1" value="${pr.teto}">`, 'Capacidade útil = piso(cap × teto) → ' + Math.floor(pr.capNominal * pr.teto + 1e-9) + ' passageiros')}${H.field('Ocupação de referência', `<input type="number" step="0.01" data-p="ocupRef" data-num="1" value="${pr.ocupRef}">`)}</div>
        <div class="row">${H.field('Baixa ocupação abaixo de', `<input type="number" step="0.01" data-p="ocupBaixa" data-num="1" value="${pr.ocupBaixa}">`)}${H.field('Intermediária abaixo de', `<input type="number" step="0.01" data-p="faixaInter" data-num="1" value="${pr.faixaInter}">`)}${H.field('Adequada abaixo de', `<input type="number" step="0.01" data-p="faixaAdequada" data-num="1" value="${pr.faixaAdequada}">`, 'acima disso até a capacidade útil = próxima ao limite')}</div>
        <label class="chk"><input type="checkbox" data-p="compartilharMesmoHorario" ${pr.compartilharMesmoHorario ? 'checked' : ''}> Mesmo veículo faz a entrada e o retorno do mesmo horário (ex.: traz a turma do dia e leva a da noite às 07h)</label>
        <button class="btn ghost sm" id="applyCapAll">Aplicar capacidade padrão a todas as rotas</button>
      `)}
      ${H.card('Território e agrupamentos', `
        <div class="row">${H.field('Raio para agrupar pessoas (m)', `<input type="number" data-p="raioCluster" data-num="1" value="${pr.raioCluster}">`)}${H.field('Distância aceitável até a parada (m)', `<input type="number" data-p="raioCobertura" data-num="1" value="${pr.raioCobertura}">`)}</div>
        <div class="row">${H.field('Similaridade mínima de texto (paradas)', `<input type="number" step="0.05" min="0.1" max="1" data-p="simTextoMin" data-num="1" value="${pr.simTextoMin}">`)}${H.field('Distância máx. mesmo ponto físico (m)', `<input type="number" data-p="distMaxGrupo" data-num="1" value="${pr.distMaxGrupo}">`)}</div>
        <label class="chk"><input type="checkbox" data-p="exigirMesmoBairro" ${pr.exigirMesmoBairro ? 'checked' : ''}> Só agrupar paradas do mesmo bairro</label>
        <div class="row">${H.field('Proximidade zera a partir de (m)', `<input type="number" data-p="proxMax" data-num="1" value="${pr.proxMax}">`)}${H.field('Desvio máximo aceito (m, 0 = sem limite)', `<input type="number" data-p="limiteImpacto" data-num="1" value="${pr.limiteImpacto}">`, 'restrição obrigatória da compatibilidade')}</div>
        <div class="row">${H.field('Otimização: máx. rotas por grupo', `<input type="number" min="1" max="5" data-p="optMaxGrupo" data-num="1" value="${pr.optMaxGrupo}">`)}${H.field('Otimização: índice mínimo', `<input type="number" step="0.05" data-p="optMinIdx" data-num="1" value="${pr.optMinIdx}">`)}</div>
        <h4>Pesos do índice de compatibilidade</h4>
        <div class="row">${Object.entries(pr.pesos).map(([k, v]) => H.field(k, `<input type="number" step="0.05" data-w="${k}" value="${v}">`)).join('')}</div>
        <p class="muted small">Pesos iniciais propostos: ponto físico em comum (0,20) e capacidade (0,20) pesam mais porque indicam sobreposição real e viabilidade; bairro, via, grupos de pessoas e proximidade (0,15 cada) indicam relação territorial. Ajuste após validação de campo. Restrições obrigatórias (destino, horário/sentido, relação territorial, desvio máximo) eliminam pares independentemente da nota.</p>
      `)}
    </div>`;
    el.querySelectorAll('[data-p]').forEach(inp => inp.addEventListener('change', () => {
      const k = inp.dataset.p; const old = pr[k]; let v;
      if (inp.type === 'checkbox') v = inp.checked; else if (k === 'feriados') v = inp.value.split(/\s+/).map(U.parseDate).filter(Boolean); else if (inp.dataset.num) v = U.num(inp.value); else v = inp.value;
      if (k === 'horaDia' || k === 'horaNoite' || k === 'admIda' || k === 'admVolta') v = U.normHora(v);
      pr[k] = v; S.log('parâmetro', k, k, old, v); App.dirty(); App.refresh();
    }));
    el.querySelectorAll('[data-w]').forEach(inp => inp.addEventListener('change', () => { pr.pesos[inp.dataset.w] = U.num(inp.value) || 0; App.dirty(); }));
    el.querySelector('#applyCapAll').addEventListener('click', () => { P().routes.forEach(r => r.capacidade = pr.capNominal); App.dirty(); U.toast('Capacidade aplicada'); });
  };

  /* ====================== AUDITORIA ====================== */
  V.auditoria = (el) => {
    const p = P(), pr = prm(); const rc = App.get('reconcile');
    const bases = Object.keys(E.BASES).map(b => ({ b, n: E.paxBase(b).length }));
    const prelim = { 'Rotas TN': 13, 'Ocorrências de parada TN': 579, 'Registros retorno TN': 1547, 'Registros ida TN': 808, 'Pessoas distintas TN': 1592, 'ROP→TN': 770, 'TN→TN': 762, 'TN→outros': 46, 'Outros→TN': 15, 'ROP→TN turno': 708, 'ROP→TN ADM': 62 };
    const atual = { 'Rotas TN': rc.routesTN.length, 'Ocorrências de parada TN': rc.stopsTN, 'Registros retorno TN': rc.retTN, 'Registros ida TN': rc.idaTN, 'Pessoas distintas TN': rc.unicosTN, 'ROP→TN': rc.ropTn, 'TN→TN': rc.tnTn, 'TN→outros': rc.tnOutros, 'Outros→TN': rc.outrosTn, 'ROP→TN turno': rc.ropTnTurno, 'ROP→TN ADM': rc.ropTnAdm };
    const pre94 = { 'TN-01': [58, 53, 35, 32], 'TN-02': [26, 18, 24, 12], 'TN-03': [18, 35, 16, 22], 'TN-04': [20, 19, 14, 9], 'TN-05': [27, 27, 12, 19], 'TN-07': [32, 39, 15, 18], 'TN-08': [39, 29, 26, 20], 'TN-09': [33, 27, 18, 27], 'TN-10': [46, 23, 35, 21], 'TN-11': [18, 18, 10, 9], 'TN-12': [24, 14, 18, 14], 'TN-13': [26, 31, 15, 23], 'TN-15': [80, 68, 41, 42] };
    el.innerHTML = `
      <div class="kpis">${H.kpi('Registros no cadastro', U.fmt(rc.registros))}${H.kpi('Pessoas únicas (ID)', U.fmt(rc.unicos), rc.duplicados ? rc.duplicados + ' registros duplicados' : 'sem duplicidade', rc.duplicados ? 'warn' : '')}${H.kpi('Na base de análise', U.fmt(rc.registrosBase), E.BASES[pr.base])}${H.kpi('Vinculados a ' + pr.escopo, U.fmt(rc.unicosTN), 'ida ' + U.fmt(rc.idaTN) + ' · retorno ' + U.fmt(rc.retTN))}</div>
      <div class="cols2">
      ${H.card('Impacto de cada base (filtro)', H.table(bases, [{ label: 'Base', f: r => E.BASES[r.b] + (r.b === pr.base ? ' ' + H.badge('em uso', 'ok') : '') }, { label: 'Registros', num: true, f: r => U.fmt(r.n) }, { label: '% do total', num: true, f: r => U.pct(r.n / Math.max(1, rc.registros)) }]) + `<p class="muted small">A classificação de cada valor de status é editável em Dados → Status.</p>`, { q: 'Quantos registros sobram em cada critério.' })}
      ${H.card('Fluxos cadastrais (grupo ida → grupo retorno)', H.table(rc.flows.slice(0, 15).map(([k, v]) => ({ k, v })), [{ label: 'Fluxo', k: 'k' }, { label: 'Registros', num: true, f: r => U.fmt(r.v) }]) + H.note(`${pr.grupoInfluencia}→${pr.escopo}: ${rc.ropTn} registros = ${rc.ropTnTurno} turno + ${rc.ropTnAdm} ADM + ${rc.ropTnOutros} sem classificação ${rc.ropTnTurno + rc.ropTnAdm + rc.ropTnOutros === rc.ropTn ? '✓ reconciliado' : '✗ não fecha'}`))}
      </div>
      ${H.card('Recalculado × números preliminares do prompt', H.table(Object.keys(prelim).map(k => ({ k, pre: prelim[k], at: atual[k] })), [{ label: 'Indicador', k: 'k' }, { label: 'Preliminar', num: true, f: r => U.fmt(r.pre) }, { label: 'Recalculado', num: true, f: r => `<b>${U.fmt(r.at)}</b>` }, { label: 'Diferença', num: true, f: r => { const d = r.at - r.pre; return `<span class="${d ? 'txt-warn' : 'txt-ok'}">${d > 0 ? '+' : ''}${U.fmt(d)}</span>`; } }]) + `<p class="muted small">Recalculado com a base “${E.BASES[pr.base]}”. Diferenças vêm de filtros de status, deduplicação e mudanças de cadastro. Use sempre o recalculado.</p>`, { q: 'Os números anteriores eram referência; aqui está o auditado.' })}
      ${H.card('Retorno ' + pr.escopo + ' por turma (registros cadastrais)', `<div class="cols2"><div>${H.table(rc.retByTurma.map(([k, v]) => ({ k, v })), [{ label: 'Turma', k: 'k' }, { label: 'Registros', num: true, f: r => U.fmt(r.v) }], { foot: ['Total', U.fmt(U.sum(rc.retByTurma.map(x => x[1])))] })}</div><div>${H.table(rc.matRet, [{ label: 'Rota', k: 'rota' }, ...['A', 'B', 'C', 'D'].map(t => ({ label: t, num: true, f: r => { const pre = (pre94[r.rota] || [])[['A', 'B', 'C', 'D'].indexOf(t)]; return `${r[t]}${pre != null && pre !== r[t] ? ` <small class="muted" title="preliminar">(${pre})</small>` : ''}`; } })), { label: 'ADM', num: true, k: 'ADM' }, { label: 'S/ turma', num: true, k: 'ST' }, { label: 'Total', num: true, f: r => `<b>${r.total}</b>` }], { foot: ['Total', ...['A', 'B', 'C', 'D', 'ADM', 'ST', 'total'].map(t => U.fmt(U.sum(rc.matRet.map(r => r[t]))))] })}<p class="muted small">Entre parênteses: valor preliminar quando diferente.</p></div></div>`, { q: 'Registros ≠ passageiros transportados. Não somar turmas que não viajam juntas.' })}
      ${H.card('Divergências cadastrais', H.table(App.get('quality').issues, [{ label: 'Tipo', k: 'tipo' }, { label: 'Gravidade', f: r => H.badge(r.gravidade, r.gravidade === 'Alta' ? 'crit' : r.gravidade === 'Média' ? 'warn' : '') }, { label: 'Registros', num: true, f: r => U.fmt(r.n) }, { label: 'Exemplos', f: r => `<small>${U.esc(r.ids.slice(0, 6).join(', '))}${r.n > 6 ? '…' : ''}</small>` }]), { tools: '<button class="btn sm ghost" onclick="App.go(\'qualidade\')">Ver qualidade</button>' })}`;
  };

  /* ====================== ROP × TN ====================== */
  V.roptn = (el) => {
    const pr = prm(); const r = E.ropTn();
    const max = Math.max(1, ...r.cell.values());
    el.innerHTML = `
      <div class="kpis">${H.kpi('Pessoas ' + pr.grupoInfluencia + '→' + pr.escopo, U.fmt(r.xs.length))}${H.kpi('De turno (migram no FDS)', U.fmt(U.sum(r.migr.map(m => m.total))))}${H.kpi('Administrativos', U.fmt(U.sum(r.migr.map(m => m.adm))), 'regra não aplicada')}${H.kpi('Sem classificação', U.fmt(r.inconsist.length), 'revisar jornada/turma', r.inconsist.length ? 'warn' : '')}</div>
      ${H.card('Migração da ida para ' + pr.escopo + ' no fim de semana (por turma)', H.table(r.migr, [{ label: 'Rota ' + pr.escopo, k: 'rota' }, ...['A', 'B', 'C', 'D'].map(t => ({ label: t, num: true, k: t })), { label: 'Total turno', num: true, f: x => `<b>${x.total}</b>` }, { label: 'ADM (fora)', num: true, k: 'adm' }], { foot: ['Total', ...['A', 'B', 'C', 'D', 'total', 'adm'].map(t => U.sum(r.migr.map(x => x[t])))] }) + H.note('Essas pessoas somam-se à ida da rota ' + pr.escopo + ' nos sábados, domingos' + (pr.feriadoComoFds ? ' e feriados' : '') + ', apenas quando a turma estiver escalada. A–B entram 07h; C–D entram 19h.'), { q: 'Quanto a demanda de ida das ' + pr.escopo + ' cresce no fim de semana?' })}
      ${H.card('Matriz ' + pr.grupoInfluencia + ' (ida) × ' + pr.escopo + ' (retorno)', `<div class="tw"><table class="t heat"><thead><tr><th>${pr.grupoInfluencia} \\ ${pr.escopo}</th>${r.tns.map(t => `<th class="num">${t}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>${r.rops.map(a => `<tr><th>${a}</th>${r.tns.map(b => { const v = r.cell.get(a + '|' + b) || 0; return `<td class="num" style="${v ? H.heat(v, max) : ''}" title="${a} → ${b}: ${v}">${v || ''}</td>`; }).join('')}<td class="num"><b>${U.sum(r.tns.map(b => r.cell.get(a + '|' + b) || 0))}</b></td></tr>`).join('')}</tbody></table></div>`, { q: 'Quais rotas de ida alimentam cada rota de retorno.' })}
      <div class="cols2">
        ${H.card('Por bairro', H.bars(r.bairros.slice(0, 15).map(([k, v]) => ({ label: k, v }))))}
        ${H.card('Por status cadastral', H.table(r.status.map(([k, v]) => ({ k, v })), [{ label: 'Classificação', k: 'k' }, { label: 'Pessoas', num: true, k: 'v' }]) + (r.inconsist.length ? H.note('Vínculos sem jornada/turma reconhecida: ' + r.inconsist.slice(0, 20).map(x => x.id).join(', ') + (r.inconsist.length > 20 ? '…' : ''), 'warn') : ''))}
      </div>`;
  };

  /* ====================== CAPACIDADE ====================== */
  V.capacidade = (el) => {
    const p = P(), pr = prm(); const trips = App.get('trips'); const sm = App.get('sm');
    const rotas = p.routes.filter(r => r.grupo === pr.escopo);
    const g = App.get('global'), f = App.get('fleet');
    el.innerHTML = `
      ${p.vehicles.length ? '' : H.note('Frota real ainda não informada: usando <b>hipótese</b> de 1 veículo de ' + pr.capNominal + ' lugares por viagem. Edite abaixo ou importe a planilha de frota.', 'warn')}
      <div class="kpis">${H.kpi('Veículos simultâneos (pico atual)', U.fmt(f.curMax), f.peakCur ? U.fmtDate(f.peakCur.split('|')[0]) + ' ' + f.peakCur.split('|')[1] : '')}${H.kpi('Veículos-viagem no período', U.fmt(g.veicViagem))}${H.kpi('Assentos ofertados', U.fmt(g.cap))}${H.kpi('Capacidade útil por veículo', Math.floor(pr.capNominal * pr.teto + 1e-9) + ' pax', U.pct(Math.floor(pr.capNominal * pr.teto + 1e-9) / pr.capNominal, 2) + ' de ' + pr.capNominal)}</div>
      ${H.card('Frota por rota e viagem (editável)', `<div class="tw"><table class="t edit"><thead><tr><th>Rota</th><th>Status</th><th class="num">Lugares/veíc.</th><th class="num">Útil/veíc.</th>${E.SLOTS.map(s => `<th class="num">${s.label}<br><small>veículos</small></th>`).join('')}<th class="num">Pico demanda</th><th class="num">Frota mín. pico</th></tr></thead><tbody>
        ${rotas.map(r => { const util = Math.floor((r.capacidade || pr.capNominal) * pr.teto + 1e-9); const pk = Math.max(0, ...E.CENARIOS.flatMap(c => E.SLOTS.map(s => (sm.get(r.codigo + '|' + c.k + '|' + s.k) || {}).max || 0))); return `<tr data-r="${r.codigo}"><th><span class="dot" style="background:${r.cor}"></span>${r.codigo}</th><td>${H.select('', ['Ativa', 'Em análise', 'Reserva', 'Desativada'], r.status, 'data-f="status"')}</td><td><input class="num" data-f="capacidade" value="${r.capacidade}"></td><td class="num">${util}</td>${E.SLOTS.map(s => `<td><input class="num" data-v="${s.k}" value="${r.veiculos[s.k]}"></td>`).join('')}<td class="num">${pk}</td><td class="num"><b>${util ? Math.ceil(pk / util) : '—'}</b></td></tr>`; }).join('')}
      </tbody></table></div><div class="row"><button class="btn sm ghost" id="setAll1">Todas as viagens = 1 veículo</button><button class="btn sm ghost" id="setMin">Preencher com a frota mínima (simulação)</button></div>`, { q: 'Quanto conseguimos transportar em cada viagem? Uma rota pode ter mais de um veículo e capacidades diferentes.' })}
      ${H.card('Saldo de capacidade por cenário (pior caso)', `<div class="tw"><table class="t heat"><thead><tr><th>Rota</th>${E.CENARIOS.map(c => E.SLOTS.map(s => `<th class="num small" title="${c.label} · ${s.label}">${c.k.replace('UTIL', 'Út').replace('FDS', 'FDS')}<br>${s.k}</th>`).join('')).join('')}</tr></thead><tbody>${rotas.map(r => `<tr><th>${r.codigo}</th>${E.CENARIOS.map(c => E.SLOTS.map(s => { const o = sm.get(r.codigo + '|' + c.k + '|' + s.k); if (!o) return '<td class="muted num">—</td>'; const sal = o.capUtil - o.max; return `<td class="num ${sal < 0 ? 'neg' : ''}" style="${sal < 0 ? 'background:#fde2e1;color:#991b1b;font-weight:600' : H.heat(sal, Math.floor(pr.capNominal * pr.teto))}" title="Saldo útil = ${o.capUtil} − ${o.max}">${sal}</td>`; }).join('')).join('')}</tr>`).join('')}</tbody></table></div><p class="muted small">Saldo útil = capacidade útil − demanda máxima do cenário. Negativo (vermelho) = acima do teto. Escuro = mais assentos sobrando.</p>`)}
      ${H.method('Capacidade nominal da viagem = Σ assentos dos veículos alocados. Capacidade útil = Σ piso(assentos × teto ' + pr.teto + '). Ocupação = passageiros ÷ capacidade nominal. Frota mínima teórica = teto(demanda ÷ capacidade útil por veículo).')}`;
    el.querySelectorAll('tr[data-r]').forEach(tr => {
      const r = P().routes.find(x => x.codigo === tr.dataset.r);
      tr.querySelectorAll('[data-v]').forEach(i => i.addEventListener('change', () => { const old = r.veiculos[i.dataset.v]; r.veiculos[i.dataset.v] = Math.max(0, U.num(i.value) || 0); S.log('rota', r.codigo, 'veículos ' + i.dataset.v, old, r.veiculos[i.dataset.v]); App.dirty(); App.refresh(); }));
      tr.querySelectorAll('[data-f]').forEach(i => i.addEventListener('change', () => { const k = i.dataset.f; const old = r[k]; r[k] = k === 'capacidade' ? (U.num(i.value) || pr.capNominal) : i.value; S.log('rota', r.codigo, k, old, r[k]); App.dirty(); App.refresh(); }));
    });
    el.querySelector('#setAll1').addEventListener('click', () => { rotas.forEach(r => E.SLOTS.forEach(s => r.veiculos[s.k] = 1)); App.dirty(); App.refresh(); });
    el.querySelector('#setMin').addEventListener('click', () => { if (!confirm('Substituir a frota atual pela frota mínima teórica? (Use isto só para simular; guarde um backup.)')) return; E.autoSize(rotas, trips); App.dirty(); App.refresh(); });
  };
})();

/* ROTA TN — utilitários gerais */
var App = window.App || {};
window.App = App;

App.U = (function () {
  const U = {};

  U.uid = (p) => (p || 'X') + '-' + Math.random().toString(36).slice(2, 8).toUpperCase() + Date.now().toString(36).slice(-3).toUpperCase();

  U.pad = (n, w) => String(n).padStart(w || 4, '0');

  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  U.deaccent = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '');

  U.clean = (s) => U.deaccent(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

  // Abreviações comuns de endereços
  const ABREV = {
    av: 'avenida', avd: 'avenida', aven: 'avenida', r: 'rua', ra: 'rua', tv: 'travessa', trav: 'travessa',
    rod: 'rodovia', rdv: 'rodovia', br: 'br', est: 'estrada', estr: 'estrada', pca: 'praca', pc: 'praca', pr: 'praca',
    al: 'alameda', jd: 'jardim', jard: 'jardim', vl: 'vila', res: 'residencial', resid: 'residencial', cj: 'conjunto',
    conj: 'conjunto', qd: 'quadra', q: 'quadra', lt: 'lote', n: 'numero', no: 'numero', nr: 'numero', num: 'numero',
    prox: 'proximo', prx: 'proximo', esq: 'esquina', pto: 'ponto', pt: 'ponto', ed: 'edificio', edif: 'edificio',
    sta: 'santa', sto: 'santo', s: 'sao', dr: 'doutor', prof: 'professor', gov: 'governador', pres: 'presidente',
    mal: 'marechal', gal: 'general', cel: 'coronel', cap: 'capitao', ten: 'tenente', bec: 'beco', lgo: 'largo',
    pq: 'parque', prq: 'parque', faz: 'fazenda', sit: 'sitio', km: 'km', ave: 'avenida', bairro: 'bairro'
  };
  const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'em', 'na', 'no', 'ao', 'frente', 'ponto', 'parada', 'proximo', 'numero', 'em frente', 'sn', 's n']);

  U.normAddr = (s) => U.clean(s).split(' ').map(t => ABREV[t] || t).join(' ').trim();
  U.tokens = (s) => U.normAddr(s).split(' ').filter(t => t && !STOP.has(t) && t.length > 1);

  U.jaccard = (a, b) => {
    const A = new Set(a), B = new Set(b);
    if (!A.size && !B.size) return 0;
    let i = 0; A.forEach(x => { if (B.has(x)) i++; });
    return i / (A.size + B.size - i);
  };

  // Código de rota padronizado: "tn 5" -> "TN-05"
  U.normRoute = (s) => {
    if (s == null) return '';
    let t = U.deaccent(String(s)).toUpperCase().trim();
    if (!t || t === '-' || t === 'NAN' || t === 'NULL') return '';
    const m = t.match(/^([A-Z]+)\s*[-_ ]?\s*0*(\d+)\s*([A-Z]?)$/);
    if (m) return m[1] + '-' + m[2].padStart(2, '0') + (m[3] || '');
    return t.replace(/\s+/g, ' ');
  };
  U.routeGroup = (code) => { const m = String(code || '').match(/^([A-Z]+)/); return m ? m[1] : ''; };

  U.normTurma = (s) => {
    const t = U.deaccent(String(s == null ? '' : s)).toUpperCase().trim();
    if (!t) return '';
    const m = t.match(/(?:TURMA|TRM|TURNO)?\s*([ABCD])\b/);
    if (m && t.length <= 12) return m[1];
    if (/ADM|ADMIN|COMERC|HORARIO ADM/.test(t)) return 'ADM';
    if (/^[ABCD]$/.test(t)) return t;
    return t;
  };

  U.normHora = (v) => {
    if (v == null || v === '') return '';
    if (typeof v === 'number') { // fração do dia (Excel)
      const mins = Math.round((v % 1) * 1440);
      return U.pad(Math.floor(mins / 60), 2) + ':' + U.pad(mins % 60, 2);
    }
    const m = String(v).match(/(\d{1,2})\s*[:hH]\s*(\d{0,2})/);
    if (m) return U.pad(+m[1], 2) + ':' + U.pad(+(m[2] || 0), 2);
    return String(v).trim();
  };

  U.num = (v) => {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const s = String(v).trim().replace(/\s/g, '');
    let t = s;
    if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    else if (t.includes(',')) t = (t.match(/,/g).length > 1) ? t.replace(/,/g, '') : t.replace(',', '.');
    else if ((t.match(/\./g) || []).length > 1) t = t.replace(/\./g, '');
    const n = Number(t);
    return isFinite(n) ? n : null;
  };

  // Datas sem fuso (YYYY-MM-DD)
  U.parseDate = (v) => {
    if (v == null || v === '') return null;
    if (v instanceof Date) return U.ymd(v);
    if (typeof v === 'number') { const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000); return d.toISOString().slice(0, 10); }
    const s = String(v).trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + U.pad(m[2], 2) + '-' + U.pad(m[1], 2); }
    return null;
  };
  U.ymd = (d) => d.getFullYear() + '-' + U.pad(d.getMonth() + 1, 2) + '-' + U.pad(d.getDate(), 2);
  U.addDays = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d + n)); return dt.toISOString().slice(0, 10); };
  U.dow = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
  U.diffDays = (a, b) => { const p = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 86400000); };
  U.DOW = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  U.fmtDate = (ymd) => ymd ? ymd.slice(8, 10) + '/' + ymd.slice(5, 7) : '';

  U.fmt = (n, d) => (n == null || !isFinite(n)) ? '—' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  U.pct = (n, d) => (n == null || !isFinite(n)) ? '—' : (n * 100).toLocaleString('pt-BR', { minimumFractionDigits: d == null ? 1 : d, maximumFractionDigits: d == null ? 1 : d }) + '%';
  U.brl = (n) => (n == null || !isFinite(n)) ? '—' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

  U.sum = (a) => a.reduce((s, x) => s + (+x || 0), 0);
  U.mean = (a) => a.length ? U.sum(a) / a.length : null;
  U.std = (a) => { if (a.length < 2) return 0; const m = U.mean(a); return Math.sqrt(U.sum(a.map(x => (x - m) ** 2)) / (a.length - 1)); };
  U.pctile = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };

  U.groupBy = (arr, fn) => { const m = new Map(); arr.forEach(x => { const k = fn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; };
  U.countBy = (arr, fn) => { const m = new Map(); arr.forEach(x => { const k = fn(x); m.set(k, (m.get(k) || 0) + 1); }); return m; };

  // Distância em linha reta (m)
  U.haversine = (lat1, lon1, lat2, lon2) => {
    const R = 6371000, toR = Math.PI / 180;
    const dLa = (lat2 - lat1) * toR, dLo = (lon2 - lon1) * toR;
    const a = Math.sin(dLa / 2) ** 2 + Math.cos(lat1 * toR) * Math.cos(lat2 * toR) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  };
  U.validCoord = (lat, lon) => lat != null && lon != null && isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);

  // P(X > k) para X ~ Binomial(n, p) — risco de lotação
  U.binomTail = (n, p, k) => {
    if (k >= n) return 0; if (k < 0) return 1;
    if (p <= 0) return 0; if (p >= 1) return 1;
    let logP = n * Math.log(1 - p), cdf = 0; // P(X=0)
    const lr = Math.log(p / (1 - p));
    for (let i = 0; i <= k; i++) {
      cdf += Math.exp(logP);
      logP += Math.log((n - i) / (i + 1)) + lr;
    }
    return Math.max(0, 1 - cdf);
  };
  // menor k com P(X>k) <= alfa
  U.binomQuantile = (n, p, alfa) => { for (let k = 0; k <= n; k++) if (U.binomTail(n, p, k) <= alfa) return k; return n; };

  U.sha256 = async (txt) => {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  };

  U.download = (name, content, mime) => {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };

  U.toast = (msg, type) => {
    const el = document.createElement('div'); el.className = 'toast ' + (type || ''); el.textContent = msg;
    document.body.appendChild(el); setTimeout(() => el.classList.add('show'), 10);
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 3200);
  };

  // Paleta de cores para rotas
  U.PALETTE = ['#0f6e6e', '#1f5fa8', '#c2410c', '#7c3aed', '#15803d', '#b91c1c', '#0369a1', '#a16207', '#be185d', '#4d7c0f', '#6d28d9', '#0e7490', '#9a3412', '#334155', '#047857', '#1d4ed8', '#86198f', '#854d0e'];

  return U;
})();

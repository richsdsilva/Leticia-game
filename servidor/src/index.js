// Servidor das salas do Parkour na Escola (Cloudflare Workers + Durable Objects, plano grátis).
// Ele só passa os recados de um aparelho para o outro. Não guarda nada: quando todos saem, a sala some.
import { DurableObject } from 'cloudflare:workers';

const PODE = [/^https:\/\/[a-z0-9-]+\.github\.io$/i, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/]; // páginas que podem usar este servidor
const MAX_GENTE = 10, VOLTA_EM = 25e3, DEPOIS_DO_1 = 45e3, LIMITE = 7 * 60e3, PARADA = 15 * 60e3, CODIGO = /^[A-HJ-NP-Z2-9]{5}$/;

export default {
  async fetch(req, env) {
    const url = new URL(req.url), c = url.pathname.match(/^\/sala\/([A-Z0-9]{5})$/)?.[1];
    if (!c || !CODIGO.test(c)) return new Response('Salas do Parkour na Escola: funcionando.', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Precisa ser WebSocket', { status: 426 });
    if (!PODE.some(r => r.test(req.headers.get('Origin') || ''))) return new Response('Página não permitida', { status: 403 });
    return env.SALAS.get(env.SALAS.idFromName(c)).fetch(req);
  },
};

const limpa = t => limpa_(t).split(' ').some(feia) ? 'Jogador' : limpa_(t);
const limpa_ = t => String(t ?? '').replace(/[\u0000-\u001f\u007f<>\u200b-\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Jogador';
const num = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(+v) ? +v : 0));

/* Filtro do chat: troca palavrão por *** e não deixa passar telefone, e-mail, link nem @ de rede social. */
const FEIAS = 'porra putaria caralh merda bosta puta puto foder fodas fodid fudid fuder foda-se fodase cacete buceta boceta viado viadinh bicha arrombad cuzao cuzinho vagabund vadia otari babaca idiota imbecil retardad desgrac corno cornud pqp vsf vtnc fdp krl prr punhet siririca transar sexo porno pornô nudes estupr fuck shit bitch pussy dick cunt nigger nazi'.split(' ');
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', '$': 's', '!': 'i' };
const chao = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[013457@$!]/g, c => LEET[c]).replace(/(.)\1+/g, '$1');
const SOZINHAS = new Set(['cu', 'cus']), RADICAIS = FEIAS.map(chao).map(p => p.replace(/[^a-z]/g, ''));
const feia = p => { const q = chao(p).replace(/[^a-z]/g, ''); return !!q && (SOZINHAS.has(q) || RADICAIS.some(r => r.length < 4 ? q === r : r === 'puta' || r === 'puto' || r === 'corno' || r === 'dick' || r === 'sexo' || r === 'bicha' ? q === r || q === r + 's' : q.startsWith(r))); };
export function filtra(t) {
  t = String(t ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100); if (!t) return ['', 'vazio'];
  if ((t.match(/\d/g) || []).length >= 7 || /(https?:|www\.|\.com|\.br\b|\.gg|\.me\b|\S@\S|@\w{3}|whats|zap\b|insta(gram)?\b|tiktok|discord|telegram|snapchat)/i.test(t) || /\b(minha senha|meu endere[cç]o|moro (na|no|em)|rua \w+|meu (n[uú]mero|telefone|celular) [eé]|estudo (na|no) (escola|col[eé]gio))/i.test(t)) return ['', 'dados'];
  if (/^(\S[\s._-]+){3,}\S$/.test(t) && RADICAIS.some(r => r.length > 3 && chao(t).replace(/[^a-z]/g, '').includes(r))) return ['***', '']; // l e t r a s separadas
  return [t.split(' ').map(p => feia(p) ? '***' : p).join(' '), ''];
}

export class Sala extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.zera(); }
  zera() { clearInterval(this.rel); this.rel = null; this.aberta = false; this.max = MAX_GENTE; this.gente = []; this.jogo = null; this.mexeu = Date.now(); }
  async fetch(req) {
    const q = new URL(req.url).searchParams, [cli, ws] = Object.values(new WebSocketPair()); ws.accept(); this.entra(ws, q.get('criar') === '1', q.get('max'));
    return new Response(null, { status: 101, webSocket: cli });
  }
  entra(ws, criar, max) {
    let eu = null, conta = 0, seg = 0; const nega = t => { try { ws.send(JSON.stringify({ k: 'erro', t })); ws.close(4000, 'nao'); } catch { /* ok */ } }, prazo = setTimeout(() => { if (!eu) nega('demorou'); }, 10e3);
    ws.addEventListener('message', e => {
      if (typeof e.data !== 'string' || e.data.length > 4000) return; const s = Math.floor(Date.now() / 1000); if (s !== seg) { seg = s; conta = 0; } if (++conta > 90) return; // ninguém consegue entupir a sala
      let m; try { m = JSON.parse(e.data); } catch { return; } if (!m || typeof m !== 'object') return;
      if (!eu) {
        if (m.k !== 'oi') return; clearTimeout(prazo); const t = String(m.t || '').slice(0, 40), velho = this.aberta && t && this.gente.find(g => g.t === t);
        if (velho) { const w = velho.ws; eu = velho; eu.ws = ws; eu.on = true; eu.saiu = 0; eu.v = m.v; if (w && w !== ws) try { w.close(4001, 'trocou'); } catch { /* ok */ } }
        else {
          if (criar) { if (this.aberta) return nega('usado'); this.zera(); this.aberta = true; this.max = Math.round(num(max, 2, MAX_GENTE)); this.rel = setInterval(() => this.passo(), 1000); } else if (!this.aberta) return nega('naoexiste');
          if (this.gente.length >= this.max) return nega('cheia'); let id = 0; while (this.gente.some(g => g.id === id)) id++; let nome = limpa(m.nome); for (let i = 2; this.gente.some(g => g.nome.toLowerCase() === nome.toLowerCase()); i++) nome = limpa(m.nome).slice(0, 10) + ' ' + i;
          eu = { id, t, nome, v: m.v, ws, on: true, saiu: 0, p: null }; this.gente.push(eu); this.gente.sort((a, b) => a.id - b.id);
        }
        this.mexeu = Date.now(); this.manda(eu, { k: 'sala', eu: eu.id, max: this.max, gente: this.lista(), jogo: this.jogo?.d || null, dentro: !!eu.p, p: eu.p && [eu.p.c, eu.p.f, eu.p.t], placar: this.placar() }); this.todos({ k: 'gente', gente: this.lista() }, eu); return;
      }
      if (eu.ws === ws) this.recebe(eu, m);
    });
    const fecha = () => { clearTimeout(prazo); if (eu && eu.ws === ws) { eu.on = false; eu.ws = null; eu.saiu = Date.now(); this.todos({ k: 'gente', gente: this.lista() }); if (eu.tchau) this.tira(eu); } }; ws.addEventListener('close', fecha); ws.addEventListener('error', fecha);
  }
  lista() { return this.gente.map(g => ({ id: g.id, nome: g.nome, v: g.v, on: g.on })); }
  placar() { const o = {}; for (const g of this.gente) if (g.p) o[g.id] = [g.p.c, g.p.f]; return o; }
  manda(g, m) { if (g.ws) try { g.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch { /* ok */ } }
  todos(m, menos) { const t = JSON.stringify(m); for (const g of this.gente) if (g !== menos) this.manda(g, t); }
  recebe(eu, m) {
    if (m.k === 'p') { if (Array.isArray(m.d) && m.d.length < 12) this.todos({ k: 'p', i: eu.id, d: m.d }, eu); return; } // onde o boneco está
    this.mexeu = Date.now();
    if (m.k === 'vai' && !this.jogo && m.d && typeof m.d === 'object') { // alguém entrou em uma porta: todo mundo vai junto
      for (const g of this.gente) g.p = g.on ? { c: 0, f: 0, t: 0 } : null;
      this.jogo = { ini: Date.now(), fim: 0, d: { ...m.d, quem: eu.id, nome: eu.nome, semente: 1 + Math.floor(Math.random() * 2e9), dono: this.gente.find(g => g.on).id, lista: this.gente.filter(g => g.on).map(g => g.id) } };
      this.todos({ k: 'vai', jogo: this.jogo.d, gente: this.lista() }); return;
    }
    if (m.k === 'placar' && this.jogo && eu.p && !eu.p.f) { eu.p = { c: num(m.c, 0, 999), f: [0, 1, 2].includes(m.f) ? m.f : 0, t: Date.now() - this.jogo.ini }; this.todos({ k: 'placar', p: this.placar() }); if (eu.p.f === 1 && !this.jogo.fim) { this.jogo.fim = Date.now() + DEPOIS_DO_1; if (this.jogando().length) this.todos({ k: 'tempo', s: DEPOIS_DO_1 / 1000 }); } this.confere(); return; }
    if (m.k === 'x' && this.jogo) { const t = { k: 'x', i: eu.id, d: m.d }; if (m.para !== undefined) { const g = this.gente.find(q => q.id === m.para); if (g) this.manda(g, t); } else this.todos(t, eu); return; }
    if (m.k === 'final' && this.jogo && eu.id === this.jogo.d.dono && Array.isArray(m.L)) { const L = m.L.slice(0, 10).map(q => ({ g: this.gente.find(g => g.id === q?.[0]), time: q?.[1] ? 1 : 0, c: num(q?.[2], 0, 99), lugar: num(q?.[3], 1, 10) })).filter(q => q.g); this.podio(L.map(q => ({ id: q.g.id, nome: q.g.nome, c: q.c, f: q.lugar === 1 ? 1 : 0, t: 0, lugar: q.lugar, time: q.time })), m.g); return; }
    if (m.k === 'chat') { // só quem está na sala recebe, e nada fica guardado
      const t = Date.now(); eu.fala = (eu.fala || []).filter(q => t - q < 10e3); if (eu.fala.length > 5) return this.manda(eu, { k: 'chatnao', t: 'rapido' }); const [txt, nao] = filtra(m.t); if (nao) return nao === 'dados' && this.manda(eu, { k: 'chatnao', t: 'dados' });
      eu.fala.push(t); this.todos({ k: 'chat', i: eu.id, nome: eu.nome, t: txt }); return;
    }
    if (m.k === 'tchau') { eu.tchau = 1; try { eu.ws.close(1000, 'tchau'); } catch { /* ok */ } eu.on = false; eu.ws = null; this.tira(eu); }
  }
  jogando() { return this.gente.filter(g => g.on && g.p && !g.p.f); }
  confere() { if (this.jogo && !this.jogando().length && !this.jogo.acaba) this.jogo.acaba = Date.now() + 1200; }
  podio(L, g) { this.jogo = null; for (const q of this.gente) q.p = null; this.todos({ k: 'podio', L, g }); }
  tira(eu) {
    if (!this.gente.includes(eu)) return; this.gente = this.gente.filter(g => g !== eu); if (!this.gente.length) return this.zera(); this.todos({ k: 'gente', gente: this.lista() });
    if (this.jogo?.d.time && eu.id === this.jogo.d.dono) { this.jogo = null; for (const q of this.gente) q.p = null; this.todos({ k: 'acabou', t: 'Quem comandava a partida saiu.' }); } else this.confere();
  }
  passo() { // uma vez por segundo
    const t = Date.now(); for (const g of [...this.gente]) if (!g.on && t - g.saiu > VOLTA_EM) this.tira(g); if (!this.aberta) return;
    const j = this.jogo; if (j && ((j.acaba && t > j.acaba) || (!j.d.time && ((j.fim && t > j.fim) || t - j.ini > LIMITE)) || t - j.ini > 2 * LIMITE)) {
      const L = this.gente.filter(g => g.p).map(g => ({ id: g.id, nome: g.nome, ...g.p })).sort((a, b) => (b.f === 1) - (a.f === 1) || (a.f === 1 ? a.t - b.t : b.c - a.c)); L.forEach((q, i) => { const a = L[i - 1]; q.lugar = a && q.f !== 1 && a.f !== 1 && a.c === q.c ? a.lugar : i + 1; }); this.podio(L);
    }
    if (!this.jogo && t - this.mexeu > PARADA) { this.todos({ k: 'erro', t: 'parada' }); for (const g of this.gente) try { g.ws?.close(4002, 'parada'); } catch { /* ok */ } this.zera(); }
  }
}

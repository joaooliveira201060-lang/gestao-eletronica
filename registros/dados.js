// Acesso aos dados, usado pelas páginas de Registros e do RATE.
// Com config.js preenchido, grava no Supabase. Em branco, grava só neste aparelho.
{
const cfg = window.REGISTROS_CONFIG || {}, nuvem = !!(cfg.url && cfg.chavePublica)
const sb = nuvem ? supabase.createClient(cfg.url, cfg.chavePublica, { auth: { storageKey: 'registros-sessao' } }) : null
const FOTOS = 'reg-fotos'
let eu = null, membros = [], ouvintes = [], relogio = null
const erro = e => { const t = new Error(e?.message || 'erro'); t.code = /^(42501|P0001|23)/.test(e?.code || '') ? 'invalid_argument' : 'unavailable'; t.pg = e?.code; return t }
const ok = r => { if (r.error) throw erro(r.error); return r.data }
const um = r => { const d = ok(r); if (!d.length) throw erro({ code: '42501', message: 'sem permissão' }); return d }
async function tudo(tabela, colunas) {
  const l = []
  for (let i = 0; ; i += 1000) { const p = ok(await sb.from(tabela).select(colunas).order('id').range(i, i + 999)); l.push(...p); if (p.length < 1000) return l }
}

/* Modo de teste: localStorage para registros, IndexedDB para o RATE (fotos) */
const lerL = () => { try { return JSON.parse(localStorage.getItem('registros-v1')) || { registros: {}, liberacoes: {} } } catch { return { registros: {}, liberacoes: {} } } }
const gravL = d => { try { localStorage.setItem('registros-v1', JSON.stringify(d)) } catch { throw Object.assign(new Error('cheio'), { code: 'quota_exceeded' }) } }
let idbP
const idb = (modo, fn) => (idbP ??= new Promise((s, n) => { const q = indexedDB.open('registros-rate', 1); q.onupgradeneeded = () => q.result.createObjectStore('r', { keyPath: 'id' }); q.onsuccess = () => s(q.result); q.onerror = () => n(q.error) }))
  .then(d => new Promise((s, n) => { const q = fn(d.transaction('r', modo).objectStore('r')); q.onsuccess = () => s(q.result); q.onerror = () => n(q.error) }))

async function ler(col) {
  if (!nuvem) return Object.entries(lerL()[col]).map(([id, d]) => ({ id, d }))
  return (await tudo('reg_' + col, 'id,dados')).map(r => ({ id: r.id, d: r.dados }))
}
async function avisar() {
  for (const o of ouvintes) {
    try { const l = await ler(o.col); o.fn({ docs: l.map(x => ({ id: x.id, data: () => structuredClone(x.d) })), metadata: { fromCache: false } }) }
    catch (e) { o.err?.(e) }
  }
}
const db = {
  collection: col => ({ onSnapshot(fn, err) {
    ouvintes.push({ col, fn, err })
    clearTimeout(relogio); relogio = setTimeout(avisar, 0)
    if (nuvem && ouvintes.length === 1) { setInterval(() => document.hidden || avisar(), 30000); addEventListener('focus', avisar) }
  } }),
  doc(caminho) {
    const [col, id] = caminho.split('/'), t = nuvem && sb.from('reg_' + col)
    const local = f => { const d = lerL(); f(d[col]); gravL(d) }
    return {
      async get() { const d = nuvem ? ok(await t.select('dados').eq('id', id))[0]?.dados : lerL()[col][id]; return { exists: !!d, data: () => d && structuredClone(d) } },
      async set(d) {
        if (!nuvem) local(c => c[id] = d)
        else if (col === 'liberacoes') um(await t.insert({ id, dados: d }).select('id'))
        else um(await t.update({ dados: d }).eq('id', id).select('id'))
        await avisar()
      },
      async update(p) { const s = await this.get(); if (!s.exists) throw erro({ code: '42501' }); await this.set({ ...s.data(), ...p }) },
      async delete() { if (!nuvem) local(c => delete c[id]); else um(await t.delete().eq('id', id).select('id')); await avisar() },
    }
  },
  // Cria com número sequencial; se outra pessoa pegou o número antes, tenta o seguinte.
  async criar(prefixo, d) {
    const ids = (await ler('registros')).map(x => x.id).filter(x => x.startsWith(prefixo))
    let n = ids.reduce((m, x) => Math.max(m, +x.slice(prefixo.length) || 0), 0) + 1
    for (let i = 0; i < 30; i++, n++) {
      const id = prefixo + String(n).padStart(4, '0')
      if (!nuvem) { const l = lerL(); l.registros[id] = d; gravL(l); await avisar(); return id }
      const r = await sb.from('reg_registros').insert({ id, tipo: d.tipo, dados: d }).select('id')
      if (r.error?.code === '23505') continue
      um(r); await avisar(); return id
    }
    throw erro({})
  },
}

const escreve = () => !nuvem || ['gestor', 'tecnico'].includes(eu?.papel)
const user = {
  id: async () => eu?.id ?? null, canEdit: async () => !nuvem || eu?.papel === 'gestor', can: async () => escreve(),
  profiles: async ids => Object.fromEntries(ids.map(i => [i, { name: membros.find(m => m.id === i)?.nome || '' }])),
}
const downloads = { async save({ filename, data }) {
  const u = URL.createObjectURL(data), a = Object.assign(document.createElement('a'), { href: u, download: filename })
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000)
} }

/* RATE */
const url64 = b => new Promise((s, n) => { const f = new FileReader(); f.onload = () => s(f.result); f.onerror = n; f.readAsDataURL(b) })
let fila = Promise.resolve()
const rate = {
  async resumo() {
    if (!nuvem) return (await idb('readonly', s => s.getAll())).map(r => ({ id: r.id, laudo: r.laudo, num: r.num, st: r.st, concl: r.f.concl || '' }))
    return (await tudo('reg_rates', 'id,laudo_id,numero,status,conclusao')).map(r => ({ id: r.id, laudo: r.laudo_id, num: r.numero, st: r.status, concl: r.conclusao }))
  },
  async listar() {
    const l = nuvem ? (await tudo('reg_rates', 'id,dados')).map(r => r.dados) : await idb('readonly', s => s.getAll())
    return l.sort((a, b) => b.upd - a.upd)
  },
  async abrir(id) {
    if (!nuvem) return idb('readonly', s => s.get(id))
    const r = ok(await sb.from('reg_rates').select('dados').eq('id', id))[0]?.dados
    if (!r) return null
    r.salvo = true
    for (const g of r.gp) for (const f of g.fotos) if (f.p) f.d = await url64(ok(await sb.storage.from(FOTOS).download(f.p)))
    return r
  },
  gravar(r) { return fila = fila.catch(() => {}).then(() => this._gravar(r)) },
  async _gravar(r) {
    if (!escreve()) return
    if (!nuvem) return idb('readwrite', s => s.put(r))
    for (const g of r.gp) for (const f of g.fotos) if (!f.p) {
      const p = r.id + '/' + crypto.randomUUID() + '.jpg', b = Uint8Array.from(atob(f.d.split(',')[1]), c => c.charCodeAt(0))
      ok(await sb.storage.from(FOTOS).upload(p, new Blob([b], { type: 'image/jpeg' }), { contentType: 'image/jpeg' })); f.p = p
    }
    const linha = () => { const d = structuredClone(r); delete d.salvo; d.gp.forEach(g => g.fotos.forEach(f => delete f.d)); return { numero: r.num, laudo_id: r.laudo || null, status: r.st, conclusao: r.f.concl || '', dados: d } }
    if (r.salvo) { um(await sb.from('reg_rates').update(linha()).eq('id', r.id).select('id')); return }
    for (let i = 0; i < 30; i++) {
      const x = await sb.from('reg_rates').insert({ id: r.id, ...linha() }).select('id')
      if (x.error?.code === '23505' && /reg_rates_numero/.test(x.error.message)) { r.num = r.num.slice(0, -4) + String(+r.num.slice(-4) + 1).padStart(4, '0'); continue }
      um(x); r.salvo = true; return
    }
    throw erro({})
  },
  async apagar(id) { if (!nuvem) return idb('readwrite', s => s.delete(id)); um(await sb.from('reg_rates').delete().eq('id', id).select('id')) },
}

window.Plataforma = {
  nuvem, rate, escreve,
  use: async n => ({ db, user, downloads })[n] ?? null,
  async laudo(id) { const s = await db.doc('registros/' + id).get(); return s.data() },
  // Devolve 'ok', 'entrar' (sem login) ou 'fora' (login sem cadastro na equipe).
  async iniciar() {
    if (!nuvem) { membros = [{ id: '1', nome: 'Técnico 1 (distribuição)', papel: 'tecnico', faz_distribuicao: true }, { id: '2', nome: 'Técnico 2 (laudos)', papel: 'tecnico', faz_laudo: true }]; return 'ok' }
    const { data: { session } } = await sb.auth.getSession()
    if (!session) return 'entrar'
    membros = ok(await sb.from('reg_equipe').select('*').order('nome'))
    eu = membros.find(m => m.id === session.user.id && m.ativo) || null
    return eu ? 'ok' : 'fora'
  },
  eu: () => eu, equipe: () => membros,
  async entrar(email, password) { const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error },
  async senha(password) { const { error } = await sb.auth.updateUser({ password }); if (error) throw error },
  async sair() { await sb.auth.signOut({ scope: 'local' }) },
}
}

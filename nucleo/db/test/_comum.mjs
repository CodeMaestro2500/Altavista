// Base comum dos testes do banco: Postgres em WebAssembly (PGlite) com o stub do Supabase e TODAS as migrações, em ordem.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';

export async function abrirBanco() {
  const db = new PGlite();
  const ler = f => readFileSync(new URL(f, import.meta.url), 'utf8');
  await db.exec(ler('./00_auth_stub.sql'));
  for (const f of readdirSync(new URL('../migrations/', import.meta.url)).filter(f => f.endsWith('.sql')).sort()) await db.exec(ler('../migrations/' + f));
  return db;
}

/** Usuários de teste (uuid fixo). A* = condomínio A, B* = condomínio B. */
export const U = {
  A1: '00000000-0000-0000-0000-0000000000a1', A2: '00000000-0000-0000-0000-0000000000a2', A3: '00000000-0000-0000-0000-0000000000a3',
  A4: '00000000-0000-0000-0000-0000000000a4', A5: '00000000-0000-0000-0000-0000000000a5', A6: '00000000-0000-0000-0000-0000000000a6',
  B1: '00000000-0000-0000-0000-0000000000b1',
};

export function ferramentas(db) {
  let ok = 0, falhou = 0;
  /** Executa como o usuário logado `uid` (papel authenticated, auth.uid() = uid), como o app faz no Supabase. */
  async function como(uid, q, params = []) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid]);
    await db.exec('set role authenticated');
    try { return await db.query(q, params); } finally { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub', '', false)"); }
  }
  async function teste(nome, fn) { try { await fn(); ok++; console.log('  ok  ', nome); } catch (e) { falhou++; console.log('  FALHOU', nome, '→', e.message); } }
  async function deveFalhar(p, trecho) { try { await p; } catch (e) { if (!trecho || e.message.includes(trecho)) return; throw new Error('erro diferente: ' + e.message); } throw new Error('deveria ter sido recusado'); }
  const igual = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`); };
  function fim() { console.log(`\n${ok} passaram, ${falhou} falharam`); process.exit(falhou ? 1 : 0); }
  return { como, teste, deveFalhar, igual, fim };
}

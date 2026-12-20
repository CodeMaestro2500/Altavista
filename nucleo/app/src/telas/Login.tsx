import { useState } from 'react';
import { motion } from 'motion/react';
import { repo, type Sessao } from '../dados';
import { USUARIOS_DEMO } from '../dados/local';
import { LogoAltavista } from '../ui/Icone';

/** Login com vórtice animado em CSS (camada 0/1: leve, sem 3D). A versão 3D entra depois, com esta como reserva 2D. */
export function Login({ onEntrar }: { onEntrar: (s: Sessao) => void }) {
  const [login, setLogin] = useState(''); const [senha, setSenha] = useState('');
  const [erro, setErro] = useState(''); const [ocupado, setOcupado] = useState(false);
  const demo = repo.modo === 'demonstracao';
  // Lista de usuários de teste (com PIN) só em desenvolvimento ou com ?demo=1 no endereço (A22). Nunca no modo Supabase.
  const mostrarUsuariosTeste = demo && (import.meta.env.DEV || new URLSearchParams(location.search).get('demo') === '1');
  async function entrar(e: React.FormEvent) {
    e.preventDefault(); setErro(''); setOcupado(true);
    try { onEntrar(await repo.entrar(login, senha)); } catch (x) { setErro((x as Error).message); } finally { setOcupado(false); }
  }
  return (
    <div className="relative min-h-screen overflow-hidden bg-marinho grid place-items-center px-4">
      <div aria-hidden className="absolute inset-0 grid place-items-center pointer-events-none">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="absolute rounded-full" style={{ width: `${70 + i * 30}vmin`, height: `${70 + i * 30}vmin`, opacity: 0.55 - i * 0.1,
            background: 'conic-gradient(from 0deg, transparent 0 70%, rgba(125,211,252,.55) 85%, transparent 100%)',
            WebkitMask: 'radial-gradient(circle, transparent 64%, #000 65%, #000 66%, transparent 67%)', mask: 'radial-gradient(circle, transparent 64%, #000 65%, #000 66%, transparent 67%)',
            animation: `vortice ${14 + i * 6}s linear infinite ${i % 2 ? 'reverse' : ''}` }} />
        ))}
      </div>
      <motion.form onSubmit={entrar} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
        className="relative w-full max-w-[380px] rounded-2xl bg-white/[.06] border border-white/15 backdrop-blur-md p-7 text-white shadow-2xl">
        <div className="flex items-center gap-3 mb-6"><LogoAltavista tam={44} /><div><b className="block font-marca text-[24px] tracking-wider">ALTAVISTA</b><small className="text-[10.5px] tracking-[.23em] text-ciano">SISTEMAS E INTEGRAÇÃO</small></div></div>
        <label className="block text-[13px] font-semibold text-white/80 mb-1" htmlFor="login">{demo ? 'Matrícula' : 'E-mail'}</label>
        <input id="login" value={login} onChange={e => setLogin(e.target.value)} autoComplete="username" inputMode={demo ? 'numeric' : 'email'}
          className="w-full h-12 rounded-xl bg-white/10 border border-white/20 px-3 text-[16px] outline-none focus:border-ciano mb-3" />
        <label className="block text-[13px] font-semibold text-white/80 mb-1" htmlFor="senha">{demo ? 'PIN' : 'Senha'}</label>
        <input id="senha" type="password" value={senha} onChange={e => setSenha(e.target.value)} autoComplete="current-password" inputMode={demo ? 'numeric' : 'text'}
          className="w-full h-12 rounded-xl bg-white/10 border border-white/20 px-3 text-[16px] outline-none focus:border-ciano" />
        {erro && <p role="alert" className="mt-3 text-[13.5px] text-red-300 font-semibold">{erro}</p>}
        <button disabled={ocupado} className="mt-5 w-full h-12 rounded-xl bg-primaria font-bold text-[16px] disabled:opacity-60 transition hover:brightness-110">{ocupado ? 'Entrando…' : 'Entrar'}</button>
        {mostrarUsuariosTeste && (
          <details className="mt-5 text-[12.5px] text-white/70">
            <summary className="cursor-pointer">Modo demonstração: usuários de teste</summary>
            <ul className="mt-2 space-y-0.5">{USUARIOS_DEMO.map(u => <li key={u.matricula}>{u.nome}: matrícula {u.matricula}, PIN {u.pin}</li>)}</ul>
          </details>
        )}
      </motion.form>
    </div>
  );
}

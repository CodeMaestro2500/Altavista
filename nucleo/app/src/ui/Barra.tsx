import { useEffect, useRef, useState } from 'react';
import { Icone, LogoAltavista } from './Icone';
import { useApp } from '../App';
import { MODULOS } from '../catalogo';

const NOME_TELA: Record<string, string> = { modulos: 'Módulos do condomínio', custos: 'Custos e contratações' };
const PERFIL_TXT: Record<string, string> = { ADMIN: 'Administrador', GESTOR: 'Gestor', SUPERVISOR: 'Supervisor', COLABORADOR: 'Colaborador' };

/** Faixa azul (regra do dono): só a marca ALTAVISTA, o usuário e Sair. No celular o Sair fica no menu do usuário. */
export function Barra() {
  const { sessao, ir, sair } = useApp();
  const [menu, setMenu] = useState(false); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    addEventListener('mousedown', fora); addEventListener('keydown', esc);
    return () => { removeEventListener('mousedown', fora); removeEventListener('keydown', esc); };
  }, [menu]);
  return (
    <header className="sticky top-0 z-30 h-[62px] bg-gradient-to-r from-marinho to-marinho-2 flex items-center gap-2 px-[max(2vw,10px)]">
      <button onClick={() => ir('inicio')} className="flex items-center gap-2.5 text-left min-h-[44px] min-w-0" aria-label="ALTAVISTA, ir para o Início">
        <LogoAltavista />
        <span className="leading-none"><b className="block font-marca text-[19px] tracking-wider text-white">ALTAVISTA</b><small className="hidden sm:block text-[10px] tracking-[.23em] text-ciano mt-1">SISTEMAS E INTEGRAÇÃO</small></span>
      </button>
      <span className="flex-1" />
      {sessao && <div ref={ref} className="relative">
        <button onClick={() => setMenu(v => !v)} aria-haspopup="menu" aria-expanded={menu} aria-label={`Usuário ${sessao.nome}, abrir menu`}
          className="h-11 min-w-11 px-2.5 rounded-[10px] border border-white/20 bg-white/[.07] text-white text-[13.5px] font-semibold flex items-center justify-center gap-1.5 hover:bg-ciano/20">
          <Icone nome="user" tam={18} /><span className="hidden md:inline max-w-[180px] truncate">{sessao.nome}</span>
        </button>
        {menu && <div role="menu" className="absolute right-0 top-[50px] w-[240px] bg-white rounded-xl shadow-2xl border border-borda p-1.5 z-40">
          <div className="px-3 py-2 border-b border-slate-100"><b className="block text-[14px]">{sessao.nome}</b><small className="text-mudo text-[12px]">{PERFIL_TXT[sessao.perfil]}{sessao.sindico ? ' · Síndico' : ''} · matrícula {sessao.matricula}</small></div>
          <button role="menuitem" onClick={() => { setMenu(false); sair(); }} className="w-full h-11 px-3 rounded-lg text-left text-[14px] font-semibold flex items-center gap-2 hover:bg-slate-50 text-red-700"><Icone nome="out" tam={17} />Sair</button>
        </div>}
      </div>}
      <button onClick={sair} aria-label="Sair" className="hidden sm:flex h-11 px-3 rounded-[10px] border border-white/20 bg-white/[.07] text-white text-[13.5px] font-semibold items-center gap-1.5 hover:bg-ciano/20">
        <Icone nome="out" tam={17} />Sair
      </button>
    </header>
  );
}

const iniciaisDe = (nome: string) => nome.split(' ').filter(w => w.length > 2 && !/^(condom|resid|edif)/i.test(w)).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'C';

/** Faixa do condomínio (A42): logo/iniciais + nome real + tela atual, logo abaixo da azul, em toda tela.
 *  Fora do Início leva Voltar e Início (44x44, com nome para leitor de tela). */
export function FaixaCondominio() {
  const { sessao, rota, voltar, ir } = useApp();
  if (!sessao) return null;
  const tela = rota.tela === 'inicio' ? 'Início' : rota.tela === 'modulo' ? (MODULOS.find(m => m.id === rota.id)?.titulo ?? 'Tela') : NOME_TELA[rota.tela] ?? '';
  const fora = rota.tela !== 'inicio';
  const btn = 'w-11 h-11 shrink-0 rounded-[11px] border border-borda bg-white text-tinta grid place-items-center hover:border-ciano';
  return (
    <div id="faixa-cond" className="bg-white border-b border-borda">
      <div className="max-w-[1360px] mx-auto px-[max(3vw,14px)] py-1.5 flex items-center gap-2.5">
        {fora && <button onClick={voltar} aria-label="Voltar" title="Voltar à tela anterior" className={btn}><Icone nome="back" tam={20} /></button>}
        {fora && <button onClick={() => ir('inicio')} aria-label="Início" title="Início" className={btn}><Icone nome="home" tam={19} /></button>}
        <span aria-hidden="true" className="w-10 h-10 shrink-0 rounded-[10px] bg-marinho text-ciano grid place-items-center font-marca font-bold text-[15px]">{iniciaisDe(sessao.condominio.nome)}</span>
        <div className="min-w-0 flex-1 leading-tight">
          <b className="block text-[15px] font-extrabold truncate">{sessao.condominio.nome}</b>
          <small className="block text-[12px] text-mudo truncate">{fora ? tela : 'Administração e Gestão Condominial'}</small>
        </div>
      </div>
    </div>
  );
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { repo, type ConfigModulos, type Preferencias, type Sessao, PREFS_VAZIAS } from './dados';
import { MODULOS, NIVEL, type Modulo, type Perfil } from './catalogo';
import { Barra, FaixaCondominio } from './ui/Barra';
import { Avisos, aviso } from './ui/Aviso';
import { Login } from './telas/Login';
import { Inicio } from './telas/Inicio';
import { ModulosCondominio } from './telas/ModulosCondominio';
import { Custos } from './telas/Custos';
import { TelaModulo } from './telas/TelaModulo';

export type Tela = 'inicio' | 'modulos' | 'custos' | 'modulo';
export interface Rota { tela: Tela; id?: string }
interface Ctx {
  sessao: Sessao | null; rota: Rota; ir: (t: Tela, id?: string) => void; voltar: () => void; sair: () => void;
  config: ConfigModulos; setConfig: (c: ConfigModulos) => void; prefs: Preferencias; salvarPrefs: (p: Preferencias) => void;
  visiveis: Modulo[]; desligados: Modulo[]; abrirModulo: (m: Modulo) => void;
}
const C = createContext<Ctx | null>(null);
export const useApp = () => useContext(C)!;

const PILHA = 'altavista.pilha';
const lerPilha = (): string[] => { try { return JSON.parse(sessionStorage.getItem(PILHA) || '[]'); } catch { return []; } };
const gravarPilha = (p: string[]) => { try { sessionStorage.setItem(PILHA, JSON.stringify(p.slice(-30))); } catch { /* sem armazenamento: segue sem pilha */ } };
const lerHash = (): Rota => { const [, t, id] = (location.hash || '#/inicio').split('/'); return { tela: (['inicio', 'modulos', 'custos', 'modulo'].includes(t) ? t : 'inicio') as Tela, id }; };

/** Guarda de rota única (A22): toda tela, inclusive aberta por link (#/custos, #/modulo/<id>), passa por aqui.
 *  Mesmo nível mínimo do catálogo e da RLS do banco; módulo desligado no condomínio não abre. */
type Guarda = 'ok' | 'sem-acesso' | 'desligado' | 'nao-existe';
const MODULO_DA_TELA: Partial<Record<Tela, string>> = { modulos: 'mods', custos: 'custos' };
export function acessoDaRota(r: Rota, perfil: Perfil, ligados: string[]): Guarda {
  if (r.tela === 'inicio') return 'ok';
  const id = r.tela === 'modulo' ? r.id : MODULO_DA_TELA[r.tela];
  const m = MODULOS.find(x => x.id === id);
  if (!m) return 'nao-existe';
  if (NIVEL[perfil] < NIVEL[m.minimo]) return 'sem-acesso';
  if (!m.fixo && !ligados.includes(m.id)) return 'desligado';
  return 'ok';
}
const TEXTO_GUARDA: Record<Exclude<Guarda, 'ok'>, [string, string]> = {
  'sem-acesso': ['Sem acesso', 'O seu perfil não abre esta tela. Se precisar dela, fale com o administrador do condomínio.'],
  'desligado': ['Módulo desligado', 'Este módulo está desligado neste condomínio. O administrador pode ligá-lo em Módulos do condomínio.'],
  'nao-existe': ['Tela não encontrada', 'O endereço aberto não corresponde a nenhuma tela do sistema.'],
};
function SemAcesso({ motivo }: { motivo: Exclude<Guarda, 'ok'> }) {
  const { voltar, ir } = useApp(); const [titulo, texto] = TEXTO_GUARDA[motivo];
  return (
    <div role="alert" className="max-w-[560px] mx-auto mt-10 bg-white border border-borda rounded-[18px] p-6 text-center">
      <h1 className="text-[22px] font-extrabold">{titulo}</h1>
      <p className="mt-2 text-[15px] text-[#34506F]">{texto}</p>
      <div className="mt-5 flex gap-2 justify-center">
        <button onClick={voltar} className="h-11 px-5 rounded-xl border border-borda font-bold">← Voltar</button>
        <button onClick={() => ir('inicio')} className="h-11 px-5 rounded-xl bg-primaria text-white font-bold">Início</button>
      </div>
    </div>
  );
}

export default function App() {
  const [sessao, setSessao] = useState<Sessao | null | undefined>(undefined);
  const [rota, setRota] = useState<Rota>(lerHash);
  const [config, setConfig] = useState<ConfigModulos | null>(null);
  const [prefs, setPrefs] = useState<Preferencias>(PREFS_VAZIAS);

  useEffect(() => { repo.sessaoAtual().then(setSessao).catch(() => setSessao(null)); }, []);
  useEffect(() => { const f = () => setRota(lerHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => {
    if (!sessao) { setConfig(null); return; }
    Promise.all([repo.modulos(), repo.preferencias()]).then(([c, p]) => { setConfig(c); setPrefs(p); })
      .catch(e => { aviso(e.message, 'erro'); setConfig({ perfil: '', ligados: [] }); });
  }, [sessao]);

  const ir = useCallback((t: Tela, id?: string) => { location.hash = '/' + t + (id ? '/' + id : ''); }, []);
  /** Pilha própria (A53): Voltar nunca sai do app. Vazia (ex.: aberto por link) → Início. Fica no sessionStorage para o F5. */
  useEffect(() => {
    const f = () => { const h = location.hash || '#/inicio'; const p = lerPilha();
      if (p.length > 1 && p[p.length - 2] === h) p.pop(); else if (p[p.length - 1] !== h) p.push(h);
      gravarPilha(p); };
    f(); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f);
  }, []);
  const voltar = useCallback(() => { const p = lerPilha(); if (p.length > 1) history.back(); else ir('inicio'); }, [ir]);
  const sair = useCallback(async () => { await repo.sair(); setSessao(null); gravarPilha([]); location.hash = '/inicio'; }, []);
  const salvarPrefs = useCallback((p: Preferencias) => { setPrefs(p); repo.salvarPreferencias(p).catch(e => aviso(e.message, 'erro')); }, []);

  const { visiveis, desligados } = useMemo(() => {
    if (!sessao || !config) return { visiveis: [], desligados: [] };
    // A45: "em breve" só o administrador vê (no bloco recolhido do Início)
    const pode = (m: Modulo) => NIVEL[sessao.perfil] >= NIVEL[m.minimo] && (m.situacao !== 'breve' || sessao.perfil === 'ADMIN');
    return { visiveis: MODULOS.filter(m => pode(m) && config.ligados.includes(m.id)), desligados: MODULOS.filter(m => pode(m) && !config.ligados.includes(m.id)) };
  }, [sessao, config]);

  const abrirModulo = useCallback((m: Modulo) => {
    if (m.id === 'mods') return ir('modulos');
    if (m.id === 'custos') return ir('custos');
    ir('modulo', m.id);
  }, [ir]);

  if (sessao === undefined || (sessao && !config)) return <div className="grid place-items-center min-h-screen text-mudo">Carregando…</div>;
  if (!sessao) return <><Login onEntrar={setSessao} /><Avisos /></>;

  const guarda = acessoDaRota(rota, sessao.perfil, config!.ligados);
  const ctx: Ctx = { sessao, rota, ir, voltar, sair, config: config!, setConfig, prefs, salvarPrefs, visiveis, desligados, abrirModulo };
  return (
    <C.Provider value={ctx}>
      <Barra />
      <FaixaCondominio />
      {repo.modo === 'demonstracao' && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 text-[12.5px] px-4 py-1.5 text-center">
          {sessao.perfil === 'ADMIN'
            ? <>Modo demonstração: os dados ficam só neste aparelho. O banco multi-condomínio (Supabase) ainda não foi contratado; veja <button className="underline font-semibold min-h-[44px] sm:min-h-0" onClick={() => ir('custos')}>Custos e contratações</button>.</>
            : 'Versão de demonstração'}
        </div>
      )}
      <main className="max-w-[1360px] mx-auto px-[max(3vw,14px)] pb-24">
        {guarda !== 'ok' ? <SemAcesso motivo={guarda} /> : <>
          {rota.tela === 'inicio' && <Inicio />}
          {rota.tela === 'modulos' && <ModulosCondominio />}
          {rota.tela === 'custos' && <Custos />}
          {rota.tela === 'modulo' && <TelaModulo id={rota.id ?? ''} />}
        </>}
      </main>
      <Avisos />
    </C.Provider>
  );
}

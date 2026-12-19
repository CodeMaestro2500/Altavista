import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { repo, type ConfigModulos, type Preferencias, type Sessao, PREFS_VAZIAS } from './dados';
import { MODULOS, NIVEL, type Modulo } from './catalogo';
import { Barra } from './ui/Barra';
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

const lerHash = (): Rota => { const [, t, id] = (location.hash || '#/inicio').split('/'); return { tela: (['inicio', 'modulos', 'custos', 'modulo'].includes(t) ? t : 'inicio') as Tela, id }; };

export default function App() {
  const [sessao, setSessao] = useState<Sessao | null | undefined>(undefined);
  const [rota, setRota] = useState<Rota>(lerHash);
  const [config, setConfig] = useState<ConfigModulos>({ perfil: 'padrao', ligados: [] });
  const [prefs, setPrefs] = useState<Preferencias>(PREFS_VAZIAS);

  useEffect(() => { repo.sessaoAtual().then(setSessao).catch(() => setSessao(null)); }, []);
  useEffect(() => { const f = () => setRota(lerHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => {
    if (!sessao) return;
    Promise.all([repo.modulos(), repo.preferencias()]).then(([c, p]) => { setConfig(c); setPrefs(p); }).catch(e => aviso(e.message, 'erro'));
  }, [sessao]);

  const ir = useCallback((t: Tela, id?: string) => { location.hash = '/' + t + (id ? '/' + id : ''); }, []);
  const voltar = useCallback(() => { if (history.length > 1) history.back(); else ir('inicio'); }, [ir]);
  const sair = useCallback(async () => { await repo.sair(); setSessao(null); location.hash = '/inicio'; }, []);
  const salvarPrefs = useCallback((p: Preferencias) => { setPrefs(p); repo.salvarPreferencias(p).catch(e => aviso(e.message, 'erro')); }, []);

  const { visiveis, desligados } = useMemo(() => {
    if (!sessao) return { visiveis: [], desligados: [] };
    const pode = (m: Modulo) => NIVEL[sessao.perfil] >= NIVEL[m.minimo];
    return { visiveis: MODULOS.filter(m => pode(m) && config.ligados.includes(m.id)), desligados: MODULOS.filter(m => pode(m) && !config.ligados.includes(m.id)) };
  }, [sessao, config]);

  const abrirModulo = useCallback((m: Modulo) => {
    if (m.id === 'mods') return ir('modulos');
    if (m.id === 'custos') return ir('custos');
    ir('modulo', m.id);
  }, [ir]);

  if (sessao === undefined) return <div className="grid place-items-center min-h-screen text-mudo">Carregando…</div>;
  if (!sessao) return <><Login onEntrar={setSessao} /><Avisos /></>;

  const ctx: Ctx = { sessao, rota, ir, voltar, sair, config, setConfig, prefs, salvarPrefs, visiveis, desligados, abrirModulo };
  return (
    <C.Provider value={ctx}>
      <Barra />
      {repo.modo === 'demonstracao' && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 text-[12.5px] px-4 py-1.5 text-center">
          Modo demonstração: os dados ficam só neste aparelho. O banco multi-condomínio (Supabase) ainda não foi contratado; veja <button className="underline font-semibold" onClick={() => ir('custos')}>Custos e contratações</button>.
        </div>
      )}
      <main className="max-w-[1360px] mx-auto px-[max(3vw,14px)] pb-24">
        {rota.tela === 'inicio' && <Inicio />}
        {rota.tela === 'modulos' && <ModulosCondominio />}
        {rota.tela === 'custos' && <Custos />}
        {rota.tela === 'modulo' && <TelaModulo id={rota.id ?? ''} />}
      </main>
      <Avisos />
    </C.Provider>
  );
}

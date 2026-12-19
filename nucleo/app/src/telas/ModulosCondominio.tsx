import { useMemo, useState } from 'react';
import { useApp } from '../App';
import { FIXOS, GRUPOS, MODULOS, PERFIS_CONDOMINIO, custosDoModulo } from '../catalogo';
import { repo } from '../dados';
import { aviso } from '../ui/Aviso';
import { Icone } from '../ui/Icone';

/** Nível 1 de configuração: o administrador escolhe o que o condomínio usa. Desligar esconde de todos e não apaga dados. */
export function ModulosCondominio() {
  const { sessao, config, setConfig, voltar } = useApp();
  const [ligados, setLigados] = useState<string[]>(config.ligados);
  const [perfil, setPerfil] = useState(config.perfil);
  const [busca, setBusca] = useState(''); const [salvando, setSalvando] = useState(false);
  const mudou = perfil !== config.perfil || ligados.length !== config.ligados.length || ligados.some(x => !config.ligados.includes(x));
  const admin = sessao!.perfil === 'ADMIN';
  const troca = (id: string) => { setLigados(l => l.includes(id) ? l.filter(x => x !== id) : [...l, id]); setPerfil(''); };
  const grupos = useMemo(() => GRUPOS.map(g => ({ g, ms: MODULOS.filter(m => m.grupo === g.nome && (!busca || (m.titulo + ' ' + m.descricao).toLowerCase().includes(busca.toLowerCase()))) })).filter(x => x.ms.length), [busca]);
  async function salvar() {
    setSalvando(true);
    try { const c = { perfil, ligados: [...new Set([...ligados, ...FIXOS])] }; await repo.salvarModulos(c); setConfig(c); aviso('Módulos do condomínio salvos.'); voltar(); }
    catch (e) { aviso((e as Error).message, 'erro'); } finally { setSalvando(false); }
  }
  if (!admin) return <p className="mt-10 text-center text-mudo">Só o administrador altera os módulos do condomínio.</p>;
  return (
    <div className="pb-20">
      <div className="flex items-end gap-4 mt-5 flex-wrap">
        <div className="flex-1 min-w-[260px]"><h1 className="text-[24px] font-extrabold">Módulos do condomínio</h1><p className="text-mudo text-[14px]">Escolha o que o condomínio usa. Módulo desligado some do Início de todos; nenhum dado é apagado.</p></div>
        <div className="bg-white border border-borda rounded-[14px] px-4 py-2 text-right"><small className="block text-[10.5px] font-extrabold text-mudo">LIGADOS</small><b className="font-marca text-[24px]">{new Set([...ligados, ...FIXOS]).size}</b> <span className="text-mudo">de {MODULOS.length}</span></div>
      </div>
      <div className="flex items-center gap-2 my-4 flex-wrap">
        <b className="text-[13px] text-[#34506F]">Começar pelo perfil:</b>
        {PERFIS_CONDOMINIO.map(x => <button key={x.k} onClick={() => { setLigados([...x.ligados, ...FIXOS]); setPerfil(x.k); }}
          className={`h-[38px] px-4 rounded-full border-[1.5px] text-[13.5px] font-bold ${perfil === x.k ? 'bg-tinta border-tinta text-white' : 'bg-white border-[#D5E0EC]'}`}>{x.nome}</button>)}
        <span className={`h-[38px] px-4 rounded-full border-[1.5px] text-[13.5px] font-bold grid place-items-center ${!perfil ? 'bg-tinta border-tinta text-white' : 'bg-white border-[#D5E0EC] text-mudo'}`}>Personalizado</span>
        <span className="flex-1" />
        <label className="flex items-center gap-2 h-10 w-[260px] max-w-full border border-borda rounded-[10px] px-3 bg-white text-mudo"><Icone nome="search" tam={16} /><input aria-label="Buscar módulo" placeholder="Buscar módulo…" value={busca} onChange={e => setBusca(e.target.value)} className="outline-none w-full bg-transparent text-tinta" /></label>
      </div>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3.5 items-start">
        {grupos.map(({ g, ms }) => {
          const nOn = ms.filter(m => ligados.includes(m.id) || m.fixo).length, todos = nOn === ms.length;
          return (
            <section key={g.nome} className="bg-white border border-borda rounded-2xl overflow-hidden">
              <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-slate-100"><i className="w-1 h-4 rounded" style={{ background: g.cor }} /><h2 className="flex-1 text-[12.5px] font-extrabold tracking-wider uppercase text-[#34506F]">{g.nome}</h2>
                <span className="text-[12px] font-bold text-mudo">{nOn}/{ms.length}</span>
                <button className="text-primaria text-[12px] font-bold" onClick={() => { const ids = ms.filter(m => !m.fixo).map(m => m.id); setLigados(l => todos ? l.filter(x => !ids.includes(x)) : [...new Set([...l, ...ids])]); setPerfil(''); }}>{todos ? 'Desligar todos' : 'Ligar todos'}</button></div>
              {ms.map(m => { const on = ligados.includes(m.id) || !!m.fixo; const custo = custosDoModulo(m.id); return (
                <div key={m.id} className={`flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-50 ${on ? '' : 'opacity-60'}`}>
                  <div className="flex-1"><b className="block text-[13.5px]">{m.titulo}</b><small className="text-[11.5px] text-mudo">{m.fixo ? 'Sempre ligado' : m.descricao}</small>
                    {custo.length > 0 && <small className="block text-[11.5px] font-bold text-amber-800">$ Tem custo se usado: {custo.join(', ')}</small>}</div>
                  <button role="switch" aria-checked={on} aria-label={m.titulo} disabled={m.fixo} onClick={() => troca(m.id)}
                    className={`relative w-11 h-[26px] rounded-full transition ${on ? 'bg-emerald-600' : 'bg-slate-300'} disabled:opacity-70 disabled:cursor-not-allowed`}>
                    <span className={`absolute top-[3px] w-5 h-5 rounded-full bg-white shadow transition-all ${on ? 'left-[21px]' : 'left-[3px]'}`} /></button>
                </div>); })}
            </section>);
        })}
      </div>
      <div className="fixed left-0 right-0 bottom-0 bg-white border-t border-[#D5E0EC] flex items-center gap-3 px-[max(3vw,14px)] py-3 z-30 shadow-[0_-6px_18px_rgba(11,31,58,.06)]">
        <span className="flex-1 text-[13px] text-[#34506F] hidden sm:block">Desligar não apaga nada: ao religar, cadastros e históricos voltam.</span>
        <button onClick={voltar} className="h-11 px-4 rounded-xl border border-borda font-bold">Cancelar</button>
        <button onClick={salvar} disabled={!mudou || salvando} className="h-11 px-5 rounded-xl bg-primaria text-white font-bold disabled:opacity-50">{salvando ? 'Salvando…' : 'Salvar alterações'}</button>
      </div>
    </div>
  );
}

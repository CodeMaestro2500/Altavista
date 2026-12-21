import { useEffect, useMemo, useState } from 'react';
import { DndContext, closestCenter, PointerSensor, TouchSensor, KeyboardSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, useSortable, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../App';
import { CORES, FAVORITOS_PADRAO, GRUPOS, MODULOS, custosDoModulo, type Grupo, type Modulo } from '../catalogo';
import { repo, type Preferencias } from '../dados';
import { Icone } from '../ui/Icone';

/** A45: sem selo "ativo"; só "em breve" (que só o administrador vê). */
const SELO: Record<Modulo['situacao'], [string, string] | null> = { pronto: null, atual: null, breve: ['em breve', 'bg-amber-100 text-amber-900'] };

function useSensores() {
  return useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
}

function Botao({ m, editando, favorito, selo: num, onAbrir, onTirar, onFavorito }: { m: Modulo; editando: boolean; favorito: boolean; selo?: number; onAbrir: () => void; onTirar: () => void; onFavorito: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: m.id });
  const [bg, fg] = CORES[m.cor]; const custo = custosDoModulo(m.id); const sl = SELO[m.situacao];
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 20 : undefined }}
      className={`relative ${editando && !isDragging ? 'balanca' : ''}`}>
      <button {...attributes} {...listeners} onClick={() => !editando && onAbrir()} title={m.descricao}
        className={`w-full text-left bg-white border-[1.5px] border-borda rounded-[14px] p-3 min-h-[128px] flex flex-col gap-1.5 shadow-sm transition
          hover:border-ciano hover:shadow-lg hover:-translate-y-0.5 touch-manipulation select-none ${isDragging ? 'shadow-2xl ring-2 ring-ciano' : ''} ${custo.length ? 'pb-8' : ''}`}>
        <span className="w-[38px] h-[38px] rounded-[10px] grid place-items-center" style={{ background: bg, color: fg }}><Icone nome={m.icone} tam={21} /></span>
        {sl && <span className={`absolute top-2.5 right-2.5 text-[11px] font-extrabold rounded-lg px-1.5 py-0.5 ${sl[1]}`}>{sl[0]}</span>}
        {!!num && <span aria-label={`${num} esperando você`} className="absolute top-2 right-2 min-w-[24px] h-6 px-1.5 rounded-full bg-red-600 text-white text-[12px] font-extrabold grid place-items-center">{num}</span>}
        <b className="text-[13.5px] leading-tight text-tinta">{m.titulo}</b>
        <small className="text-[11.5px] leading-snug text-mudo">{m.descricao}</small>
        {custo.length > 0 && <span className="absolute left-3 bottom-2.5 text-[11px] font-extrabold rounded-lg px-1.5 py-0.5 bg-amber-100 text-amber-900" title={`Tem custo se ativado: ${custo.join(', ')}. Nada foi contratado.`}>$ tem custo</span>}
      </button>
      {editando && <>
        <button onClick={onTirar} aria-label={`Tirar ${m.titulo} do meu Início`} className="absolute -top-3 -right-3 w-11 h-11 grid place-items-center"><span className="w-[26px] h-[26px] rounded-full bg-red-500 text-white border-2 border-white grid place-items-center"><Icone nome="x" tam={13} /></span></button>
        <button onClick={onFavorito} aria-label={favorito ? `Tirar ${m.titulo} dos favoritos` : `Pôr ${m.titulo} nos favoritos`} className="absolute bottom-1 right-1 w-11 h-11 rounded-lg bg-amber-50 border border-amber-200 text-amber-600 grid place-items-center">
          <Icone nome="star" tam={15} className={favorito ? 'fill-amber-500' : ''} />
        </button>
      </>}
    </div>
  );
}

function Divisao({ g, itens, editando, escondidos, favoritos, selos = {}, mudarOrdem, onAdicionar, acoes }: {
  g: Grupo & { fav?: boolean }; itens: Modulo[]; editando: boolean; escondidos: number; favoritos: string[]; selos?: Record<string, number>;
  mudarOrdem: (ids: string[]) => void; onAdicionar: () => void; acoes: { abrir: (m: Modulo) => void; tirar: (id: string) => void; favorito: (id: string) => void };
}) {
  const sort = useSortable({ id: 'g:' + g.nome, disabled: !editando || g.fav });
  const sensores = useSensores();
  const fim = (e: DragEndEvent) => { if (!e.over || e.active.id === e.over.id) return; const ids = itens.map(x => x.id);
    mudarOrdem(arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)))); };
  return (
    <section ref={sort.setNodeRef} style={{ transform: CSS.Transform.toString(sort.transform), transition: sort.transition }} className={`${g.largo ? 'md:col-span-2' : ''} ${sort.isDragging ? 'z-20 relative' : ''}`}>
      <div className="flex items-center gap-2 mt-4 mb-2.5">
        {editando && !g.fav && <button ref={sort.setActivatorNodeRef} {...sort.attributes} {...sort.listeners} aria-label={`Arrastar a divisão ${g.nome}`} className="w-11 h-11 -ml-3 grid place-items-center text-slate-400 cursor-grab touch-none"><Icone nome="grip" tam={18} /></button>}
        <i className="w-1 h-4 rounded" style={{ background: g.cor }} />
        <h2 className="text-[12.5px] font-extrabold tracking-[.12em] uppercase text-[#34506F]">{g.fav ? '★ ' : ''}{g.nome}</h2>
        <span className="flex-1 h-px bg-[#D5E0EC]" />
      </div>
      <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={fim}>
        <SortableContext items={itens.map(x => x.id)} strategy={rectSortingStrategy}>
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(150px,1fr))]">
            {itens.map(m => <Botao key={m.id} m={m} editando={editando} favorito={favoritos.includes(m.id)} selo={selos[m.id]} onAbrir={() => acoes.abrir(m)} onTirar={() => acoes.tirar(m.id)} onFavorito={() => acoes.favorito(m.id)} />)}
            {editando && !g.fav && (
              <button onClick={onAdicionar} className="min-h-[128px] rounded-[14px] border-2 border-dashed border-sky-300 bg-sky-50 text-primaria font-extrabold text-[13px] flex flex-col items-center justify-center gap-1">
                <Icone nome="plus" tam={22} />Adicionar botões<small className="font-semibold text-mudo">{escondidos ? `${escondidos} escondido(s)` : 'nenhum escondido'}</small>
              </button>
            )}
          </div>
        </SortableContext>
      </DndContext>
    </section>
  );
}

export function Inicio() {
  const { sessao, prefs, salvarPrefs, visiveis, desligados, abrirModulo, ir } = useApp();
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState<Preferencias>(prefs);
  const [gaveta, setGaveta] = useState<string | null>(null);
  const p = editando ? rascunho : prefs;
  const mudar = (n: Preferencias) => (editando ? setRascunho(n) : salvarPrefs(n));
  const sensores = useSensores();

  const admin = sessao!.perfil === 'ADMIN';
  // A45: fora do Personalizar, os "em breve" saem das divisões e vão para "Próximos módulos" (só admin os recebe em `visiveis`)
  const usaveis = editando ? visiveis : visiveis.filter(m => m.situacao !== 'breve');
  const proximos = editando ? [] : visiveis.filter(m => m.situacao === 'breve' && !p.ocultos.includes(m.id));
  const [emAnalise, setEmAnalise] = useState(0);
  useEffect(() => { if (admin) repo.custos().then(c => setEmAnalise(Object.values(c).filter(x => x.status === 'ANALISE').length)).catch(() => {}); }, [admin]);
  const pendencias: { txt: string; abrir: () => void }[] = [];
  if (admin && emAnalise) pendencias.push({ txt: `${emAnalise} ${emAnalise > 1 ? 'custos em análise esperando' : 'custo em análise esperando'} sua decisão`, abrir: () => ir('custos') });
  const selos: Record<string, number> = emAnalise ? { custos: emAnalise } : {};
  const favoritos = (p.favoritos ?? FAVORITOS_PADRAO).filter(id => usaveis.some(m => m.id === id) && !p.ocultos.includes(id));
  const pos = (id: string) => { const i = p.ordem.indexOf(id); return i >= 0 ? i : 1000 + MODULOS.findIndex(m => m.id === id); };
  const grupos = useMemo(() => { const o = p.grupos; const k = (g: Grupo) => { const i = o.indexOf(g.nome); return i >= 0 ? i : 100 + GRUPOS.indexOf(g); }; return [...GRUPOS].sort((a, b) => k(a) - k(b)); }, [p.grupos]);
  const doGrupo = (g: string) => {
    const t = usaveis.filter(m => m.grupo === g && !favoritos.includes(m.id));
    return { vis: t.filter(m => !p.ocultos.includes(m.id)).sort((a, b) => pos(a.id) - pos(b.id)), esc: t.filter(m => p.ocultos.includes(m.id)), desl: desligados.filter(m => m.grupo === g) };
  };
  const acoes = {
    abrir: abrirModulo,
    tirar: (id: string) => mudar({ ...p, ocultos: [...p.ocultos.filter(x => x !== id), id], favoritos: favoritos.filter(x => x !== id) }),
    favorito: (id: string) => mudar({ ...p, favoritos: favoritos.includes(id) ? favoritos.filter(x => x !== id) : [...favoritos, id].slice(0, 8) }),
  };
  const reordenar = (ids: string[]) => mudar({ ...p, ordem: [...p.ordem.filter(x => !ids.includes(x)), ...ids] });
  const fimGrupos = (e: DragEndEvent) => { if (!e.over || e.active.id === e.over.id) return; const ns = grupos.map(g => 'g:' + g.nome);
    mudar({ ...p, grupos: arrayMove(ns, ns.indexOf(String(e.active.id)), ns.indexOf(String(e.over.id))).map(x => x.slice(2)) }); };
  const divisoes = grupos.map(g => ({ g, ...doGrupo(g.nome) })).filter(d => d.vis.length || (editando && d.esc.length));
  // A53: Personalizar só com 4 ou mais botões no Início
  const nBotoes = favoritos.length + divisoes.reduce((n, d) => n + d.vis.length + d.esc.length, 0);
  const ferr = 'h-11 px-3.5 rounded-[10px] border border-borda bg-white text-[13.5px] font-semibold flex items-center gap-1.5 hover:border-ciano';

  return (
    <div>
      <h1 className="sr-only">Início</h1>
      {!editando && <section aria-label="Precisa de você" id="precisa" className={`mt-3 mb-2 rounded-[14px] border-[1.5px] px-3.5 py-2.5 flex items-center gap-3 flex-wrap ${pendencias.length ? 'bg-[#FFF4E5] border-[#F5C27A]' : 'bg-white border-borda'}`}>
        <Icone nome="bell" tam={20} className={pendencias.length ? 'text-orange-700' : 'text-mudo'} />
        <b className="text-[14px]">Precisa de você</b>
        {pendencias.length ? pendencias.map(x => <button key={x.txt} onClick={x.abrir} className="h-11 px-3.5 rounded-[10px] bg-white border border-[#F5C27A] text-[13.5px] font-bold text-orange-900 hover:border-orange-500">{x.txt} ›</button>)
          : <span className="text-[13.5px] text-mudo">Nada esperando você agora.</span>}
      </section>}
      {!editando && (nBotoes >= 4 || admin) && <div className="flex gap-2 flex-wrap my-2">
        {nBotoes >= 4 && <button onClick={() => { setRascunho(prefs); setEditando(true); }} className={ferr}><Icone nome="edit" tam={15} />Personalizar</button>}
        {admin && <button onClick={() => ir('modulos')} className={ferr}><Icone nome="grid" tam={15} />Módulos do condomínio</button>}
        {admin && <button onClick={() => ir('custos')} className={ferr}><Icone nome="coins" tam={15} />Custos</button>}
      </div>}

      {editando ? (
        <div className="flex items-center gap-3 bg-[#FFF7DB] border-[1.5px] border-[#F1D27A] rounded-[14px] px-3.5 py-2.5 mb-2 flex-wrap">
          <div className="flex-1 min-w-[220px]"><b className="text-[#5B4300]">Personalizando o seu Início</b><p className="text-[12.5px] text-[#7A5600]">⠿ arraste a divisão · ✕ tira o botão · ☆ põe nos favoritos · arraste os botões · “+ Adicionar botões” traz de volta</p></div>
          <button onClick={() => { setRascunho({ ordem: [], ocultos: [], favoritos: null, grupos: [] }); }} className="h-11 px-3.5 rounded-[10px] border border-[#E5C76B] bg-white text-[#5B4300] font-bold text-[13.5px]">↺ Voltar ao padrão</button>
          <button onClick={() => { salvarPrefs(rascunho); setEditando(false); }} className="h-11 px-5 rounded-[10px] bg-primaria text-white font-extrabold text-[13.5px]">Concluir</button>
        </div>
      ) : nBotoes >= 4 ? (
        <div className="flex items-center gap-2 text-mudo text-[12.5px] my-1 flex-wrap"><Icone nome="grid" tam={15} />Arraste os botões para organizar · toque para abrir<span className="flex-1" />
          <button className="text-primaria font-semibold min-h-11 px-2" onClick={() => mudar({ ...p, ordem: [] })}>↺ ordem padrão</button></div>
      ) : null}

      {favoritos.length > 0 && (
        <DndContext><SortableContext items={['g:Favoritos']}><div className="grid md:grid-cols-2 gap-x-6"><Divisao g={{ nome: 'Favoritos', cor: '#F59E0B', largo: true, fav: true }} itens={favoritos.map(id => usaveis.find(m => m.id === id)!)} editando={editando} escondidos={0} favoritos={favoritos} selos={selos}
          mudarOrdem={ids => mudar({ ...p, favoritos: ids })} onAdicionar={() => {}} acoes={acoes} /></div></SortableContext></DndContext>
      )}
      <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={fimGrupos}>
        <SortableContext items={divisoes.map(d => 'g:' + d.g.nome)} strategy={rectSortingStrategy}>
          <div className="grid md:grid-cols-2 gap-x-6">
            {divisoes.map(d => <Divisao key={d.g.nome} g={d.g} itens={d.vis} editando={editando} escondidos={d.esc.length} favoritos={favoritos} selos={selos} mudarOrdem={reordenar} onAdicionar={() => setGaveta(d.g.nome)} acoes={acoes} />)}
          </div>
        </SortableContext>
      </DndContext>

      {admin && proximos.length > 0 && (
        <details id="proximos" className="mt-6 bg-white border border-dashed border-slate-300 rounded-[14px] px-3.5 py-1">
          <summary className="min-h-11 flex items-center gap-2 cursor-pointer text-[14px] font-extrabold text-[#34506F]">Próximos módulos ({proximos.length})<small className="font-semibold text-mudo">só o administrador vê</small></summary>
          <div className="grid gap-2 pb-3 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
            {proximos.map(m => { const custo = custosDoModulo(m.id); return (
              <button key={m.id} onClick={() => abrirModulo(m)} title={m.descricao} className="min-h-11 text-left flex items-center gap-2.5 border border-borda rounded-xl p-2 hover:border-ciano">
                <span className="w-9 h-9 shrink-0 rounded-[10px] grid place-items-center" style={{ background: CORES[m.cor][0], color: CORES[m.cor][1] }}><Icone nome={m.icone} tam={18} /></span>
                <span className="min-w-0"><b className="block text-[13.5px] leading-tight">{m.titulo}</b><small className="text-[12px] text-mudo">{m.grupo}{custo.length ? ' · $ tem custo' : ''}</small></span>
              </button>); })}
          </div>
        </details>
      )}

      <AnimatePresence>
        {gaveta && (() => { const d = doGrupo(gaveta); return (
          <>
            <motion.div key="fundo" className="fixed inset-0 bg-marinho/30 z-40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setGaveta(null)} />
            <motion.aside key="gaveta" role="dialog" aria-label="Adicionar ao meu Início" className="fixed top-0 right-0 bottom-0 w-[min(400px,100vw)] bg-white z-50 shadow-2xl flex flex-col"
              initial={{ x: 420 }} animate={{ x: 0 }} exit={{ x: 420 }} transition={{ type: 'spring', damping: 28, stiffness: 260 }}>
              <div className="px-5 pt-5 pb-3 border-b border-slate-100"><small className="text-[11.5px] font-extrabold tracking-wider text-mudo uppercase">{gaveta}</small>
                <div className="flex items-center"><h2 className="flex-1 text-[19px] font-extrabold">Adicionar ao meu Início</h2><button onClick={() => setGaveta(null)} aria-label="Fechar" className="w-11 h-11 rounded-[10px] border border-borda grid place-items-center"><Icone nome="x" tam={16} /></button></div></div>
              <div className="p-5 flex-1 overflow-auto flex flex-col gap-2.5">
                <p className="text-[12px] font-bold text-mudo">Escondidos por você</p>
                {d.esc.length ? d.esc.map(m => (
                  <div key={m.id} className="flex items-center gap-2.5 border border-borda rounded-xl p-2.5">
                    <span className="w-9 h-9 rounded-[10px] grid place-items-center" style={{ background: CORES[m.cor][0], color: CORES[m.cor][1] }}><Icone nome={m.icone} /></span>
                    <div className="flex-1"><b className="block text-[14px]">{m.titulo}</b><small className="text-mudo text-[12px]">{m.descricao}</small></div>
                    <button onClick={() => mudar({ ...p, ocultos: p.ocultos.filter(x => x !== m.id) })} className="h-11 px-3 rounded-[10px] bg-primaria text-white text-[13px] font-extrabold">+ Adicionar</button>
                  </div>)) : <p className="text-[13px] text-mudo">Nenhum botão escondido nesta divisão.</p>}
                {d.desl.length > 0 && <><p className="text-[12px] font-bold text-mudo mt-2">Desligados pelo administrador</p>
                  {d.desl.map(m => <div key={m.id} className="flex items-center gap-2.5 border border-dashed border-slate-300 rounded-xl p-2.5 text-slate-500"><Icone nome="lock" /><div><b className="block text-[13.5px]">{m.titulo}</b><small className="text-[12px]">Não usado neste condomínio. {admin ? 'Ligue em Módulos do condomínio.' : 'Peça ao administrador.'}</small></div></div>)}</>}
              </div>
              <p className="px-5 py-3 border-t border-slate-100 text-[12.5px] text-mudo">Suas escolhas valem só para o seu usuário.</p>
            </motion.aside>
          </>); })()}
      </AnimatePresence>
    </div>
  );
}

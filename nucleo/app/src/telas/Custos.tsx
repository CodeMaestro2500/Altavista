import { useEffect, useState } from 'react';
import { useApp } from '../App';
import { CUSTOS, MODULOS, SITUACAO_CUSTO } from '../catalogo';
import { repo, type AnaliseCusto } from '../dados';
import { aviso } from '../ui/Aviso';
import { Icone } from '../ui/Icone';

/** Nada aqui contrata ou cobra nada: é a lista do que TERIA custo, para o administrador analisar. */
export function Custos() {
  const { sessao } = useApp();
  const [st, setSt] = useState<Record<string, AnaliseCusto> | null>(null);
  const [rasc, setRasc] = useState<Record<string, { status: AnaliseCusto['status']; obs: string }>>({});
  const [erro, setErro] = useState('');
  const carregar = () => { setErro(''); setSt(null); repo.custos().then(setSt).catch(e => { setErro((e as Error).message); aviso((e as Error).message, 'erro'); }); };
  useEffect(carregar, []);
  const admin = sessao!.perfil === 'ADMIN';
  if (erro) return (
    <div role="alert" className="max-w-[560px] mx-auto mt-10 bg-white border border-borda rounded-[18px] p-6 text-center">
      <h1 className="text-[20px] font-extrabold">Não foi possível carregar os custos</h1>
      <p className="mt-2 text-[14px] text-[#34506F]">{erro}</p>
      <button onClick={carregar} className="mt-4 h-11 px-5 rounded-xl bg-primaria text-white font-bold">Tentar de novo</button>
    </div>);
  if (!st) return <p className="mt-10 text-center text-mudo">Carregando…</p>;
  const sit = (k: string) => st[k]?.status ?? 'NAO';
  async function salvar(k: string) {
    const r = rasc[k] ?? { status: sit(k), obs: st![k]?.obs ?? '' };
    try { const a = await repo.salvarCusto(k, r.status, r.obs); setSt({ ...st!, [k]: a }); aviso('Análise salva.'); } catch (e) { aviso((e as Error).message, 'erro'); }
  }
  return (
    <div className="pb-10">
      <div className="flex gap-3 items-start bg-[#FFF7DB] border-[1.5px] border-[#F1D27A] rounded-[14px] px-4 py-3 mt-4 text-[#5B4300] text-[14px]"><Icone nome="coins" className="shrink-0 text-amber-700" />
        <p><b>Nada aqui foi contratado.</b> Esta é a lista do que teria custo para usar, com o que o sistema usa hoje de graça no lugar. Marque a situação e anote sua análise; nenhuma escolha aqui contrata ou cobra nada.</p></div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-4">
        {SITUACAO_CUSTO.map(s => <div key={s.k} className="bg-white border border-borda rounded-[14px] px-3.5 py-3"><small className="block text-[11px] font-extrabold text-mudo uppercase">{s.nome}</small><b className="font-marca text-[24px]" style={{ color: s.cor }}>{CUSTOS.filter(c => sit(c.k) === s.k).length}</b></div>)}
      </div>
      <div className="grid lg:grid-cols-2 gap-3.5">
        {CUSTOS.map(c => { const s = SITUACAO_CUSTO.find(x => x.k === sit(c.k))!; const r = rasc[c.k] ?? { status: sit(c.k), obs: st[c.k]?.obs ?? '' }; return (
          <article key={c.k} className="bg-white border border-borda rounded-2xl p-4" style={{ borderLeft: `4px solid ${s.cor}` }}>
            <div className="flex items-center gap-2"><h2 className="flex-1 text-[15px] font-extrabold">{c.item}</h2><span className="text-white text-[11px] font-extrabold rounded-lg px-2 py-0.5" style={{ background: s.cor }}>{s.nome}</span></div>
            <dl className="grid sm:grid-cols-[180px_1fr] gap-x-3 gap-y-1 my-3 text-[13px]">
              <dt className="text-mudo font-bold">Quando seria necessário</dt><dd>{c.quando}</dd>
              <dt className="text-mudo font-bold">Valor de referência</dt><dd>{c.valor}</dd>
              <dt className="text-mudo font-bold">Obrigatório?</dt><dd>{c.obrigatorio}</dd>
              <dt className="text-mudo font-bold">O que usamos hoje, de graça</dt><dd>{c.hoje}</dd>
              {c.modulos.length > 0 && <><dt className="text-mudo font-bold">Módulos afetados</dt><dd className="flex flex-wrap gap-1">{c.modulos.map(id => <span key={id} className="text-[11px] font-bold bg-fundo rounded-md px-1.5 py-0.5">{MODULOS.find(m => m.id === id)?.titulo}</span>)}</dd></>}
            </dl>
            {admin ? (
              <div className="flex gap-2 items-start flex-wrap">
                <select aria-label={`Situação de ${c.item}`} value={r.status} onChange={e => setRasc({ ...rasc, [c.k]: { ...r, status: e.target.value as AnaliseCusto['status'] } })} className="h-10 rounded-[10px] border border-borda px-2 bg-white">{SITUACAO_CUSTO.map(x => <option key={x.k} value={x.k}>{x.nome}</option>)}</select>
                <textarea aria-label={`Análise de ${c.item}`} value={r.obs} onChange={e => setRasc({ ...rasc, [c.k]: { ...r, obs: e.target.value } })} rows={2} placeholder="Sua análise (ex.: avaliar em março)" className="flex-1 min-w-[200px] rounded-[10px] border border-borda p-2" />
                <button onClick={() => salvar(c.k)} className="h-10 px-4 rounded-[10px] bg-primaria text-white font-bold">Salvar</button>
              </div>) : (st[c.k]?.obs && <p className="text-[13px] text-mudo">{st[c.k].obs}</p>)}
            {st[c.k]?.por && <p className="text-[12px] text-mudo mt-1.5">Atualizado por {st[c.k].por} em {st[c.k].em}</p>}
          </article>); })}
      </div>
      <p className="text-[12.5px] text-mudo mt-4">Valores de referência conferidos em dezembro de 2026; confirme no site de cada fornecedor antes de contratar.</p>
    </div>
  );
}

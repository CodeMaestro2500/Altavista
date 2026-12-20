import { useApp } from '../App';
import { CORES, MODULOS, custosDoModulo } from '../catalogo';
import { Icone } from '../ui/Icone';

/** Ponto de entrada de cada módulo no núcleo novo. Enquanto não migra, explica onde ele funciona hoje. */
export function TelaModulo({ id }: { id: string }) {
  const { voltar, ir, sessao } = useApp();
  const m = MODULOS.find(x => x.id === id);
  if (!m) return <p className="mt-10 text-center text-mudo">Módulo não encontrado.</p>;
  const custo = custosDoModulo(m.id); const [bg, fg] = CORES[m.cor];
  return (
    <div className="max-w-[760px] mx-auto mt-6 bg-white border border-borda rounded-[18px] p-6">
      <div className="flex gap-3.5 items-center"><span className="w-14 h-14 rounded-[14px] grid place-items-center" style={{ background: bg, color: fg }}><Icone nome={m.icone} tam={28} /></span>
        <div><small className="text-[12px] font-bold text-mudo">{m.grupo}</small><h1 className="text-[22px] font-extrabold">{m.titulo}</h1></div></div>
      <p className="mt-3 text-[15px] text-[#34506F]">{m.descricao}</p>
      {m.situacao === 'atual' && <div className="mt-4 rounded-xl bg-sky-50 border border-sky-200 p-3.5 text-[14px] text-sky-900"><b>Funciona hoje no sistema atual.</b> A migração para o núcleo novo está na fila (ordem na seção 12 do relatório). Até lá, use este módulo pelo Apps Script do condomínio.</div>}
      {m.situacao === 'breve' && <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-[14px] text-amber-900"><b>Em construção.</b> Quando ficar pronto, este mesmo botão passa a abrir a tela, sem mudar a organização do seu Início.</div>}
      {custo.length > 0 && <div className="mt-3 rounded-xl bg-[#FFF7DB] border border-[#F1D27A] p-3.5 text-[14px] text-[#5B4300]"><b>Tem custo para funcionar:</b> {custo.join(', ')}. Nada foi contratado.{sessao?.perfil === 'ADMIN' && <> <button className="underline font-semibold" onClick={() => ir('custos')}>Ver Custos e contratações</button></>}</div>}
      <button onClick={voltar} className="mt-5 h-11 px-5 rounded-xl bg-primaria text-white font-bold">← Voltar</button>
    </div>
  );
}

import { Icone, LogoAltavista } from './Icone';
import { useApp } from '../App';

const Botao = ({ icone, texto, onClick, rotulo }: { icone: string; texto: string; onClick: () => void; rotulo?: string }) => (
  <button onClick={onClick} title={rotulo ?? texto} aria-label={rotulo ?? texto}
    className="h-[38px] px-3 rounded-[10px] border border-white/20 bg-white/[.07] text-white text-[13.5px] font-semibold flex items-center gap-1.5 transition hover:bg-ciano/20 hover:border-ciano/60">
    <Icone nome={icone} tam={17} /><span className="hidden sm:inline">{texto}</span>
  </button>
);

/** Barra superior: só a marca ALTAVISTA à esquerda; Voltar, Início, usuário e Sair à direita. */
export function Barra() {
  const { sessao, rota, voltar, ir, sair } = useApp();
  return (
    <header className="sticky top-0 z-30 h-[62px] bg-gradient-to-r from-marinho to-marinho-2 flex items-center gap-2 px-[max(2vw,10px)]">
      <button onClick={() => ir('inicio')} className="flex items-center gap-2.5 text-left" aria-label="ALTAVISTA, ir para o Início">
        <LogoAltavista />
        <span className="leading-none"><b className="block font-marca text-[19px] tracking-wider text-white">ALTAVISTA</b><small className="hidden sm:block text-[10px] tracking-[.23em] text-ciano mt-1">SISTEMAS E INTEGRAÇÃO</small></span>
      </button>
      <span className="flex-1" />
      {rota.tela !== 'inicio' && <Botao icone="back" texto="Voltar" onClick={voltar} rotulo="Voltar à tela anterior" />}
      {rota.tela !== 'inicio' && <Botao icone="home" texto="Início" onClick={() => ir('inicio')} />}
      {sessao && <span className="hidden md:flex items-center gap-1.5 text-white text-[13.5px] font-semibold px-2"><Icone nome="user" tam={17} />{sessao.nome}</span>}
      <Botao icone="out" texto="Sair" onClick={sair} />
    </header>
  );
}

// Catálogo de módulos do ALTAVISTA. A lista de módulos e grupos vem de nucleo/catalogo-modulos.json (fonte única,
// copiada para ADM_CATALOGO do sistema atual por `node scripts/catalogo.mjs gerar-gas`).
// Para um módulo novo: acrescente no JSON e implemente a tela; o Início, os perfis e o Dashboard se ajustam sozinhos.
import catalogoJson from '../../catalogo-modulos.json';

export type Perfil = 'COLABORADOR' | 'SUPERVISOR' | 'GESTOR' | 'ADMIN';
export const NIVEL: Record<Perfil, number> = { COLABORADOR: 1, SUPERVISOR: 2, GESTOR: 3, ADMIN: 4 };

export type Cor = 'azul' | 'verde' | 'roxo' | 'laranja' | 'verm' | 'ciano' | 'amar' | 'rosa' | 'cinza';
export const CORES: Record<Cor, [string, string]> = {
  azul: ['#DBEAFE', '#1D4ED8'], verde: ['#DCFCE7', '#15803D'], roxo: ['#EDE9FE', '#6D28D9'], laranja: ['#FFEDD5', '#C2410C'],
  verm: ['#FEE2E2', '#B91C1C'], ciano: ['#CFFAFE', '#0E7490'], amar: ['#FEF3C7', '#A16207'], rosa: ['#FCE7F3', '#BE185D'], cinza: ['#E2E8F0', '#334155'],
};

export interface Grupo { nome: string; cor: string; largo: boolean }

/** situacao: 'pronto' = já funciona no núcleo novo · 'atual' = funciona no sistema atual (Apps Script), migração pendente · 'breve' = a construir */
export type Situacao = 'pronto' | 'atual' | 'breve';
export interface Modulo { id: string; grupo: string; titulo: string; descricao: string; icone: string; cor: Cor; situacao: Situacao; minimo: Perfil; fixo?: boolean; custo: string[]; telaAtual: string }

/** Formato do arquivo nucleo/catalogo-modulos.json (fonte única; ver docs/contrato-de-modulo.md). */
interface ModuloJson { id: string; grupo: string; nome: string; descricao: string; nivel: Perfil; situacao: Situacao; fixo: boolean; custo: string[]; icone: string; cor: Cor; atual: { tela: string; icone: string } }
interface PerfilJson { k: string; nome: string; ligados?: string[]; base?: string; mais?: string[]; todos?: boolean; exceto?: string[] }
const CAT = catalogoJson as unknown as { versao: string; grupos: Grupo[]; perfis: PerfilJson[]; favoritos_padrao: string[]; modulos: ModuloJson[] };

export const VERSAO_CATALOGO = CAT.versao;
export const GRUPOS: Grupo[] = CAT.grupos;
export const MODULOS: Modulo[] = CAT.modulos.map(x => ({
  id: x.id, grupo: x.grupo, titulo: x.nome, descricao: x.descricao, icone: x.icone, cor: x.cor, situacao: x.situacao, minimo: x.nivel, fixo: x.fixo, custo: x.custo, telaAtual: x.atual?.tela ?? '',
}));

export const FIXOS = MODULOS.filter(x => x.fixo).map(x => x.id);
const todos = MODULOS.map(x => x.id);
/** Modelos por porte (ligados ao escolher o modelo; os fixos entram sempre). Regras no JSON: lista própria, base + mais, ou todos exceto. */
export const PERFIS_CONDOMINIO: { k: string; nome: string; ligados: string[] }[] = [];
for (const p of CAT.perfis) {
  const base = p.base ? PERFIS_CONDOMINIO.find(x => x.k === p.base)?.ligados ?? [] : [];
  const ligados = p.todos ? todos.filter(k => !(p.exceto ?? []).includes(k)) : [...new Set([...(p.ligados ?? []), ...base, ...(p.mais ?? [])])];
  PERFIS_CONDOMINIO.push({ k: p.k, nome: p.nome, ligados });
}
export const FAVORITOS_PADRAO: string[] = CAT.favoritos_padrao;

/** Nada aqui é contratado pelo sistema: é a lista do que TERIA custo, para o administrador analisar. Valores de referência conferidos em dez/2026. */
export interface Custo { k: string; item: string; quando: string; valor: string; obrigatorio: string; hoje: string; modulos: string[]; bloqueia: boolean }
/** Os módulos de cada custo vêm do campo "custo" de cada módulo no catalogo-modulos.json. */
const CUSTOS_BASE: Omit<Custo, 'modulos'>[] = [
  { k: 'banco', item: 'Banco do núcleo novo (Supabase)', quando: 'Ao colocar condomínios reais no sistema novo, multi-condomínio', valor: 'Plano gratuito para testes; Pro a partir de US$ 25/mês, mais armazenamento e tráfego extras', obrigatorio: 'Sim, para vender como SaaS', hoje: 'Modo demonstração: os dados ficam só neste aparelho', bloqueia: false },
  { k: 'ia', item: 'Inteligência artificial (Claude via API)', quando: 'Quando o Assistente Altavista responder dentro do app', valor: 'Cobrança por uso, com teto mensal definido pelo administrador', obrigatorio: 'Não', hoje: 'Nenhuma: o módulo fica como "em breve"', bloqueia: true },
  { k: 'iacontrato', item: 'Análise de contratos de fornecedores por IA', quando: 'Se quiser uma leitura mais profunda dos contratos, além das regras grátis', valor: 'Cobrança por uso da API de IA, com teto mensal definido pelo administrador', obrigatorio: 'Não', hoje: 'Leitura por regras (grátis), conferida pelo gestor', bloqueia: false },
  { k: 'rive', item: 'Mascote animado (Rive)', quando: 'Ao publicar o mascote do Assistente', valor: 'Gratuito exporta com tela de abertura do Rive; sem ela, a partir de US$ 9/mês por assento', obrigatorio: 'Não', hoje: 'Ícone estático', bloqueia: true },
  { k: 'whatsapp', item: 'WhatsApp Business API (envio automático)', quando: 'Se quiser avisos enviados sozinhos, sem tocar em "Enviar"', valor: 'A Meta cobra por conversa', obrigatorio: 'Não', hoje: 'Link do WhatsApp (wa.me): a pessoa toca e envia, de graça', bloqueia: false },
  { k: 'dominio', item: 'Domínio próprio (ex.: altavista.com.br)', quando: 'Quando for vender para outros condomínios', valor: 'Taxa anual baixa', obrigatorio: 'Recomendado', hoje: 'Endereço do GitHub Pages', bloqueia: false },
  { k: 'hardware', item: 'Equipamentos e integrações físicas', quando: 'Ao ligar sensores, câmeras, controle de acesso, armários ou carregadores', valor: 'Depende do fornecedor: orçar com o integrador', obrigatorio: 'Só para esses módulos', hoje: 'Registro manual no app', bloqueia: true },
  { k: 'spline', item: 'Spline (cenas 3D sem código)', quando: 'Só se usarmos para protótipos 3D', valor: 'Cerca de US$ 25/mês para exportar código', obrigatorio: 'Não', hoje: 'Three.js e Blender (gratuitos)', bloqueia: false },
  { k: 'unreal', item: 'Tour fotorrealista (Unreal Pixel Streaming)', quando: 'Futuro, para vendas e showroom', valor: 'Servidor com placa de vídeo cobrado por hora de uso', obrigatorio: 'Não', hoje: 'Nada: fica para depois', bloqueia: false },
];
export const CUSTOS: Custo[] = CUSTOS_BASE.map(c => ({ ...c, modulos: MODULOS.filter(m => m.custo.includes(c.k)).map(m => m.id) }));
export const SITUACAO_CUSTO = [
  { k: 'NAO', nome: 'Não contratado', cor: '#64748B' }, { k: 'ANALISE', nome: 'Em análise', cor: '#D97706' },
  { k: 'APROVADO', nome: 'Aprovado para contratar', cor: '#2563EB' }, { k: 'CONTRATADO', nome: 'Contratado', cor: '#15803D' },
] as const;
export const custosDoModulo = (id: string) => CUSTOS.filter(c => c.bloqueia && c.modulos.includes(id)).map(c => c.item);

// Catálogo único de módulos do ALTAVISTA (o mesmo do sistema atual em Apps Script).
// Para um módulo novo: acrescente aqui e implemente a tela; o Início, os perfis e o Dashboard se ajustam sozinhos.

export type Perfil = 'COLABORADOR' | 'SUPERVISOR' | 'GESTOR' | 'ADMIN';
export const NIVEL: Record<Perfil, number> = { COLABORADOR: 1, SUPERVISOR: 2, GESTOR: 3, ADMIN: 4 };

export type Cor = 'azul' | 'verde' | 'roxo' | 'laranja' | 'verm' | 'ciano' | 'amar' | 'rosa' | 'cinza';
export const CORES: Record<Cor, [string, string]> = {
  azul: ['#DBEAFE', '#1D4ED8'], verde: ['#DCFCE7', '#15803D'], roxo: ['#EDE9FE', '#6D28D9'], laranja: ['#FFEDD5', '#C2410C'],
  verm: ['#FEE2E2', '#B91C1C'], ciano: ['#CFFAFE', '#0E7490'], amar: ['#FEF3C7', '#A16207'], rosa: ['#FCE7F3', '#BE185D'], cinza: ['#E2E8F0', '#334155'],
};

export interface Grupo { nome: string; cor: string; largo: boolean }
export const GRUPOS: Grupo[] = [
  { nome: 'Operação', cor: '#1D4ED8', largo: true }, { nome: 'Monitoramento', cor: '#0B1F3A', largo: false },
  { nome: 'Qualidade', cor: '#A16207', largo: false }, { nome: 'Garagem e mobilidade', cor: '#7C3AED', largo: true },
  { nome: 'Portaria e acesso', cor: '#0E7490', largo: true }, { nome: 'Moradores', cor: '#BE185D', largo: true },
  { nome: 'Comunicação e governança', cor: '#C2410C', largo: true }, { nome: 'Financeiro', cor: '#15803D', largo: true },
  { nome: 'Pessoas e sistema', cor: '#334155', largo: false }, { nome: 'Comunidade', cor: '#6D28D9', largo: false },
];

/** situacao: 'pronto' = já funciona no núcleo novo · 'atual' = funciona no sistema atual (Apps Script), migração pendente · 'breve' = a construir */
export type Situacao = 'pronto' | 'atual' | 'breve';
export interface Modulo { id: string; grupo: string; titulo: string; descricao: string; icone: string; cor: Cor; situacao: Situacao; minimo: Perfil; fixo?: boolean }

const m = (id: string, grupo: string, titulo: string, descricao: string, icone: string, cor: Cor, situacao: Situacao, minimo: Perfil, fixo = false): Modulo =>
  ({ id, grupo, titulo, descricao, icone, cor, situacao, minimo, fixo });

export const MODULOS: Modulo[] = [
  m('dash', 'Qualidade', 'Dashboard', 'Indicadores por módulo, filtros e período', 'chart', 'azul', 'atual', 'SUPERVISOR'),
  m('monit', 'Monitoramento', 'Central de Monitoramento', 'Reservatórios, bombas e sensores ao vivo', 'monitor', 'cinza', 'breve', 'SUPERVISOR'),
  m('limpeza', 'Operação', 'Limpeza e conservação', 'Plano da semana, atividades e QR', 'broom', 'ciano', 'atual', 'COLABORADOR'),
  m('manut', 'Operação', 'Controle de manutenção', 'Equipamentos, preventivas e ordens de serviço', 'wrench', 'azul', 'atual', 'SUPERVISOR'),
  m('ocorr', 'Operação', 'Controle de ocorrências', 'Vistorias, Kanban e cotações', 'alert', 'verm', 'atual', 'SUPERVISOR'),
  m('cotacoes', 'Operação', 'Cotações', 'Cada cotação até a contratação', 'coins', 'amar', 'atual', 'GESTOR'),
  m('laudos', 'Operação', 'Laudos e obrigações', 'AVCB, SPDA, caixa d’água, PMOC, elevadores', 'shield', 'verde', 'breve', 'GESTOR'),
  m('contratos', 'Operação', 'Contratos', 'Vencimento e reajuste', 'doc', 'roxo', 'breve', 'GESTOR'),
  m('forn', 'Operação', 'Fornecedores', 'Empresas, contatos e propostas', 'truck', 'cinza', 'atual', 'GESTOR'),
  m('obras', 'Operação', 'Obras nas unidades', 'Reformas NBR 16280, ART e aprovação', 'home', 'laranja', 'breve', 'GESTOR'),
  m('patrim', 'Operação', 'Patrimônio', 'Bens do condomínio com QR e valor', 'box', 'ciano', 'breve', 'GESTOR'),
  m('clavic', 'Operação', 'Claviculário', 'Retirada e devolução de chaves', 'key', 'amar', 'breve', 'SUPERVISOR'),
  m('cameras', 'Monitoramento', 'Câmeras', 'DVR, eventos e leitura de placas', 'eye', 'cinza', 'breve', 'SUPERVISOR'),
  m('sensores', 'Monitoramento', 'Sensores e alarmes', 'Inundação, incêndio, portas e temperatura', 'bell', 'verm', 'breve', 'SUPERVISOR'),
  m('crise', 'Monitoramento', 'Gestão de crise', 'Brigada, evacuação, simulados e pânico', 'alert', 'laranja', 'breve', 'GESTOR'),
  m('esg', 'Monitoramento', 'Energia e água (ESG)', 'Solar, reúso, consumo e coleta seletiva', 'bolt', 'verde', 'breve', 'GESTOR'),
  m('avalserv', 'Qualidade', 'Avaliação de serviços', 'Nota de terceirizadas e fornecedores', 'star', 'amar', 'breve', 'GESTOR'),
  m('pesquisa', 'Qualidade', 'Pesquisa de satisfação', 'Moradores avaliam limpeza e portaria', 'chat', 'rosa', 'breve', 'GESTOR'),
  m('insp', 'Qualidade', 'Inspeções', 'Nota por ambiente e não conformidades', 'eye', 'verde', 'atual', 'SUPERVISOR'),
  m('rel', 'Qualidade', 'Relatórios', 'Semanal, mensal e PDF com gráficos', 'print', 'azul', 'atual', 'GESTOR'),
  m('vagas', 'Garagem e mobilidade', 'Mapa de vagas', 'Planta da garagem, titulares, PcD e sorteio', 'map', 'roxo', 'breve', 'GESTOR'),
  m('resvagas', 'Garagem e mobilidade', 'Reserva de vagas', 'Visitantes, rotativas e aluguel entre vizinhos', 'cal', 'azul', 'breve', 'SUPERVISOR'),
  m('lavagem', 'Garagem e mobilidade', 'Lavagem de carros', 'Agendamento, lavador credenciado e cobrança', 'drop', 'ciano', 'breve', 'SUPERVISOR'),
  m('recarga', 'Garagem e mobilidade', 'Recarga elétrica', 'Agenda, kWh por unidade e cobrança', 'bolt', 'verde', 'breve', 'SUPERVISOR'),
  m('veiculos', 'Garagem e mobilidade', 'Veículos', 'Placas, cadastro e leitura de placas', 'car', 'cinza', 'breve', 'SUPERVISOR'),
  m('bicic', 'Garagem e mobilidade', 'Bicicletário', 'Bicicletas e patinetes por unidade', 'car', 'amar', 'breve', 'SUPERVISOR'),
  m('manobra', 'Garagem e mobilidade', 'Manobrista', 'Valet, chaves e fila de retirada', 'key', 'laranja', 'breve', 'SUPERVISOR'),
  m('portaria', 'Portaria e acesso', 'Portaria', 'Visitantes, prestadores e livro da portaria', 'door', 'ciano', 'breve', 'SUPERVISOR'),
  m('acesso', 'Portaria e acesso', 'Controle de acesso', 'Tags, facial, QR e liberações', 'qr', 'roxo', 'breve', 'SUPERVISOR'),
  m('encom', 'Portaria e acesso', 'Encomendas', 'Recebimento e retirada com aviso', 'box', 'laranja', 'breve', 'SUPERVISOR'),
  m('armarios', 'Portaria e acesso', 'Armários inteligentes', 'Smart lockers integrados às encomendas', 'grid', 'azul', 'breve', 'SUPERVISOR'),
  m('prestad', 'Portaria e acesso', 'Prestadores credenciados', 'Documentos em dia para entrar', 'doc', 'verde', 'breve', 'SUPERVISOR'),
  m('mudancas', 'Portaria e acesso', 'Mudanças', 'Agendamento, regras e elevador', 'truck', 'amar', 'breve', 'SUPERVISOR'),
  m('rondas', 'Portaria e acesso', 'Rondas', 'Pontos de ronda dos vigias pelo celular', 'pin', 'verm', 'breve', 'SUPERVISOR'),
  m('morad', 'Moradores', 'Moradores', 'Cadastro de moradores e dependentes', 'users', 'rosa', 'breve', 'SUPERVISOR'),
  m('unid', 'Moradores', 'Unidades', 'Apartamentos, vagas e proprietários', 'home', 'amar', 'breve', 'SUPERVISOR'),
  m('blocos', 'Moradores', 'Blocos', 'Torres, pavimentos e áreas comuns', 'grid', 'ciano', 'breve', 'GESTOR'),
  m('pets', 'Moradores', 'Pets', 'Animais por unidade, vacinas e regras', 'heart', 'laranja', 'breve', 'SUPERVISOR'),
  m('reservas', 'Moradores', 'Reservas', 'Salão, academia, spa, quadra e convidados', 'cal', 'verde', 'breve', 'SUPERVISOR'),
  m('chamados', 'Moradores', 'Chamados do morador', 'Pedidos e reclamações com prazo', 'chat', 'azul', 'breve', 'SUPERVISOR'),
  m('concierge', 'Moradores', 'Concierge e serviços', 'Personal, pet care, diarista, lavanderia', 'bell', 'roxo', 'breve', 'SUPERVISOR'),
  m('comunic', 'Comunicação e governança', 'Comunicados', 'Avisos, circulares e enquetes', 'chat', 'laranja', 'breve', 'GESTOR'),
  m('assemb', 'Comunicação e governança', 'Assembleias', 'Pautas, presença e votação online', 'users', 'roxo', 'breve', 'GESTOR'),
  m('docs', 'Comunicação e governança', 'Documentos', 'Atas, convenção e regimento', 'doc', 'azul', 'breve', 'SUPERVISOR'),
  m('multas', 'Comunicação e governança', 'Multas e advertências', 'Notificações, prazos e recursos', 'alert', 'verm', 'breve', 'GESTOR'),
  m('conselho', 'Comunicação e governança', 'Painel do conselho', 'Indicadores e aprovações do conselho', 'chart', 'cinza', 'breve', 'GESTOR'),
  m('juridico', 'Comunicação e governança', 'Jurídico', 'Ações e prazos a favor e contra', 'bank', 'amar', 'breve', 'GESTOR'),
  m('lgpd', 'Comunicação e governança', 'LGPD', 'Consentimentos e acessos a dados', 'shield', 'verde', 'breve', 'GESTOR'),
  m('financ', 'Financeiro', 'Financeiro', 'Receitas, despesas e fundo de reserva', 'money', 'verde', 'breve', 'GESTOR'),
  m('cobranca', 'Financeiro', 'Cobrança e inadimplência', 'Boletos, acordos e lembretes', 'money', 'verm', 'breve', 'GESTOR'),
  m('prestcont', 'Financeiro', 'Prestação de contas', 'Balancete, orçado × realizado', 'chart', 'azul', 'breve', 'GESTOR'),
  m('consumo', 'Financeiro', 'Consumo', 'Água, energia e gás por unidade', 'drop', 'ciano', 'breve', 'GESTOR'),
  m('seguros', 'Financeiro', 'Seguros', 'Apólice, coberturas e sinistros', 'shield', 'roxo', 'breve', 'GESTOR'),
  m('func', 'Pessoas e sistema', 'Funcionários', 'Escalas, férias, EPIs e treinamentos', 'user', 'ciano', 'breve', 'GESTOR'),
  m('agenda', 'Pessoas e sistema', 'Agenda', 'Manutenções, vistorias e eventos', 'cal', 'amar', 'breve', 'SUPERVISOR'),
  m('assist', 'Pessoas e sistema', 'Assistente Altavista', 'Pergunte por texto ou voz', 'chat', 'roxo', 'breve', 'SUPERVISOR'),
  m('users', 'Pessoas e sistema', 'Usuários e permissões', 'Perfis, PIN e acessos', 'users', 'azul', 'atual', 'ADMIN', true),
  m('mods', 'Pessoas e sistema', 'Módulos do condomínio', 'Ligar ou desligar módulos do condomínio', 'grid', 'verde', 'pronto', 'ADMIN', true),
  m('custos', 'Pessoas e sistema', 'Custos e contratações', 'O que teria custo e ainda não foi contratado', 'coins', 'amar', 'pronto', 'ADMIN', true),
  m('audit', 'Pessoas e sistema', 'Auditoria', 'Quem fez o quê e quando', 'clock', 'cinza', 'atual', 'ADMIN', true),
  m('achados', 'Comunidade', 'Achados e perdidos', 'Itens encontrados na portaria', 'search', 'azul', 'breve', 'SUPERVISOR'),
  m('classif', 'Comunidade', 'Classificados', 'Compra, venda e troca entre vizinhos', 'tag', 'laranja', 'breve', 'SUPERVISOR'),
  m('parceiros', 'Comunidade', 'Parceiros e serviços', 'Indicações e descontos para moradores', 'heart', 'rosa', 'breve', 'SUPERVISOR'),
];

export const FIXOS = MODULOS.filter(x => x.fixo).map(x => x.id);
const PADRAO = ['dash', 'limpeza', 'manut', 'cotacoes', 'ocorr', 'laudos', 'contratos', 'forn', 'insp', 'rel', 'portaria', 'encom', 'morad', 'unid', 'blocos',
  'reservas', 'comunic', 'assemb', 'docs', 'financ', 'prestcont', 'func', 'agenda'];
const todos = MODULOS.map(x => x.id);
export const PERFIS_CONDOMINIO: { k: string; nome: string; ligados: string[] }[] = [
  { k: 'padrao', nome: 'Padrão (básico)', ligados: PADRAO },
  { k: 'pequeno', nome: 'Pequeno', ligados: [...PADRAO, 'chamados', 'cobranca', 'multas', 'achados'] },
  { k: 'medio', nome: 'Médio', ligados: [...PADRAO, 'monit', 'obras', 'clavic', 'cameras', 'sensores', 'avalserv', 'pesquisa', 'vagas', 'resvagas', 'veiculos', 'bicic',
    'acesso', 'prestad', 'mudancas', 'rondas', 'pets', 'chamados', 'multas', 'conselho', 'lgpd', 'cobranca', 'consumo', 'seguros', 'assist', 'achados'] },
  { k: 'grande', nome: 'Grande', ligados: todos.filter(k => !['manobra', 'concierge', 'classif'].includes(k)) },
  { k: 'alto', nome: 'Alto padrão', ligados: todos },
];
export const FAVORITOS_PADRAO = ['dash', 'ocorr', 'cotacoes'];

/** Nada aqui é contratado pelo sistema: é a lista do que TERIA custo, para o administrador analisar. Valores de referência conferidos em dez/2026. */
export interface Custo { k: string; item: string; quando: string; valor: string; obrigatorio: string; hoje: string; modulos: string[]; bloqueia: boolean }
export const CUSTOS: Custo[] = [
  { k: 'banco', item: 'Banco do núcleo novo (Supabase)', quando: 'Ao colocar condomínios reais no sistema novo, multi-condomínio', valor: 'Plano gratuito para testes; Pro a partir de US$ 25/mês, mais armazenamento e tráfego extras', obrigatorio: 'Sim, para vender como SaaS', hoje: 'Modo demonstração: os dados ficam só neste aparelho', modulos: [], bloqueia: false },
  { k: 'ia', item: 'Inteligência artificial (Claude via API)', quando: 'Quando o Assistente Altavista responder dentro do app', valor: 'Cobrança por uso, com teto mensal definido pelo administrador', obrigatorio: 'Não', hoje: 'Nenhuma: o módulo fica como "em breve"', modulos: ['assist'], bloqueia: true },
  { k: 'rive', item: 'Mascote animado (Rive)', quando: 'Ao publicar o mascote do Assistente', valor: 'Gratuito exporta com tela de abertura do Rive; sem ela, a partir de US$ 9/mês por assento', obrigatorio: 'Não', hoje: 'Ícone estático', modulos: ['assist'], bloqueia: true },
  { k: 'whatsapp', item: 'WhatsApp Business API (envio automático)', quando: 'Se quiser avisos enviados sozinhos, sem tocar em "Enviar"', valor: 'A Meta cobra por conversa', obrigatorio: 'Não', hoje: 'Link do WhatsApp (wa.me): a pessoa toca e envia, de graça', modulos: ['comunic', 'ocorr', 'cotacoes', 'encom', 'cobranca'], bloqueia: false },
  { k: 'dominio', item: 'Domínio próprio (ex.: altavista.com.br)', quando: 'Quando for vender para outros condomínios', valor: 'Taxa anual baixa', obrigatorio: 'Recomendado', hoje: 'Endereço do GitHub Pages', modulos: [], bloqueia: false },
  { k: 'hardware', item: 'Equipamentos e integrações físicas', quando: 'Ao ligar sensores, câmeras, controle de acesso, armários ou carregadores', valor: 'Depende do fornecedor: orçar com o integrador', obrigatorio: 'Só para esses módulos', hoje: 'Registro manual no app', modulos: ['monit', 'sensores', 'cameras', 'acesso', 'armarios', 'recarga', 'veiculos'], bloqueia: true },
  { k: 'spline', item: 'Spline (cenas 3D sem código)', quando: 'Só se usarmos para protótipos 3D', valor: 'Cerca de US$ 25/mês para exportar código', obrigatorio: 'Não', hoje: 'Three.js e Blender (gratuitos)', modulos: [], bloqueia: false },
  { k: 'unreal', item: 'Tour fotorrealista (Unreal Pixel Streaming)', quando: 'Futuro, para vendas e showroom', valor: 'Servidor com placa de vídeo cobrado por hora de uso', obrigatorio: 'Não', hoje: 'Nada: fica para depois', modulos: [], bloqueia: false },
];
export const SITUACAO_CUSTO = [
  { k: 'NAO', nome: 'Não contratado', cor: '#64748B' }, { k: 'ANALISE', nome: 'Em análise', cor: '#D97706' },
  { k: 'APROVADO', nome: 'Aprovado para contratar', cor: '#2563EB' }, { k: 'CONTRATADO', nome: 'Contratado', cor: '#15803D' },
] as const;
export const custosDoModulo = (id: string) => CUSTOS.filter(c => c.bloqueia && c.modulos.includes(id)).map(c => c.item);

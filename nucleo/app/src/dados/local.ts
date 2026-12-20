// Modo demonstração: tudo fica no navegador deste aparelho (localStorage). Custo zero, nenhum serviço contratado.
import { FIXOS, PERFIS_CONDOMINIO, type Perfil } from '../catalogo';
import { PREFS_VAZIAS, type AnaliseCusto, type ConfigModulos, type Preferencias, type Repositorio, type Sessao } from './tipos';

const CHAVE = 'altavista.demo.v1';
const USUARIOS: { matricula: string; pin: string; nome: string; perfil: Perfil; sindico: boolean }[] = [
  { matricula: '0001', pin: '2580', nome: 'Administrador', perfil: 'ADMIN', sindico: false },
  { matricula: '0300', pin: '1234', nome: 'Gestor', perfil: 'GESTOR', sindico: false },
  { matricula: '0200', pin: '1234', nome: 'Síndico', perfil: 'SUPERVISOR', sindico: true },
  { matricula: '0102', pin: '1111', nome: 'Zelador', perfil: 'COLABORADOR', sindico: false },
];
const CONDOMINIO = { id: 'demo-unique', nome: 'Condomínio Unique Pinheiros' };

interface Estado { sessao: string | null; modulos: ConfigModulos; prefs: Record<string, Preferencias>; custos: Record<string, AnaliseCusto> }
function ler(): Estado {
  try { const e = JSON.parse(localStorage.getItem(CHAVE) || 'null'); if (e) return e; } catch { /* armazenamento indisponível: começa vazio */ }
  return { sessao: null, modulos: { perfil: 'padrao', ligados: [...PERFIS_CONDOMINIO[0].ligados, ...FIXOS] }, prefs: {}, custos: {} };
}
function gravar(e: Estado) { try { localStorage.setItem(CHAVE, JSON.stringify(e)); } catch { /* modo privado: segue só em memória */ } }
const espera = () => new Promise(r => setTimeout(r, 120));

function sessaoDe(mat: string | null): Sessao | null {
  const u = USUARIOS.find(x => x.matricula === mat);
  return u ? { userId: 'demo-' + u.matricula, nome: u.nome, matricula: u.matricula, perfil: u.perfil, sindico: u.sindico, condominio: CONDOMINIO } : null;
}

export function repositorioLocal(): Repositorio {
  return {
    modo: 'demonstracao',
    async entrar(login, senha) {
      await espera();
      const u = USUARIOS.find(x => x.matricula === login.trim() && x.pin === senha.trim());
      if (!u) throw new Error('Matrícula ou PIN incorretos.');
      const e = ler(); e.sessao = u.matricula; gravar(e);
      return sessaoDe(u.matricula)!;
    },
    async sessaoAtual() { return sessaoDe(ler().sessao); },
    async sair() { const e = ler(); e.sessao = null; gravar(e); },
    async modulos() { await espera(); const m = ler().modulos; return { ...m, ligados: [...new Set([...m.ligados, ...FIXOS])] }; }, // módulo fixo novo no catálogo aparece também em demonstrações antigas
    async salvarModulos(c) {
      const s = sessaoDe(ler().sessao); if (s?.perfil !== 'ADMIN') throw new Error('Só o administrador altera os módulos do condomínio.');
      const e = ler(); e.modulos = { perfil: c.perfil, ligados: [...new Set([...c.ligados, ...FIXOS])] }; gravar(e);
    },
    async preferencias() { const e = ler(); return e.prefs[e.sessao || ''] || PREFS_VAZIAS; },
    async salvarPreferencias(p) { const e = ler(); if (!e.sessao) return; e.prefs[e.sessao] = p; gravar(e); },
    async custos() { await espera(); return ler().custos; },
    async salvarCusto(k, status, obs) {
      const s = sessaoDe(ler().sessao); if (s?.perfil !== 'ADMIN') throw new Error('Só o administrador registra a análise de custos.');
      const e = ler(); const a: AnaliseCusto = { status, obs: obs.slice(0, 600), por: s.nome, em: new Date().toLocaleString('pt-BR') };
      e.custos[k] = a; gravar(e); return a;
    },
  };
}
export const USUARIOS_DEMO = USUARIOS.map(u => ({ matricula: u.matricula, pin: u.pin, nome: u.nome }));

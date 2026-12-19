import type { Perfil } from '../catalogo';

export interface Sessao { userId: string; nome: string; matricula: string; perfil: Perfil; sindico: boolean; condominio: { id: string; nome: string } }
export interface Preferencias { ordem: string[]; ocultos: string[]; favoritos: string[] | null; grupos: string[] }
export interface ConfigModulos { perfil: string; ligados: string[] }
export interface AnaliseCusto { status: 'NAO' | 'ANALISE' | 'APROVADO' | 'CONTRATADO'; obs: string; por: string; em: string }

/** Contrato que toda fonte de dados cumpre. As telas só falam com isto, nunca com o banco direto. */
export interface Repositorio {
  modo: 'demonstracao' | 'supabase';
  entrar(login: string, senha: string): Promise<Sessao>;
  sessaoAtual(): Promise<Sessao | null>;
  sair(): Promise<void>;
  modulos(): Promise<ConfigModulos>;
  salvarModulos(c: ConfigModulos): Promise<void>;
  preferencias(): Promise<Preferencias>;
  salvarPreferencias(p: Preferencias): Promise<void>;
  custos(): Promise<Record<string, AnaliseCusto>>;
  salvarCusto(k: string, status: AnaliseCusto['status'], obs: string): Promise<AnaliseCusto>;
}

export const PREFS_VAZIAS: Preferencias = { ordem: [], ocultos: [], favoritos: null, grupos: [] };

import { repositorioLocal } from './local';
import { repositorioSupabase } from './supabase';
import type { Repositorio } from './tipos';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Sem projeto Supabase configurado, o app roda em modo demonstração (gratuito, dados só no aparelho). */
export const repo: Repositorio = url && chave ? repositorioSupabase(url, chave) : repositorioLocal();
export * from './tipos';

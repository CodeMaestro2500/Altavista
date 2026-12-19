// Adaptador Supabase: pronto, mas DESLIGADO até existir um projeto (ver Custos e contratações → banco).
// Liga sozinho quando o build recebe VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY. O isolamento entre condomínios é garantido pelo RLS do banco.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { FIXOS, type Perfil } from '../catalogo';
import { PREFS_VAZIAS, type AnaliseCusto, type Repositorio, type Sessao } from './tipos';

export function repositorioSupabase(url: string, chave: string): Repositorio {
  const sb: SupabaseClient = createClient(url, chave);
  let atual: Sessao | null = null;
  const falha = (e: { message: string } | null) => { if (e) throw new Error(e.message); };

  async function carregarSessao(): Promise<Sessao | null> {
    const { data } = await sb.auth.getUser();
    if (!data.user) return null;
    const { data: m, error } = await sb.from('membros').select('nome, matricula, perfil, sindico, condominio_id, condominios(nome)').eq('user_id', data.user.id).eq('ativo', true).limit(1).maybeSingle();
    falha(error); if (!m) throw new Error('Seu usuário não está ligado a nenhum condomínio.');
    const c = m.condominios as unknown as { nome: string };
    atual = { userId: data.user.id, nome: m.nome, matricula: m.matricula ?? '', perfil: m.perfil as Perfil, sindico: m.sindico, condominio: { id: m.condominio_id, nome: c?.nome ?? '' } };
    return atual;
  }
  const cid = () => { if (!atual) throw new Error('Sessão expirada. Entre de novo.'); return atual.condominio.id; };

  return {
    modo: 'supabase',
    async entrar(login, senha) { const { error } = await sb.auth.signInWithPassword({ email: login.trim(), password: senha }); falha(error); return (await carregarSessao())!; },
    sessaoAtual: carregarSessao,
    async sair() { await sb.auth.signOut(); atual = null; },
    async modulos() {
      const [{ data: c, error: e1 }, { data: ms, error: e2 }] = await Promise.all([
        sb.from('condominios').select('perfil_modulos').eq('id', cid()).single(), sb.from('modulos_condominio').select('modulo, ligado').eq('condominio_id', cid())]);
      falha(e1); falha(e2);
      return { perfil: c?.perfil_modulos ?? 'padrao', ligados: [...new Set([...(ms ?? []).filter(x => x.ligado).map(x => x.modulo), ...FIXOS])] };
    },
    async salvarModulos(cfg) {
      const { error: e0 } = await sb.from('condominios').update({ perfil_modulos: cfg.perfil || 'personalizado' }).eq('id', cid()); falha(e0);
      const { error: e1 } = await sb.from('modulos_condominio').delete().eq('condominio_id', cid()); falha(e1);
      const { error } = await sb.from('modulos_condominio').insert([...new Set([...cfg.ligados, ...FIXOS])].map(modulo => ({ condominio_id: cid(), modulo, ligado: true }))); falha(error);
    },
    async preferencias() {
      const { data, error } = await sb.from('preferencias_inicio').select('ordem, ocultos, favoritos, grupos').eq('condominio_id', cid()).eq('user_id', atual!.userId).maybeSingle();
      falha(error); return data ?? PREFS_VAZIAS;
    },
    async salvarPreferencias(p) {
      const { error } = await sb.from('preferencias_inicio').upsert({ condominio_id: cid(), user_id: atual!.userId, ...p, atualizado_em: new Date().toISOString() }); falha(error);
    },
    async custos() {
      const { data, error } = await sb.from('custos_analise').select('item, status, obs, por, em').eq('condominio_id', cid()); falha(error);
      return Object.fromEntries((data ?? []).map(r => [r.item, { status: r.status, obs: r.obs ?? '', por: r.por ?? '', em: new Date(r.em).toLocaleString('pt-BR') } as AnaliseCusto]));
    },
    async salvarCusto(k, status, obs) {
      const linha = { condominio_id: cid(), item: k, status, obs, por: atual!.nome, em: new Date().toISOString() };
      const { error } = await sb.from('custos_analise').upsert(linha); falha(error);
      return { status, obs, por: atual!.nome, em: new Date().toLocaleString('pt-BR') };
    },
  };
}

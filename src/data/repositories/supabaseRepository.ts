import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

/**
 * Adapter Supabase preparado para sincronização em nuvem entre dispositivos.
 * As migrações SQL completas com Row Level Security (RLS) estão em:
 *   supabase/migrations/20260101000000_initial_schema.sql
 *
 * Na Fase 1 a persistência primária é Local-First (IndexedDB / Dexie).
 * Ao configurar VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env e autenticar
 * o usuário, este módulo serve de ponte para sincronização segura por `auth.uid()`.
 */
export interface SupabaseSyncStatus {
  configured: boolean;
  authenticated: boolean;
  userEmail?: string;
}

export async function getSupabaseSyncStatus(): Promise<SupabaseSyncStatus> {
  if (!isSupabaseConfigured()) {
    return { configured: false, authenticated: false };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { configured: false, authenticated: false };
  }
  const { data } = await client.auth.getUser();
  return {
    configured: true,
    authenticated: Boolean(data.user),
    userEmail: data.user?.email ?? undefined,
  };
}

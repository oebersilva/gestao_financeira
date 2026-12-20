import type { WorkspaceMode } from '@/domain/types';
import { DexieFinanceRepository } from './dexieRepository';
import type { FinanceRepository } from './types';

export * from './types';
export * from './supabaseClient';
export * from './supabaseRepository';
export * from './supabaseSync';

const repositoryCache = new Map<WorkspaceMode, FinanceRepository>();

export function getFinanceRepository(mode: WorkspaceMode): FinanceRepository {
  let repo = repositoryCache.get(mode);
  if (!repo) {
    repo = new DexieFinanceRepository(mode);
    repositoryCache.set(mode, repo);
  }
  return repo;
}

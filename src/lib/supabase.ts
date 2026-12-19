import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || import.meta.env.SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.SUPABASE_ANON_KEY;

class OfflineQuery {
  select() {
    return this;
  }

  order() {
    return this;
  }

  eq() {
    return this;
  }

  insert() {
    return this;
  }

  update() {
    return this;
  }

  maybeSingle() {
    return Promise.resolve({ data: null, error: new Error('Supabase is not configured in this preview.') });
  }

  then<TResult1 = { data: null; error: Error }, TResult2 = never>(
    onfulfilled?: ((value: { data: null; error: Error }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return Promise.resolve({ data: null, error: new Error('Supabase is not configured in this preview.') }).then(onfulfilled, onrejected);
  }
}

const offlineClient = {
  from: () => new OfflineQuery(),
} as unknown as SupabaseClient;

export const supabase: SupabaseClient = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey)
  : offlineClient;

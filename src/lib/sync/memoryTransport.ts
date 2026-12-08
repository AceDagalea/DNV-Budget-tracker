import type { PushRow, RemoteRow, SyncTransport } from './engine';

/**
 * An in-memory server with the same rules as the real one (supabase/migrations):
 * last change wins per record, every accepted write gets a new revision number.
 * Used by tests, and handy to try sync without an account.
 */
export class MemoryServer {
  rows = new Map<string, RemoteRow & { household: string }>();
  private rev = 0;
  /** Set to make the next requests fail, as if offline. */
  offline = false;

  transport(): SyncTransport {
    return {
      pull: async (household, since, limit) => {
        if (this.offline) throw new Error('offline');
        return [...this.rows.values()]
          .filter((r) => r.household === household && r.rev > since)
          .sort((a, b) => a.rev - b.rev)
          .slice(0, limit)
          .map(({ household: _h, ...r }) => ({ ...r }));
      },
      push: async (household, rows: PushRow[]) => {
        if (this.offline) throw new Error('offline');
        for (const row of rows) {
          const k = `${household}/${row.collection}/${row.id}`;
          const old = this.rows.get(k);
          const newer = !old || row.client_ts > old.client_ts || (row.client_ts === old.client_ts && row.device > old.device);
          if (newer) this.rows.set(k, { ...row, household, rev: ++this.rev });
        }
      },
    };
  }
}

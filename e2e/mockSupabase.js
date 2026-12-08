// A stand-in for the Supabase project, for browser tests. It follows the same rules as
// supabase/migrations (membership checks, one-time invites, later change wins), in memory.
const crypto = require('crypto');

function createMockSupabase() {
  const db = { users: new Map(), members: [], slots: new Map(), invites: new Map(), records: new Map(), rev: 0 };
  const uid = (email) => crypto.createHash('sha256').update(email).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, '$1-$2-$3-$4-$5');
  const isMember = (h, u) => db.members.some((m) => m.household_id === h && m.user_id === u);
  const q = (url, k) => (url.searchParams.get(k) || '').replace(/^(eq|gt)\./, '');
  const emailsSent = [];

  function handle(method, url, body, auth) {
    const path = url.pathname;
    const user = auth && auth.startsWith('Bearer tok-') ? auth.slice('Bearer tok-'.length) : null;
    if (path === '/auth/v1/otp') {
      emailsSent.push(body.email);
      return [200, {}];
    }
    if (path === '/auth/v1/verify') {
      if (body.token !== '123456') return [403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' }];
      const id = uid(body.email);
      db.users.set(id, body.email);
      return [200, { access_token: 'tok-' + id, refresh_token: 'r-' + id, expires_in: 3600, user: { id, email: body.email } }];
    }
    if (path === '/auth/v1/logout') return [204, null];
    if (!user || !db.users.has(user)) return [401, { message: 'JWT invalid' }];

    if (method === 'GET' && path === '/rest/v1/members') {
      const u = q(url, 'user_id'), h = q(url, 'household_id');
      return [200, db.members.filter((m) => (u ? m.user_id === u : m.household_id === h) && isMember(m.household_id, user))];
    }
    if (method === 'GET' && path === '/rest/v1/key_slots') {
      const s = db.slots.get(q(url, 'household_id') + '/' + user);
      return [200, s && q(url, 'user_id') === user ? [{ wrapped: s }] : []];
    }
    if (method === 'GET' && path === '/rest/v1/records') {
      const h = q(url, 'household_id'), since = Number(q(url, 'rev')), limit = Number(url.searchParams.get('limit'));
      if (!isMember(h, user)) return [200, []];
      const rows = [...db.records.values()].filter((r) => r.household_id === h && r.rev > since).sort((a, b) => a.rev - b.rev).slice(0, limit);
      return [200, rows.map(({ household_id, ...r }) => r)];
    }
    const rpc = path.replace('/rest/v1/rpc/', '');
    const err = (m) => [400, { message: m }];
    switch (rpc) {
      case 'create_household': {
        const h = crypto.randomUUID();
        db.members.push({ household_id: h, user_id: user, role: 'owner' });
        db.slots.set(h + '/' + user, body.wrapped);
        return [200, h];
      }
      case 'set_key_slot':
        if (!isMember(body.h, user)) return err('not a member');
        db.slots.set(body.h + '/' + user, body.wrapped);
        return [200, null];
      case 'create_invite':
        if (!isMember(body.h, user)) return err('not a member');
        if (db.members.filter((m) => m.household_id === body.h).length >= 2) return err('household full');
        db.invites.set(body.code_hash, { h: body.h, wrapped: body.wrapped, used: false });
        return [200, null];
      case 'accept_invite': {
        const inv = db.invites.get(body.code_hash);
        if (!inv || inv.used) return err('invite not valid');
        inv.used = true;
        db.members.push({ household_id: inv.h, user_id: user, role: 'member' });
        return [200, [{ household_id: inv.h, wrapped: inv.wrapped }]];
      }
      case 'push_records': {
        if (!isMember(body.h, user)) return err('not a member');
        let n = 0;
        for (const r of body.rows) {
          const k = `${body.h}/${r.collection}/${r.id}`;
          const old = db.records.get(k);
          if (!old || r.client_ts > old.client_ts || (r.client_ts === old.client_ts && r.device > old.device)) {
            db.records.set(k, { ...r, payload: r.deleted ? null : r.payload, household_id: body.h, rev: ++db.rev });
            n++;
          }
        }
        return [200, n];
      }
    }
    return [404, { message: 'not mocked: ' + method + ' ' + path }];
  }

  /** Attach to a Playwright browser context. */
  async function attach(context, host) {
    await context.route(`https://${host}/**`, async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      let body = {};
      try { body = req.postDataJSON() || {}; } catch {}
      const [status, json] = handle(req.method(), url, body, req.headers()['authorization']);
      await route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: json === null ? '' : JSON.stringify(json) });
    });
  }
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  return { db, attach, emailsSent };
}

module.exports = { createMockSupabase };

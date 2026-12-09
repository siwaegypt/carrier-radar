// carrier-radar Worker (Cloudflare, free plan)
// Two jobs only: serve the dashboard from D1, and poll the FMCSA source's
// last-modified so the daily delta lands the moment the file changes.
// Heavy enrichment (RDAP, site audit, duplicates) runs off-Worker: the free plan
// gives 10 ms CPU and 50 subrequests per invocation, far too little to crawl.

const SOURCE = 'https://data.transportation.gov/api/views/az4n-8mr2.json'; // metadata: rowsUpdatedAt
const RESOURCE = 'https://data.transportation.gov/resource/az4n-8mr2.json';
const FIELDS = 'dot_number,legal_name,dba_name,phy_city,phy_state,phy_zip,phone,cell_phone,email_address,add_date,power_units,total_drivers,status_code';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/carriers') return listCarriers(url, env);
    if (url.pathname === '/api/summary') return summary(env);
    if (url.pathname === '/api/state') {
      const row = await env.DB.prepare('SELECT * FROM source_state WHERE id = 1').first();
      return new Response(JSON.stringify(row || {}), { headers: JSON_HEADERS });
    }
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response('not found', { status: 404 });
  },

  // Cron: poll every 15 minutes. Run the delta only when the source actually changed.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(pollAndPull(env));
  },
};

async function pollAndPull(env) {
  const meta = await fetch(SOURCE, { cf: { cacheTtl: 0 } }).then((r) => r.json());
  const changed = Number(meta.rowsUpdatedAt || 0);
  const prev = await env.DB.prepare('SELECT rows_updated_at FROM source_state WHERE id = 1').first();
  if (prev && Number(prev.rows_updated_at) === changed) return; // nothing new

  const since = await lastAddDate(env);
  const rows = await fetchDelta(since);
  await upsert(env, rows);
  await env.DB.prepare(
    `INSERT INTO source_state (id, rows_updated_at, last_run_at, last_delta_count)
     VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET rows_updated_at = excluded.rows_updated_at,
       last_run_at = excluded.last_run_at, last_delta_count = excluded.last_delta_count`,
  ).bind(changed, new Date().toISOString(), rows.length).run();
}

async function lastAddDate(env) {
  const row = await env.DB.prepare('SELECT MAX(add_date) AS d FROM carriers').first();
  return (row && row.d) || '20260101';
}

// One page per 1,000 rows: the free plan allows 50 subrequests, so 20 pages of
// ~500 new carriers/day is comfortable.
async function fetchDelta(since) {
  const out = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const q = new URL(RESOURCE);
    q.searchParams.set('$select', FIELDS);
    q.searchParams.set('$where', `add_date > '${since}'`);
    q.searchParams.set('$order', 'add_date, dot_number');
    q.searchParams.set('$limit', '1000');
    q.searchParams.set('$offset', String(offset));
    const page = await fetch(q.toString()).then((r) => r.json());
    if (!Array.isArray(page) || page.length === 0) break;
    out.push(...page);
    if (page.length < 1000) break;
  }
  return out;
}

const FREE_MAIL = new Set(['gmail.com','googlemail.com','yahoo.com','ymail.com','hotmail.com','outlook.com','live.com','msn.com','aol.com','icloud.com','me.com','mac.com','mail.com','gmx.com','protonmail.com','proton.me','yandex.com','zoho.com','att.net','comcast.net','verizon.net','sbcglobal.net','bellsouth.net','cox.net','charter.net','earthlink.net','rocketmail.com']);

async function upsert(env, rows) {
  if (!rows.length) return;
  const now = new Date().toISOString();
  const stmts = rows.map((r) => {
    const email = String(r.email_address || '').toLowerCase().trim();
    const dom = email.includes('@') ? email.split('@').pop() : '';
    const kind = !dom ? 'none' : FREE_MAIL.has(dom) ? 'free' : 'own';
    return env.DB.prepare(
      `INSERT INTO carriers (dot, legal_name, dba_name, city, state, zip, phone, cell, email, email_kind, email_domain,
         add_date, power_units, drivers, status_code, first_seen, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(dot) DO UPDATE SET legal_name=excluded.legal_name, dba_name=excluded.dba_name,
         city=excluded.city, state=excluded.state, zip=excluded.zip, phone=excluded.phone, cell=excluded.cell,
         email=excluded.email, email_kind=excluded.email_kind, email_domain=excluded.email_domain,
         power_units=excluded.power_units, drivers=excluded.drivers, status_code=excluded.status_code,
         updated_at=excluded.updated_at`,
    ).bind(String(r.dot_number), r.legal_name || '', r.dba_name || '', r.phy_city || '', r.phy_state || '',
      r.phy_zip || '', r.phone || '', r.cell_phone || '', email, kind, dom, r.add_date || '',
      r.power_units || '', r.total_drivers || '', r.status_code || '', now, now);
  });
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
}

async function listCarriers(url, env) {
  const where = [];
  const binds = [];
  const state = url.searchParams.get('state');
  const flag = url.searchParams.get('flag');
  if (state && state !== 'all') { where.push('c.state = ?'); binds.push(state); }
  if (flag === 'site') where.push('s.domain IS NOT NULL');
  if (flag === 'nosite') where.push('s.domain IS NULL');
  if (flag === 'free') where.push("c.email_kind = 'free'");
  if (flag === 'blocked') where.push("s.indexability = 'blocked'");
  if (flag === 'avail') where.push('EXISTS (SELECT 1 FROM domains d WHERE d.dot = c.dot AND d.rdap = \'available\')');
  if (flag === 'dupe') where.push('EXISTS (SELECT 1 FROM name_dupes n WHERE n.dot = c.dot)');
  const sql = `SELECT c.*, s.domain, s.indexability, s.index_reason, s.words, s.sitemap_urls
    FROM carriers c LEFT JOIN sites s ON s.dot = c.dot
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY c.add_date DESC, c.dot DESC LIMIT 200`;
  const { results } = await env.DB.prepare(sql).bind(...binds).all();
  return new Response(JSON.stringify(results), { headers: JSON_HEADERS });
}

async function summary(env) {
  const row = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM carriers) AS carriers,
      (SELECT COUNT(*) FROM sites WHERE domain IS NOT NULL) AS with_site,
      (SELECT COUNT(*) FROM carriers WHERE email_kind = 'free') AS free_email,
      (SELECT COUNT(*) FROM domains WHERE rdap = 'available') AS available_domains,
      (SELECT COUNT(DISTINCT dot) FROM name_dupes) AS with_dupes,
      (SELECT COUNT(*) FROM sites WHERE indexability = 'blocked') AS blocked`).first();
  return new Response(JSON.stringify(row), { headers: JSON_HEADERS });
}

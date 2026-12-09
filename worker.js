// carrier-radar Worker (Cloudflare, free plan)
// Three jobs: serve the dashboard, answer its two API calls, and poll the FMCSA
// source's last-modified so the daily delta lands the moment the file changes.
// Heavy enrichment (RDAP, site audit, duplicates) runs off-Worker: the free plan
// gives 10 ms CPU and 50 subrequests per invocation, far too little to crawl.

import DASHBOARD from './dashboard_html.js';
import SNAPSHOT from './data_snapshot.js';
import GATE from './gate_html.js';

const SOURCE = 'https://data.transportation.gov/api/views/az4n-8mr2.json'; // metadata: rowsUpdatedAt
const RESOURCE = 'https://data.transportation.gov/resource/az4n-8mr2.json';
const FIELDS = 'dot_number,legal_name,dba_name,phy_city,phy_state,phy_zip,phone,cell_phone,email_address,add_date,power_units,total_drivers,status_code';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const HTML_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' };

// D1's free tier counts rows read, and this account's other dashboard reads a lot.
// One short-lived isolate cache keeps page views from spending that budget.
const CACHE = new Map();
const CACHE_MS = 60_000;

// ---------- password gate ----------
// One shared password (Worker secret PASSWORD), no accounts. A signed cookie keeps
// a phone signed in for 30 days. Everything - page, JSON, snapshot - sits behind it.
const SESSION_DAYS = 30;
const COOKIE_NAME = 'cr_session';
const MAX_TRIES = 5;
const LOCK_SECONDS = 600;

// Attempt counts live in the colo cache, not in isolate memory: a Worker isolate is
// short-lived and several run at once, so a Map would forget a guessing loop.
function attemptKey(ip) {
  return new Request('https://gate.internal/tries/' + encodeURIComponent(ip));
}

async function triesFor(ip) {
  try {
    const hit = await caches.default.match(attemptKey(ip));
    return hit ? Number((await hit.text()) || 0) : 0;
  } catch (e) {
    return 0;
  }
}

async function bumpTries(ip, n) {
  try {
    await caches.default.put(attemptKey(ip), new Response(String(n), {
      headers: { 'cache-control': `max-age=${LOCK_SECONDS}` },
    }));
  } catch (e) { /* cache miss is not worth failing the login over */ }
}

async function clearTries(ip) {
  try { await caches.default.delete(attemptKey(ip)); } catch (e) { /* ignore */ }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/__login' && request.method === 'POST') return handleLogin(request, env);
    if (!(await isAuthed(request, env))) {
      if (url.pathname === '/' || url.pathname === '/index.html') {
        return new Response(renderGate(''), { status: 401, headers: HTML_HEADERS });
      }
      return new Response(JSON.stringify({ error: 'auth required' }), { status: 401, headers: JSON_HEADERS });
    }
    if (url.pathname === '/api/carriers') return listCarriers(url, env);
    if (url.pathname === '/api/summary') return summary(env);
    if (url.pathname === '/api/state') return sourceState(env);
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(DASHBOARD, { headers: HTML_HEADERS });
    }
    return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },

  // Cron: poll every 15 minutes. Run the delta only when the source actually changed.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(pollAndPull(env));
  },
};

function renderGate(error) {
  return GATE.replace(
    '<!--ERROR-->',
    error ? `<div class="err">${error}</div>` : '',
  );
}

async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

function cookieValue(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

async function isAuthed(request, env) {
  const token = cookieValue(request, COOKIE_NAME);
  if (!token) return false;
  const dot = token.lastIndexOf('.');
  if (dot < 1) return false;
  const exp = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const ms = Number(exp);
  if (!ms || ms < Date.now()) return false;
  return safeEqual(sig, await hmacHex(env.PASSWORD, exp));
}

async function handleLogin(request, env) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const tries = await triesFor(ip);
  if (tries >= MAX_TRIES) {
    return new Response(renderGate('محاولات كتير غلط. جرّب تاني بعد 10 دقايق.'),
      { status: 429, headers: HTML_HEADERS });
  }
  let password = '';
  try {
    const form = await request.formData();
    password = String(form.get('password') || '');
  } catch (e) {
    password = '';
  }
  await new Promise((r) => setTimeout(r, 400)); // slow a guessing loop a little
  if (password && safeEqual(password, String(env.PASSWORD || ''))) {
    await clearTries(ip);
    const exp = Date.now() + SESSION_DAYS * 86400000;
    const sig = await hmacHex(env.PASSWORD, String(exp));
    const maxAge = SESSION_DAYS * 86400;
    return new Response(null, {
      status: 303,
      headers: {
        location: '/',
        'set-cookie': `${COOKIE_NAME}=${exp}.${sig}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`,
        'cache-control': 'no-store',
      },
    });
  }
  await bumpTries(ip, tries + 1);
  return new Response(renderGate('كلمة السر غلط. جرّب تاني.'), { status: 401, headers: HTML_HEADERS });
}

// ---------- rows: D1 first, embedded snapshot as the fallback ----------

async function allRows(env) {
  const hit = CACHE.get('rows');
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.rows;
  let rows = null;
  try {
    const { results } = await env.DB.prepare(
      `SELECT c.dot, c.legal_name, c.dba_name, c.city, c.state, c.zip, c.phone, c.cell, c.email,
          c.email_kind, c.add_date, c.power_units, c.drivers,
          s.domain, s.indexability, s.index_reason, s.words, s.sitemap_urls, s.found_by,
          (SELECT group_concat(d.domain || '|' || d.kind, '~') FROM domains d WHERE d.dot = c.dot AND d.rdap = 'available') AS avail,
          (SELECT group_concat(d.domain, '~') FROM domains d WHERE d.dot = c.dot AND d.rdap <> 'available') AS taken,
          (SELECT COUNT(*) FROM name_dupes n WHERE n.dot = c.dot) AS dupe_count,
          (SELECT group_concat(n.other_name || ' (' || n.other_city || ' ' || n.other_state || ')', '~') FROM name_dupes n WHERE n.dot = c.dot) AS dupe_sample
        FROM carriers c LEFT JOIN sites s ON s.dot = c.dot
        ORDER BY c.add_date DESC, c.dot DESC LIMIT 2000`,
    ).all();
    if (results && results.length) rows = results;
  } catch (e) {
    rows = null; // D1 unavailable or over quota: the snapshot still answers
  }
  if (!rows) rows = SNAPSHOT;
  CACHE.set('rows', { at: Date.now(), rows });
  return rows;
}

function matches(c, flags) {
  return flags.every((f) => {
    if (f === 'site') return !!c.domain;
    if (f === 'nosite') return !c.domain;
    if (f === 'free') return c.email_kind === 'free';
    if (f === 'avail') return !!(c.avail || '');
    if (f === 'dupe') return (Number(c.dupe_count) || 0) > 0;
    if (f === 'blocked') return !!c.domain && c.indexability === 'blocked';
    return true;
  });
}

async function listCarriers(url, env) {
  const state = url.searchParams.get('state');
  const flags = url.searchParams.getAll('flag');
  const rows = await allRows(env);
  const out = rows.filter((c) => (!state || state === 'all' || c.state === state) && matches(c, flags));
  return new Response(JSON.stringify(out.slice(0, 200)), { headers: JSON_HEADERS });
}

async function summary(env) {
  const rows = await allRows(env);
  const body = {
    carriers: rows.length,
    with_site: rows.filter((c) => !!c.domain).length,
    free_email: rows.filter((c) => c.email_kind === 'free').length,
    available_domains: rows.filter((c) => !!(c.avail || '')).length,
    with_dupes: rows.filter((c) => (Number(c.dupe_count) || 0) > 0).length,
    blocked: rows.filter((c) => c.indexability === 'blocked').length,
    states: Array.from(new Set(rows.map((c) => c.state).filter(Boolean))).sort().join(','),
  };
  return new Response(JSON.stringify(body), { headers: JSON_HEADERS });
}

async function sourceState(env) {
  try {
    const row = await env.DB.prepare('SELECT * FROM source_state WHERE id = 1').first();
    return new Response(JSON.stringify(row || {}), { headers: JSON_HEADERS });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e && e.message || e) }), { headers: JSON_HEADERS });
  }
}

// ---------- daily delta ----------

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
  CACHE.delete('rows');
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

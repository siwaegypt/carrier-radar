// carrier-radar Worker (Cloudflare, free plan)
// Three jobs: serve the password-gated dashboard, answer its two API calls with small
// indexed reads, and poll the FMCSA source's last-modified so we know the day it changed.
// The feed itself (enrichment and D1 writes) runs on GitHub Actions: the free plan gives
// this Worker 10 ms of CPU and 50 subrequests, far too little to crawl.

import DASHBOARD from './dashboard_html.js';
import SNAPSHOT from './data_snapshot.js';
import GATE from './gate_html.js';

const SOURCE = 'https://data.transportation.gov/api/views/az4n-8mr2.json'; // metadata: rowsUpdatedAt

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const HTML_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' };

// ---------- password gate ----------
// One shared password (Worker secret PASSWORD), no accounts. A signed cookie keeps
// a phone signed in for 30 days. Everything - page, JSON, snapshot - sits behind it.
const SESSION_DAYS = 30;
const COOKIE_NAME = 'cr_session';
const MAX_TRIES = 5;
const LOCK_SECONDS = 600;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/__login' && request.method === 'POST') return handleLogin(request, env);
    if (url.pathname === '/api/census') return censusProxy(request, url, env);
    if (!(await isAuthed(request, env))) {
      if (url.pathname === '/' || url.pathname === '/index.html') {
        return new Response(renderGate(''), { status: 401, headers: HTML_HEADERS });
      }
      return new Response(JSON.stringify({ error: 'auth required' }), { status: 401, headers: JSON_HEADERS });
    }
    if (url.pathname === '/api/carriers') return listCarriers(url, env);
    if (url.pathname === '/api/summary') return summary(env);
    if (url.pathname === '/api/state') return sourceState(env);
    if (url.pathname === '/api/watchdog') return watchdogStatus(url, env);
    if (url.pathname === '/api/outreach' && request.method === 'POST') return saveOutreach(request, url, env);
    if (url.pathname === '/api/problems') return problemCounts(env);
    if (url.pathname === '/api/problem') return problemRows(url, env);
    const csv = url.pathname.match(/^\/problems\/([a-z0-9_]+)\.csv$/);
    if (csv) return problemCsv(env, csv[1], url);
    if (url.pathname === '/problems' || url.pathname.startsWith('/problems/')) {
      return new Response(DASHBOARD, { headers: HTML_HEADERS });
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(DASHBOARD, { headers: HTML_HEADERS });
    }
    return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },

  // Cron, every 15 minutes. Two jobs: record when the source's last-modified changes, and act
  // as the backstop for the GitHub scheduler, which is best-effort and sometimes drops a run.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(pollSource(env).catch(() => {}));
    ctx.waitUntil(feedWatchdog(env).catch(() => {}));
  },
};

// ---------- census proxy ----------
// GitHub's shared runner IPs are throttled by data.transportation.gov; Cloudflare's egress is not
// (this Worker polls the same host every fifteen minutes without a failure). The feed asks here
// and gets the source's response back untouched, so the enrichment path is unchanged.
const CENSUS_FIELDS = 'dot_number,legal_name,dba_name,phy_city,phy_state,phy_zip,phone,cell_phone,' +
  'email_address,add_date,power_units,total_drivers,status_code';

async function censusProxy(request, url, env) {
  const token = request.headers.get('x-feed-token') || '';
  if (!env.FEED_TOKEN || token !== env.FEED_TOKEN) {
    return new Response(JSON.stringify({ error: 'forbidden' }), { status: 403, headers: JSON_HEADERS });
  }
  const cutoff = (url.searchParams.get('cutoff') || '').replace(/[^0-9]/g, '');
  if (cutoff.length !== 8) {
    return new Response(JSON.stringify({ error: 'cutoff' }), { status: 400, headers: JSON_HEADERS });
  }
  const limit = Math.min(Number(url.searchParams.get('limit')) || 10000, 50000);
  const offset = Number(url.searchParams.get('offset')) || 0;
  const qs = new URLSearchParams({
    $select: CENSUS_FIELDS,
    $where: `add_date >= '${cutoff}'`,
    $order: 'add_date, dot_number',
    $limit: String(limit),
  });
  if (offset) qs.set('$offset', String(offset));
  const target = 'https://data.transportation.gov/resource/az4n-8mr2.json?' + qs.toString();
  const r = await fetch(target, { cf: { cacheTtl: 0 } });
  return new Response(r.body, {
    status: r.status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function renderGate(error) {
  return GATE.replace('<!--ERROR-->', error ? `<div class="err">${error}</div>` : '');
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
  } catch (e) { /* a cache miss is not worth failing a login over */ }
}

async function clearTries(ip) {
  try { await caches.default.delete(attemptKey(ip)); } catch (e) { /* ignore */ }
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

// ---------- reads: indexed, filtered, paged ----------
// A page view reads the one summary row plus at most PAGE rows of carriers. It never
// counts or scans the carriers table, which is what keeps the free 5M row-read day safe.

const PAGE = 50;
const FLAGS = {
  site: 's.domain IS NOT NULL',
  nosite: 's.domain IS NULL',
  free: "c.email_kind = 'free'",
  blocked: "s.indexability = 'blocked'",
  social: "s.socials IS NOT NULL AND s.socials <> ''",
  avail: "c.dot IN (SELECT dot FROM domains WHERE rdap = 'available')",
  dupe: 'c.dot IN (SELECT dot FROM name_dupes)',
  sel: 'o.selected = 1',
  contacted: "COALESCE(o.contacted_at,'') <> ''",
  fu1: "COALESCE(o.followup1_at,'') <> ''",
  fu2: "COALESCE(o.followup2_at,'') <> ''",
  fu3: "COALESCE(o.followup3_at,'') <> ''",
  client: "o.outcome = 'client'",
  interested: "o.outcome = 'interested'",
  notint: "o.outcome = 'not_interested'",
  noanswer: "o.outcome = 'no_answer'",
  other: "o.outcome = 'other'",
  untouched: "o.dot IS NULL",
};

const OUTREACH_COLS = `COALESCE(o.selected,0) AS selected, COALESCE(o.selected_at,'') AS selected_at,
  COALESCE(o.contacted_at,'') AS contacted_at, COALESCE(o.followup1_at,'') AS followup1_at,
  COALESCE(o.followup2_at,'') AS followup2_at, COALESCE(o.followup3_at,'') AS followup3_at,
  COALESCE(o.outcome,'') AS outcome, COALESCE(o.note,'') AS note`;

// The stage is derived, never stored: the outcome wins, then the last follow-up, then contact,
// then selection. An empty stage means nobody has touched this carrier yet.
const STAGE_SQL = `CASE WHEN COALESCE(o.outcome,'') <> '' THEN o.outcome
  WHEN COALESCE(o.followup3_at,'') <> '' THEN 'followup3'
  WHEN COALESCE(o.followup2_at,'') <> '' THEN 'followup2'
  WHEN COALESCE(o.followup1_at,'') <> '' THEN 'followup1'
  WHEN COALESCE(o.contacted_at,'') <> '' THEN 'contacted'
  WHEN COALESCE(o.selected,0) = 1 THEN 'selected'
  ELSE '' END`;

const COLUMNS = `c.dot, c.legal_name, c.dba_name, c.city, c.state, c.zip, c.phone, c.cell, c.email,
  c.email_kind, c.add_date, c.power_units, c.drivers, c.domains_checked,
  s.domain, s.indexability, s.index_reason, s.words, s.sitemap_urls, s.found_by, s.socials,
  ${OUTREACH_COLS}, ${STAGE_SQL} AS stage`;

// Domains and duplicate names are fetched for the page's 50 DOT numbers in one query each,
// never as correlated subqueries: a correlated subquery over `domains` made one page view
// read about four million rows, which is most of the account's free daily read allowance.


// Two small IN queries for the page instead of four correlated subqueries per row.
async function attachDetails(env, page) {
  if (!page.length) return;
  const dots = page.map((r) => r.dot);
  const marks = dots.map(() => '?').join(',');
  try {
    const [dom, dup] = await Promise.all([
      env.DB.prepare(`SELECT dot, domain, kind, rdap FROM domains WHERE dot IN (${marks})`)
        .bind(...dots).all(),
      env.DB.prepare(`SELECT dot, other_name, other_city, other_state FROM name_dupes WHERE dot IN (${marks})`)
        .bind(...dots).all(),
    ]);
    const byDot = new Map();
    for (const d of dom.results || []) {
      let e = byDot.get(d.dot);
      if (!e) { e = { avail: [], taken: [] }; byDot.set(d.dot, e); }
      if (d.rdap === 'available') e.avail.push(`${d.domain}|${d.kind}`);
      else e.taken.push(d.domain);
    }
    const dupByDot = new Map();
    for (const n of dup.results || []) {
      let e = dupByDot.get(n.dot);
      if (!e) { e = []; dupByDot.set(n.dot, e); }
      e.push(`${n.other_name} (${n.other_city} ${n.other_state})`);
    }
    for (const r of page) {
      const e = byDot.get(r.dot);
      r.avail = e && e.avail.length ? e.avail.join('~') : null;
      r.taken = e && e.taken.length ? e.taken.join('~') : null;
      // Candidates are no longer their own rows: each carrier carries one compact field,
      // "acme.com:registered;acmetruck.com:available". Both lists are read from it, and carriers
      // written before the switch keep reading their per-row entries above, so the two shapes
      // coexist and nothing already stored is lost.
      const chk = r.domains_checked ? String(r.domains_checked) : '';
      if (chk) {
        const avail = e && e.avail.length ? e.avail.slice() : [];
        const taken = e && e.taken.length ? e.taken.slice() : [];
        for (const part of chk.split(';')) {
          const i = part.lastIndexOf(':');
          if (i <= 0) continue;
          const dom = part.slice(0, i);
          const res = part.slice(i + 1);
          if (res === 'available') avail.push(`${dom}|checked`);
          else if (res === 'registered') taken.push(dom);
        }
        r.avail = avail.length ? avail.join('~') : null;
        r.taken = taken.length ? taken.join('~') : null;
      }
      const ds = dupByDot.get(r.dot) || [];
      r.dupe_count = ds.length;
      r.dupe_sample = ds.length ? ds.join('~') : null;
    }
  } catch (err) {
    // details are decoration; the page still renders without them
    for (const r of page) { r.avail = r.avail ?? null; r.taken = r.taken ?? null; }
  }
}

async function listCarriers(url, env) {
  const state = url.searchParams.get('state');
  const flags = url.searchParams.getAll('flag').filter((f) => FLAGS[f]);
  const after = url.searchParams.get('after') || '';
  const limit = Math.min(Number(url.searchParams.get('limit')) || PAGE, 100);

  const where = [];
  const binds = [];
  if (state && state !== 'all') { where.push('c.state = ?'); binds.push(state); }
  for (const f of flags) where.push(FLAGS[f]);
  if (after) {
    const sep = after.lastIndexOf('_');
    const addDate = after.slice(0, sep);
    const dot = after.slice(sep + 1);
    if (addDate && dot) {
      where.push('(c.add_date < ? OR (c.add_date = ? AND c.dot < ?))');
      binds.push(addDate, addDate, dot);
    }
  }
  const sql = `SELECT ${COLUMNS}
    FROM carriers c LEFT JOIN sites s ON s.dot = c.dot LEFT JOIN outreach o ON o.dot = c.dot
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY c.add_date DESC, c.dot DESC
    LIMIT ${limit + 1}`;

  let rows = null;
  try {
    const res = await env.DB.prepare(sql).bind(...binds).all();
    rows = res.results || [];
  } catch (e) {
    rows = null;
  }
  if (rows === null) {
    // D1 unavailable: answer from the embedded snapshot so the page still opens.
    rows = filterSnapshot(SNAPSHOT, state, flags).slice(0, limit);
    return new Response(JSON.stringify({ rows, next: null, source: 'snapshot' }), { headers: JSON_HEADERS });
  }
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  await attachDetails(env, page);
  const last = page[page.length - 1];
  const next = hasMore && last ? `${last.add_date}_${last.dot}` : null;
  return new Response(JSON.stringify({ rows: page, next, source: 'd1' }), { headers: JSON_HEADERS });
}

function filterSnapshot(rows, state, flags) {
  return rows.filter((c) => {
    if (state && state !== 'all' && c.state !== state) return false;
    return flags.every((f) => {
      if (f === 'site') return !!c.domain;
      if (f === 'nosite') return !c.domain;
      if (f === 'free') return c.email_kind === 'free';
      if (f === 'avail') return !!(c.avail || '');
      if (f === 'dupe') return (Number(c.dupe_count) || 0) > 0;
      if (f === 'blocked') return c.indexability === 'blocked';
      if (f === 'social') return !!(c.socials || '');
      return true;
    });
  });
}

// ---------- shared site problems ----------
// One row per (carrier site, problem) in site_problems, written by the feed from columns the
// audit already stored. The panel reads the counters row per problem; a list and a sheet read
// the rows behind one problem, or behind a grouping of several. Nothing here classifies a
// site: a problem is either stored with its evidence or it is not shown.
const PROBLEM_KEYS = ['placeholder', 'no_meta_desc', 'no_sitemap', 'no_h1', 'thin', 'no_https',
  'no_title', 'no_viewport', 'no_canonical', 'no_schema', 'slow_load', 'heavy_page',
  'index_allowed', 'index_blocked', 'index_unclear'];
const CSV_COLUMNS = ['problems', 'dot', 'legal_name', 'dba_name', 'city', 'state', 'zip', 'phone',
  'cell', 'email', 'email_kind', 'website', 'evidence', 'checked_at', 'is_placeholder',
  'stage', 'selected', 'selected_at', 'contacted_at', 'followup1_at', 'followup2_at', 'followup3_at',
  'outcome', 'note'];
const CSV_LIMIT = 5000;

// A category is one problem or a grouping of several: mode=all keeps the sites that have every
// listed problem, mode=any the sites that have at least one.
function problemQuery(url) {
  const single = url.searchParams.get('problem');
  let keys;
  if (single) keys = [single];
  else keys = (url.searchParams.get('problems') || '').split(',');
  keys = keys.map((k) => k.trim()).filter((k) => PROBLEM_KEYS.includes(k));
  const mode = url.searchParams.get('mode') === 'any' ? 'any' : 'all';
  return { keys: Array.from(new Set(keys)), mode };
}

// GROUP BY the carrier so a grouping returns one row per carrier with every problem it has.
function problemSql(keys, mode, opts) {
  const marks = keys.map(() => '?').join(',');
  const having = mode === 'all' && keys.length > 1 ? ` HAVING COUNT(DISTINCT p.problem) = ${keys.length}` : '';
  const total = opts.count ? ', COUNT(*) OVER () AS total' : '';
  const keyset = opts.afterDate && opts.afterDot
    ? ' AND (c.add_date < ? OR (c.add_date = ? AND c.dot < ?))' : '';
  const sql = `SELECT c.dot, c.legal_name, c.dba_name, c.city, c.state, c.zip, c.phone, c.cell,
      c.email, c.email_kind, c.add_date, s.domain, s.final_url,
      GROUP_CONCAT(p.problem, ',') AS problems,
      GROUP_CONCAT(p.problem || ': ' || p.evidence, ' | ') AS evidence,
      MAX(p.placeholder) AS placeholder, MAX(p.checked_at) AS checked_at${total},
      ${OUTREACH_COLS}, ${STAGE_SQL} AS stage
    FROM site_problems p
    JOIN carriers c ON c.dot = p.dot
    JOIN sites s ON s.dot = p.dot
    LEFT JOIN outreach o ON o.dot = c.dot
    WHERE p.problem IN (${marks})${keyset}
    GROUP BY c.dot${having}
    ORDER BY c.add_date DESC, c.dot DESC
    LIMIT ${opts.limit}`;
  const binds = keys.slice();
  if (keyset) binds.push(opts.afterDate, opts.afterDate, opts.afterDot);
  return { sql, binds };
}

async function problemCounts(env) {
  try {
    const [rows, sum] = await Promise.all([
      env.DB.prepare('SELECT problem, sites, placeholders FROM problem_counts').all(),
      env.DB.prepare('SELECT with_site, updated_at FROM summary WHERE id = 1').first(),
    ]);
    const list = (rows.results || []).sort((a, b) => b.sites - a.sites);
    return new Response(JSON.stringify({
      total: sum ? sum.with_site : null,
      updated_at: sum ? sum.updated_at : null,
      problems: list,
      keys: PROBLEM_KEYS,
    }), { headers: JSON_HEADERS });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e && e.message) || e) }), { status: 500, headers: JSON_HEADERS });
  }
}

async function problemRows(url, env) {
  const { keys, mode } = problemQuery(url);
  if (!keys.length) {
    return new Response(JSON.stringify({ error: 'unknown problem' }), { status: 400, headers: JSON_HEADERS });
  }
  const after = url.searchParams.get('after') || '';
  const limit = Math.min(Number(url.searchParams.get('limit')) || PAGE, 200);
  let afterDate = '', afterDot = '';
  if (after) {
    const sep = after.lastIndexOf('_');
    afterDate = after.slice(0, sep);
    afterDot = after.slice(sep + 1);
  }
  try {
    const { sql, binds } = problemSql(keys, mode, { count: true, afterDate, afterDot, limit: limit + 1 });
    const res = await env.DB.prepare(sql).bind(...binds).all();
    const rows = res.results || [];
    const total = rows.length ? Number(rows[0].total) : 0;
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return new Response(JSON.stringify({
      problems: keys, mode, total, rows: page,
      next: hasMore && last ? `${last.add_date}_${last.dot}` : null,
    }), { headers: JSON_HEADERS });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e && e.message) || e) }), { status: 500, headers: JSON_HEADERS });
  }
}

function csvRow(r) {
  return [r.problems, r.dot, r.legal_name, r.dba_name, r.city, r.state, r.zip, r.phone,
    r.cell, r.email, r.email_kind, r.final_url || (r.domain ? 'https://' + r.domain : ''),
    r.evidence, r.checked_at, Number(r.placeholder) ? 'yes' : 'no',
    r.stage, Number(r.selected) ? 'yes' : 'no', r.selected_at, r.contacted_at, r.followup1_at,
    r.followup2_at, r.followup3_at, r.outcome, r.note].map(csvCell).join(',');
}

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// The sheet: one row per carrier, with the evidence that put it in the category, so a mail
// merge can use it and the claim can be checked against the row. /problems/all.csv writes one
// row per carrier-problem pair so a single sheet can be filtered by problem.
async function problemCsv(env, problem, url) {
  const all = problem === 'all';
  let keys, mode;
  if (all) {
    keys = PROBLEM_KEYS.slice();
    mode = 'any';
  } else {
    const q = problemQuery(url);
    keys = q.keys;
    mode = q.mode;
    if (!keys.length && PROBLEM_KEYS.includes(problem)) keys = [problem];
    if (!keys.length) {
      return new Response('unknown problem', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
  }
  try {
    const lines = [CSV_COLUMNS.join(',')];
    if (all) {
      const rows = (await env.DB.prepare(`SELECT p.problem AS problems, c.dot, c.legal_name, c.dba_name,
          c.city, c.state, c.zip, c.phone, c.cell, c.email, c.email_kind, c.add_date, s.domain, s.final_url,
          p.evidence, p.placeholder, p.checked_at, ${OUTREACH_COLS}, ${STAGE_SQL} AS stage
        FROM site_problems p
        JOIN carriers c ON c.dot = p.dot
        JOIN sites s ON s.dot = p.dot
        LEFT JOIN outreach o ON o.dot = c.dot
        ORDER BY p.problem, c.add_date DESC, c.dot DESC LIMIT ${CSV_LIMIT}`).all()).results || [];
      for (const r of rows) {
        lines.push(csvRow(r));
      }
    } else {
      const { sql, binds } = problemSql(keys, mode, { count: false, limit: CSV_LIMIT });
      const rows = (await env.DB.prepare(sql).bind(...binds).all()).results || [];
      for (const r of rows) {
        lines.push(csvRow(r));
      }
    }
    const name = `carrier-radar-${all ? 'all-problems' : keys.join('+')}${mode === 'any' && keys.length > 1 ? '-any' : ''}.csv`;
    return new Response('\ufeff' + lines.join('\r\n') + '\r\n', {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${name}"`,
        'cache-control': 'no-store',
      },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e && e.message) || e) }), { status: 500, headers: JSON_HEADERS });
  }
}

// ---------- outreach state ----------
// His own record of where each carrier stands, keyed by DOT in its own table. The feed and the
// re-crawl never write it: they only ever INSERT OR REPLACE carriers and sites, so a run can add
// carriers but cannot touch a row here. This endpoint is the only writer.
const OUTCOMES = ['', 'client', 'interested', 'not_interested', 'no_answer', 'other'];
const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

function cleanDate(v) {
  const s = String(v || '').trim();
  return DATE_RE.test(s) ? s : '';
}

async function saveOutreach(request, url, env) {
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) {
    return new Response(JSON.stringify({ error: 'bad origin' }), { status: 403, headers: JSON_HEADERS });
  }
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ error: 'bad body' }), { status: 400, headers: JSON_HEADERS });
  }
  const dot = String(body.dot || '').trim();
  if (!/^[0-9]{1,8}$/.test(dot)) {
    return new Response(JSON.stringify({ error: 'bad dot' }), { status: 400, headers: JSON_HEADERS });
  }
  const selected = body.selected ? 1 : 0;
  const selectedAt = selected ? (cleanDate(body.selected_at) || new Date().toISOString().slice(0, 10)) : '';
  const contactedAt = cleanDate(body.contacted_at);
  const fu1 = cleanDate(body.followup1_at);
  const fu2 = cleanDate(body.followup2_at);
  const fu3 = cleanDate(body.followup3_at);
  const outcome = OUTCOMES.includes(body.outcome) ? body.outcome : '';
  const note = String(body.note || '').slice(0, 500);
  const now = new Date().toISOString();
  try {
    await env.DB.prepare(`INSERT INTO outreach (dot, selected, selected_at, contacted_at, followup1_at,
        followup2_at, followup3_at, outcome, note, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(dot) DO UPDATE SET selected = excluded.selected, selected_at = excluded.selected_at,
        contacted_at = excluded.contacted_at, followup1_at = excluded.followup1_at,
        followup2_at = excluded.followup2_at, followup3_at = excluded.followup3_at,
        outcome = excluded.outcome, note = excluded.note, updated_at = excluded.updated_at`)
      .bind(dot, selected, selectedAt, contactedAt, fu1, fu2, fu3, outcome, note, now).run();
    const stage = outcome || (fu3 ? 'followup3' : fu2 ? 'followup2' : fu1 ? 'followup1'
      : contactedAt ? 'contacted' : selected ? 'selected' : '');
    return new Response(JSON.stringify({ ok: true, dot, stage, selected, selected_at: selectedAt,
      contacted_at: contactedAt, followup1_at: fu1, followup2_at: fu2, followup3_at: fu3,
      outcome, note }), { headers: JSON_HEADERS });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e && e.message) || e) }), { status: 500, headers: JSON_HEADERS });
  }
}

async function summary(env) {
  try {
    const row = await env.DB.prepare('SELECT * FROM summary WHERE id = 1').first();
    if (row) return new Response(JSON.stringify(row), { headers: JSON_HEADERS });
  } catch (e) { /* fall through to the snapshot numbers */ }
  const body = {
    carriers: SNAPSHOT.length,
    with_site: SNAPSHOT.filter((c) => !!c.domain).length,
    free_email: SNAPSHOT.filter((c) => c.email_kind === 'free').length,
    available_domains: SNAPSHOT.filter((c) => !!(c.avail || '')).length,
    with_dupes: SNAPSHOT.filter((c) => (Number(c.dupe_count) || 0) > 0).length,
    blocked: SNAPSHOT.filter((c) => c.indexability === 'blocked').length,
    with_socials: 0,
    states: Array.from(new Set(SNAPSHOT.map((c) => c.state).filter(Boolean))).sort().join(','),
  };
  return new Response(JSON.stringify(body), { headers: JSON_HEADERS });
}

async function sourceState(env) {
  try {
    const row = await env.DB.prepare('SELECT * FROM source_state WHERE id = 1').first();
    return new Response(JSON.stringify(row || {}), { headers: JSON_HEADERS });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e && e.message) || e) }), { headers: JSON_HEADERS });
  }
}

// ---------- source heartbeat ----------


// ---------- feed watchdog ----------
// The GitHub schedule at 07:30 UTC is the primary trigger. GitHub's scheduler delays and
// sometimes drops scheduled runs entirely, and a daily feed that silently does not run is
// worse than one that fails loudly. After WATCHDOG_FROM_UTC, if no run of the feed has
// completed today and none is queued or running, dispatch one through the GitHub API.
// Never dispatch over a queued, running or already-completed run, so there is one writer.
const REPO = 'siwaegypt/carrier-radar';
const WORKFLOW = 'ingest.yml';
const WATCHDOG_FROM_UTC = 15;  // 15:00 UTC, three hours after the 12:00 primary.
// The primary moved to 12:00 UTC because the census publishes between 07:00 and 09:00 UTC and
// the old 07:30 run usually read the previous file. Three hours of slack: this repo's scheduled
// runs have landed 77 to 105 minutes late (12 Dec 08:57, 13 Dec 09:15, 14 Dec 13:35, 15 Dec
// 13:17), so a 13:00 threshold doubled up twice. A genuinely dropped day is still dispatched.
const BUSY = ['queued', 'in_progress', 'requested', 'waiting', 'pending'];
const MAX_RUNS_PER_DAY = 3;   // a failed day gets retried, but not forever

function ghHeaders(env) {
  return {
    authorization: `Bearer ${env.GH_TOKEN}`,
    accept: 'application/vnd.github+json',
    'user-agent': 'carrier-radar-watchdog',
    'content-type': 'application/json',
  };
}

async function feedWatchdog(env, opts = {}) {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  if (!opts.force && now.getUTCHours() < WATCHDOG_FROM_UTC) return { skipped: 'too-early', day };
  if (!env.GH_TOKEN) return { skipped: 'no-token', day };
  const listRes = await fetch(
    `https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/runs?per_page=20`,
    { headers: ghHeaders(env) },
  );
  if (!listRes.ok) return { skipped: 'github-error', status: listRes.status, day };
  const runs = (await listRes.json()).workflow_runs || [];
  if (runs.some((r) => BUSY.includes(r.status))) return { skipped: 'run-active', day };
  const today = runs.filter((r) => String(r.run_started_at || '').slice(0, 10) === day);
  // A run that FAILED is not a day covered: on 2026-12-14 the day's run died on a census 429 and
  // the feed had nothing to enrich, which is exactly the case worth retrying. Coverage is the
  // NEWEST outcome, not the existence of any success: on 2026-12-27 a morning verification run
  // succeeded, the 12:00 cron then failed on 429, and "some run succeeded today" silenced the
  // only retry. A success older than the newest failure therefore does not count as covered.
  const started = (r) => Date.parse(r.run_started_at || r.created_at || 0) || 0;
  const newest = (pred) => today.filter(pred).reduce((t, r) => Math.max(t, started(r)), 0);
  const lastSuccess = newest((r) => r.status === 'completed' && r.conclusion === 'success');
  const lastFailure = newest((r) => r.status === 'completed'
    && ['failure', 'timed_out', 'startup_failure'].includes(r.conclusion));
  const covered = lastSuccess > 0 && lastSuccess > lastFailure;
  if (covered && !opts.ignoreDoneToday) {
    return { skipped: 'already-ran-today', day, lastSuccess, lastFailure };
  }
  if (today.length >= MAX_RUNS_PER_DAY) return { skipped: 'daily-cap', day, runsToday: today.length };
  const disp = await fetch(
    `https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`,
    { method: 'POST', headers: ghHeaders(env), body: JSON.stringify({ ref: 'main' }) },
  );
  return { dispatched: disp.status === 204, status: disp.status, day, runsChecked: runs.length };
}

async function watchdogStatus(url, env) {
  const out = await feedWatchdog(env, {
    force: url.searchParams.get('force') === '1',
    ignoreDoneToday: url.searchParams.get('ignore_today') === '1',
  });
  return new Response(JSON.stringify(out), { headers: JSON_HEADERS });
}

async function pollSource(env) {
  const meta = await fetch(SOURCE, { cf: { cacheTtl: 0 } }).then((r) => r.json());
  const changed = Number(meta.rowsUpdatedAt || 0);
  if (!changed) return;
  const prev = await env.DB.prepare('SELECT rows_updated_at FROM source_state WHERE id = 1').first();
  if (prev && Number(prev.rows_updated_at) === changed) return;
  await env.DB.prepare(
    `INSERT INTO source_state (id, rows_updated_at, last_run_at, last_delta_count)
     VALUES (1, ?, ?, COALESCE((SELECT last_delta_count FROM source_state WHERE id = 1), 0))
     ON CONFLICT(id) DO UPDATE SET rows_updated_at = excluded.rows_updated_at,
       last_run_at = excluded.last_run_at`,
  ).bind(changed, new Date().toISOString()).run();
}

import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { googleLogin } from '../lib/google.mjs';
import { neon } from '@neondatabase/serverless';

const choices = new Map([
  ['feeding', ['ASI kiri', 'ASI kanan', 'ASI kedua sisi', 'ASI perah', 'Susu formula']],
  ['diaper', ['Pipis', 'BAB', 'Pipis dan BAB']],
  ['condition', ['Tenang', 'Aktif', 'Tidur', 'Rewel', 'Lainnya']],
]);
const cookie = '__Host-ruang_bayi';
const sessionLength = 60 * 60 * 24 * 7;
const headers = { 'Cache-Control': 'no-store' };
const reply = (body, status = 200, extra = {}) =>
  Response.json(body, { status, headers: { ...headers, ...extra } });
const digest = value => createHash('sha256').update(value).digest();
const matches = (left, right) => timingSafeEqual(digest(left), digest(right));
const sign = (expires, key) => createHmac('sha256', key).update('ruang-bayi:' + expires).digest('hex');

async function readBody(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json') || !request.body) return null;
  const reader = request.body.pipeThrough(new TextDecoderStream()).getReader();
  let body = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(body);
      body += value;
      if (body.length > 4096) {
        await reader.cancel();
        return null;
      }
    }
  } catch {
    return null;
  }
}

export default {
  async fetch(request) {
    const google = { id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET };
    const googleEnabled = Boolean(google.id || google.secret);
    const key = googleEnabled && google.secret
      ? createHmac('sha256', google.secret).update('baby-boo-google-session-v1').digest('hex')
      : process.env.BABYBOO_KEY ?? process.env.APP_ACCESS_KEY;
    const url = new URL(request.url);
    const action = url.searchParams.get('action');
    const now = Math.floor(Date.now() / 1000);
    if ((googleEnabled && (!google.id || !google.secret)) || !key || key.length < 24 || !process.env.DATABASE_URL) {
      console.error('Baby-Boo production configuration incomplete', {
        accessKeyConfigured: Boolean(key),
        accessKeyMeetsMinimumLength: Boolean(key && key.length >= 24),
        databaseUrlConfigured: Boolean(process.env.DATABASE_URL),
      });
      return reply({ error: 'Konfigurasi server belum lengkap.' }, 503);
    }

    const expiresAt = String(now + sessionLength);
    const sessionCookie = `${cookie}=${expiresAt}.${sign(expiresAt, key)}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${sessionLength}`;

    if (googleEnabled && request.method === 'GET' && ['google', 'google-callback'].includes(action)) {
      return googleLogin(request, url, google, sessionCookie);
    }

    if (request.method === 'POST' && request.headers.get('origin') !== url.origin) {
      return reply({ error: 'Permintaan ditolak.' }, 403);
    }

    if (!googleEnabled && request.method === 'POST' && action === 'login') {
      const body = await readBody(request);
      if (typeof body?.key !== 'string' || !matches(body.key, key)) {
        return reply({ error: 'Kunci akses salah.' }, 401);
      }
      return reply({ ok: true }, 200, { 'Set-Cookie': sessionCookie });
    }

    if (request.method === 'POST' && action === 'logout') {
      return reply({ ok: true }, 200, {
        'Set-Cookie': `${cookie}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`,
      });
    }

    const session = request.headers.get('cookie')?.split(';').map(item => item.trim())
      .find(item => item.startsWith(cookie + '='))?.slice(cookie.length + 1);
    const [expires, signature, rest] = session?.split('.') ?? [];
    if (!signature || rest !== undefined || !/^\d{10}$/.test(expires) ||
      Number(expires) <= now || !matches(signature, sign(expires, key))) {
      return reply({ error: 'Masuk untuk membuka catatan.', loginMethod: googleEnabled ? 'google' : 'key' }, 401);
    }

    try {
      const sql = neon(process.env.DATABASE_URL);
      if (request.method === 'GET') {
        const timezone = url.searchParams.get('tz') || 'Asia/Makassar';
        try {
          new Intl.DateTimeFormat('id-ID', { timeZone: timezone });
        } catch {
          return reply({ error: 'Zona waktu tidak valid.' }, 400);
        }
        const page = Number(url.searchParams.get('page') ?? 0);
        const kind = url.searchParams.get('kind') || 'all';
        if (!Number.isSafeInteger(page) || page < 0 || page > 1_000_000 ||
          (kind !== 'all' && !choices.has(kind))) {
          return reply({ error: 'Filter riwayat tidak valid.' }, 400);
        }
        const [records, today, latest] = await sql.transaction([
          sql`SELECT * FROM baby_entries WHERE ${kind} = 'all' OR kind = ${kind}
            ORDER BY happened_at DESC, id DESC LIMIT 26 OFFSET ${page * 25}`,
          sql`SELECT kind, count(*)::integer AS count FROM baby_entries
            WHERE happened_at >= (date_trunc('day', now() AT TIME ZONE ${timezone}) AT TIME ZONE ${timezone})
            AND happened_at < ((date_trunc('day', now() AT TIME ZONE ${timezone}) + interval '1 day') AT TIME ZONE ${timezone})
            GROUP BY kind`,
          sql`SELECT DISTINCT ON (kind) * FROM baby_entries ORDER BY kind, happened_at DESC, id DESC`,
        ]);
        return reply({ records: records.slice(0, 25), hasMore: records.length > 25, today, latest });
      }

      if (request.method === 'POST' && !action) {
        const entry = await readBody(request);
        if (typeof entry?.id !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(entry.id) ||
          !choices.get(entry.kind)?.includes(entry.detail) ||
          typeof entry.notes !== 'string' || [...entry.notes].length > 500 ||
          typeof entry.happened_at !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(entry.happened_at) ||
          !Number.isFinite(Date.parse(entry.happened_at)) || Date.parse(entry.happened_at) > Date.now()) {
          return reply({ error: 'Periksa kategori, catatan, dan waktu kejadian.' }, 400);
        }
        await sql`INSERT INTO baby_entries (id, kind, detail, happened_at, notes)
          VALUES (${entry.id}, ${entry.kind}, ${entry.detail}, ${entry.happened_at}, ${entry.notes.trim()})
          ON CONFLICT (id) DO NOTHING`;
        return reply({ ok: true }, 201);
      }
      return reply({ error: 'Metode tidak didukung.' }, 405, { Allow: 'GET, POST' });
    } catch {
      return reply({ error: 'Catatan belum bisa diakses. Coba lagi.' }, 503);
    }
  },
};

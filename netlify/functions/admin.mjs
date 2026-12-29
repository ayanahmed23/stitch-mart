// Server-only code. The GitHub token and admin password never reach the browser.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const config = {
  path: '/api/admin',
  rateLimit: { windowLimit: 40, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};

const env = () => ({
  token: process.env.GITHUB_TOKEN,
  password: process.env.ADMIN_PASSWORD,
  repo: process.env.GITHUB_REPO || 'ayanahmed23/stitch-mart',
  branch: process.env.GITHUB_BRANCH || 'main'
});

const HOURS = 8;
const COOKIE = 'sm_session';
const reply = (body, status = 200, headers = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }

const digest = v => createHash('sha256').update(String(v)).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));
const sign = (value, e) => createHmac('sha256', digest(e.password + '|' + e.token)).update(value).digest('base64url');
const cookie = (value, age) => `${COOKIE}=${value}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;

function signedIn(req, e) {
  const found = (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!found) return false;
  const [expires, nonce, mac] = found.slice(COOKIE.length + 1).split('.');
  return Boolean(mac) && Number(expires) > Date.now() && same(mac, sign(expires + '.' + nonce, e));
}

async function github(e, path, options = {}) {
  const r = await fetch(`https://api.github.com/repos/${e.repo}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${e.token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'stitch-mart-admin', ...options.headers }
  });
  if (!r.ok) {
    console.error('GitHub', r.status, path); // never log the token
    if (r.status === 422 && path.startsWith('/git/refs/')) throw new Fail(409, 'The shop changed while publishing. Reload the admin and try again.');
    throw new Fail(502, r.status === 401 ? 'GitHub rejected the token. Update GITHUB_TOKEN in Netlify.'
      : r.status === 403 || r.status === 404 ? 'GitHub access failed. Check the token permissions, repository and branch.'
      : 'GitHub error ' + r.status);
  }
  return r;
}
const send = (e, path, body, method = 'POST') => github(e, path, { method, body: JSON.stringify(body) }).then(r => r.json());
const headSha = async e => (await (await github(e, `/git/ref/heads/${e.branch}`)).json()).object.sha;

const IMAGE = /^images\/[a-z0-9-]+\.jpg$/;

function checkData(d) {
  const ok = c => { if (!c) throw new Fail(400, 'Some shop details are invalid. Check names, prices and delivery charges.'); };
  const amount = n => Number.isFinite(n) && n >= 0;
  ok(d && typeof d === 'object' && d.settings && typeof d.settings === 'object');
  ok([d.categories, d.products, d.ads, d.reviews, d.settings.areas, d.settings.faq].every(Array.isArray));
  ok(d.settings.areas.length && d.settings.areas.every(a => a.name && amount(a.charge)));
  ok(d.products.every(p => p.id && p.name && amount(p.price) && [p.images, p.sizes, p.fields].every(Array.isArray)));
  ok(d.ads.every(a => typeof a.image === 'string'));
  const json = JSON.stringify(d, null, 2);
  ok(json.length < 1_000_000);
  return json;
}

const actions = {
  async load(e) {
    const head = await headSha(e);
    const r = await github(e, `/contents/data.json?ref=${head}`, { headers: { Accept: 'application/vnd.github.raw+json' } });
    return { head, data: await r.json() };
  },
  async upload(e, { content }) {
    if (typeof content !== 'string' || content.length > 4_000_000) throw new Fail(400, 'That photo is too large.');
    const bytes = Buffer.from(content, 'base64');
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Fail(400, 'Only JPG photos can be saved.');
    const blob = await send(e, '/git/blobs', { content, encoding: 'base64' });
    return { sha: blob.sha, path: `images/${Date.now()}-${randomBytes(4).toString('hex')}.jpg` };
  },
  async publish(e, { data, head, uploads = [] }) {
    const json = checkData(data);
    if (await headSha(e) !== head) throw new Fail(409, 'The shop changed since you opened it. Reload the admin and make your change again.');
    const tree = [{ path: 'data.json', mode: '100644', type: 'blob', content: json }];
    // Only new photos inside images/ can be written, never code files
    for (const u of uploads) {
      if (!IMAGE.test(u.path) || !/^[0-9a-f]{40}$/.test(u.sha)) throw new Fail(400, 'Invalid photo.');
      tree.push({ path: u.path, mode: '100644', type: 'blob', sha: u.sha });
    }
    const parent = await (await github(e, `/git/commits/${head}`)).json();
    const newTree = await send(e, '/git/trees', { base_tree: parent.tree.sha, tree });
    const commit = await send(e, '/git/commits', { message: 'Update shop from admin', tree: newTree.sha, parents: [head] });
    await send(e, `/git/refs/heads/${e.branch}`, { sha: commit.sha, force: false }, 'PATCH');
    return { head: commit.sha };
  }
};

export default async function handler(req) {
  try {
    const e = env();
    if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
    const origin = req.headers.get('origin');
    if (origin && new URL(origin).host !== new URL(req.url).host) return reply({ error: 'Not allowed' }, 403);
    if (!(req.headers.get('content-type') || '').startsWith('application/json')) return reply({ error: 'Not allowed' }, 415);
    if (!e.token || !e.password || e.password.length < 12)
      return reply({ error: 'Setup incomplete: add GITHUB_TOKEN and an ADMIN_PASSWORD of 12 or more characters in Netlify, then redeploy.' }, 500);
    const body = await req.json().catch(() => ({}));

    if (body.action === 'login') {
      if (!same(body.password || '', e.password)) {
        await new Promise(done => setTimeout(done, 1500));
        return reply({ error: 'Wrong password.' }, 401);
      }
      const value = `${Date.now() + HOURS * 3600000}.${randomBytes(12).toString('base64url')}`;
      return reply({ ok: true }, 200, { 'Set-Cookie': cookie(`${value}.${sign(value, e)}`, HOURS * 3600) });
    }
    if (body.action === 'logout') return reply({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
    if (!signedIn(req, e)) return reply({ error: 'Please sign in again.' }, 401);
    if (!Object.hasOwn(actions, body.action)) return reply({ error: 'Unknown action' }, 400);
    return reply(await actions[body.action](e, body));
  } catch (error) {
    if (error instanceof Fail) return reply({ error: error.message }, error.status);
    console.error(error.name);
    return reply({ error: 'Something went wrong. Please try again.' }, 500);
  }
}

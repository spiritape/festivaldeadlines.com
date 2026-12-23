// Looks at every festival's logo as this site shows it, and writes which ones no longer load.
// The Festival Roster dashboard lists the result. `.github/workflows/logo-check.yml` runs it weekly.
//
//     node scripts/logo_check.mjs out.json [previous.json]
//
// The previous result only says how long a logo has been in the state it is in.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const FEED = 'https://spiritape.github.io/festival-feed/deadlines.json';
const SITE = 'https://festivaldeadlines.com/';
const AT_ONCE = 8, TRIES = 3, TIMEOUT = 25_000, WAIT = 8_000;
const [out, previousFile] = process.argv.slice(2);
if (!out) throw new Error('Usage: node scripts/logo_check.mjs out.json [previous.json]');

const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const here = (path) => new URL(`../src/data/${path}`, import.meta.url);

/** The address this site loads, or nothing: src/lib/feed.ts's rule. */
function address(f, own) {
  const s = own[f.id] ?? f.logo;
  if (!s || /\s/.test(s) || !URL.canParse(s)) return undefined;
  const { protocol, hostname } = new URL(s);
  return protocol === 'https:' && !/(^|\.)(google|gstatic)\.com$/.test(hostname) ? s : undefined;
}

/** Told by its first bytes, since sites mislabel icons and send pages in their place. */
function isImage(b) {
  const text = b.subarray(0, 4096).toString('latin1');
  return text.startsWith('\x89PNG') || text.startsWith('\xff\xd8\xff') || text.startsWith('GIF8')
    || text.startsWith('\0\0\x01\0') || text.startsWith('BM')
    || (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') || /^....ftypavi[fs]/s.test(text)
    || (/<svg[\s>]/i.test(text) && !/<html[\s>]/i.test(text));
}

// Only these certificate faults stop a browser too; it can mend a missing link in the chain.
const BAD_CERTIFICATE = ['CERT_HAS_EXPIRED', 'ERR_TLS_CERT_ALTNAME_INVALID', 'DEPTH_ZERO_SELF_SIGNED_CERT'];

// The page some hosts send a server in place of the image, SiteGround's above all.
const ROBOT_CHECK = /captcha|cf-chl|challenge-platform|checking your browser|just a moment/i;

/** `Broken` is a clear answer that there is no logo there. A refusal or a silence isn't: some
 *  sites turn away a server that they would answer in a visitor's browser. */
async function look(url) {
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT),
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; FestivalDeadlinesLogoCheck/1.0; +https://festivaldeadlines.com)', referer: SITE, accept: 'image/*,*/*;q=0.8' },
    });
    const body = Buffer.from(await r.arrayBuffer());
    if (r.status === 404 || r.status === 410) return ['Broken', `Not found (${r.status})`];
    if (r.status === 202 || (!isImage(body) && ROBOT_CHECK.test(body.toString('latin1')))) return ["Couldn't check", 'The site asked for a robot check'];
    if (!r.ok) return ["Couldn't check", `The site answered ${r.status}`];
    if (!body.length) return ['Broken', 'An empty file'];
    if (!isImage(body)) return ['Broken', 'A web page or other file, not an image'];
    if (/same-(origin|site)/.test(r.headers.get('cross-origin-resource-policy') ?? '')) return ['Broken', 'The site blocks other sites from showing it'];
    return ['Loads', ''];
  } catch (e) {
    const code = e.cause?.code ?? e.name;
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return ['Broken', "The web address can't be found"];
    if (BAD_CERTIFICATE.includes(code)) return ['Broken', "The site's security certificate is no good"];
    return ["Couldn't check", code === 'TimeoutError' ? "The site didn't answer in time" : `No connection (${code})`];
  }
}

async function check(url) {
  let result;
  for (let i = 0; i < TRIES; i++) {
    if (i) await sleep(WAIT * i);
    result = await look(url);
    if (result[0] === 'Loads') break;
  }
  return result;
}

/** Which of these addresses Chrome can show, asked as a page on this site would: some sites answer
 *  a browser but not a plain request. Without Chrome, none. */
async function inChrome(urls) {
  if (!urls.length) return new Set();
  const page = `<!doctype html><meta name="referrer" content="origin"><body><script>
    for (const u of ${JSON.stringify(urls).replaceAll('<', '\\u003c')}) {
      const i = new Image(); i.onload = () => { if (i.naturalWidth) i.dataset.shown = u; }; i.src = u; document.body.append(i);
    }</script>`;
  const server = createServer((_, r) => r.setHeader('content-type', 'text/html; charset=utf-8').end(page));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const profile = await mkdtemp(join(tmpdir(), 'logo-check-'));
  const dom = await new Promise((done) => execFile('google-chrome', ['--headless=new', '--disable-gpu', `--user-data-dir=${profile}`,
    '--timeout=30000', '--dump-dom', `http://127.0.0.1:${server.address().port}/`],
  { timeout: 60_000, maxBuffer: 1e8 }, (e, stdout) => { if (e) console.log('Chrome:', e.message.split('\n')[0]); done(stdout ?? ''); }));
  server.close();
  return new Set([...dom.matchAll(/data-shown="([^"]*)"/g)].map((m) => m[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&')));
}

const response = await fetch(FEED);
if (!response.ok) throw new Error(`The feed answered ${response.status}`);
const { festivals } = await response.json();
if (!festivals?.length) throw new Error('The feed has no festivals');
const own = await json(here('website-logos.json'));
const { blank } = await json(here('logo-tiles.json'));
const before = new Map((previousFile ? (await json(previousFile)).rows : []).map((r) => [r.id, r]));
const today = new Date().toISOString().slice(0, 10);

const rows = [];
const queue = [...festivals];
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let f; (f = queue.shift());) {
    const logo = address(f, own);
    const [status, detail] = !logo ? ['No logo', 'No address the website can use']
      : blank.includes(f.id) ? ['No logo', "The site's icon is a blank placeholder"] : await check(logo);
    const was = before.get(f.id);
    rows.push({
      id: f.id, festival: f.name, status, detail, website: f.website ?? f.page ?? null, logo: logo ?? null,
      since: was?.status === status ? was.since : today,
    });
  }
}));
const unsure = rows.filter((r) => r.status === "Couldn't check");
const shown = await inChrome(unsure.map((r) => r.logo));
for (const r of unsure.filter((r) => shown.has(r.logo))) {
  const was = before.get(r.id);
  Object.assign(r, { status: 'Loads', detail: '', since: was?.status === 'Loads' ? was.since : today });
}
console.log(`Chrome showed ${shown.size} of the ${unsure.length} a plain request couldn't`);
rows.sort((a, b) => a.festival.localeCompare(b.festival));

const count = Object.groupBy(rows, (r) => r.status);
const loads = count.Loads?.length ?? 0;
// Most logos failing at once means that this machine's connection failed, not the festivals.
if (loads < rows.length / 2) throw new Error(`Only ${loads} of ${rows.length} loaded: not trusting this run`);
const checked = new Date().toISOString();
await writeFile(out, JSON.stringify({
  rows,
  meta: [
    { label: 'Checked', value: checked },
    { label: 'logo_check.mjs', value: await readFile(new URL(import.meta.url), 'utf8'), type: 'code', lang: 'javascript' },
  ],
}, null, 1) + '\n');
for (const r of rows) if (r.status !== 'Loads') console.log([r.status, r.id, r.detail, r.logo ?? ''].join(' | '));
console.log(Object.entries(count).map(([k, v]) => `${k}: ${v.length}`).join(', '));

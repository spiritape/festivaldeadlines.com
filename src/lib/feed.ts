// The published feed, read once per build. FEED_FILE reads a local copy instead.
import { readFile } from 'node:fs/promises';
import websiteLogos from '../data/website-logos.json';
import type { Feed, Festival } from './rules';

const URL_ = 'https://spiritape.github.io/festival-feed/deadlines.json';
const SUPPORTED_FORMAT = 1;

let once: Promise<Feed> | undefined;
export const loadFeed = () => (once ??= load());

async function load(): Promise<Feed> {
  const file = process.env.FEED_FILE;
  let text: string;
  if (file) text = await readFile(file, 'utf8');
  else {
    const r = await fetch(URL_);
    if (!r.ok) throw new Error(`The feed answered ${r.status}`);
    text = await r.text();
  }
  return parseFeed(JSON.parse(text));
}

/** Refuses a feed this site can't read, so a bad one fails the build and the last good site stays up. */
export function parseFeed(raw: any): Feed {
  if (raw.format > SUPPORTED_FORMAT) throw new Error(`Feed format ${raw.format} is newer than this site reads`);
  if (!raw.festivals?.length || !Array.isArray(raw.deadlines)) throw new Error('The feed has no festivals');
  return {
    format: raw.format, generated_on: raw.generated_on,
    festivals: raw.festivals.map(festival),
    editions: raw.editions ?? [], deadlines: raw.deadlines, previous: raw.previous ?? [], events: raw.events ?? [],
  };
}

function festival(f: any): Festival {
  if (!/^[a-z0-9-]+$/.test(f.id)) throw new Error(`A festival id that can't be an address: ${f.id}`);
  return {
    ...f, entry: f.entry ?? 'open',
    page: link(f.page), submit: link(f.submit), website: link(f.website),
    logo: ownLogo(siteLogos[f.id] ?? f.logo), academy: f.academy?.lists?.length ? f.academy : undefined,
  };
}

/** Logos taken from another address on the festival's own site than the feed's: ones a browser can load but
 *  the apps can't (an SVG, or a site that refuses a plain client), and larger copies of icons the feed has
 *  only small, each compared by eye. */
const siteLogos: Record<string, string> = websiteLogos;

/** Anything but a usable web address means no link. */
const link = (s?: string) => (s && !/\s/.test(s) && /^https?:\/\//.test(s) && URL.canParse(s) ? s : undefined);

/** A logo is loaded by the visitor's browser from the festival's own site (ADR 0007). The few
 *  the feed takes from Google's icon service show initials here, so no visit tells Google. */
function ownLogo(s?: string) {
  const u = link(s);
  if (!u) return undefined;
  const { protocol, hostname } = new URL(u);
  return protocol === 'https:' && !/(^|\.)(google|gstatic)\.com$/.test(hostname) ? u : undefined;
}

/** What the home page's list needs, and no more: it travels inside the page. */
export function forBrowsing(feed: Feed): Feed {
  const today = feed.generated_on;
  return {
    format: feed.format, generated_on: today, previous: [], editions: [],
    festivals: feed.festivals.map(({ page, submit, website, ...f }) => f),
    deadlines: feed.deadlines.map(({ note, ordinal, fee_unknown, ...d }) => d),
    events: feed.events.filter((e) => e.runs && e.runs.to >= today).map(({ verified_on, ...e }) => e),
  };
}

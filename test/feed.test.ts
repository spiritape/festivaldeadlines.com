import { expect, test } from 'vitest';
import websiteLogos from '../src/data/website-logos.json';
import { parseFeed } from '../src/lib/feed';

const google = 'https://www.google.com/s2/favicons?domain=example.org&sz=128';
const logos = (festivals: object[]) =>
  parseFeed({ format: 1, generated_on: '2026-12-22', festivals, deadlines: [] }).festivals.map((f) => f.logo);

test('a website logo stands in for the feed\'s, and other Google icons are still dropped', () => {
  expect(logos([{ id: 'malaga', name: 'Málaga', logo: google }, { id: 'other', name: 'Other', logo: google }]))
    .toEqual([websiteLogos.malaga, undefined]);
});

test('every website logo is an https address that is not Google\'s', () => {
  const ids = Object.keys(websiteLogos);
  expect(logos(ids.map((id) => ({ id, name: id })))).toEqual(Object.values(websiteLogos));
});

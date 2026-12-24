#!/usr/bin/env node
/* Build data/balcony.json from the article files in balcony/*.md.

   The Balcony has two sources. Older pieces, and anything the owner publishes
   from the in-app editor, live in the Supabase `articles` table. Pieces that
   ship with the repo live here as one Markdown file each, so an article can be
   read on a preview deployment before it is live, and goes live by merging.
   The site shows both together, newest first. If the same slug exists in both,
   the database row wins, so an edit the owner makes in the app is never
   overwritten by the file.

   Run:  node scripts/build-balcony.cjs          (writes data/balcony.json)
         node scripts/build-balcony.cjs --check  (validates only)              */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'balcony');
const FIELDS = ['slug', 'kind', 'title', 'dek', 'author', 'film_slug', 'subject', 'hero_image', 'hero_pos', 'eyebrow', 'video_url', 'created_at'];
const errs = [], out = [];

for (const file of fs.readdirSync(DIR).filter(f => f.endsWith('.md')).sort()) {
  const m = fs.readFileSync(path.join(DIR, file), 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const bad = msg => errs.push(file + ': ' + msg);
  if (!m) { bad('needs a --- header block, then the article'); continue; }
  const a = {};
  m[1].split('\n').forEach(line => {
    const i = line.indexOf(':'); if (i < 1) return;
    const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim();
    if (!FIELDS.includes(k)) bad('unknown field "' + k + '"'); else a[k] = v || null;
  });
  a.body = m[2].trim();
  ['slug', 'title', 'dek', 'author', 'hero_image', 'created_at'].forEach(k => { if (!a[k]) bad('missing ' + k); });
  if (a.slug !== file.slice(0, -3)) bad('file name and slug must match');
  if (!['article', 'interview', 'editorial'].includes(a.kind)) bad('kind must be article, interview or editorial');
  if (a.created_at && isNaN(Date.parse(a.created_at))) bad('created_at is not a date');
  if (/\u2014/.test(a.title + a.dek + a.body)) bad('has an em dash');
  if (a.hero_image && a.hero_image[0] === '/' && !fs.existsSync(path.join(ROOT, a.hero_image))) bad('hero image not found: ' + a.hero_image);
  a.hero_pos = a.hero_pos || 'center';
  out.push(a);
}
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
out.sort((x, y) => (x.created_at < y.created_at ? 1 : -1));
if (!process.argv.includes('--check')) fs.writeFileSync(path.join(ROOT, 'data', 'balcony.json'), JSON.stringify(out, null, 1) + '\n');
console.log(out.length + ' article(s): ' + out.map(a => a.slug).join(', '));

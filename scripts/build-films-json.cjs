#!/usr/bin/env node
/* Regenerate api/films.json from the catalog in index.html so every title has
   a crawlable /f/<id> share page. Adds any films missing from films.json and
   backfills posters from WS_POSTERS; never overwrites existing poster/data.
   Run:  node scripts/build-films-json.cjs
   No dependencies. Run it whenever the FILMS catalog changes. */
'use strict';
var fs = require('fs');
var path = require('path');
var root = path.join(__dirname, '..');
var src = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

// Pull a balanced [...] / {...} literal that starts at `var <name>=`, string-aware.
function extractLiteral(text, marker, open, close) {
  var i = text.indexOf(marker);
  if (i < 0) throw new Error('not found: ' + marker);
  var j = text.indexOf(open, i);
  var depth = 0, inStr = false, q = '', esc = false;
  for (var k = j; k < text.length; k++) {
    var c = text[k];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === q) inStr = false;
      continue;
    }
    if (c === '"' || c === "'") { inStr = true; q = c; continue; }
    if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) return text.slice(j, k + 1); }
  }
  throw new Error('unbalanced literal for ' + marker);
}

var FILMS = eval('(' + extractLiteral(src, 'var FILMS=', '[', ']') + ')');
var WS_POSTERS = eval('(' + extractLiteral(src, 'var WS_POSTERS=', '{', '}') + ')');
var COMING_SOON = eval('(' + extractLiteral(src, 'var COMING_SOON=', '[', ']') + ')');
/* Release day for a catalog title that has a dated Coming Soon row with the
   same title and year (the site's own identity rule). api/f.js compares it to
   the request date, so a share page never asks for a verdict before release. */
function releaseDate(f) {
  var t = (f.title || '').toLowerCase();
  for (var i = 0; i < COMING_SOON.length; i++) {
    var c = COMING_SOON[i];
    if (c && c.date && (c.title || '').toLowerCase() === t && c.date.slice(0, 4) === String(f.year)) return c.date;
  }
  /* Same fallback the site uses: a title that appears once in the catalog can
     match a dated listing in another year (Clarissa: a 2026 film opening wide
     in January 2027). */
  var same = FILMS.filter(function (g) { return (g.title || '').toLowerCase() === t; }).length;
  if (same === 1) {
    for (var j = 0; j < COMING_SOON.length; j++) {
      var d = COMING_SOON[j];
      if (d && d.date && (d.title || '').toLowerCase() === t) return d.date;
    }
  }
  return null;
}

var out = {};
try { out = JSON.parse(fs.readFileSync(path.join(root, 'api/films.json'), 'utf8')); } catch (e) {}

var added = 0, backfilled = 0;
FILMS.forEach(function (f) {
  if (!f || !f.id) return;
  if (f.noart) { if (out[f.id]) delete out[f.id]; return; }   // never ship placeholder/no-art entries to crawlers (sitemap/OG)
  var pinned = WS_POSTERS[f.id] || null;
  if (!out[f.id]) {
    out[f.id] = { t: f.title, y: f.year, d: (f.syn || '').slice(0, 300), p: pinned, tv: f.type === 'tv' };
    added++;
  } else if (!out[f.id].p && pinned) {
    out[f.id].p = pinned; backfilled++;
  }
  /* Fields the crawlable board pages (api/boards.js) filter on. Refreshed on
     every run rather than only on insert, so an edit to where/tags/scope in
     the catalog actually reaches the boards instead of being frozen at the
     value the title had the day it was added. */
  var w = (f.where || []).filter(Boolean);
  if (w.length) out[f.id].w = w; else delete out[f.id].w;
  var g = (f.tags || []).filter(Boolean);
  if (g.length) out[f.id].g = g; else delete out[f.id].g;
  if (f.scope && f.scope !== 'ours') out[f.id].s = f.scope; else delete out[f.id].s;
  /* Genre carries the "more like this" row on /f/ pages. Tags alone cannot:
     they are bespoke editorial phrases ("Ancestral memory", "Blues score"),
     so exact tag overlap between two titles is rare enough that the row came
     back empty on most films. */
  if (f.genre) out[f.id].gn = f.genre; else delete out[f.id].gn;
  var r = releaseDate(f);
  if (r) out[f.id].r = r; else delete out[f.id].r;
});

fs.writeFileSync(path.join(root, 'api/films.json'), JSON.stringify(out));
console.log('films.json: ' + Object.keys(out).length + ' total (' + added + ' added, ' + backfilled + ' posters backfilled)');

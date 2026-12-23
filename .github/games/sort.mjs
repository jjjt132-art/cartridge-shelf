// Files new games by itself. Runs on GitHub after every upload.
// Each game is unzipped, named, tried in the shelf's own emulator, given a cover
// and a genre, and moved to its folder. The outcome is written to upload/README.md.
import fs from 'fs';
import path from 'path';
import http from 'http';
import { execFileSync } from 'child_process';
import { chromium } from 'playwright-core';

const git = (...a) => execFileSync('git', ['-c', 'core.quotepath=off', ...a], { encoding:'utf8', maxBuffer:1 << 28 });
const GENRES = ['Shooting', 'Action', 'Adventure', 'Arcade', 'Puzzle', 'Board', 'Sports', 'Horror'], OTHER = 'More', IN = 'upload', REPORT = IN + '/README.md';
const isGame = f => /\.(nes|gbc?|zip)$/i.test(f), isArt = f => /\.(png|jpe?g|webp)$/i.test(f), stemOf = f => f.replace(/\.\w+$/, '');
const flat = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const mb = n => n / 1048576;

const report = [];
const say = (icon, name, text) => { report.push(`| ${icon} | **${name.replace(/\|/g, '/')}** | ${text.replace(/\|/g, '/')} |`); console.log(icon, name, '-', text); };
// ---- what is there, and what is new ----
const tracked = () => git('ls-files', '-z').split('\0').filter(f => f && fs.existsSync(f));
const before = fs.existsSync(REPORT) ? fs.readFileSync(REPORT, 'utf8') : '';
const last = (before.match(/<!-- done ([0-9a-f]{40}) -->/) || [])[1];
let added = [];
// uploads since the last run, leaving out the files this script added itself
if (last) try { added = git('log', '--no-renames', '--diff-filter=A', '--name-only', '--format=', '--invert-grep', '--grep=^Sort new games$', `${last}..HEAD`).split('\n').filter(Boolean).map(f => f.startsWith('"') ? JSON.parse(f) : f); } catch (e) { console.error(e.message); }
const again = !last || process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';  // started by hand: look at everything still waiting
const top = f => f.split('/')[0], genreOf = f => GENRES.concat(OTHER).find(g => f.split('/').slice(0, -1).some(p => p.toLowerCase() === g.toLowerCase()));
const inShelf = f => f.split('/').length === 2 && GENRES.concat(OTHER).includes(top(f));
const waiting = f => top(f) === IN || !f.includes('/');
// When each game arrived, for the "Newly added" row
const DATES = 'added.json';
let dates = {}; try { dates = JSON.parse(fs.readFileSync(DATES, 'utf8')); } catch (e) {}

// ---- new names, sent from the app as upload/rename-….txt ----
// The game is found by its id, so it doesn't matter if it has moved since
const NAMES = 'names.json';
let names = {}; try { names = JSON.parse(fs.readFileSync(NAMES, 'utf8')); } catch (e) {}
for (const f of tracked().filter(f => /^upload\/rename-[\w-]+\.txt$/i.test(f))) {
  const text = fs.readFileSync(f, 'utf8'), field = k => (text.match(new RegExp(`^${k}:[ \\t]*(.+?)\\s*$`, 'mi')) || [])[1] || '';
  const id = field('Id').toLowerCase(), name = field('New name').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 60).trim();
  const inFile = name.replace(/[\\/:*?"<>|()[\]]/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '');
  fs.rmSync(f);
  const shas = Object.fromEntries(git('ls-files', '-s', '-z').split('\0').filter(Boolean).map(l => [l.slice(l.indexOf('\t') + 1), l.split(' ')[1]]));
  const game = Object.keys(shas).find(g => shas[g] === id && inShelf(g) && isGame(g) && fs.existsSync(g));
  if (!game || !inFile) { say('❌', name || path.basename(f), game ? "That name can't be used." : "The game to rename wasn't found on the shelf."); continue; }
  const old = path.basename(stemOf(game)), tags = old.match(/(?:\s*\([^()]*\))*$/)[0], stem = `${top(game)}/${inFile}${tags}`;
  if (tracked().some(g => isGame(g) && g !== game && stemOf(g).toLowerCase() === stem.toLowerCase())) { say('❌', name, `Another game in ${top(game)} already has this name.`); continue; }
  for (const g of tracked().filter(g => stemOf(g).toLowerCase() === stemOf(game).toLowerCase() && (isGame(g) || isArt(g)))) {
    const to = stem + g.slice(stemOf(g).length); if (to === g) continue;
    git('mv', '-f', g, to); if (dates[g]) { dates[to] = dates[g]; delete dates[g]; }
  }
  names[id] = name;  // the shelf shows this spelling, whatever the file is called
  say('✏️', name, `Renamed from ${old.slice(0, old.length - tags.length)}.`);
}
if (Object.keys(names).length) fs.writeFileSync(NAMES, JSON.stringify(names, null, 1) + '\n');

const files = tracked();
for (const f of files.filter(f => top(f) === IN && /\.(7z|rar|gz|tar)$/i.test(f) && (again || added.includes(f)))) say('❌', path.basename(f), 'Only .zip archives can be opened. Unpack it and upload the game file inside.');
const todo = files.filter(f => isGame(f) && (waiting(f) ? again || added.includes(f) : inShelf(f) && added.includes(f)));
const pictures = files.filter(f => isArt(f) && (waiting(f) ? again || added.includes(f) : inShelf(f) && added.includes(f) && !files.some(g => isGame(g) && stemOf(g).toLowerCase() === stemOf(f).toLowerCase())));
const bare = () => tracked().filter(f => inShelf(f) && isGame(f) && !tracked().concat(fresh).some(a => isArt(a) && stemOf(a).toLowerCase() === stemOf(f).toLowerCase()));
const fresh = [];  // files written during this run

const undated = () => tracked().filter(f => inShelf(f) && isGame(f) && !dates[f]);
if (!todo.length && !pictures.length && !bare().length && !undated().length && !report.length) { console.log('Nothing to do'); process.exit(0); }

// ---- the shelf page, opened in a real browser ----
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(fs.readFileSync('index.html')); });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch(process.env.CHROME ? { executablePath:process.env.CHROME, args:['--no-sandbox'] } : { channel:'chrome', args:['--no-sandbox'] });
let page;
async function open() {
  if (page) await page.close().catch(() => {});
  page = await browser.newPage({ viewport:{ width:800, height:720 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.querySelectorAll('.cart').length > 0);
  await page.evaluate(() => {
    window.toBytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
    window.toText = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  });
}
await open();
const b64 = f => fs.readFileSync(f).toString('base64');
// "(Build Final)", "(v2)" and the like are not the maker
const nameOf = raw => page.evaluate(n => splitName(n), raw.replace(/\s*[([](?:final|build|release|version|update|beta|mapper|unl\b|v?\d)[^)\]]*[)\]]/gi, ''));
const isDemo = raw => page.evaluate(n => DEMO.test(n), raw);

// Games, texts and pictures inside a file. A plain game file counts as holding itself.
const unpack = f => page.evaluate(([name, data]) => {
  const bytes = toBytes(data);
  const all = /\.zip$/i.test(name) ? Object.entries(fflate.unzipSync(bytes)).filter(([n, b]) => b.length && b.length < 3e7 && !/__MACOSX|\/\._/.test(n)) : [[name, bytes]];
  const out = { games:[], texts:[], art:[] };
  for (const [p, b] of all) {
    const n = fixName(p.split('/').pop()), system = identify(n, b);
    if (system) out.games.push({ name:n, system, data:toText(b) });
    else if (/\.(txt|md|nfo)$/i.test(n) || /^(licen[cs]e|readme|copying)$/i.test(n)) out.texts.push({ name:n, text:new TextDecoder().decode(b.subarray(0, 60000)) });
    else if (/\.(png|jpe?g|webp)$/i.test(n) && b.length < 4e6) out.art.push({ name:n, data:toText(b) });
  }
  // notes about a bundled emulator say nothing about the game
  out.texts = out.texts.filter(t => !/^#?\s*(binjgb|jsnes|gb ?studio|mgba|mesen|emulatorjs)\b/i.test(t.text.trim()) && !/fork of .*emulator/i.test(t.text));
  return out;
}, [path.basename(f), b64(f)]);

// Plays the game for a while without touching it and keeps the picture that stays longest and shows most: the title screen
async function tryOut(system, data) {
  // games from Retro Puzzle Maker wait on its own "Created with" screen, so press START once to reach the title
  const splash = Buffer.from(data, 'base64').includes('PATCH TARGET');
  const run = page.evaluate(async ([system, data, splash]) => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    start({ id:'try-' + Math.random(), system, name:'Trying', bytes:toBytes(data) });
    for (let i = 0; i < 60 && !core && (busy || i < 4); i++) await wait(250);
    if (!core) return { problem:$('note').textContent.replace(' Open Menu to go back.', '') || "It didn't start." };
    core.setMuted(true); core.setSpeed(2);
    const src = core.canvas, w = src.width, h = src.height, c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently:true });
    let old = null, stay = 0, best = { score:0 }, crash = '';
    for (let i = 0; i < 100; i++) {
      await wait(250);
      if (splash && i === 12) { core.press('START', true); await wait(120); core.press('START', false); await wait(800); best = { score:0 }; old = null; stay = 0; }
      if (/crashed/.test($('note').textContent)) { crash = 'It crashed while running.'; break; }
      if (i === 72 && best.kinds < 14 || i === 84 && best.kinds < 14) { core.press('START', true); await wait(120); core.press('START', false); }
      if (i >= 72 && best.kinds >= 14) break;
      x.drawImage(src, 0, 0); const d = new Uint32Array(x.getImageData(0, 0, w, h).data.buffer), tiles = [];
      for (let ty = 0; ty < h; ty += 8) for (let tx = 0; tx < w; tx += 8) { let v = 17; for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) v = Math.imul(v, 31) + (d[(ty + a) * w + tx + b] | 0) | 0; tiles.push(v); }
      const kinds = new Set(tiles).size;
      const same = old && tiles.filter((t, k) => t === old[k]).length / tiles.length > 0.8;
      stay = same ? stay + 1 : 0; old = tiles;
      const score = kinds * (1 + Math.min(stay, 16) / 4);
      if (score > best.score) {
        const n = w === 160 ? 480 : 512, out = document.createElement('canvas'); out.width = out.height = n; const o = out.getContext('2d'), k = w === 160 ? 3 : 2;
        o.imageSmoothingEnabled = false; const [r, g, b2] = x.getImageData(0, 0, 1, 1).data; o.fillStyle = `rgb(${r},${g},${b2})`; o.fillRect(0, 0, n, n);
        o.drawImage(c, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k);
        best = { score, kinds, png:out.toDataURL('image/png').split(',')[1] };
      }
    }
    await leave();
    return best.kinds >= 3 ? { png:best.png, crash } : { problem:crash || 'The screen stayed blank, so it may not run here.' };
  }, [system, data, splash]);
  try { return await Promise.race([run, new Promise((_, no) => setTimeout(() => no(new Error('slow')), 90000))]); }
  catch (e) { await open(); return { problem:'It stopped responding while being tried.' }; }
}

// ---- facts about a game ----
async function hub(name) {  // Homebrew Hub, the list of free Game Boy games
  try {
    const get = async u => { const r = await fetch('https://hh3.gbdev.io/api/' + u, { signal:AbortSignal.timeout(12000) }); return r.ok ? r.json() : null; };
    const hit = ((await get('search?title=' + encodeURIComponent(name)))?.entries || []).find(e => flat(e.title || '') === flat(name));
    if (!hit) return null;
    return { ...hit, ...await get(`entry/${encodeURIComponent(hit.slug)}.json`).catch(() => null) };
  } catch (e) { return null; }
}
const LICENCES = [[/attribution-noncommercial-sharealike|cc[ -]by-nc-sa/i, 'CC BY-NC-SA'], [/attribution-noncommercial-noderiv|cc[ -]by-nc-nd/i, 'CC BY-NC-ND'], [/attribution-noncommercial|cc[ -]by-nc/i, 'CC BY-NC'], [/attribution-sharealike|cc[ -]by-sa/i, 'CC BY-SA'],
  [/creative commons attribution|cc[ -]by\b/i, 'CC BY'], [/\bcc0\b|public domain|unlicense/i, 'public domain'], [/what the f\S* you want|wtfpl/i, 'WTFPL'], [/gnu (general|affero)|\bgpl/i, 'GPL'], [/permission is hereby granted, free of charge|\bmit licen[cs]e/i, 'MIT'], [/apache license/i, 'Apache']];
const licenceIn = t => (LICENCES.find(([re]) => re.test(t)) || [])[1] || '';
function makerIn(text) {
  const tidy = s => s.replace(/[*_#<>[\]()|]/g, '').replace(/\s*(?:https?:|www\.|,|\.|;|-|–|all rights).*$/i, '').trim();
  for (const re of [/^\W*(?:an? \w+ game |a game |game |made |created |developed |written |designed |programmed )?by:?\s+([A-Z0-9][^\n]{1,40})/im, /^\W*(?:[\w ]+[,&\/] *)*(?:author|developer|made by|created by|programming|code|design)s?(?: *[,&\/] *[\w ]+)*\s*:\s*\n?\s*([^\W\d_][^\n]{1,40})/im, /copyright\s*(?:\(c\)|©)?\s*(?:\d{4}(?:\s*[-–]\s*\d{4})?)?,?\s+(?:by\s+)?([A-Z][^\n]{1,40})/]) {
    const m = text.match(re), who = m && tidy(m[1]); if (who && who.length > 1 && who.length < 32 && !/creative commons|free software|the\b.*\bauthors?/i.test(who)) return who;
  }
  const itch = text.match(/([\w-]+)\.itch\.io/i); return itch ? itch[1].replace(/(^|-)(\w)/g, (_, a, c) => (a ? ' ' : '') + c.toUpperCase()) : '';
}
const HINTS = { Horror:/horror|haunted|zombies?|nightmare|slasher|friday the 13th|halloween|demonic/gi, Puzzle:/puzzl\w*|word(?:le|yl)\w*|crossword|anagram|nonogram\w*|picross|sokoban|sudoku|minesweep\w*|match[- ]?(?:3|three)|falling blocks|logic|brain/gi, Shooting:/shoot[- ']*em[- ]?up|shmup|shooter|bullets?|spaceships?|invaders?|blaster|asteroids?|lasers?/gi,
  Sports:/football|soccer|tennis|golf|hockey|basketball|baseball|rac(?:e|er|ing)\b|bowling|boxing|skat(?:e|ing)|\bski\w*|olympi\w*|sports?/gi, Board:/chess|checkers|draughts|solitaire|poker|mahjong|reversi|othello|dominoes|board game|card game/gi,
  Adventure:/adventure|\brpg\b|role[- ]playing|dungeon|quest|explor\w*|story|inventory|surviv\w*|village|talk to/gi, Action:/platform(?:er|ing)|metroidvania|sword|\bjump\w*|action|fight\w*|tower|knight|castle|hero\w*|enem(?:y|ies)|squirrel/gi, Arcade:/arcade|high ?scores?|snake|breakout|pong|\bmaze|pinball|endless/gi };
function guess(name, text, tags) {
  let best = '', most = 1;
  for (const g in HINTS) {
    const n = (name.match(HINTS[g]) || []).length * 4 + (tags.match(HINTS[g]) || []).length * 5 + Math.min(4, new Set((text.toLowerCase().match(HINTS[g]) || [])).size);
    if (n > most) { most = n; best = g; }
  }
  return best;
}
const words = s => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 1 && !/^(cover|box|art|the|of|title|screen|image|img|label|front|nes|gb|gbc)$/.test(w)));
function alike(a, b) {
  const x = flat(a), y = flat(b); if (!x || !y) return 0; if (x === y) return 1; if (x.length > 3 && y.length > 3 && (x.includes(y) || y.includes(x))) return .9;
  const p = words(a), q = words(b), both = [...p].filter(w => q.has(w)).length; return p.size && q.size ? both / Math.max(p.size, q.size) : 0;
}

// ---- changes ----
const put = (f, data) => { fs.mkdirSync(path.dirname(f), { recursive:true }); fs.writeFileSync(f, data); fresh.push(f); };
const drop = f => { if (fs.existsSync(f)) fs.rmSync(f); };
const shelf = async () => Promise.all(tracked().concat(fresh).filter((f, i, a) => inShelf(f) && isGame(f) && fs.existsSync(f) && a.indexOf(f) === i).map(async f => ({ f, name:(await nameOf(path.basename(stemOf(f))))[0] })));
const artOf = g => tracked().concat(fresh).find(a => isArt(a) && fs.existsSync(a) && stemOf(a).toLowerCase() === stemOf(g).toLowerCase());
const pics = await Promise.all(pictures.map(async f => ({ f, name:(await nameOf(path.basename(stemOf(f))))[0], used:false })));
const safe = s => s.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '');

const namesBefore = new Set((await shelf()).filter(g => !todo.includes(g.f)).map(g => flat(g.name)));
const known = new Map((await shelf()).filter(g => !todo.includes(g.f)).map(g => [git('hash-object', g.f).trim(), g]));
for (const f of todo) {
  const label = path.basename(f);
  try {
    if (/\s*[([](?:usa|europe|japan|world|asia|taiwan|korea|china|brazil|australia|france|germany|spain|italy|sweden)(?:, ?[a-z]+)*[)\]]|\[!\]/i.test(label)) { say('✋', label, 'Held back. The name looks like a copy of a shop-bought game, and this repo is public. If it is free homebrew, rename it without the region and upload it again.'); if (!waiting(f)) say('ℹ️', label, 'It is still in its folder, so players can see it. Delete it there if it should not be shared.'); continue; }
    const box = await unpack(f);
    if (!box.games.length) { say('❌', label, 'No NES or Game Boy game found inside.'); continue; }
    // licence texts say nothing about the game itself, so they only count for the licence
    const legal = t => /^\W*(licen[cs]e|copying)/i.test(t.name) || /^\s*(gnu general public|attribution-|creative commons)/i.test(t.text);
    const text = box.texts.filter(t => !legal(t)).map(t => t.text).join('\n'), allText = box.texts.map(t => t.text).join('\n'), picked = new Map();
    // one game in many languages: keep the English one
    const LANG = /[\s_.-]+(?:\(|\[)?(en|eng|english|us|uk|de|ger|es|esp|spa|fr|fra|it|ita|nl|pt|pt-?br|br|hu|kw|la|pl|ru|ja|jp|jpn|sv|se|da|dk|fi|no|cs|cz|tr|ko|zh|cn|el|ca|ro)(?:\)|\])?$/i;
    const stems = box.games.map(g => stemOf(g.name)), many = stem => stems.filter(s => LANG.test(s) && s.replace(LANG, '') === stem.replace(LANG, '')).length > 1;
    for (const g of box.games) {
      // PAL and NTSC copies of a game share its name; the header names a Game Boy game whose file is just "game.gb"
      const spoken = LANG.test(stemOf(g.name)) && many(stemOf(g.name)) ? stemOf(g.name).match(LANG)[1].toLowerCase() : '';
      const inner = (spoken ? stemOf(g.name).replace(LANG, '') : stemOf(g.name)).replace(/[\s_.-]*mbc\d\b/i, '').replace(/[\s_.-]*(?:rc\d+[\s_.-]*)?\b(?:pal|ntsc)$|_(?:rc\d+_)?(?:pal|ntsc)$/i, ''), plain = /^(?:game|rom|main|build|release|output|out|final)$/i;
      const header = g.system === 'nes' ? '' : Buffer.from(g.data.slice(0, 460), 'base64').subarray(0x134, 0x143).toString('latin1').replace(/[^ -~].*$/s, '').trim();
      const raw = plain.test(inner) && plain.test(stemOf(label)) && header.length > 3 ? header.toLowerCase() : /^(?:game|rom|main|build|release|output|out|a|final)$/i.test(inner) || flat(inner).length < 3 ? stemOf(label) : inner;
      const [name, maker] = await nameOf(raw); if (!name) continue;
      const k = flat(name), rank = (spoken ? /^(en|eng|english|us|uk)$/.test(spoken) ? 8 : 0 : 4) + (/(^|[^a-z])pal([^a-z]|$)|\(e\)/i.test(g.name) ? 0 : 2) + (g.system === 'gbc' ? 1 : 0), seen = picked.get(k);
      if (!seen || rank > seen.rank) picked.set(k, { ...g, title:name, maker:maker || (await nameOf(stemOf(label)))[1], demo:await isDemo(raw) || await isDemo(label), rank });
    }
    let kept = 0;
    for (const g of picked.values()) {
      const bytes = Buffer.from(g.data, 'base64');
      const sha = execFileSync('git', ['hash-object', '--stdin'], { input:bytes, encoding:'utf8' }).trim();
      if (known.has(sha) && fs.existsSync(known.get(sha).f)) { say('↩️', g.title, 'Already on the shelf, so the extra copy was removed.'); kept++; continue; }
      const test = await tryOut(g.system, g.data);
      if (test.problem) { say('❌', g.title, test.problem + ' It was not added.'); continue; }
      const info = g.system === 'nes' ? null : await hub(g.title);
      const old = (await shelf()).find(o => o.f !== f && flat(o.name) === flat(g.title));
      const oldMaker = old ? (await nameOf(path.basename(stemOf(old.f))))[1] : '';
      const maker = safe(g.maker || oldMaker || info?.developer || makerIn(text)), tags = [].concat(info?.tags || [], info?.typetag || []).join(' ');
      const chosen = genreOf(f), genre = chosen || old && top(old.f) || guess(g.title, text, tags) || OTHER;
      const target = `${genre}/${safe(g.title)}${maker ? ` (${maker})` : ''}${g.demo ? ' (Demo)' : ''}.${g.system}`;
      // cover: a picture of yours, else the one it had, else one from the zip, else its title screen
      let pic = pics.filter(p => !p.used).map(p => ({ p, n:Math.max(alike(p.name, g.title), alike(p.name, stemOf(label))) })).sort((a, b) => b.n - a.n)[0];
      if (pic && pic.n < .6 && !(pics.length === 1 && todo.length === 1 && picked.size === 1 && waiting(pic.p.f))) pic = null;
      const beside = artOf(f), had = old && artOf(old.f), inZip = box.art.find(a => /cover|box|front|title|label|logo/i.test(a.name));
      let from, art, ext = 'png';
      if (pic) { from = 'your picture'; art = fs.readFileSync(pic.p.f); ext = pic.p.f.split('.').pop(); pic.p.used = true; }
      else if (beside) { from = 'your picture'; art = fs.readFileSync(beside); ext = beside.split('.').pop(); }
      else if (had) { from = 'the cover it had'; art = fs.readFileSync(had); ext = had.split('.').pop(); }
      else if (inZip) { from = 'the picture in the zip'; art = Buffer.from(inZip.data, 'base64'); ext = inZip.name.split('.').pop(); }
      else { from = 'its title screen'; art = Buffer.from(test.png, 'base64'); }
      if (old) { if (had) drop(had); drop(old.f); }
      if (pic) drop(pic.p.f); if (beside) drop(beside); drop(f);
      put(target, bytes); put(stemOf(target) + '.' + ext.toLowerCase(), art); known.set(sha, { f:target });
      const licence = licenceIn(allText) || info?.license || '';
      if (allText.trim()) put(`credits/${safe(g.title)}.txt`, box.texts.map(t => `===== ${t.name} =====\n${t.text.trim()}\n`).join('\n'));
      say(old ? '🔄' : '✅', g.title, `${old ? 'Updated in' : 'Added to'} **${genre}**${genre === OTHER ? " (I couldn't tell the genre)" : chosen || old ? '' : ', my best guess'}. Cover: ${from}.${maker ? ` By ${maker}.` : ' Maker not found.'}${g.demo ? ' Labelled as a demo.' : ''} ${licence ? 'Licence: ' + licence + '.' : 'No licence found, so check you may share it.'}${mb(bytes.length) > 20 ? ' It is a big file.' : ''}`);
      kept++;
    }
    if (kept && kept === picked.size && !fresh.includes(f)) drop(f);
  } catch (e) { console.error(e); say('❌', label, "This file couldn't be read. Try uploading it again."); await open(); }
}

// Pictures for games already on the shelf
for (const p of pics.filter(p => !p.used)) {
  const hit = (await shelf()).map(g => ({ g, n:alike(p.name, g.name) })).sort((a, b) => b.n - a.n)[0];
  if (!hit || hit.n < .6) { say('❓', path.basename(p.f), 'No game with a name like this picture. Rename the picture after its game and upload it again.'); continue; }
  const had = artOf(hit.g.f), data = fs.readFileSync(p.f); if (had) drop(had); drop(p.f); put(stemOf(hit.g.f) + '.' + p.f.split('.').pop().toLowerCase(), data);
  say('🖼️', hit.g.name, 'New cover from your picture.');
}
// Games with no cover get their title screen
for (const f of bare()) {
  const box = await unpack(f).catch(() => null), g = box?.games[0]; if (!g) continue;
  const name = (await nameOf(path.basename(stemOf(f))))[0], test = await tryOut(g.system, g.data);
  if (test.png) { put(stemOf(f) + '.png', Buffer.from(test.png, 'base64')); say('🖼️', name, 'Had no cover, so it got its title screen.'); }
  else say('⚠️', name, test.problem + " It's on the shelf without a cover.");
}
// Nothing may vanish: if a game would be lost, stop here and save no changes
const namesAfter = new Set((await shelf()).map(g => flat(g.name))), lost = [...namesBefore].filter(n => !namesAfter.has(n));
if (lost.length) { console.error('Stopped: these games would have been lost:', lost.join(', ')); process.exit(1); }
const now = new Date().toISOString(), list = (await shelf()).map(g => g.f), kept = {};
for (const f of list.sort()) kept[f] = fresh.includes(f) ? now : dates[f] || git('log', '-1', '--format=%cI', '--diff-filter=A', '--', f).trim() || now;
fs.writeFileSync(DATES, JSON.stringify(kept, null, 1) + '\n');
await browser.close(); server.close();

// ---- report ----
const older = (before.split('<!-- results -->')[1] || '').trim(), when = new Date().toLocaleString('en-GB', { timeZone:'Europe/London', dateStyle:'medium', timeStyle:'short' });
const guide = fs.readFileSync(new URL('./guide.md', import.meta.url), 'utf8').trim();
const block = report.length ? `### ${when}\n\n| | Game | What happened |\n|---|---|---|\n${report.join('\n')}` : '';
const history = [block, ...older.split(/\n(?=### )/)].filter(Boolean).slice(0, 12).join('\n\n');
fs.mkdirSync(IN, { recursive:true });
fs.writeFileSync(REPORT, `<!-- done ${git('rev-parse', 'HEAD').trim()} -->\n${guide}\n\n## Results\n<!-- results -->\n${history || 'Nothing yet.'}\n`);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, block + '\n');

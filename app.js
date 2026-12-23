'use strict';
/* The address decides what is on screen:
     #/chart/<id>            a person's place in the chart
     #/chart/<id>/profile    the same, with their profile open
     #/people   #/related/<id>/<id>   #/you
   so Back, bookmarks and shared links all work. */

const page = document.getElementById('page');
const profile = document.getElementById('profile');
const q = document.getElementById('q');
const folk = new Map();
let first;               // the earliest ancestor
let chosen;              // the card currently selected in the chart
let youId = null;
try { youId = localStorage.getItem('you'); } catch {}

const wide = matchMedia('(min-width: 720px)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const glide = () => calm.matches ? 'instant' : 'smooth';

/* Build an element: make('a.person', { href }, child, child) */
function make(spec, attrs = {}, ...inside) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag);
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k, v);
    else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  }
  el.append(...inside.flat(Infinity).filter(Boolean));
  return el;
}
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg aria-hidden="true"><use href="#${name}-icon"/></svg>`;
  return t.content.firstChild;
}

/* ---- The family ---- */

function readFamily(json) {
  for (const r of json.people) {
    // "(Chaya spouse)" is a note to tell records apart; other brackets hold a nickname.
    const name = r.name.replace(/\s+/g, ' ').replace(/\s*\([^)]*spouse\)/i, '').trim();
    folk.set(r.id, {
      id: r.id, gender: r.gender, notes: r.notes, born: r.birthDate, died: r.deathDate, photo: r.photo,
      name: name.replace(/\s*\(.*?\)/g, ''), alias: name.match(/\((.*?)\)/)?.[1] || '',
    });
  }
  const look = ids => ids.map(id => folk.get(id)).filter(Boolean);
  for (const r of json.people) {
    const p = folk.get(r.id);
    p.parent = look(r.parents)[0] || null;
    p.spouses = look(r.spouses);
    p.children = look(r.children);
  }
  const all = [...folk.values()];
  first = all.find(p => !p.parent && p.children.length && !p.spouses.some(s => s.parent));
  const number = (p, gen) => {
    p.gen = gen;
    p.below = p.children.reduce((n, c) => n + 1 + number(c, gen + 1), 0);
    return p.below;
  };
  number(first, 1);
  // Someone who married in stands on their spouse's card.
  for (const p of all) {
    p.card = p.gen ? p : p.spouses.find(s => s.gen);
    if (!p.card) folk.delete(p.id);
  }
  for (const p of folk.values()) {
    p.gen = p.card.gen;
    p.married = p.card !== p;
    p.find = [p.name, p.alias].map(t => t.toLowerCase());
    p.like = p.find.map(loosen);
  }
}

const lineage = p => p.card.parent ? [...lineage(p.card.parent), p.card] : [p.card];
const you = () => folk.get(youId);
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function about(p) {
  if (p.married) return `Married to ${p.card.name}`;
  return p.parent ? `Child of ${p.parent.name}` : 'Earliest known ancestor';
}

/* Names are spelled many ways in English letters. Loosening both sides lets
   "Narsimha" find Narasimha and "Laxmi" find Lakshmi. */
function loosen(s) {
  return s.toLowerCase().replace(/x/g, 'ksh').replace(/w/g, 'v').replace(/ee|y/g, 'i').replace(/oo/g, 'u').replace(/[ah]/g, '').replace(/(.)\1/g, '$1');
}
function search(text) {
  const t = text.trim().toLowerCase(), l = loosen(t);
  const rank = p => p.find.some(n => n.startsWith(t)) ? 0 : p.find.some(n => n.includes(t)) ? 1 : l.length > 1 && p.like.some(n => n.includes(l)) ? 2 : 3;
  return [...folk.values()].map(p => [rank(p), p]).filter(x => x[0] < 3).sort((a, b) => a[0] - b[0] || b[1].gen - a[1].gen).map(x => x[1]);
}

/* ---- How two people are related ---- */

function kinship(a, b, yours) {
  if (a === b) return null;
  const up = lineage(a), down = lineage(b);
  let shared = null;
  while (up.length && up[0] === down[0]) { shared = up.shift(); down.shift(); }
  const by = (p, he, she, they) => p.gender === 'male' ? he : p.gender === 'female' ? she : they;
  const spouse = p => by(p, 'husband', 'wife', 'spouse');
  const whose = yours ? 'your' : `${a.name}’s`;
  const c = b.card, m = up.length, n = down.length;
  let text;
  if (!m && !n) text = `${b.name} is ${whose} ${spouse(b)}.`;
  else {
    const great = k => 'great-'.repeat(Math.max(0, k));
    let term;
    if (!n && m > 4) term = `ancestor, ${m} generations back`;
    else if (!m && n > 4) term = `descendant, ${n} generations on`;
    else if (!n) term = m === 1 ? by(c, 'father', 'mother', 'parent') : great(m - 2) + by(c, 'grandfather', 'grandmother', 'grandparent');
    else if (!m) term = n === 1 ? by(c, 'son', 'daughter', 'child') : great(n - 2) + by(c, 'grandson', 'granddaughter', 'grandchild');
    else if (m === 1 && n === 1) term = by(c, 'brother', 'sister', 'sibling');
    else if (n === 1) term = great(m - 3) + (m > 2 ? 'grand-' : '') + by(c, 'uncle', 'aunt', 'aunt or uncle');
    else if (m === 1) term = great(n - 3) + (n > 2 ? 'grand-' : '') + by(c, 'nephew', 'niece', 'niece or nephew');
    else {
      const degree = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh'][Math.min(m, n) - 2];
      const apart = Math.abs(m - n);
      term = `${degree} cousin${apart ? `, ${count(apart, 'generation', 'generations')} ${m > n ? 'older' : 'younger'}` : ''}`;
    }
    const link = a.married ? `the ${term} of ${a.card.name}, ${whose} ${spouse(a.card)}` : `${whose} ${term}`;
    text = b.married ? `${b.name} is married to ${c.name}, who is ${link}.` : `${b.name} is ${link}.`;
  }
  return { text, shared, up, down };
}

/* ---- Pieces ---- */

// Background and lettering for each tile.
const shades = [['#a0e1e1', '#163300'], ['#ffc091', '#320707'], ['#ffd7ef', '#260a2f'], ['#ffeb69', '#3a341c']];
function tile(p, extra = '') {
  const words = p.name.replace(/^Dr\.?\s/i, '').split(' ').filter((w, i, all) => w.length > 2 || all.every(x => x.length < 3) || i === 0);
  let sum = 0;
  for (const ch of p.name.toLowerCase()) sum = (sum * 31 + ch.charCodeAt(0)) >>> 0;
  return make('span.tile' + extra, { style: `--c:${shades[sum % shades.length][0]};--i:${shades[sum % shades.length][1]}`, 'aria-hidden': 'true' },
    p.photo ? make('img', { src: p.photo, alt: '' }) : words.slice(0, 2).map(w => w[0]).join('').toUpperCase());
}
// Keeps initials such as "T S" together on one line.
const tidy = name => name.replace(/\b([A-Z]) (?=[A-Z]\b)/g, '$1\u00a0');
const at = (p, more = '') => `#/chart/${p.id}${more}`;
const panelOpen = () => !profile.hidden && wide.matches;
function person(p, { note = about(p), tag = `Generation ${p.gen}`, pick } = {}) {
  const inside = [tile(p), make('span', {}, make('b', {}, p.name + (p.alias ? ` (${p.alias})` : '')), make('small', {}, note)), tag && make('span.tag', {}, tag)];
  return make('li', {}, pick ? make('button.person', { type: 'button', click: () => pick(p) }, inside)
    : make('a.person', { href: at(p, panelOpen() ? '/profile' : '') }, inside));
}
let toastTimer;
function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.textContent = ''; }, 4000);
}

/* ---- Chart ---- */

function card(p) {
  const wed = p.spouses.map(s => s.name).join(', ');
  const el = make('div.card', { 'data-id': p.id },
    make('button.pick', {
      type: 'button', click: () => choose(p),
      'aria-label': `${p.name}${wed ? `, married to ${wed}` : ''}, ${p.children.length ? count(p.children.length, 'child', 'children') : 'no children recorded'}`,
    }, tile(p), make('span.words', {}, make('b', {}, tidy(p.name)), make('small', {}, wed ? `& ${wed}` : p.alias))),
    p.children.length > 0 && make('span.count', { 'aria-hidden': 'true' }, icon('person'), String(p.children.length)));
  return el;
}
function choose(p) {
  const target = at(p, panelOpen() ? '/profile' : '');
  if (location.hash === target) return;
  location.hash = target;
}

function drawChart(p) {
  let chart = page.querySelector('.chart');
  const arriving = !chart;
  if (arriving) { chart = make('div.chart'); page.replaceChildren(chart); }
  chosen = p.card;
  const line = lineage(p);

  // One row per generation on the way down, then the chosen person's children.
  const rows = [[first], ...line.filter(a => a.children.length).map(a => a.children)];
  const had = [...chart.children];
  let same = true;
  rows.forEach((people, i) => {
    const key = i ? people[0].parent.id : 'first';
    same = same && had[i]?.dataset.of === key;
    if (!same) {
      had.slice(i).forEach(x => x.remove());
      had.length = i;
      const level = makeLevel(people, i, key);
      if (!arriving) level.classList.add('fresh');
      chart.append(level);
      had.push(level);
    }
  });
  had.slice(rows.length).forEach(x => x.remove());

  chart.querySelectorAll('.card').forEach(el => {
    const who = folk.get(el.dataset.id), on = line.includes(who);
    el.classList.toggle('on', on);
    el.classList.toggle('now', who === chosen);
    const pick = el.querySelector('.pick');
    pick.setAttribute('aria-expanded', on && who.children.length > 0);
    if (who === chosen) pick.setAttribute('aria-current', 'true'); else pick.removeAttribute('aria-current');
    el.querySelector('.open')?.remove();
    if (who === chosen) el.append(make('button.open', { type: 'button', 'aria-label': `Profile of ${who.name}`, click: () => { location.hash = at(who, '/profile'); } }, 'Profile'));
    el.querySelector('.me')?.remove();
    if (you()?.card === who) el.append(make('span.me', {}, 'You'));
  });

  for (const [i, level] of [...chart.children].entries()) {
    const row = level.querySelector('.row'), on = level.querySelector('.card.on');
    if (on) row.scrollTo({ left: on.offsetLeft + on.offsetWidth / 2 - row.clientWidth / 2, behavior: arriving || i < line.length - 1 ? 'instant' : glide() });
  }
  drawWires();
  // Show the chosen card and the row beneath it, moving the page only if needed.
  const mine = chart.children[line.length - 1], last = chart.lastElementChild;
  const top = mine.offsetTop + (mine === chart.firstElementChild ? 0 : 20);
  const need = last.offsetTop + last.offsetHeight + 20 - page.clientHeight;
  let to = page.scrollTop;
  if (need > to) to = need;
  if (top < to || arriving) to = Math.min(top, Math.max(0, arriving ? top : to));
  if (top - 8 < to) to = top - 8;
  page.scrollTo({ top: Math.max(0, to), behavior: arriving ? 'instant' : glide() });
}

function makeLevel(people, i, key) {
  const row = make('div.row', { role: 'group', 'aria-label': i ? `Children of ${people[0].parent.name}` : 'Earliest known ancestor', scroll: drawWires }, people.map(card));
  const turn = dir => () => row.scrollBy({ left: dir * row.clientWidth * 0.75, behavior: glide() });
  return make('div.level', { 'data-of': key },
    i > 0 && make('div.wire', {}, make('span', {}, `Generation ${i + 1}`)),
    row,
    make('button.page.prev', { type: 'button', 'aria-label': 'Earlier siblings', click: turn(-1), hidden: '' }, icon('arrow')),
    make('button.page.next', { type: 'button', 'aria-label': 'More siblings', click: turn(1), hidden: '' }, icon('arrow')));
}

/* Each wire drops from the chosen card above to a rule across the row below. */
let wiring = false;
function drawWires() {
  if (wiring) return;
  wiring = true;
  requestAnimationFrame(() => {
    wiring = false;
    let x = null;
    for (const level of page.querySelectorAll('.level')) {
      const row = level.querySelector('.row'), w = row.clientWidth, cards = row.children;
      const left = el => el.offsetLeft - row.scrollLeft;
      const end = left(cards[cards.length - 1]) + cards[cards.length - 1].offsetWidth;
      const wire = level.querySelector('.wire');
      if (wire && x !== null) {
        const pad = 16;
        wire.style.setProperty('--x', x + 'px');
        wire.style.setProperty('--l', Math.min(x, Math.max(pad, left(cards[0]))) + 'px');
        wire.style.setProperty('--r', w - Math.max(x, Math.min(w - pad, end)) + 'px');
      }
      level.querySelector('.prev').hidden = row.scrollLeft < 8;
      level.querySelector('.next').hidden = row.scrollLeft + w > row.scrollWidth - 8;
      const on = level.querySelector('.card.on');
      x = on ? Math.min(w - 16, Math.max(16, left(on) + on.offsetWidth / 2)) : null;
    }
  });
}

page.addEventListener('keydown', e => {
  const here = e.target.closest?.('.card');
  if (!here || !e.key.startsWith('Arrow')) return;
  const level = here.closest('.level');
  let to;
  if (e.key === 'ArrowLeft') to = here.previousElementSibling;
  if (e.key === 'ArrowRight') to = here.nextElementSibling;
  if (e.key === 'ArrowUp') to = level.previousElementSibling?.querySelector('.card.on');
  if (e.key === 'ArrowDown' && here.classList.contains('on')) to = level.nextElementSibling?.querySelector('.card.on, .card');
  e.preventDefault();
  to?.querySelector('.pick').focus();
});

/* ---- Profile ---- */

function drawProfile(p) {
  const kids = p.card.children, parent = p.married ? null : p.parent;
  const group = (title, people, note) => people.length > 0 && [make('h3', {}, title), make('ul', {}, people.map(x => person(x, { note: note?.(x), tag: '' })))];
  const kidsOf = x => x.card.children.length ? count(x.card.children.length, 'child', 'children') : about(x);
  const same = [...folk.values()].filter(x => x !== p && x.name.toLowerCase() === p.name.toLowerCase()).sort((a, b) => a.gen - b.gen);
  const me = you(), kin = me && me !== p && kinship(me, p, true);
  const shut = () => { location.hash = at(p); };
  profile.replaceChildren(...[
    make('div.top', {}, 'Profile', make('button.icon', { type: 'button', 'aria-label': 'Close profile', click: shut }, icon('close'))),
    tile(p, '.portrait'),
    make('h1', { style: `--longest:${Math.max(8, ...p.name.split(' ').map(w => w.length))}` }, tidy(p.name)),
    p.alias && make('p', {}, `Also called ${p.alias}`),
    make('p', {}, about(p)),
    make('ul.chips', {}, [`Generation ${p.gen}`, p.card.below > 0 && count(p.card.below, 'descendant', 'descendants'), p.born && `Born ${p.born}`, p.died && `Died ${p.died}`].filter(Boolean).map(t => make('li', {}, t))),
    me === p ? make('p.kin', {}, 'This is you.') : kin && make('p.kin', {}, kin.text),
    make('div.buttons', {},
      make('a.btn', { href: `#/related/${me && me !== p ? me.id + '/' : ''}${p.id}` }, 'How related?'),
      make('button.btn', { type: 'button', click: () => { setYou(me === p ? null : p); drawProfile(p); drawChart(p); } }, me === p ? 'Not me' : 'This is me'),
      make('button.btn', { type: 'button', click: () => share(p) }, 'Share')),
    p.notes && make('section', {}, make('h2', {}, 'Notes'), make('p', {}, p.notes)),
    make('section', {}, make('h2', {}, 'Family'),
      group('Married to', p.spouses, () => 'Spouse'),
      group(parent?.spouses.length ? 'Parents' : 'Parent', parent ? [parent, ...parent.spouses] : []),
      group('Siblings', parent ? parent.children.filter(x => x !== p) : [], kidsOf),
      group('Children', kids, kidsOf)),
    same.length > 0 && make('section', {}, make('h2', {}, 'Others with this name'), make('ul', {}, same.map(x => person(x)))),
  ].filter(Boolean));
  profile.scrollTop = 0;
}
async function share(p) {
  const url = location.href.split('#')[0] + at(p, '/profile');
  if (navigator.share && !wide.matches) { try { await navigator.share({ title: p.name, url }); } catch {} return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast('Couldn’t copy. Copy the address from your browser instead.'); }
}
function setYou(p) {
  youId = p ? p.id : null;
  try { p ? localStorage.setItem('you', p.id) : localStorage.removeItem('you'); } catch {}
  toast(p ? `The chart now opens on ${p.name}` : 'Done. The chart opens on the earliest ancestor');
}

/* ---- People ---- */

let onlyGen = '';
function drawPeople() {
  const text = q.value.trim();
  const found = (text ? search(text) : [...folk.values()].sort((a, b) => a.gen - b.gen || a.name.localeCompare(b.name))).filter(p => !onlyGen || p.gen === +onlyGen);
  const gens = Math.max(...[...folk.values()].map(p => p.gen));
  const choice = make('select', { 'aria-label': 'Generation', change: e => { onlyGen = e.target.value; drawPeople(); } },
    make('option', { value: '' }, 'All generations'), Array.from({ length: gens }, (_, i) => make('option', { value: i + 1 }, `Generation ${i + 1}`)));
  choice.value = onlyGen;
  const lists = [];
  if (text) lists.push(make('ul', {}, found.map(p => person(p))));
  else for (let g = 1; g <= gens; g++) {
    const some = found.filter(p => p.gen === g);
    if (some.length) lists.push(make('h2', {}, `Generation ${g}`, make('span', {}, count(some.length, 'person', 'people'))), make('ul', {}, some.map(p => person(p, { tag: '' }))));
  }
  page.replaceChildren(make('div.people', {}, make('div.bar', {}, make('span', { role: 'status' }, count(found.length, 'person', 'people')), choice),
    found.length ? lists : make('p.empty', {}, `No one found for “${text || 'this filter'}”. Try the first few letters, or choose “All generations”.`)));
  page.scrollTop = 0;
}

/* ---- Related, and You ---- */

function chooser(label, value, pick) {
  const list = make('ul');
  const id = 'f-' + label.replace(/\W/g, '');
  const input = make('input', {
    id, type: 'text', autocomplete: 'off', placeholder: 'Type a name', value: value?.name || '', focus: e => e.target.select(),
    input: () => list.replaceChildren(...(input.value.trim() ? search(input.value).slice(0, 20).map(p => person(p, { pick })) : [])),
    keydown: e => { if (e.key === 'Enter') list.querySelector('button')?.click(); },
  });
  return [make('div.field', {}, make('label', { for: id }, label), input), list];
}
function drawRelated(a, b) {
  const go = (x, y) => { location.hash = `#/related/${[x, y].map(p => p?.id || '-').join('/')}`; };
  const r = a && b && kinship(a, b);
  const steps = (title, people) => people.length > 0 && [make('h2', {}, title), make('ul', {}, people.map(p => person(p)))];
  page.replaceChildren(make('div.simple', {},
    make('h1', {}, 'How are they related?'), make('p', {}, 'Choose any two people in the family.'),
    chooser('First person', a, p => go(p, b)), chooser('Second person', b, p => go(a, p)),
    a && a === b && make('p.empty', {}, 'That’s the same person twice. Choose someone else.'),
    r && [make('p.answer', { role: 'status' }, r.text),
      steps(r.up.length && r.down.length ? 'Their shared ancestor' : 'Starting from', [r.shared]),
      steps(`Down to ${a.name}`, r.up), steps(`Down to ${b.name}`, r.down)]));
  page.scrollTop = 0;
}
function drawYou() {
  page.replaceChildren(make('div.simple', {}, make('h1', {}, 'Which one is you?'),
    make('p', {}, 'The chart will open on you, and each profile will say how that person is related to you. This stays on this device.'),
    chooser('Your name', null, p => { setYou(p); location.hash = at(p, '/profile'); })));
  page.scrollTop = 0;
}

/* ---- Following the address ---- */

let profileFrom = null;
function follow() {
  let [tab = 'chart', a, b] = location.hash.replace(/^#\/?/, '').split('/');
  if (tab === 'you' && you()) return location.replace(at(you(), '/profile'));
  if (!['people', 'related', 'you'].includes(tab)) tab = 'chart';
  document.querySelectorAll('nav a').forEach(x => x.dataset.tab === tab ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
  if (tab !== 'people' && q.value) q.value = '';

  const showing = tab === 'chart' && b === 'profile' && folk.get(a);
  const opening = showing && profile.hidden;
  if (opening) profileFrom = document.activeElement;
  const closing = !showing && !profile.hidden;
  profile.hidden = !showing;
  const covered = showing && !wide.matches;
  page.inert = covered; document.querySelector('header').inert = covered; document.querySelector('nav').inert = covered;
  if (showing) { drawProfile(showing); if (opening || covered) profile.focus(); }

  if (tab === 'chart') drawChart(folk.get(a) || you() || first);
  if (tab === 'people') drawPeople();
  if (tab === 'related') { const x = folk.get(a), y = folk.get(b); drawRelated(x, y); }
  if (tab === 'you') drawYou();
  if (closing && profileFrom?.isConnected) profileFrom.focus({ preventScroll: true });
}

q.addEventListener('input', () => {
  if (!location.hash.startsWith('#/people')) { if (q.value.trim()) location.hash = '#/people'; }
  else drawPeople();
});
document.getElementById('search').addEventListener('submit', e => {
  e.preventDefault();
  const best = q.value.trim() && search(q.value)[0];
  if (best) { q.blur(); location.hash = at(best); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !profile.hidden) profile.querySelector('.icon').click();
  if (e.key === '/' && !e.target.matches('input, select')) { e.preventDefault(); q.focus(); }
});
addEventListener('hashchange', follow);
new ResizeObserver(drawWires).observe(page);
wide.addEventListener('change', follow);

(async () => {
  let json;
  try { json = await (await fetch('family-tree.json')).json(); }
  catch {
    // Opened straight from disk, where browsers block fetch: use the script copy.
    await new Promise((ok, no) => document.head.append(make('script', { src: 'family-tree-data.js', load: ok, error: no })));
    json = FAMILY_TREE_DATA;
  }
  readFamily(json);
  follow();
})().catch(err => {
  console.error(err);
  page.replaceChildren(make('p.empty', {}, 'The family data didn’t load. Check that family-tree.json sits next to this page, then reload.'));
});

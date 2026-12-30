'use strict';
const app = document.getElementById('app');
const HOME = location.origin + location.pathname;
const WORD = { y: 'Yes', m: 'Maybe', n: 'No' };

// Everything that comes from other people is put on the page as text, never as HTML.
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(x => x || x === 0)); return e;
}
// Adding ?as=guest to the address makes this browser act as a second person, handy for trying a page out.
const AS = (new URLSearchParams(location.search).get('as') || '').replace(/\W/g, '').slice(0, 20), BOX = AS ? `sl-${AS}:` : 'sl:';
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(BOX + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(BOX + k, JSON.stringify(v)); } catch {} }
};
let toastTimer;
function toast(t) { const b = document.getElementById('toast'); b.textContent = t; b.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => b.classList.remove('on'), 3000); }
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { const t = el('textarea', { value: text, readOnly: true, ariaLabel: 'Copy this text' }); app.append(t); t.select(); toast('Press copy on the text below'); }
}
async function invite(title, url) {
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    try { return await navigator.share({ text: `${title}: ${url}` }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  copy(`${title}: ${url}`, 'Copied. They only need this once');
}
const later = (fn, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const names = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;
function myKey() { let k = store.get('me'); if (!k) store.set('me', k = Mail.newKey()); return k; }
const brand = () => el('a', { className: 'brand', href: HOME }, el('img', { src: 'icon.png', alt: '' }), 'Shortlist');

function picture(i) {
  const label = () => el('span', {}, SL.isTyped(i) ? i.name : SL.siteOf(i.url).name);
  const a = el('a', { className: 'pic', href: i.url, target: '_blank', rel: 'noopener noreferrer', ariaLabel: `Open ${i.name}` });
  a.append(i.img ? el('img', { src: i.img, alt: '', loading: 'lazy', onerror: e => e.target.replaceWith(label()) }) : label());
  if (i.img) a.append(el('em', {}, SL.siteOf(i.url).name));
  return a;
}
// "Down $10,000" when the price changed since it was first saved
function priceLine(i) {
  if (!i.price) return '';
  const gap = i.was ? SL.num(i.price) - SL.num(i.was) : 0;
  return el('div', { className: 'price' }, i.price, gap ? el('span', { className: gap > 0 ? 'tag up' : 'tag' }, `${gap > 0 ? 'Up' : 'Down'} ${i.price.match(/^\D*/)[0]}${Math.abs(gap).toLocaleString('en-US')}`) : '');
}
function places(items) {
  const at = items.filter(SL.isPlace); if (!at.length) return '';
  return el('p', { className: 'maps' }, el('a', { className: 'btn', href: SL.mapLink(at), target: '_blank', rel: 'noopener noreferrer' }, at.length > 1 ? `See ${at.length > 10 ? 'the first 10' : 'them all'} on a map` : 'See it on a map'));
}
function compare(items) {
  const cols = SL.FACTS.filter(([k]) => items.filter(i => i[k]).length > 1);
  if (items.length < 2 || !cols.length) return '';
  const best = {};
  for (const [k] of cols) {
    const v = items.map(i => SL.num(i[k])).filter(n => !isNaN(n));
    if (new Set(v).size > 1) best[k] = k === 'price' || k === 'miles' ? Math.min(...v) : Math.max(...v);
  }
  return el('section', {}, el('h2', {}, 'Side by side'),
    el('div', { className: 'glass scroll', tabIndex: 0 }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Option'), cols.map(c => el('th', {}, c[1])))),
      el('tbody', {}, items.map(i => el('tr', {}, el('th', { scope: 'row' }, i.name),
        cols.map(([k]) => el('td', {}, i[k] ? (SL.num(i[k]) === best[k] ? el('b', {}, i[k]) : i[k]) : '–'))))))),
    el('p', { className: 'hint' }, 'Highlighted: lowest price or miles, and the most of everything else. Details came from the listing when it was saved, so check the listing before you count on them.'));
}

let live = null; // the open connection for the page on screen
function message(title, text, ...more) { app.replaceChildren(brand(), el('h1', {}, title), el('p', { className: 'lead' }, text), ...more); }

/* The shared page. Everyone who has it open sees every change as it happens. */
function board(code) {
  const url = `${HOME}#${code}`;
  const mine = store.get('lists', []).find(l => Mail.codeFor(myKey(), l.id) === code); // set if this browser made the page
  const cached = store.get('c:' + code);
  let list = mine ? SL.clean(mine) : cached ? SL.clean(cached) : null, listAt = store.get('at:' + code, 0), first = true;
  const people = new Map(Object.entries(store.get('p:' + code, {})).map(([k, v]) => [k, SL.readPerson(v)]));
  const me = { votes: {}, notes: {}, adds: [], ...store.get('m:' + code, {}) }; me.name = me.name || store.get('name', '');
  let priv = store.get('k:' + code); if (!priv) store.set('k:' + code, priv = Mail.newKey());
  const myId = Array.from(atob(Mail.pub(priv).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  people.delete(myId);

  // ---- saving
  let saving = 0;
  const status = el('span', { className: 'dot', role: 'status' });
  const paintStatus = () => { const on = live?.up > 0; status.className = on ? 'dot on' : 'dot'; status.textContent = on ? (saving ? 'Saving…' : 'Live') : 'Connecting…'; };
  async function push(fn) {
    saving++; paintStatus();
    for (let i = 0, ok = 0; i < 4 && !ok; i++) { if (i) await new Promise(r => setTimeout(r, 3000 * i)); ok = await fn().catch(() => 0); }
    saving--; paintStatus();
  }
  const sendMe = later(() => push(async () => { const r = await Mail.say(code, priv, SL.packPerson(me), me.at || 0); if (r.ok) { me.at = r.at; store.set('m:' + code, me); } return r.ok; }), 500);
  const saveMe = () => { store.set('m:' + code, me); if (me.at || me.adds.length || Object.keys(me.votes).length || Object.values(me.notes).some(Boolean)) sendMe(); };
  const sendList = later(() => push(async () => { const r = await Mail.publish(myKey(), list.id, await SL.encodeList(list), listAt); if (r.ok) store.set('at:' + code, listAt = r.at); return r.ok; }), 500);
  const saveList = () => { store.set('lists', store.get('lists', []).map(l => l.id === list.id ? list : l)); sendList(); };

  // ---- the parts of the page
  const title = mine ? el('input', { id: 'title', className: 'h1', value: list.title, ariaLabel: 'Name of this page', maxLength: 100, oninput: e => { list.title = e.target.value; document.title = list.title; saveList(); } }) : el('h1');
  const lead = el('p', { className: 'lead' }), done = el('b'), front = el('span', { className: 'front' }), fill = el('i');
  const box = el('input', { id: 'add', ariaLabel: 'Paste links or type an option', placeholder: 'Paste links or type an option', autocomplete: 'off' });
  const adder = el('form', { className: 'adder', onsubmit: e => {
    e.preventDefault(); const have = new Set(all().map(i => i.url)), found = SL.fromText(box.value), fresh = found.filter(i => !have.has(i.url));
    if (!fresh.length) return toast(found.length ? 'Already on the page' : 'Paste a link or type something first');
    if (mine) { list.items.push(...fresh.slice(0, SL.MAX_ITEMS - list.items.length)); saveList(); } else { me.adds.push(...fresh.slice(0, 30 - me.adds.length)); saveMe(); }
    box.value = ''; paint(); toast('Added. Everyone can see it now');
  } }, box, el('button', { className: 'main' }, 'Add'));
  const cards = el('div', { className: 'cards' }), extra = el('div'), empty = el('p', { className: 'lead' }, 'Nothing here yet. Add the first one above.');
  const name = el('input', { id: 'name', placeholder: 'Your name', ariaLabel: 'Your name', maxLength: 40, autocomplete: 'given-name', value: me.name, oninput: e => { me.name = e.target.value.trim(); store.set('name', me.name); if (mine) { list.from = me.name; saveList(); } saveMe(); paint(); } });

  const crowd = () => [...people.values()], all = () => SL.everything(list, [me, ...crowd()]);
  const made = new Map(); // link -> its card, so typing is never interrupted by someone else's change
  function card(i) {
    const k = SL.mark(i.url), c = el('article', { className: 'card' }), who = el('div', { className: 'who' }), said = el('div'), facts = el('p', { className: 'facts' }), nm = el('a', { className: 'name', href: i.url, target: '_blank', rel: 'noopener noreferrer' });
    const price = el('div'), pic = el('div'), by = el('p', { className: 'facts' });
    const btns = ['y', 'm', 'n'].map(v => el('button', { 'data-k': v, type: 'button', onclick: () => { me.votes[k] === v ? delete me.votes[k] : me.votes[k] = v; saveMe(); paint(); if (!me.name && !name.dataset.asked) { name.dataset.asked = 1; name.focus(); toast('Add your name so they know it was you'); } } }, WORD[v]));
    const off = el('button', { className: 'off', type: 'button', onclick: () => {
      if (mine) { list.items = list.items.filter(x => x.url !== i.url); list.hide = [...(list.hide || []).filter(h => h !== k), k]; saveList(); } else { me.adds = me.adds.filter(x => x.url !== i.url); saveMe(); }
      paint();
    } }, 'Take off');
    c.append(pic, el('div', { className: 'in' }, price, nm, facts, by, said, who, el('div', { className: 'votes', role: 'group', ariaLabel: `Your pick for ${i.name}` }, btns),
      el('input', { placeholder: 'Add a note', ariaLabel: `Your note on ${i.name}`, maxLength: 300, value: me.notes[k] || '', oninput: e => { me.notes[k] = e.target.value; saveMe(); } }), off));
    let was = '';
    return { c, update(i) {
      const now = JSON.stringify(i);
      if (now !== was) { was = now; pic.replaceChildren(picture(i)); price.replaceChildren(priceLine(i)); nm.textContent = i.name; facts.textContent = SL.facts({ ...i, price: '' }).join(' · '); by.textContent = i.by ? `Added by ${i.by}` : ''; }
      btns.forEach(b => b.setAttribute('aria-pressed', b.dataset.k === me.votes[k]));
      who.replaceChildren(...crowd().filter(p => p.votes[k]).map(p => el('span', { className: p.votes[k] }, `${p.name}: ${WORD[p.votes[k]].toLowerCase()}`)));
      const notes = i.note ? [el('p', { className: 'said' }, i.note)] : [];
      said.replaceChildren(...notes, ...crowd().filter(p => p.notes[k]).map(p => el('p', { className: 'said' }, `${p.name}: ${p.notes[k]}`)));
      off.hidden = !(mine || me.adds.some(a => a.url === i.url));
    } };
  }
  let lastExtra = '';
  function paint() {
    if (!list) return;
    const items = all(), pick = m => items.map(i => m.votes[SL.mark(i.url)]);
    if (!mine) title.textContent = list.title; document.title = list.title;
    const others = crowd().filter(p => p.name !== me.name).map(p => p.name), from = list.from && list.from !== me.name && !others.includes(list.from) ? [list.from] : [];
    const here = [...new Set([...from, ...others])];
    lead.textContent = here.length ? `${names(['You', ...here])} are on this page. Anything anyone adds or picks shows up right away.` : 'Anything you add or pick shows up for everyone on this page right away.';
    const got = pick(me).filter(Boolean).length; done.textContent = `${got} of ${items.length}`; fill.style.width = `${items.length ? got / items.length * 100 : 0}%`;
    const score = items.map(i => { const v = [me, ...crowd()].map(p => p.votes[SL.mark(i.url)]), n = x => v.filter(y => y === x).length; return { i, s: n('y') * 1000 - n('n') * 30 + n('m'), y: n('y') }; }).sort((a, b) => b.s - a.s);
    front.textContent = !score[0]?.y ? '' : score[1] && score[1].s === score[0].s ? "It's a tie at the top" : `${score[0].i.name} is out front with ${count(score[0].y, 'yes').replace('yess', 'yes')}`;
    const want = items.map(i => { let m = made.get(i.url); if (!m) made.set(i.url, m = card(i)); m.update(i); return m.c; });
    for (const [u, m] of made) if (!want.includes(m.c)) { m.c.remove(); made.delete(u); }
    want.forEach((c, n) => { if (cards.children[n] !== c) cards.insertBefore(c, cards.children[n] || null); });
    empty.hidden = items.length > 0;
    const sig = JSON.stringify(items); if (sig !== lastExtra) { lastExtra = sig; extra.replaceChildren(compare(items), places(items)); }
  }
  function show() {
    app.replaceChildren(brand(), title, lead,
      el('div', { className: 'glass prog' }, el('div', {}, el('span', {}, 'Your picks'), done), front, el('div', { className: 'track' }, fill)),
      adder, empty, cards, extra, el('p', { className: 'hint' }, el('a', { href: HOME }, 'Start your own page')),
      el('div', { className: 'bar' }, el('div', {}, status, name, el('button', { onclick: () => { if (mine && !listAt) sendList(); invite(list.title, url); } }, 'Invite'))));
    paint(); paintStatus();
  }
  const keepPeople = later(() => store.set('p:' + code, Object.fromEntries([...people].slice(0, 100).map(([k, v]) => [k, SL.packPerson(v)]))), 800);

  if (list) show(); else message('Loading…', '');
  const slow = setTimeout(() => { if (!list) message("Can't load this page yet", "Still trying. Check your internet, and if it keeps happening ask them for the link again."); }, 9000);
  live = Mail.watch([code], async ev => {
    if (ev.type === 'person') {
      if (ev.who === myId) return; const old = people.get(ev.who), p = SL.readPerson(ev.data);
      if (!old && people.size >= 100) return; people.set(ev.who, p); keepPeople();
      if (list && !first) { const n = p.adds.find(a => !old?.adds.some(o => o.url === a.url)); if (n) toast(`${p.name} added ${n.name}`); }
      return paint();
    }
    if (mine) { if (ev.at > listAt) store.set('at:' + code, listAt = ev.at); return; }
    const next = await SL.decodeList(ev.text); clearTimeout(slow);
    if (next.gone) { live?.stop(); store.set('c:' + code, null); return message('This page was taken down', 'Whoever made it deleted it.'); }
    const had = list && new Set(list.items.map(i => i.url)), fresh = had && !first ? next.items.filter(i => !had.has(i.url)) : [], started = !!list;
    list = next; store.set('c:' + code, next);
    if (!started) show(); else paint();
    if (fresh.length) toast(`${next.from || 'Someone'} added ${fresh.length > 1 ? count(fresh.length, 'option') : fresh[0].name}`);
  }, paintStatus);
  setTimeout(() => { first = false; }, 3000);
  if (mine && !listAt) sendList();
}

/* Start a page, or go back to one */
function home() {
  document.title = 'Shortlist';
  const lists = store.get('lists', []);
  const title = el('input', { id: 'title', placeholder: 'Homes in Greenwood', maxLength: 100, autocomplete: 'off' }), who = el('input', { id: 'from', maxLength: 40, value: store.get('name', ''), autocomplete: 'given-name' });
  const box = el('textarea', { id: 'links', placeholder: 'Paste links, or type options one per line' });
  app.replaceChildren(brand(), el('h1', {}, 'Pick it together, live.'),
    el('p', { className: 'lead' }, 'Put your options on one page and invite people once. Whatever anyone adds or picks shows up for everybody right away. Nobody signs up for anything.'),
    el('div', { className: 'two' },
      el('form', { className: 'glass', onsubmit: e => {
        e.preventDefault(); store.set('name', who.value.trim());
        const l = SL.clean({ id: SL.newId(), title: title.value.trim() || 'My page', from: who.value.trim(), items: SL.fromText(box.value) });
        store.set('lists', [l, ...store.get('lists', [])].slice(0, 50)); location.hash = Mail.codeFor(myKey(), l.id);
      } }, el('label', {}, 'What are you picking?', title), el('label', {}, 'Your name', who), el('label', {}, 'First few options', box), el('button', { className: 'main' }, 'Start the page')),
      el('section', {}, el('h2', {}, 'Your pages'), lists.length ? lists.map(l => el('a', { className: 'item go-to', href: '#' + Mail.codeFor(myKey(), l.id) }, el('b', {}, l.title || 'My page'), el('small', {}, count(l.items.length, 'option')))) : el('p', { className: 'lead' }, 'Pages you start show up here.'))));
}

/* Your own phone, after scanning the code from the extension */
function textIt(code, to) {
  const ios = /iPhone|iPad|Macintosh/.test(navigator.userAgent), body = `Pick with me: ${HOME}#${code}`;
  app.replaceChildren(brand(), el('h1', {}, 'Invite them'), el('p', { className: 'lead' }, `One text${to.length ? ` to ${to.join(', ')}` : ''} and they're on the page for good. Press send once Messages opens.`),
    el('div', { className: 'stack' }, el('a', { className: 'go', href: SL.smsLink(to, body, ios) }, 'Open in Messages'), el('a', { className: 'btn', href: '#' + code }, 'Open the page myself')));
}

function route() {
  live?.stop(); live = null;
  const page = location.hash.match(/^#([\w-]{20})$/), text = location.hash.match(/^#t=([\w-]{20})((?:\.p?\d{7,15})*)$/);
  if (page) return board(page[1]);
  if (text) return textIt(text[1], text[2].split('.').slice(1).map(n => n.replace('p', '+')));
  if (/^#[lras]=/.test(location.hash)) return message('This is an old link', 'Pages are live now. Ask them for a new invite.');
  home();
}
addEventListener('hashchange', route); route();

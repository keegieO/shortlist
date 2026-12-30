'use strict';
const app = document.getElementById('app');
const HOME = globalThis.SHARE_PAGE || location.origin + location.pathname;
const WORD = { y: 'Yes', m: 'Maybe', n: 'No' };

// Everything from a link is put on the page as text, never as HTML.
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(x => x || x === 0)); return e;
}
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('sl:' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sl:' + k, JSON.stringify(v)); } catch {} }
};
let toastTimer;
function toast(t) { const b = document.getElementById('toast'); b.textContent = t; b.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => b.classList.remove('on'), 2600); }
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { const t = el('textarea', { value: text, readOnly: true, ariaLabel: 'Copy this text' }); app.append(t); t.select(); toast('Press copy on the text below'); }
}
async function send(text, msg) {
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  copy(text, msg);
}
function myKey() { let k = store.get('me'); if (!k) store.set('me', k = Mail.newKey()); return k; }
const brand = () => el('a', { className: 'brand', href: HOME }, el('img', { src: 'icon.png', alt: '' }), 'Shortlist');
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function picture(i) {
  const label = () => el('span', {}, SL.isTyped(i) ? i.name : SL.siteOf(i.url).name);
  const a = el('a', { className: 'pic', href: i.url, target: '_blank', rel: 'noopener noreferrer', ariaLabel: `Open ${i.name}` });
  a.append(i.img ? el('img', { src: i.img, alt: '', loading: 'lazy', onerror: e => e.target.replaceWith(label()) }) : label());
  return a;
}
// "Down $10,000" when the price changed since it was first saved
function priceLine(i) {
  if (!i.price) return null;
  const gap = i.was ? SL.num(i.price) - SL.num(i.was) : 0;
  return el('div', { className: 'price' }, i.price, gap ? el('span', { className: gap > 0 ? 'tag up' : 'tag' }, `${gap > 0 ? 'Up' : 'Down'} ${i.price.match(/^\D*/)[0]}${Math.abs(gap).toLocaleString('en-US')}`) : '');
}
function places(items) {
  const at = items.filter(SL.isPlace); if (!at.length) return '';
  return el('p', { className: 'maps' }, el('a', { className: 'btn', href: SL.mapLink(at), target: '_blank', rel: 'noopener noreferrer' }, at.length > 1 ? `See ${at.length > 10 ? 'the first 10' : 'them all'} on a map` : 'See it on a map'));
}
function compare(items) {
  const cols = SL.FACTS.filter(([k]) => items.filter(i => i[k]).length > 1);
  if (items.length < 2 || !cols.length) return null;
  const best = {};
  for (const [k] of cols) {
    const v = items.map(i => SL.num(i[k])).filter(n => !isNaN(n));
    const b = k === 'price' || k === 'miles' ? Math.min(...v) : Math.max(...v);
    if (new Set(v).size > 1) best[k] = b;
  }
  return el('section', {}, el('h2', {}, 'Side by side'),
    el('div', { className: 'glass scroll', tabIndex: 0 }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Option'), cols.map(c => el('th', {}, c[1])))),
      el('tbody', {}, items.map(i => el('tr', {}, el('th', { scope: 'row' }, i.name),
        cols.map(([k]) => el('td', {}, i[k] ? (SL.num(i[k]) === best[k] ? el('b', {}, i[k]) : i[k]) : '–'))))))),
    el('p', { className: 'hint' }, 'Highlighted: lowest price or miles, and the most of everything else. Details came from the listing when it was saved, so check the listing before you count on them.'));
}

/* What the other person sees */
function showList(list) {
  view++;
  const key = 'v:' + list.id, me = store.get(key, { votes: {}, notes: {} });
  document.title = list.title;
  const done = el('b'), left = el('span'), fill = el('i');
  const update = () => { const n = list.items.filter(i => me.votes[i.url]).length; const total = list.items.length; done.textContent = `${n} of ${total}`; left.textContent = n === total ? 'All done. Send them back' : `${total - n} left to go`; fill.style.width = `${n / total * 100}%`; sendBtn.disabled = !n; store.set(key, me); };
  const name = el('input', { id: 'name', placeholder: 'Your name', ariaLabel: 'Your name', maxLength: 40, autocomplete: 'given-name', value: store.get('name', '') });
  const sendBtn = el('button', { className: 'main', onclick: async () => {
    if (!name.value.trim()) { name.focus(); return toast('Add your name so they know who picked'); }
    store.set('name', name.value.trim());
    let voter = store.get('voter'); if (!voter) store.set('voter', voter = SL.newId());
    const at = m => Object.fromEntries(list.items.map((i, n) => [n, m[i.url]]));
    const code = await SL.encodeReply(list, { voter, name: name.value.trim(), votes: at(me.votes), notes: at(me.notes) });
    const lines = ['y', 'm', 'n'].map(k => { const a = list.items.filter(i => me.votes[i.url] === k); return a.length ? `${WORD[k]}:\n` + a.map(i => `- ${i.name}${me.notes[i.url] ? ` (${me.notes[i.url]})` : ''}`).join('\n') : ''; }).filter(Boolean);
    const text = `My picks from "${list.title}"\n\n${lines.join('\n\n')}\n\nAdd to the tally: ${HOME}#r=${code}`;
    if (!list.key) return send(text, 'Copied. Paste it back to them.');
    sendBtn.disabled = true; sendBtn.textContent = 'Sending…';
    let priv = store.get('k:' + list.id); if (!priv) store.set('k:' + list.id, priv = Mail.newKey());
    let ok = 0; try { ok = await Mail.send(list.key, priv, list.id, SL.packVotes(list, { voter, name: name.value.trim(), votes: me.votes, notes: me.notes })); } catch {}
    showSent(list, text, ok);
  } }, 'Send my picks');

  const card = i => {
    const nm = el('a', { className: 'name', href: i.url, target: '_blank', rel: 'noopener noreferrer' }, i.name);
    const c = el('article', { className: 'card' });
    const btns = ['y', 'm', 'n'].map(k => el('button', { 'data-k': k, onclick: () => { me.votes[i.url] === k ? delete me.votes[i.url] : me.votes[i.url] = k; paint(); update(); } }, WORD[k]));
    const paint = () => {
      const v = me.votes[i.url] || ''; c.dataset.v = v;
      btns.forEach(b => b.setAttribute('aria-pressed', b.dataset.k === v));
    };
    const pic = picture(i); if (i.img) pic.append(el('em', {}, SL.siteOf(i.url).name));
    c.append(pic, el('div', { className: 'in' },
      priceLine(i), nm,
      el('p', { className: 'facts' }, SL.facts({ ...i, price: '' }).join(' · ')),
      i.note && el('p', { className: 'said' }, i.note),
      el('div', { className: 'votes', role: 'group', ariaLabel: `Your pick for ${i.name}` }, btns),
      el('input', { placeholder: 'Add a note (optional)', ariaLabel: `Note on ${i.name}`, maxLength: 300, value: me.notes[i.url] || '', oninput: e => { me.notes[i.url] = e.target.value; store.set(key, me); } })));
    paint(); return c;
  };
  app.replaceChildren(el('h1', {}, list.title),
    el('p', { className: 'lead' }, `${list.from ? `${list.from} sent you` : 'Here are'} ${count(list.items.length, 'option')}. Tap yes, maybe or no on each one, then send your picks back.`),
    el('div', { className: 'glass prog' }, el('div', {}, el('span', {}, 'Your picks'), done), left, el('div', { className: 'track' }, fill)),
    el('div', { className: 'cards' }, list.items.map(card)), compare(list.items) || '', places(list.items),
    el('p', { className: 'hint' }, el('a', { href: HOME }, 'Make your own list')),
    el('div', { className: 'bar' }, el('div', {}, name, sendBtn)));
  update();
}

function showSent(list, text, ok) {
  const who = list.from || 'them'; document.title = ok ? 'Sent' : 'One more step';
  app.replaceChildren(el('h1', {}, ok ? `Sent to ${who}` : 'One more step'),
    el('p', { className: 'lead' }, ok ? 'Your picks are on the way. Changed your mind? Go back, fix it and send again.' : `Your picks couldn't go through on their own. Text them to ${who} instead.`),
    el('div', { className: 'stack' }, !ok && el('button', { className: 'main', onclick: () => send(text, 'Copied. Paste it back to them.') }, 'Text my picks'),
      el('button', { onclick: () => showList(list) }, 'Change my picks')),
    el('section', { className: 'glass' }, el('h2', { className: 'top' }, 'Got something to pick yourself?'), el('p', {}, 'Homes, cars, trips, dinner. Put your options in a list, send it, and get a yes or no back. Free, no sign up.'),
      el('button', { className: 'main', onclick: () => { location.href = HOME; } }, 'Make your own list')));
  scrollTo(0, 0);
}

/* Your own phone, after scanning the code from the extension */
async function showText({ list, to, link }) {
  document.title = 'Text this list';
  const body = `${list.title}: ${link || `${HOME}#l=${await SL.encodeList(list)}`}`, ios = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  app.replaceChildren(brand(), el('h1', {}, list.title),
    el('p', { className: 'lead' }, `${count(list.items.length, 'link')} ready to go${to.length ? ` to ${to.join(', ')}` : ''}. Press send once Messages opens.`),
    el('div', { className: 'stack' }, el('a', { className: 'go', href: SL.smsLink(to, body, ios) }, 'Open in Messages'),
      navigator.share && el('button', { onclick: () => navigator.share({ text: body }).catch(() => {}) }, 'Send another way'),
      el('button', { onclick: () => copy(body, 'Copied') }, 'Copy message')),
    el('div', { className: 'glass' }, list.items.map(i => el('p', { className: 'peek' }, i.name, el('span', {}, i.price || '')))));
}

/* What comes back */
function saveReply({ list, reply }) {
  const by = o => Object.fromEntries(Object.entries(o).map(([u, v]) => [SL.mark(u), v]));
  keep(list, { ...reply, votes: by(reply.votes), notes: by(reply.notes) });
}
function keep(list, r) { const all = store.get('r:' + list.id, {}); if (!all[r.voter] && Object.keys(all).length >= 100) return; all[r.voter] = r; globalThis.SHORTLIST_KEEP?.(list, r); store.set('r:' + list.id, all); }
// Lists made in this browser pick up their answers by themselves. Returns true if something changed.
async function collect(list) {
  if (globalThis.SHORTLIST_COLLECT) return SHORTLIST_COLLECT(list);
  if (!list.key || list.key !== Mail.pub(myKey())) return false;
  const before = JSON.stringify(store.get('r:' + list.id, {}));
  for (const a of (await Mail.fetch(myKey())).answers) { const r = a.data?.l === list.id && SL.readVotes(a.data); if (r) keep(list, r); }
  return before !== JSON.stringify(store.get('r:' + list.id, {}));
}
let view = 0;
function showAnswers(list, checked) {
  const mine = ++view; let looks = 0;
  document.title = `Answers: ${list.title}`;
  const replies = Object.values(store.get('r:' + list.id, {}));
  const rows = list.items.map(i => {
    const t = SL.mark(i.url), n = k => replies.filter(r => r.votes[t] === k).length;
    return { i, t, y: n('y'), m: n('m'), n: n('n') };
  }).sort((a, b) => b.y - a.y || a.n - b.n || b.m - a.m);
  const top = rows[0], tied = top ? rows.filter(r => r.y === top.y && r.n === top.n && r.m === top.m).length : 0;
  const paste = el('textarea', { id: 'reply', placeholder: 'Paste the message they sent back', ariaLabel: 'Reply to add' });
  const add = async () => {
    const codes = [...paste.value.matchAll(/#r=([\w-]+)/g)].map(m => m[1]); let ok = 0;
    for (const c of codes) { try { const d = await SL.decodeReply(c); if (d.list.id === list.id) { saveReply(d); ok++; } } catch {} }
    if (ok) { showAnswers(list, true); toast(`Added ${count(ok, 'answer')}`); } else toast(codes.length ? "That answer is for a different list, or part of it is missing" : 'No answer link in there');
  };
  const lead = !replies.length ? 'No answers yet. They show up here on their own.'
    : `${count(replies.length, 'person').replace('persons', 'people')} answered. ` + (!top.y ? 'Nothing has a yes yet.' : tied > 1 ? `It's a ${tied}-way tie at the top.` : `${top.i.name} is out front.`);
  app.replaceChildren(brand(), el('h1', {}, list.title), el('p', { className: 'lead' }, lead),
    replies.length ? el('ol', { className: 'rank' }, rows.map(r => el('li', { className: 'glass' }, picture(r.i),
      el('div', {}, el('a', { className: 'name', href: r.i.url, target: '_blank', rel: 'noopener noreferrer' }, r.i.name), el('p', { className: 'facts' }, SL.facts(r.i).join(' · '))),
      el('div', { className: 'score' }, `${r.y}/${replies.length}`, el('small', {}, 'said yes')),
      el('div', { className: 'more' },
        el('div', { className: 'who' }, replies.filter(p => p.votes[r.t]).map(p => el('span', { className: p.votes[r.t] }, `${p.name}: ${WORD[p.votes[r.t]].toLowerCase()}`))),
        replies.filter(p => p.notes[r.t]).map(p => el('p', { className: 'said' }, `${p.name}: ${p.notes[r.t]}`)))))) : '',
    el('details', {}, el('summary', {}, 'Got an answer by text instead?'), paste, el('br'), el('button', { className: 'main', onclick: add }, 'Add it')),
    el('p', { className: 'hint' }, 'Answers are kept in this browser only.'));
  // Keeps looking while the page is open, so answers just show up.
  const look = async () => {
    if (mine !== view) return;
    if (!document.hidden) { const fresh = await collect(list).catch(() => false); if (mine !== view) return; if (fresh && !paste.value) return showAnswers(list, true); looks++; }
    setTimeout(look, looks < 20 ? 15000 : 60000);
  };
  setTimeout(look, checked ? 15000 : 0);
}

/* Make a list without the extension (works on a phone) */
function showHome(editId) {
  document.title = 'Shortlist';
  const lists = store.get('lists', []);
  let list = lists.find(l => l.id === editId) || { id: SL.newId(), title: '', from: store.get('name', ''), items: [] };
  let later; const save = () => { const a = store.get('lists', []).filter(l => l.id !== list.id); if (list.items.length) a.unshift(list); store.set('lists', a.slice(0, 50)); clearTimeout(later); if (store.get('sent:' + list.id)) later = setTimeout(upload, 1500); };
  const title = el('input', { id: 'title', placeholder: 'Homes in Greenwood', maxLength: 100, value: list.title, oninput: e => { list.title = e.target.value; save(); } });
  const from = el('input', { id: 'from', maxLength: 40, value: list.from, oninput: e => { list.from = e.target.value; store.set('name', e.target.value); save(); } });
  const box = el('textarea', { id: 'links', placeholder: 'Paste links, or type options one per line' });
  const live = el('p', { className: 'live', role: 'status', hidden: true });
  const showLive = (t, ok) => { const u = `${HOME}#${Mail.codeFor(myKey(), list.id)}`; live.hidden = false; live.replaceChildren(t, ok ? ' ' : '', ok ? el('a', { href: u, target: '_blank', rel: 'noopener' }, u.replace('https://', '')) : ''); };
  const empty = el('p', { className: 'lead' }, 'Your links show up here once you add them.'), items = el('div'), acts = el('div', { className: 'row' });
  const out = () => SL.clean({ ...list, key: Mail.pub(myKey()) });
  // Once a list is sent, changes go to the same link.
  const upload = async () => { const text = await SL.encodeList(out()), last = store.get('up:' + list.id, { at: 0 }); if (last.text === text) return true; const r = await Mail.publish(myKey(), list.id, text, last.at).catch(() => ({ ok: 0 })); if (r.ok) store.set('up:' + list.id, { at: r.at, text }); return r.ok > 0; };
  if (store.get('sent:' + list.id) && store.get('up:' + list.id)) showLive('Live at', true);
  const paint = () => {
    items.replaceChildren(...list.items.map((i, n) => el('div', { className: 'item' },
      el('input', { value: i.name, ariaLabel: `Name for link ${n + 1}`, maxLength: 140, oninput: e => { i.name = e.target.value; save(); } }),
      el('button', { onclick: () => { list.items.splice(n, 1); save(); paint(); }, ariaLabel: `Remove ${i.name}` }, 'Remove'),
      el('small', {}, i.url))));
    acts.hidden = !(empty.hidden = list.items.length > 0);
  };
  const add = () => {
    const have = new Set(list.items.map(i => i.url)), found = SL.fromText(box.value), fresh = found.filter(i => !have.has(i.url)).slice(0, SL.MAX_ITEMS - list.items.length);
    if (!fresh.length) return toast(found.length ? 'Those are already in the list, or the list is full' : 'Paste a link or type something first');
    list.items.push(...fresh); box.value = ''; save(); paint(); toast(`Added ${count(fresh.length, 'option')}`);
  };
  acts.append(
    el('button', { className: 'main', onclick: () => {
      // The link is ready right away; the list goes online at the same time.
      send(`${out().title}: ${HOME}#${Mail.codeFor(myKey(), list.id)}`, 'Copied. Paste it to whoever needs to pick.');
      store.set('sent:' + list.id, 1); showLive('Putting it online…');
      upload().then(ok => showLive(ok ? 'Live at' : "That didn't go online. Check your internet and hit Send again.", ok));
    } }, 'Send as a page'),
    el('button', { onclick: () => copy(SL.asText(out()), 'Copied the whole list') }, 'Copy names and links'),
    el('button', { onclick: () => copy(SL.asLinks(out()), `Copied ${count(list.items.length, 'link')}`) }, 'Copy links only'),
    el('button', { onclick: () => showAnswers(out()) }, 'See answers'));
  const others = lists.filter(l => l.id !== list.id);
  app.replaceChildren(brand(), el('h1', {}, 'Send options. Get an answer.'),
    el('p', { className: 'lead' }, 'Put your links in one list and send it. They tap yes, maybe or no and send it back. Nobody signs up for anything.'),
    el('div', { className: 'two' },
      el('section', { className: 'glass' }, el('label', {}, 'What are they picking?', title), el('label', {}, 'Your name', from), el('label', {}, 'Links or ideas', box), el('button', { onclick: add, className: 'main' }, 'Add')),
      el('section', {}, el('h2', {}, 'Your list'), empty, items, acts, live)),
    others.length ? el('section', {}, el('h2', {}, 'Saved lists'), others.map(l => el('div', { className: 'item' }, el('b', {}, `${l.title || 'My list'} (${l.items.length})`), el('button', { onclick: () => showHome(l.id) }, 'Open')))) : '',
    el('p', { className: 'hint' }, 'Lists are kept in this browser. When you send one, a locked copy goes online that only opens with your link. Change the list and the same link updates.'));
  paint();
}

// Opens a short link. Falls back to the last copy this browser saw.
async function open(code, then) {
  app.replaceChildren(el('h1', {}, 'Loading…'));
  let got = null; for (let i = 0; i < 2 && !got; i++) got = await Mail.load(code).catch(() => null);
  if (location.hash.indexOf(code) < 0) return;
  if (got) store.set('c:' + code, got); else got = store.get('c:' + code);
  if (!got) return app.replaceChildren(brand(), el('h1', {}, "Can't load this list"), el('p', { className: 'lead' }, "Check your internet and try again. If it keeps happening, ask them to send it again."), el('button', { className: 'main', onclick: () => open(code, then) }, 'Try again'));
  const list = { ...await SL.decodeList(got.text), key: got.owner };
  if (!list.items.length) return app.replaceChildren(brand(), el('h1', {}, 'This list was taken down'), el('p', { className: 'lead' }, 'Whoever sent it deleted it.'));
  await then(list);
  // Coming back to the page picks up anything they added since.
  const shown = got.text, mine = view;
  document.addEventListener('visibilitychange', async function again() {
    if (document.hidden) return; if (mine !== view) return document.removeEventListener('visibilitychange', again);
    const n = await Mail.load(code).catch(() => null);
    if (n && n.text !== shown && mine === view) { document.removeEventListener('visibilitychange', again); toast('They changed the list'); open(code, then); }
  });
}
async function route() {
  const short = location.hash.match(/^#([\w-]{20})$/), text = location.hash.match(/^#t=([\w-]{20})((?:\.p?\d{7,15})*)$/);
  if (short) return open(short[1], showList);
  if (text) return open(text[1], list => showText({ list, to: text[2].split('.').slice(1).map(n => n.replace('p', '+')), link: `${HOME}#${text[1]}` }));
  const m = location.hash.match(/^#([lras])=([\w-]+)/);
  if (!m) return showHome();
  try {
    if (m[1] === 'r') { const d = await SL.decodeReply(m[2]); saveReply(d); return showAnswers(d.list); }
    if (m[1] === 's') return await showText(await SL.decodeText(m[2]));
    const l = await SL.decodeList(m[2]); if (!l.items.length) throw 0;
    m[1] === 'l' ? showList(l) : showAnswers(l);
  } catch {
    app.replaceChildren(brand(), el('h1', {}, "This link didn't come through whole"), el('p', { className: 'lead' }, 'Part of it got cut off on the way. Ask them to send it again.'));
  }
}
if (!globalThis.SHORTLIST_EMBED) { addEventListener('hashchange', route); route(); }

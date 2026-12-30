'use strict';
const app = document.getElementById('app');
const HOME = location.origin + location.pathname;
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
const brand = () => el('a', { className: 'brand', href: HOME }, el('img', { src: 'icon.png', alt: '' }), 'Shortlist');
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function picture(i) {
  const label = () => el('span', {}, SL.siteOf(i.url).name);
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
    send(`My picks from "${list.title}"\n\n${lines.join('\n\n')}\n\nAdd to the tally: ${HOME}#r=${code}`, 'Copied. Paste it back to them.');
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
    el('div', { className: 'cards' }, list.items.map(card)), compare(list.items) || '',
    el('p', { className: 'hint' }, el('a', { href: HOME }, 'Make your own list')),
    el('div', { className: 'bar' }, el('div', {}, name, sendBtn)));
  update();
}

/* Your own phone, after scanning the code from the extension */
async function showText({ list, to }) {
  document.title = 'Text this list';
  const body = `${list.title}: ${HOME}#l=${await SL.encodeList(list)}`, ios = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  app.replaceChildren(brand(), el('h1', {}, list.title),
    el('p', { className: 'lead' }, `${count(list.items.length, 'link')} ready to go${to.length ? ` to ${to.join(', ')}` : ''}. Press send once Messages opens.`),
    el('div', { className: 'stack' }, el('a', { className: 'go', href: SL.smsLink(to, body, ios) }, 'Open in Messages'),
      navigator.share && el('button', { onclick: () => navigator.share({ text: body }).catch(() => {}) }, 'Send another way'),
      el('button', { onclick: () => copy(body, 'Copied') }, 'Copy message')),
    el('div', { className: 'glass' }, list.items.map(i => el('p', { className: 'peek' }, i.name, el('span', {}, i.price || '')))));
}

/* What comes back */
function saveReply({ list, reply }) {
  const all = store.get('r:' + list.id, {}); all[reply.voter] = reply; store.set('r:' + list.id, all);
}
function showAnswers(list) {
  document.title = `Answers: ${list.title}`;
  const replies = Object.values(store.get('r:' + list.id, {}));
  const rows = list.items.map(i => {
    const got = replies.filter(r => r.votes[i.url]), n = k => got.filter(r => r.votes[i.url] === k).length;
    return { i, y: n('y'), m: n('m'), n: n('n') };
  }).sort((a, b) => b.y - a.y || a.n - b.n || b.m - a.m);
  const top = rows[0], tied = top ? rows.filter(r => r.y === top.y && r.n === top.n && r.m === top.m).length : 0;
  const paste = el('textarea', { id: 'reply', placeholder: 'Paste the message they sent back', ariaLabel: 'Reply to add' });
  const add = async () => {
    const codes = [...paste.value.matchAll(/#r=([\w-]+)/g)].map(m => m[1]); let ok = 0;
    for (const c of codes) { try { const d = await SL.decodeReply(c); if (d.list.id === list.id) { saveReply(d); ok++; } } catch {} }
    if (ok) { showAnswers(list); toast(`Added ${count(ok, 'answer')}`); } else toast(codes.length ? "That answer is for a different list, or part of it is missing" : 'No answer link in there');
  };
  const lead = !replies.length ? 'No answers yet. When someone sends their picks back, open the link in their message or paste it below.'
    : `${count(replies.length, 'person').replace('persons', 'people')} answered. ` + (!top.y ? 'Nothing has a yes yet.' : tied > 1 ? `It's a ${tied}-way tie at the top.` : `${top.i.name} is out front.`);
  app.replaceChildren(brand(), el('h1', {}, list.title), el('p', { className: 'lead' }, lead),
    replies.length ? el('ol', { className: 'rank' }, rows.map(r => el('li', { className: 'glass' }, picture(r.i),
      el('div', {}, el('a', { className: 'name', href: r.i.url, target: '_blank', rel: 'noopener noreferrer' }, r.i.name), el('p', { className: 'facts' }, SL.facts(r.i).join(' · '))),
      el('div', { className: 'score' }, `${r.y}/${replies.length}`, el('small', {}, 'said yes')),
      el('div', { className: 'more' },
        el('div', { className: 'who' }, replies.filter(p => p.votes[r.i.url]).map(p => el('span', { className: p.votes[r.i.url] }, `${p.name}: ${WORD[p.votes[r.i.url]].toLowerCase()}`))),
        replies.filter(p => p.notes[r.i.url]).map(p => el('p', { className: 'said' }, `${p.name}: ${p.notes[r.i.url]}`)))))) : '',
    el('h2', {}, 'Add another answer'), paste, el('br'), el('button', { className: 'main', onclick: add }, 'Add it'),
    el('p', { className: 'hint' }, 'Answers are kept in this browser only, so open them all on the same device.'));
}

/* Make a list without the extension (works on a phone) */
function showHome(editId) {
  document.title = 'Shortlist';
  const lists = store.get('lists', []);
  let list = lists.find(l => l.id === editId) || { id: SL.newId(), title: '', from: store.get('name', ''), items: [] };
  const save = () => { const a = store.get('lists', []).filter(l => l.id !== list.id); if (list.items.length) a.unshift(list); store.set('lists', a.slice(0, 50)); };
  const title = el('input', { id: 'title', placeholder: 'Homes in Greenwood', maxLength: 100, value: list.title, oninput: e => { list.title = e.target.value; save(); } });
  const from = el('input', { id: 'from', maxLength: 40, value: list.from, oninput: e => { list.from = e.target.value; store.set('name', e.target.value); save(); } });
  const box = el('textarea', { id: 'links', placeholder: 'Paste one link or a whole bunch' });
  const empty = el('p', { className: 'lead' }, 'Your links show up here once you add them.'), items = el('div'), acts = el('div', { className: 'row' });
  const out = () => SL.clean(list);
  const paint = () => {
    items.replaceChildren(...list.items.map((i, n) => el('div', { className: 'item' },
      el('input', { value: i.name, ariaLabel: `Name for link ${n + 1}`, maxLength: 140, oninput: e => { i.name = e.target.value; save(); } }),
      el('button', { onclick: () => { list.items.splice(n, 1); save(); paint(); }, ariaLabel: `Remove ${i.name}` }, 'Remove'),
      el('small', {}, i.url))));
    acts.hidden = !(empty.hidden = list.items.length > 0);
  };
  const add = () => {
    const have = new Set(list.items.map(i => i.url)), found = SL.findUrls(box.value), fresh = found.filter(u => !have.has(u)).slice(0, SL.MAX_ITEMS - list.items.length);
    if (!fresh.length) return toast(found.length ? 'Those are already in the list, or the list is full' : 'No links in there. They should start with http');
    list.items.push(...fresh.map(url => ({ url, name: SL.nameFromUrl(url) }))); box.value = ''; save(); paint(); toast(`Added ${count(fresh.length, 'link')}`);
  };
  acts.append(
    el('button', { className: 'main', onclick: async () => send(`${out().title}: ${HOME}#l=${await SL.encodeList(out())}`, 'Copied. Paste it to whoever needs to pick.') }, 'Send as a page'),
    el('button', { onclick: () => copy(SL.asText(out()), 'Copied the whole list') }, 'Copy names and links'),
    el('button', { onclick: () => copy(SL.asLinks(out()), `Copied ${count(list.items.length, 'link')}`) }, 'Copy links only'),
    el('button', { onclick: () => showAnswers(out()) }, 'See answers'));
  const others = lists.filter(l => l.id !== list.id);
  app.replaceChildren(brand(), el('h1', {}, 'Send options. Get an answer.'),
    el('p', { className: 'lead' }, 'Put your links in one list and send it. They tap yes, maybe or no and send it back. Nobody signs up for anything.'),
    el('div', { className: 'two' },
      el('section', { className: 'glass' }, el('label', {}, 'What are they picking?', title), el('label', {}, 'Your name', from), el('label', {}, 'Links', box), el('button', { onclick: add, className: 'main' }, 'Add links')),
      el('section', {}, el('h2', {}, 'Your list'), empty, items, acts)),
    others.length ? el('section', {}, el('h2', {}, 'Saved lists'), others.map(l => el('div', { className: 'item' }, el('b', {}, `${l.title || 'My list'} (${l.items.length})`), el('button', { onclick: () => showHome(l.id) }, 'Open')))) : '',
    el('p', { className: 'hint' }, 'Lists are kept in this browser. The list itself travels inside the link, so anyone who has the link can see it.'));
  paint();
}

async function route() {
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
addEventListener('hashchange', route); route();

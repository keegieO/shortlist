// Shared by the extension and the share page. Edit this copy (share-page/core.js), then copy it to extension/core.js.
(function (root) {
  const SITES = {
    'zillow.com': ['Zillow', 'home'], 'redfin.com': ['Redfin', 'home'], 'realtor.com': ['Realtor.com', 'home'],
    'trulia.com': ['Trulia', 'home'], 'homes.com': ['Homes.com', 'home'], 'apartments.com': ['Apartments.com', 'home'],
    'airbnb.com': ['Airbnb', 'stay'], 'vrbo.com': ['Vrbo', 'stay'], 'booking.com': ['Booking.com', 'stay'],
    'autotrader.com': ['Autotrader', 'car'], 'cars.com': ['Cars.com', 'car'], 'cargurus.com': ['CarGurus', 'car'],
    'carvana.com': ['Carvana', 'car'], 'carmax.com': ['CarMax', 'car'],
    'amazon.com': ['Amazon', ''], 'ebay.com': ['eBay', ''], 'etsy.com': ['Etsy', ''], 'walmart.com': ['Walmart', ''],
    'target.com': ['Target', ''], 'bestbuy.com': ['Best Buy', ''], 'ikea.com': ['IKEA', ''], 'wayfair.com': ['Wayfair', ''],
    'youtube.com': ['YouTube', ''], 'youtu.be': ['YouTube', ''], 'facebook.com': ['Facebook', ''],
    'indeed.com': ['Indeed', ''], 'linkedin.com': ['LinkedIn', ''], 'github.com': ['GitHub', ''], 'google.com': ['Google', '']
  };
  const FACTS = [['price', 'Price'], ['beds', 'Beds'], ['baths', 'Baths'], ['sqft', 'Sq ft'], ['miles', 'Miles'], ['year', 'Year']];
  const KEYS = ['url', 'name', 'img', 'price', 'was', 'beds', 'baths', 'sqft', 'miles', 'year', 'note'];
  const MAX_ITEMS = 60;

  function safeUrl(u) {
    try { const x = new URL(String(u)); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''; } catch { return ''; }
  }
  function cleanUrl(u) {
    const s = safeUrl(u); if (!s) return '';
    const x = new URL(s);
    for (const k of [...x.searchParams.keys()])
      if (/^(utm_.*|fbclid|gclid|msclkid|igshid|mc_eid|mc_cid|rtoken|_ga)$/i.test(k)) x.searchParams.delete(k);
    return x.href;
  }
  function siteOf(u) {
    let h = ''; try { h = new URL(u).hostname.replace(/^www\./, ''); } catch { return { name: '', host: '', kind: '' }; }
    const k = Object.keys(SITES).find(d => h === d || h.endsWith('.' + d));
    return k ? { name: SITES[k][0], host: h, kind: SITES[k][1] } : { name: h, host: h, kind: '' };
  }

  const words = s => { try { s = decodeURIComponent(s); } catch {} return s.replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim(); };
  // A readable name from the address alone, for when the page itself can't be read.
  function nameFromUrl(u) {
    let x; try { x = new URL(u); } catch { return ''; }
    const site = siteOf(u), p = x.pathname.split('/').filter(Boolean);
    let m;
    if (site.name === 'Zillow' && (m = x.pathname.match(/\/homedetails\/([^/]+)/))) return address(words(m[1]));
    if (site.name === 'Realtor.com' && (m = x.pathname.match(/detail\/([^/]+)/))) {
      const a = m[1].split('_').map(words); return a.length >= 4 ? `${a[0]}, ${a[1]}, ${a[2]} ${a[3]}` : words(m[1]);
    }
    if (site.name === 'Redfin' && p.length >= 3 && p[0].length === 2) return `${words(p[2]).replace(/ \d{5}$/, '')}, ${words(p[1])}, ${p[0]}`;
    if (site.name === 'Google' && x.searchParams.get('q')) return x.searchParams.get('q').slice(0, 140);
    const best = p.filter(s => /[a-z]{3}/i.test(s) && !/^(dp|gp|itm|ip|p|product|products|listing|rooms|item|watch|index\.\w+)$/i.test(s))
      .sort((a, b) => b.length - a.length)[0];
    const w = best ? words(best.replace(/\.(html?|php|aspx?)$/i, '')) : '';
    return w && /\s/.test(w) && w.length < 90 ? w[0].toUpperCase() + w.slice(1) : site.name;
  }
  // "123 Main St Greenwood IN 46143" -> "123 Main St Greenwood, IN 46143"
  const address = s => s.replace(/ ([A-Z]{2}) (\d{5})$/, ', $1 $2');

  const num = s => { const m = String(s ?? '').replace(/,/g, '').match(/\d+(\.\d+)?/); if (!m) return NaN; const k = /\d\s*k\b/i.test(s) ? 1e3 : /\d\s*m\b/i.test(s) ? 1e6 : 1; return +m[0] * k; };
  function money(n, cur) {
    n = num(n); if (!(n > 0)) return '';
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n); } catch { return '$' + n; }
  }

  // Runs INSIDE the page being saved, so it can't use anything outside itself.
  function readPage() {
    const meta = n => document.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.content || '';
    const only = q => { const a = document.querySelectorAll(q); return a.length === 1 ? (a[0].getAttribute('content') || a[0].textContent || '') : ''; };
    // When the page doesn't name a photo, use the biggest one on screen.
    const big = [...document.images].filter(i => /^https:/.test(i.currentSrc) && i.clientWidth >= 280 && i.clientHeight >= 160)
      .sort((x, y) => y.clientWidth * y.clientHeight - x.clientWidth * x.clientHeight)[0]?.currentSrc || '';
    return {
      url: location.href, title: document.title,
      ogUrl: meta('og:url') || document.querySelector('link[rel=canonical]')?.href || '',
      ogTitle: meta('og:title'), desc: [meta('og:description'), meta('description')].join(' \n '),
      img: meta('og:image') || meta('twitter:image'), big,
      metaPrice: meta('product:price:amount') || meta('og:price:amount'),
      cur: meta('product:price:currency') || meta('og:price:currency'),
      onePrice: only('[itemprop=price]') || only('[data-testid=price]'),
      ld: [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 12).map(s => s.textContent.slice(0, 200000))
    };
  }

  function ldPrice(list) {
    let out = null;
    const walk = (o, d) => {
      if (out || !o || typeof o !== 'object' || d > 8) return;
      if (Array.isArray(o)) return o.slice(0, 40).forEach(x => walk(x, d + 1));
      if (/ItemList|BreadcrumbList/.test(String(o['@type']))) return;
      const f = Array.isArray(o.offers) ? o.offers[0] : o.offers;
      const p = f && (f.price ?? f.lowPrice ?? f.priceSpecification?.price);
      if (p) { out = { p, c: f.priceCurrency }; return; }
      Object.values(o).forEach(x => walk(x, d + 1));
    };
    for (const t of list || []) { try { walk(JSON.parse(t), 0); } catch {} }
    return out;
  }

  // Turns what readPage() found into a saved item.
  function toItem(raw) {
    const url = cleanUrl(raw.url), site = siteOf(url), it = { url };
    // Sites like Zillow swap listings without reloading, leaving the last home's details behind. Don't trust those.
    const path = u => { try { return new URL(u, url).pathname.replace(/\/$/, ''); } catch { return ''; } };
    const zid = u => (path(u).match(/\d{6,}(?=_zpid)/) || [])[0];
    const fresh = !raw.ogUrl || path(raw.ogUrl) === path(url) || (zid(url) && zid(url) === zid(raw.ogUrl)) || site.kind === '';
    const text = fresh ? `${raw.ogTitle || ''} \n ${raw.title || ''} \n ${raw.desc || ''}` : '';
    let t = (fresh && raw.ogTitle) || raw.title || '';
    t = t.split(/\s+[|•·]\s+/)[0].replace(new RegExp(`\\s*[-–—:]\\s*${site.name.replace(/\W/g, '\\$&')}.*$`, 'i'), '').trim();
    const fromUrl = nameFromUrl(url);
    it.name = (site.kind === 'home' && /^\d/.test(fromUrl) && !/^\d/.test(t)) || !t || (!fresh && fromUrl !== site.name) ? fromUrl : t;
    it.name = it.name.slice(0, 140);
    it.img = [fresh && raw.img, raw.big].map(u => u ? safeUrl(u) : '').find(u => u.startsWith('https:') && u.length < 400);
    if (fresh) {
      
      const l = ldPrice(raw.ld);
      it.price = (l && money(l.p, l.c)) || money(raw.metaPrice, raw.cur) || money(raw.onePrice, raw.cur) ||
        (site.kind ? ((text.match(/\$\s?\d[\d,]*(?:\.\d+)?(?:\s?[KM]\b)?(?:\s?\/\s?mo)?/i) || [''])[0]) : '');
      const g = re => (text.match(re) || [])[1] || '';
      if (site.kind === 'home' || site.kind === 'stay') {
        it.beds = g(/(\d+(?:\.\d)?)[\s-]*(?:beds?|bds?|bedrooms?)\b/i);
        it.baths = g(/(\d+(?:\.\d)?)[\s-]*(?:baths?|ba|bathrooms?)\b/i);
        it.sqft = g(/(\d[\d,]{2,})\s*(?:sq\.?\s?ft|sqft|square[\s-]f(?:ee|oo)t)/i);
      }
      if (site.kind === 'car') { it.miles = g(/(\d[\d,]*)\s*(?:mi|miles)\b/i); it.year = g(/\b(19[5-9]\d|20[0-4]\d)\b/); }
    }
    for (const k in it) if (!it[k]) delete it[k];
    return it;
  }

  function findUrls(text) {
    const seen = new Set();
    return (String(text).match(/https?:\/\/[^\s<>"']+/gi) || []).map(u => cleanUrl(u.replace(/[).,;!?\]]+$/, '')))
      .filter(u => u && !seen.has(u) && seen.add(u));
  }

  // Links pasted in, or anything typed. Typed options point at a Google search so there's still something to tap.
  function fromText(text) {
    const urls = findUrls(text); if (urls.length) return urls.map(url => ({ url, name: nameFromUrl(url) }));
    return [...new Set(String(text).split('\n').map(t => t.trim().slice(0, 140)).filter(Boolean))].map(name => ({ url: 'https://www.google.com/search?q=' + encodeURIComponent(name), name }));
  }
  // A short stand-in for an address, so answers stay small.
  function mark(u) { let a = 0xdeadbeef, b = 0x41c6ce57; for (const c of u) { const k = c.codePointAt(0); a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }
  // One person's picks, notes and links they added, as they travel.
  const packPerson = m => ({ n: m.name || '', v: m.votes, t: m.notes, a: m.adds.map(row) });
  function readPerson(o) {
    const m = { name: String(o?.n || 'Guest').slice(0, 40), votes: {}, notes: {}, adds: [] };
    for (const [k, v] of Object.entries(o?.v || {}).slice(0, 300)) if (['y', 'm', 'n'].includes(v)) m.votes[k.slice(0, 20)] = v;
    for (const [k, v] of Object.entries(o?.t || {}).slice(0, 300)) if (typeof v === 'string' && v.trim()) m.notes[k.slice(0, 20)] = v.slice(0, 300);
    m.adds = clean({ items: (Array.isArray(o?.a) ? o.a : []).filter(Array.isArray).map(unrow) }).items.slice(0, 30);
    return m;
  }
  // Everything on the page: the owner's links, then what other people added that the owner hasn't taken off.
  function everything(list, people) {
    const seen = new Set(), hide = new Set(list.hide || []), out = [];
    const put = i => { const k = mark(i.url); if (!seen.has(k)) { seen.add(k); out.push(i); } };
    list.items.forEach(put);
    for (const m of people) for (const i of m.adds) if (!hide.has(mark(i.url))) put({ ...i, by: m.name });
    return out;
  }
  const isTyped = i => i.url.startsWith('https://www.google.com/search?q=');
  const isPlace = i => /^\d.*\b[A-Z]{2} \d{5}$/.test(i.name);
  const mapLink = items => 'https://www.google.com/maps/' + (items.length > 1 ? 'dir/' + items.slice(0, 10).map(i => encodeURIComponent(i.name)).join('/') : 'search/?api=1&query=' + encodeURIComponent(items[0].name));

  function clean(l) {
    const s = (v, n) => typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, n) : '';
    return {
      id: s(l.id, 40), title: s(l.title, 100) || 'My list', from: s(l.from, 40), hide: (Array.isArray(l.hide) ? l.hide : []).filter(h => typeof h === 'string').slice(-200), gone: !!l.gone,
      items: (Array.isArray(l.items) ? l.items : []).slice(0, MAX_ITEMS).map(i => {
        const o = {}; for (const k of KEYS) { const v = s(i?.[k], k === 'url' ? 2000 : k === 'note' ? 300 : k === 'img' ? 400 : 140); if (v) o[k] = v; }
        o.url = safeUrl(o.url); if (o.img && !safeUrl(o.img).startsWith('https:')) delete o.img;
        o.name = o.name || nameFromUrl(o.url); return o;
      }).filter(i => i.url)
    };
  }

  const b64 = b => { let s = ''; for (const c of b) s += String.fromCharCode(c); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function drain(stream, cap) {
    const r = stream.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > cap) { r.cancel(); throw new Error('too big'); } parts.push(value); }
    const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
  }
  const pack = async o => b64(await drain(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('deflate-raw')), 1e6));
  const unpack = async s => JSON.parse(new TextDecoder().decode(await drain(new Blob([unb64(s)]).stream().pipeThrough(new DecompressionStream('deflate-raw')), 1e6)));

  const row = i => { const a = KEYS.map(k => i[k] || 0); while (a.at(-1) === 0) a.pop(); return a; };
  const unrow = r => Object.fromEntries(KEYS.map((k, i) => [k, r[i] || '']));
  const squash = l => [l.id, l.title, l.from || '', l.items.map(row), 0, l.hide, l.gone ? 1 : 0];
  const expand = a => clean({ id: a[0], title: a[1], from: a[2], items: (a[3] || []).map(unrow), hide: a[5], gone: a[6] });

  const encodeList = l => pack(squash(clean(l)));
  const decodeList = async s => expand(await unpack(s));
  const phone = s => { const t = String(s).trim(), n = t.replace(/\D/g, ''); return n.length < 7 || n.length > 15 || /[a-z]/i.test(t) ? '' : (t.startsWith('+') ? '+' : '') + n; };
  // iPhones and Androids want this written differently, mostly when it's going to more than one person.
  const smsLink = (to, body, ios) => { const b = encodeURIComponent(body); return ios ? (to.length > 1 ? `sms:/open?addresses=${to.join(',')}&body=${b}` : `sms:${to[0] || ''}&body=${b}`) : `sms:${to.join(',')}?body=${b}`; };

  const facts = i => [i.price && (i.was ? `${i.price} (was ${i.was})` : i.price), i.beds && `${i.beds} bed`, i.baths && `${i.baths} bath`, i.sqft && `${i.sqft} sq ft`, i.year, i.miles && `${i.miles} miles`].filter(Boolean);
  const asText = l => `${l.title}\n\n` + l.items.map((i, n) => `${n + 1}. ${[i.name, ...facts(i)].join(' · ')}${i.note ? `\n${i.note}` : ''}\n${i.url}`).join('\n\n');
  const asLinks = l => l.items.map(i => i.url).join('\n');
  const newId = () => b64(crypto.getRandomValues(new Uint8Array(8)));

  root.SL = { FACTS, MAX_ITEMS, safeUrl, cleanUrl, siteOf, nameFromUrl, num, readPage, toItem, findUrls, clean, encodeList, decodeList, smsLink, phone, fromText, mark, packPerson, readPerson, everything, isTyped, isPlace, mapLink, facts, asText, asLinks, newId };
})(globalThis);

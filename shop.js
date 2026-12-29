let D, S, query = '', category = '', slide = 0, timer;
const store = {
  get: k => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

fetch('data.json?t=' + Date.now())
  .then(r => { if (!r.ok) throw 0; return r.json(); })
  .then(d => { D = d; S = d.settings; init(); })
  .catch(() => $('#app').innerHTML = '<p class="empty">The shop could not load. Please refresh the page.</p>');

function init() {
  applyTheme(S.colors);
  $('#brand').innerHTML = (S.logo ? `<img src="${esc(S.logo)}" alt="">` : '') +
    `<span>${esc(S.brandName)} <b><i>${esc(S.brandSub)}</i></b></span>`;
  $('#insta').href = 'https://instagram.com/' + encodeURIComponent(S.instagram);
  $('#contact').innerHTML = `<h2>Contact</h2><p>${esc(S.contact)}</p><p><a href="${$('#insta').href}" target="_blank" rel="noopener">@${esc(S.instagram)}</a></p><small>${esc(S.deliveryInfo)}</small>`;
  $('#search').oninput = e => { query = e.target.value.trim().toLowerCase(); render(); };
  $('#up').onclick = () => scrollTo({top: 0, behavior: 'smooth'});
  render();
}

const card = p => `<article class="card">
  <button class="open" data-id="${esc(p.id)}">
    ${p.images[0] ? `<img loading="lazy" src="${esc(p.images[0])}" alt="">` : '<div class="noimg"></div>'}
    <h3>${esc(p.name)}</h3><p>${money(p.price)}${p.inStock ? '' : ' <em>Sold out</em>'}</p>
  </button>
  <button class="heart" data-wish="${esc(p.id)}" aria-label="Wishlist">${store.get('wish').includes(p.id) ? '♥' : '♡'}</button>
</article>`;

const section = (id, title, list, empty) => (list.length || empty) ?
  `<section id="${id}"><h2>${title}</h2>${list.length ? `<div class="grid">${list.map(card).join('')}</div>` : `<p class="empty">${empty}</p>`}</section>` : '';

function render() {
  const all = D.products, show = S.show, byIds = k => store.get(k).map(id => all.find(p => p.id === id)).filter(Boolean);
  const ads = D.ads.filter(a => a.on);
  const found = all.filter(p => (!category || p.category === category) && (p.name + ' ' + p.category).toLowerCase().includes(query));
  let h = '';
  if (!query && !category) {
    h += `<div class="hero"><h1>${esc(S.heroTitle)}</h1><p>${esc(S.heroText)}</p><a class="btn" href="#all">See all pieces</a></div>`;
    if (show.ads && ads.length) h += `<div class="carousel"><div class="track">${ads.map(a => {
      const img = `<img src="${esc(a.image)}" alt="${esc(a.title)}">`;
      return safeUrl(a.link) ? `<a href="${esc(a.link)}">${img}</a>` : `<div>${img}</div>`;
    }).join('')}</div>${ads.length > 1 ? '<button class="prev" aria-label="Previous">‹</button><button class="next" aria-label="Next">›</button>' : ''}</div>`;
  }
  if (show.categories) h += `<div class="chips">${['', ...D.categories].map(c => `<button data-cat="${esc(c)}" class="${c === category ? 'on' : ''}">${esc(c || 'All')}</button>`).join('')}</div>`;
  if (query || category) {
    h += section('all', `Results (${found.length})`, found, 'Nothing matches. Try another word or category.') + '<p class="center"><button class="btn" id="clear">Clear search</button></p>';
  } else {
    if (show.featured) h += section('featured', 'Featured', all.filter(p => p.featured));
    if (show.new) h += section('new', 'New arrivals', all.filter(p => p.isNew));
    h += section('all', 'All pieces', all, 'New pieces are coming soon.');
    h += section('wish', 'Your wishlist', byIds('wish'), 'Tap ♡ on a piece to save it here.');
    h += section('recent', 'Recently viewed', byIds('recent'));
    if (show.reviews) h += reviewsHtml();
    if (show.about) h += `<section id="about"><h2>About us</h2><p>${esc(S.about)}</p></section>`;
    if (show.faq) h += `<section><h2>Questions</h2>${S.faq.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>`;
  }
  $('#app').innerHTML = h;
  bind($('#app'));
  clearInterval(timer);
  const track = $('.track');
  if (track && ads.length > 1) {
    const go = n => { slide = (n + ads.length) % ads.length; track.style.transform = `translateX(-${slide * 100}%)`; };
    go(0);
    $('.prev').onclick = () => go(slide - 1);
    $('.next').onclick = () => go(slide + 1);
    const box = $('.carousel');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      timer = setInterval(() => { if (!document.hidden && !box.matches(':hover,:focus-within') && !$('#modal').open) go(slide + 1); }, 5000);
  }
  if ($('#reviewForm')) $('#reviewForm').onsubmit = sendReview;
}

function bind(el) {
  $$('[data-id]', el).forEach(b => b.onclick = () => openProduct(b.dataset.id));
  $$('[data-cat]', el).forEach(b => b.onclick = () => { category = b.dataset.cat; render(); });
  $$('[data-wish]', el).forEach(b => b.onclick = () => {
    let w = store.get('wish'); const id = b.dataset.wish;
    store.set('wish', w.includes(id) ? w.filter(x => x !== id) : [...w, id]); render();
  });
  if ($('#clear', el)) $('#clear', el).onclick = () => { query = category = ''; $('#search').value = ''; render(); };
}

function reviewsHtml() {
  const r = D.reviews, avg = r.length ? (r.reduce((t, x) => t + Number(x.rating), 0) / r.length).toFixed(1) : 0;
  return `<section id="reviews"><h2>Customer reviews</h2>
  <p>${r.length ? `★ ${avg} from ${r.length} review${r.length > 1 ? 's' : ''}` : 'No reviews yet.'}</p>
  <div class="reviews">${r.map(x => `<blockquote><b>${'★'.repeat(x.rating)}</b><p>${esc(x.text)}</p>${x.image ? `<img loading="lazy" src="${esc(x.image)}" alt="">` : ''}<cite>${esc(x.name)}${x.product ? ', ' + esc(x.product) : ''}</cite></blockquote>`).join('')}</div>
  <details><summary>Write a review</summary><form id="reviewForm" name="review">
    <input type="hidden" name="form-name" value="review"><input name="bot-field" class="trap" tabindex="-1">
    <label>Your name<input name="name" required maxlength="60"></label>
    <label>Product<input name="product" maxlength="80"></label>
    <label>Rating<select name="rating">${[5,4,3,2,1].map(n => `<option>${n}</option>`).join('')}</select></label>
    <label>Review<textarea name="review" required maxlength="600"></textarea></label>
    <label>Photo (optional, under 5 MB)<input type="file" name="photo" accept="image/*"></label>
    <button class="btn">Send review</button><p class="msg" role="status"></p>
  </form></details></section>`;
}

async function sendReview(e) {
  e.preventDefault();
  const f = e.target, msg = $('.msg', f), file = f.photo.files[0];
  if (file && file.size > 5e6) return msg.textContent = 'That photo is over 5 MB. Choose a smaller one.';
  msg.textContent = 'Sending…';
  try {
    const r = await fetch('/', {method: 'POST', body: new FormData(f)});
    if (!r.ok) throw 0;
    f.reset(); msg.textContent = 'Received. It will appear after we approve it.';
  } catch { msg.textContent = 'Could not send. Please try again.'; }
}

const FIELD = {
  text: (f, a) => `<input ${a} maxlength="100">`,
  number: (f, a) => `<input ${a} type="number" min="0">`,
  textarea: (f, a) => `<textarea ${a} maxlength="500"></textarea>`,
  color: (f, a) => choices(f, a),
  dropdown: (f, a) => choices(f, a),
  radio: (f, a) => `<span class="opts">${f.options.map(o => `<span><input type="radio" ${a} value="${esc(o)}"> ${esc(o)}</span>`).join('')}</span>`,
  checkbox: (f, a) => `<input ${a} type="checkbox" value="Yes">`
};
const choices = (f, a) => `<select ${a}><option value="">Choose…</option>${f.options.map(o => `<option>${esc(o)}</option>`).join('')}</select>`;

function openProduct(id) {
  const p = D.products.find(x => x.id === id), m = $('#modal');
  store.set('recent', [id, ...store.get('recent').filter(x => x !== id)].slice(0, 4));
  const related = D.products.filter(x => x.category === p.category && x.id !== id).slice(0, 4);
  m.innerHTML = `<button class="close" aria-label="Close">✕</button>
  ${p.images[0] ? `<div class="zoom"><img id="main" src="${esc(p.images[0])}" alt="${esc(p.name)}"></div>
  <div class="thumbs">${p.images.map(i => `<button><img src="${esc(i)}" alt=""></button>`).join('')}</div>` : ''}
  <h2>${esc(p.name)}</h2><p class="price">${money(p.price)}</p><p class="desc">${esc(p.description)}</p>
  ${!p.inStock ? '<p class="empty">Sold out for now.</p>' : `<form id="order">
    <input name="bot-field" class="trap" tabindex="-1">
    ${p.sizes.length ? `<label>Size *<select name="size" required><option value="">Choose…</option>${p.sizes.map(s => `<option>${esc(s)}</option>`).join('')}</select></label>` : ''}
    ${p.fields.map((f, i) => `<label>${esc(f.label)}${f.required ? ' *' : ''}${(FIELD[f.type] || FIELD.text)(f, `name="c${i}" ${f.required ? 'required' : ''}`)}</label>`).join('')}
    <label>Quantity *<input name="qty" type="number" min="1" max="50" value="1" required></label>
    <label>Full name *<input name="name" autocomplete="name" required maxlength="80"></label>
    <label>Phone *<span class="phone"><input name="code" value="+880" aria-label="Country code" required><input name="phone" type="tel" inputmode="numeric" placeholder="1XXXXXXXXX" required></span></label>
    <label>Delivery address *<textarea name="address" required maxlength="300"></textarea></label>
    <label>District or city *<input name="city" required maxlength="60"></label>
    <label>Postal code *<input name="postcode" inputmode="numeric" required maxlength="10"></label>
    <label>Delivery area<select name="area">${S.areas.map((a, i) => `<option value="${i}">${esc(a.name)} (${money(a.charge)})</option>`).join('')}</select></label>
    <label>Additional instructions<textarea name="note" maxlength="500"></textarea></label>
    <div class="summary" id="sum"></div>
    <button class="btn">Order now</button><p class="msg" role="status"></p>
  </form>`}
  ${related.length ? `<h3>You may also like</h3><div class="grid">${related.map(card).join('')}</div>` : ''}`;
  if (!m.open) m.showModal();
  m.scrollTop = 0;
  $('.close', m).onclick = () => { m.close(); render(); };
  m.onclose = () => render();
  $$('.thumbs button', m).forEach((b, i) => b.onclick = () => $('#main').src = p.images[i]);
  if ($('.zoom', m)) $('.zoom', m).onclick = e => e.currentTarget.classList.toggle('big');
  bind(m);
  const f = $('#order', m);
  if (!f) return;
  const totals = () => {
    const qty = Math.max(1, parseInt(f.qty.value) || 1), area = S.areas[f.area.value] || {charge: 0, name: ''};
    return {qty, area, total: qty * p.price + Number(area.charge)};
  };
  const sum = () => { const t = totals(); $('#sum').innerHTML =
    `${p.images[0] ? `<img src="${esc(p.images[0])}" alt="">` : ''}<div><b>${esc(p.name)}</b><br>${money(p.price)} × ${t.qty}${f.size && f.size.value ? ', size ' + esc(f.size.value) : ''}<br>Delivery ${money(t.area.charge)}<br><b>Total ${money(t.total)}</b></div>`; };
  f.oninput = sum; sum();
  f.onsubmit = e => sendOrder(e, p, totals());
}

async function sendOrder(e, p, t) {
  e.preventDefault();
  const f = e.target, msg = $('.msg', f), v = n => f.elements[n].value.trim();
  const code = v('code').replace(/[^\d+]/g, '');
  let num = v('phone').replace(/[\s-]/g, '');
  if (code === '+880') num = num.replace(/^0/, '');
  if (!/^\+\d{1,4}$/.test(code) || !(code === '+880' ? /^1[3-9]\d{8}$/ : /^\d{6,14}$/).test(num))
    return msg.textContent = 'Check the phone number. A Bangladesh number looks like 1712345678.';
  const custom = p.fields.map((x, i) => {
    const el = f.elements['c' + i];
    const val = x.type === 'checkbox' ? (el.checked ? 'Yes' : '') : el.value.trim();
    return val ? `${x.label}: ${val}` : '';
  }).filter(Boolean);
  if (f.size) custom.unshift('Size: ' + f.size.value);
  const orderId = 'SM-' + Date.now().toString(36).toUpperCase();
  const text = ['Hello Stitch Mart!', 'I want to place an order.', '', 'Order: ' + orderId, 'Product: ' + p.name, 'Quantity: ' + t.qty, ...custom,
    '', 'Name: ' + v('name'), 'Phone: ' + code + num, 'Address: ' + v('address'), v('city') + ' ' + v('postcode'), 'Instructions: ' + (v('note') || 'None'),
    '', 'Product price: ' + money(p.price) + ' × ' + t.qty, 'Delivery (' + t.area.name + '): ' + money(t.area.charge), 'Total: ' + money(t.total)].join('\n');
  const button = $('.btn', f); button.disabled = true; msg.textContent = 'Saving your order…';
  let saved = false;
  try {
    const r = await fetch('/', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({
      'form-name': 'order', 'bot-field': v('bot-field'), 'order-id': orderId, name: v('name'), phone: code + num, address: v('address'),
      city: v('city'), postcode: v('postcode'), product: p.name, quantity: t.qty, details: text, total: t.total })});
    saved = r.ok;
  } catch {}
  f.innerHTML = `<div class="done"><h3>One more step</h3>
    <p>${saved ? 'Your order details are saved.' : 'We could not save a copy, so please be sure to send the message.'} <b>It is not sent on Instagram yet.</b> Copy it, open Instagram, paste and send.</p>
    <textarea readonly rows="10">${esc(text)}</textarea>
    <button type="button" class="btn" id="copy">Copy order details</button>
    <a class="btn alt" target="_blank" rel="noopener" href="https://ig.me/m/${encodeURIComponent(S.instagram)}">Open Instagram chat</a>
    <a target="_blank" rel="noopener" href="https://instagram.com/${encodeURIComponent(S.instagram)}">Chat not opening? Go to our profile</a></div>`;
  $('#copy').onclick = async b => {
    const area = $('textarea', f);
    try { await navigator.clipboard.writeText(text); } catch { area.select(); document.execCommand('copy'); }
    b.target.textContent = 'Copied';
  };
}

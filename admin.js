// The admin talks only to the Netlify Function. No GitHub token exists in the browser.
let D, head, tab = 'Products', editing = null, dirty = false, uploads = {};
// Remove the token that the old admin page stored on this phone
localStorage.removeItem('sm-admin'); sessionStorage.removeItem('sm-admin');

async function api(action, payload = {}) {
  const r = await fetch('/api/admin', {method: 'POST', credentials: 'same-origin',
    headers: {'Content-Type': 'application/json'}, body: JSON.stringify({action, ...payload})});
  const body = await r.json().catch(() => ({}));
  if (r.ok) return body;
  if (r.status === 401) $('#login').hidden = false; // unsaved changes stay on screen
  throw new Error(body.error || (r.status === 429 ? 'Too many requests. Wait one minute.' : r.status === 404 ? 'The admin function is not deployed.' : 'Request failed (' + r.status + ').'));
}

async function open() {
  if (!D) ({data: D, head} = await api('load'));
  $('#login').hidden = true; $('#panel').hidden = false;
  applyTheme(D.settings.colors); draw();
}
$('#login').onsubmit = async e => {
  e.preventDefault(); const f = e.target, msg = $('.msg', f);
  msg.textContent = 'Signing in…';
  try {
    await api('login', {password: f.elements.password.value});
    f.reset(); msg.textContent = ''; await open();
  } catch (err) { msg.textContent = err.message; }
};
open().catch(() => {}); // continues an existing session
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

// Shrinks a photo, keeps it until Publish, and returns its future file name
async function addImage(file) {
  const url = URL.createObjectURL(file), img = new Image();
  img.src = url; await img.decode();
  const k = Math.min(1, 1200 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  const data = c.toDataURL('image/jpeg', .8);
  const {path, sha} = await api('upload', {content: data.split(',')[1]});
  uploads[path] = {data, sha};
  return {path, canvas: c};
}
const src = p => uploads[p] ? uploads[p].data : p;

// Picks the strongest colour in the logo and builds a readable palette
function themeFrom(canvas) {
  const c = document.createElement('canvas'); c.width = c.height = 40;
  const x = c.getContext('2d'); x.drawImage(canvas, 0, 0, 40, 40);
  const px = x.getImageData(0, 0, 40, 40).data, bins = Array(36).fill(0);
  for (let i = 0; i < px.length; i += 4) {
    const [r, g, b] = [px[i] / 255, px[i+1] / 255, px[i+2] / 255], max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (d < .15) continue;
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    bins[Math.floor((h * 60 + 360) % 360 / 10)] += d;
  }
  if (!Math.max(...bins)) return null;
  const h = bins.indexOf(Math.max(...bins)) * 10 + 5;
  const hex = (h, s, l) => { const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
    return '#' + f(0) + f(8) + f(4); };
  return {bg: hex(h, .25, .98), primary: hex(h, .5, .28), accent: hex((h + 150) % 360, .25, .3), soft: hex(h, .45, .92)};
}

const input = (label, name, value, type = 'text', extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const area = (label, name, value) => `<label>${label}<textarea name="${name}" rows="3">${esc(value)}</textarea></label>`;
const check = (label, name, on) => `<label><input type="checkbox" name="${name}" ${on ? 'checked' : ''}> ${label}</label>`;
const lines = v => v.split('\n').map(x => x.trim()).filter(Boolean);
const list = v => v.split(',').map(x => x.trim()).filter(Boolean);
const changed = () => { dirty = true; draw(); };
function move(arr, i, step) { const j = i + step; if (arr[j] !== undefined) { [arr[i], arr[j]] = [arr[j], arr[i]]; changed(); } }

const PRESETS = ['Clothing', 'Flowers', 'Keychains', 'Bags', 'Accessories', 'Hair accessories', 'Baby items', 'Home decor', 'Gifts'];
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
function addCategory(name) { // returns the saved spelling
  const found = D.categories.find(c => sameName(c, name));
  if (!found) D.categories.push(name);
  return found || name;
}
const categoryChoices = current => [...new Set([...D.categories, ...PRESETS, current].filter(Boolean))];

const views = {
  Products() {
    if (editing) return productForm();
    return `<p>${D.products.length} products, ${D.reviews.length} approved reviews. Orders are in Netlify, under Forms.</p>
    <button class="btn" data-do="new">Add product</button>
    <div class="panel"><h3>Categories</h3>
    ${D.categories.map((c, i) => `<p class="row"><b>${esc(c)}</b> <button data-do="rencat" data-i="${i}">Rename</button> <button data-do="delcat" data-i="${i}">Remove</button></p>`).join('')}
    <form id="catForm"><label>Choose a ready-made category<select name="preset"><option value="">Choose…</option>${PRESETS.filter(x => !D.categories.some(c => sameName(c, x))).map(x => `<option>${esc(x)}</option>`).join('')}</select></label>
    <label>Or type your own<input name="custom" maxlength="40"></label><button class="btn">Add category</button></form></div>
    ${D.products.map((p, i) => `<div class="panel row">${p.images[0] ? `<img src="${esc(src(p.images[0]))}" alt="">` : ''}<b>${esc(p.name)}</b> ${money(p.price)} ${p.inStock ? '' : '(sold out)'}
    <button data-do="edit" data-i="${i}">Edit</button><button data-do="del" data-i="${i}">Delete</button></div>`).join('')}`;
  },
  Ads() {
    return `<form id="adForm" class="panel"><label>Image (16:9)<input type="file" name="file" accept="image/*" required></label>${input('Title', 'title', '')}${input('Link (optional, https:// or #all)', 'link', '')}<button class="btn">Add advertisement</button></form>
    ${D.ads.map((a, i) => `<form class="panel ad" data-i="${i}"><div class="row"><img src="${esc(src(a.image))}" alt=""><button type="button" data-do="up" data-i="${i}">Move up</button><button type="button" data-do="down" data-i="${i}">Move down</button><button type="button" data-do="delad" data-i="${i}">Delete</button></div>
    ${input('Title', 'title', a.title)}${input('Link', 'link', a.link)}${check('Show on website', 'on', a.on)}<button class="btn">Save advertisement</button></form>`).join('')}`;
  },
  Reviews() {
    return `<p>New reviews arrive in Netlify under Forms. To approve one, copy it here. To reject it, do nothing.</p>
    <form id="revForm" class="panel">${input('Customer name', 'name', '', 'text', 'required')}${input('Product', 'product', '')}${input('Rating (1 to 5)', 'rating', 5, 'number', 'min="1" max="5" required')}${area('Review', 'text', '')}<label>Photo (optional)<input type="file" name="file" accept="image/*"></label><button class="btn">Approve review</button></form>
    ${D.reviews.map((r, i) => `<div class="panel row"><b>${esc(r.name)}</b> ${'★'.repeat(r.rating)} ${esc(r.text)} <button data-do="delrev" data-i="${i}">Delete</button></div>`).join('')}`;
  },
  Settings() {
    const s = D.settings;
    return `<form id="setForm">
    <label>Logo or profile picture (changes the colours)<input type="file" name="logo" accept="image/*"></label>
    ${s.logo ? `<div class="row"><img src="${esc(src(s.logo))}" alt="Logo"></div>` : ''}
    <div class="row">${Object.entries(s.colors).map(([k, v]) => `<label>${k}<br><input type="color" name="col_${k}" value="${esc(v)}"></label>`).join('')}</div>
    ${input('Brand name', 'brandName', s.brandName)}${input('Second part of name', 'brandSub', s.brandSub)}${input('Instagram username (no @)', 'instagram', s.instagram)}
    ${input('Main heading', 'heroTitle', s.heroTitle)}${input('Text under heading', 'heroText', s.heroText)}
    ${area('About us', 'about', s.about)}${area('Contact information', 'contact', s.contact)}${area('Delivery information', 'deliveryInfo', s.deliveryInfo)}
    ${area('Delivery areas, one per line: Area = charge', 'areas', s.areas.map(a => a.name + ' = ' + a.charge).join('\n'))}
    ${area('Categories, one per line', 'categories', D.categories.join('\n'))}
    ${area('Questions, one per line: Question | Answer', 'faq', s.faq.map(f => f.q + ' | ' + f.a).join('\n'))}
    <h3>Homepage sections</h3>${Object.entries(s.show).map(([k, v]) => check(k, 'show_' + k, v)).join('')}
    <button class="btn">Save settings</button></form>`;
  }
};

function productForm() {
  const p = editing;
  return `<form id="prodForm" class="panel">
  ${input('Product name', 'name', p.name, 'text', 'required')}${area('Description', 'description', p.description)}
  ${input('Price (৳)', 'price', p.price, 'number', 'min="0" required')}
  <label>Category<select name="category">${categoryChoices(p.category).map(c => `<option ${c === p.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
  <label>Or type a new category<input name="customCategory" maxlength="40"></label>
  <label>Add photos<input type="file" name="files" accept="image/*" multiple></label>
  <div class="row">${p.images.map((i, n) => `<span><img src="${esc(src(i))}" alt=""><button type="button" data-do="delimg" data-i="${n}">Remove</button></span>`).join('')}</div>
  ${input('Sizes, separated by commas (empty = no size)', 'sizes', p.sizes.join(', '))}
  ${check('In stock', 'inStock', p.inStock)}${check('Featured', 'featured', p.featured)}${check('New arrival', 'isNew', p.isNew)}
  <h3>Customization fields</h3>
  ${p.fields.map((f, n) => `<div class="panel field">${input('Label', 'label', f.label)}
    <label>Type<select name="type">${[['text','Text'],['number','Number'],['dropdown','Dropdown'],['radio','Multiple choice'],['checkbox','Checkbox'],['color','Colour'],['textarea','Instructions']].map(([v, t]) => `<option value="${v}" ${v === f.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    ${input('Choices, separated by commas (dropdown, choice, colour)', 'options', f.options.join(', '))}${check('Required', 'required', f.required)}
    <button type="button" data-do="delfield" data-i="${n}">Remove field</button></div>`).join('')}
  <button type="button" data-do="addfield">Add field</button>
  <p><button class="btn">Save product</button> <button type="button" data-do="cancel">Cancel</button></p></form>`;
}

// Copy what is typed in the form into "editing" so a redraw does not lose it
function keepTyped() {
  const f = $('#prodForm'); if (!f) return;
  const v = n => f.querySelector(`:scope > label [name="${n}"]`);
  Object.assign(editing, {name: v('name').value.trim(), description: v('description').value, price: Number(v('price').value),
    category: v('customCategory').value.trim() || v('category').value, sizes: list(v('sizes').value), inStock: v('inStock').checked, featured: v('featured').checked, isNew: v('isNew').checked,
    fields: $$('.field', f).map(d => ({label: $('[name=label]', d).value.trim(), type: $('[name=type]', d).value, options: list($('[name=options]', d).value), required: $('[name=required]', d).checked}))});
}

function draw() {
  const y = scrollY;
  $('#panel').innerHTML = `<div class="chips">${Object.keys(views).map(t => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${t}</button>`).join('')}<button id="out">Sign out</button></div>
  ${views[tab]()}<div class="publish"><button class="btn" id="publish" ${dirty ? '' : 'disabled'}>Publish changes</button><p class="msg" role="status">${dirty ? 'You have unpublished changes.' : ''}</p></div>`;
  scrollTo(0, y);
  $$('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; editing = null; draw(); });
  $('#out').onclick = async () => { if (dirty && !confirm('Sign out and lose unpublished changes?')) return; await api('logout').catch(() => {}); dirty = false; location.reload(); };
  $('#publish').onclick = publish;
  $$('[data-do]').forEach(b => b.onclick = () => act(b.dataset.do, Number(b.dataset.i)));
  const on = (id, fn) => { const f = $(id); if (f) f.onsubmit = async e => { e.preventDefault(); try { await fn(f); } catch { alert('Could not save that. Check the photo and your connection.'); } }; };
  on('#prodForm', () => {
    keepTyped();
    editing.category = addCategory(editing.category);
    const i = D.products.findIndex(x => x.id === editing.id);
    i < 0 ? D.products.unshift(editing) : D.products[i] = editing;
    editing = null; changed();
  });
  on('#catForm', f => {
    const name = f.elements.custom.value.trim() || f.elements.preset.value;
    if (name) { addCategory(name); changed(); }
  });
  const files = $('#prodForm [name=files]');
  if (files) files.onchange = async () => {
    keepTyped();
    try { for (const f of files.files) editing.images.push((await addImage(f)).path); }
    catch (err) { alert('Photo not uploaded: ' + err.message); }
    draw();
  };
  on('#adForm', async f => {
    const img = await addImage(f.file.files[0]);
    D.ads.push({image: img.path, title: f.elements.title.value, link: f.link.value.trim(), on: true}); changed();
  });
  $$('form.ad').forEach(f => f.onsubmit = e => {
    e.preventDefault();
    Object.assign(D.ads[f.dataset.i], {title: f.elements.title.value, link: f.link.value.trim(), on: f.elements.on.checked}); changed();
  });
  on('#revForm', async f => {
    const file = f.file.files[0];
    D.reviews.unshift({name: f.elements.name.value, product: f.product.value, rating: Number(f.rating.value), text: f.elements.text.value, image: file ? (await addImage(file)).path : ''}); changed();
  });
  on('#setForm', f => {
    const s = D.settings, v = n => f.elements[n].value.trim();
    for (const k of ['brandName','brandSub','instagram','heroTitle','heroText','about','contact','deliveryInfo']) s[k] = v(k);
    s.instagram = s.instagram.replace(/^@/, '');
    for (const k in s.colors) s.colors[k] = v('col_' + k);
    for (const k in s.show) s.show[k] = f.elements['show_' + k].checked;
    s.areas = lines(v('areas')).map(l => { const [name, c] = l.split('='); return {name: name.trim(), charge: Number(c) || 0}; });
    s.faq = lines(v('faq')).map(l => { const [q, ...a] = l.split('|'); return {q: q.trim(), a: a.join('|').trim()}; });
    D.categories = lines(v('categories'));
    applyTheme(s.colors); changed();
  });
  const logo = $('#setForm [name=logo]');
  if (logo) logo.onchange = async () => {
    try {
      const img = await addImage(logo.files[0]), colors = themeFrom(img.canvas);
      D.settings.logo = img.path;
      if (colors) { D.settings.colors = colors; applyTheme(colors); }
      changed();
    } catch (err) { alert('Photo not uploaded: ' + err.message); }
  };
}

function act(what, i) {
  keepTyped();
  const sure = () => confirm('Delete this?');
  if (what === 'new') { editing = {id: 'p' + Date.now(), name: '', description: '', price: '', category: D.categories[0] || '', images: [], sizes: [], fields: [], inStock: true, featured: false, isNew: true}; draw(); }
  if (what === 'edit') { editing = structuredClone(D.products[i]); draw(); }
  if (what === 'cancel') { editing = null; draw(); }
  if (what === 'del' && sure()) { D.products.splice(i, 1); changed(); }
  if (what === 'rencat') {
    const old = D.categories[i], name = (prompt('New name for ' + old, old) || '').trim();
    if (!name || name === old) return;
    const other = D.categories.find((c, n) => n !== i && sameName(c, name)); // merge instead of duplicating
    D.products.forEach(p => { if (p.category === old) p.category = other || name; });
    other ? D.categories.splice(i, 1) : D.categories[i] = name;
    changed();
  }
  if (what === 'delcat') {
    if (D.products.some(p => p.category === D.categories[i])) return alert('Products are using this category. Rename it, or move those products first.');
    if (sure()) { D.categories.splice(i, 1); changed(); }
  }
  if (what === 'delimg') { editing.images.splice(i, 1); draw(); }
  if (what === 'addfield') { editing.fields.push({label: '', type: 'text', options: [], required: false}); draw(); }
  if (what === 'delfield') { editing.fields.splice(i, 1); draw(); }
  if (what === 'up') move(D.ads, i, -1);
  if (what === 'down') move(D.ads, i, 1);
  if (what === 'delad' && sure()) { D.ads.splice(i, 1); changed(); }
  if (what === 'delrev' && sure()) { D.reviews.splice(i, 1); changed(); }
}

// One publish = one commit = one Netlify deploy
async function publish() {
  if (editing) return alert('Save or cancel the product first.');
  const button = $('#publish'), msg = $('.publish .msg');
  button.disabled = true; msg.textContent = 'Publishing… keep this page open.';
  try {
    const json = JSON.stringify(D);
    const files = Object.entries(uploads).filter(([path, u]) => u.sha && json.includes(path)).map(([path, u]) => ({path, sha: u.sha}));
    ({head} = await api('publish', {data: D, head, uploads: files}));
    files.forEach(f => delete uploads[f.path].sha); // already saved in GitHub
    dirty = false; button.textContent = 'Published';
    msg.textContent = 'Published. The shop updates in a minute or two.';
  } catch (err) { button.disabled = false; msg.textContent = 'Not published: ' + err.message; }
}

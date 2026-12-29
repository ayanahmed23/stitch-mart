// Shared helpers for the shop and the admin page
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => '৳' + Number(n || 0).toLocaleString('en-US');
const safeUrl = u => /^(https?:\/\/|#)/i.test(u || '') ? u : '';
function applyTheme(c = {}) {
  for (const k of ['bg', 'primary', 'accent', 'soft'])
    if (/^#[0-9a-f]{6}$/i.test(c[k])) document.documentElement.style.setProperty('--' + k, c[k]);
}

'use strict';
// ===== ГрильПро — каталог грилей, корзина-заявка, запрос счёта в Telegram =====
// Счёт на оплату автоматически НЕ формируется и реквизиты продавца на сайте не хранятся: счёт выставляется вручную по запросу клиента.
const CFG = window.SITE_CONFIG;
const PRODUCTS = (window.PRODUCTS || []).filter(p => !p.hidden);  // hidden:true — модель скрыта (нет подтверждённого фото)
const BY_ID = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));
const LS_CART = 'grill_cart_v1', LS_RES = 'grill_reservations_v1', LS_ORDERS = 'grill_orders_v1';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = n => Number(n || 0).toLocaleString('ru-RU');
const money = n => num(Math.round(n)) + ' ₽';
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch(e){ return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} };

// ---------- цены, наличие, фото ----------
// Цена берётся ТОЛЬКО из catalog-data.js (CATALOG_DATA.prices); пусто/null = «Цена по запросу». Черновые p.price из products.js не используются.
function priceOf(p){
  if (CFG.priceMode === 'request') return null;
  const v = ((window.CATALOG_DATA || {}).prices || {})[p.model];
  return v == null || v === '' || isNaN(Number(v)) ? null : Number(v);
}
const priceText = p => priceOf(p) == null ? 'Цена по запросу' : money(priceOf(p));
const leadText = () => CFG.madeToOrderLead ? `срок поставки ${CFG.madeToOrderLead}` : 'срок сообщим при заказе';
function activeReservations(){
  const now = Date.now();
  const all = [...(window.RESERVATIONS || []), ...load(LS_RES, [])];
  return all.filter(r => r && !r.released && new Date(r.expiresAt).getTime() > now);
}
function reservedQty(model){ return activeReservations().filter(r => r.model === model).reduce((a, r) => a + (Number(r.qty) || 0), 0); }
function available(p){ const s = Number((CFG.stock || {})[p.model]) || 0; return Math.max(0, s - reservedQty(p.model)); }
function stockBadge(p){
  const a = available(p);
  return a > 0 ? `<span class="stock in">✅ В наличии: ${num(a)} шт</span>` : `<span class="stock order">🕓 Под заказ · ${esc(leadText())}</span>`;
}
function bigSrc(p){ const g = (CFG.productGallery || {})[p.model]; return (g && g[0]) || imgSrc(p); }
function imgSrc(p){ return (CFG.productPhotos || {})[p.model] || p.placeholder; }
const isPhoto = p => !!(CFG.productPhotos || {})[p.model];
function sectionsText(p){
  if (p.fuel === 'gas') return `${p.sections} гор.`;
  if (p.heater === 'панели') return `${p.sections} пан.`;
  if (p.heater === 'ТЭН') return 'ТЭН';
  return 'электро';
}

// ---------- контакты ----------
function waLink(text){ return waLink0(window.I18N ? I18N.tr(text) : text); }
// Запрос счёта: Telegram с готовым текстом (на русском — язык продавца и счетов)
const tgLink = text => CFG.telegram + (text ? (CFG.telegram.includes('?') ? '&' : '?') + 'text=' + encodeURIComponent(String(text).slice(0, 1500)) : '');
const INVOICE_HELLO = 'Здравствуйте! Прошу выставить счёт на оплату.';
const waLink0 = text => CFG.whatsapp + (text ? (CFG.whatsapp.includes('?') ? '&' : '?') + 'text=' + encodeURIComponent(text) : '');
function bindContacts(root = document){
  $$('[data-brand]', root).forEach(e => e.textContent = CFG.companyName);
  $$('[data-phone]', root).forEach(e => e.textContent = CFG.phone);
  $$('[data-phone-link]', root).forEach(e => e.href = CFG.phoneHref || ('tel:' + CFG.phone.replace(/[^\d+]/g, '')));
  $$('[data-tg]', root).forEach(e => e.href = CFG.telegram);
  $$('[data-wa]', root).forEach(e => e.href = waLink(e.dataset.wa));
  $$('[data-mail]', root).forEach(e => e.href = 'mailto:' + CFG.email);
  $$('[data-seller]', root).forEach(e => e.textContent = [CFG.sellerName, CFG.email, CFG.phone].filter(Boolean).join(' · '));
}

// ---------- карточки ----------
function cardHTML(p){
  return `<article class="card" data-id="${p.id}">
    <button class="card-img${isPhoto(p) ? '' : ' ph'}" type="button" data-open="${p.id}" aria-label="Подробнее: ${esc(p.name)}">
      <img src="${esc(imgSrc(p))}" alt="${esc(isPhoto(p) ? p.name : 'Схематичный рисунок гриля, не фото')}" loading="lazy" width="600" height="800">
      ${p.hit ? '<span class="badge hit">Хит</span>' : ''}
      <span class="badge fuel ${p.fuel}">${p.fuel === 'gas' ? '🔥 Газ' : '⚡ Электро'}</span>
    </button>
    <div class="card-body">
      <h3><button type="button" class="linklike" data-open="${p.id}">${esc(p.shortName)}</button></h3>
      <div class="model">Модель ${esc(p.model)}</div>
      <ul class="facts"><li>${sectionsText(p)}</li><li>${esc(String(p.powerKw).replace('.', ','))} кВт</li>${p.warranty ? `<li>гарантия ${esc(p.warranty)}</li>` : ''}</ul>
      ${stockBadge(p)}
      <div class="price">${priceText(p)}</div>
      ${priceOf(p) != null && CFG.pricesNote ? `<div class="muted small">${esc(CFG.pricesNote)}</div>` : ''}
      <div class="card-actions">
        <button class="btn primary" type="button" data-add="${p.id}">${priceOf(p) == null ? 'Запросить цену' : 'В заявку'}</button>
        <a class="btn wa icon" href="${esc(waLink(`Здравствуйте! Интересует ${p.name}.`))}" target="_blank" rel="noopener" aria-label="Спросить в WhatsApp">💬</a>
      </div>
    </div>
  </article>`;
}
function renderHits(){ $('#hitsGrid').innerHTML = PRODUCTS.filter(p => p.hit).map(cardHTML).join(''); }

const F = { fuel: '', sec: '', kw: '' };
function filtered(){
  let list = PRODUCTS.filter(p => {
    if (F.fuel && p.fuel !== F.fuel) return false;
    if (F.sec){ const s = Number(F.sec); if (!p.sections) return false; if (s === 5 ? p.sections < 5 : p.sections !== s) return false; }
    if (F.kw){ const [a, b] = F.kw.split('-').map(Number); if (!(p.powerKw > a && p.powerKw <= b)) return false; }
    return true;
  });
  const s = $('#sortSel').value, pr = p => priceOf(p) ?? Infinity;
  if (s === 'priceAsc') list.sort((a, b) => pr(a) - pr(b));
  else if (s === 'priceDesc') list.sort((a, b) => (priceOf(b) ?? -1) - (priceOf(a) ?? -1));
  else if (s === 'kw') list.sort((a, b) => b.powerKw - a.powerKw);
  return list;
}
function renderCatalog(){
  const list = filtered();
  $('#catalogGrid').innerHTML = list.length ? list.map(cardHTML).join('') : '<p class="empty">Под такие условия моделей нет. Сбросьте фильтр или напишите нам — подберём.</p>';
  $('#foundInfo').textContent = `Найдено моделей: ${list.length} из ${PRODUCTS.length}`;
}
function bindFilters(){
  $('#filters').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    F[b.dataset.f] = b.dataset.v;
    $$(`.chip[data-f="${b.dataset.f}"]`).forEach(c => c.classList.toggle('on', c === b));
    renderCatalog();
  });
  $('#sortSel').addEventListener('change', renderCatalog);
}

// ---------- таблица характеристик: стандартные строки + то, что есть у поставщика; недостающее = «уточняется» ----------
const SPEC_STD = [
  ['load', 'Загрузка мяса, кг', /загрузк/i, 'loadKg', v => typeof v === 'number' ? String(v).replace('.', ',') : String(v)],
  ['gas', 'Тип газа', /тип газа|топливо/i, 'gasType', v => String(v), 'gas'],
  ['power', 'Мощность', /мощност/i, 'powerKw', v => (typeof v === 'number' ? String(v).replace('.', ',') : String(v)) + ' кВт'],
  ['volt', 'Напряжение, частота', /электропитан|напряжен/i, 'voltage', v => String(v)],
  ['dims', 'Габариты (Ш×Г×В)', /габарит/i, 'dimensions', v => String(v) + ' мм'],
  ['wt', 'Вес', /^вес/i, 'weight', v => String(v)],
];
function specRows(p){
  const cd = (((window.CATALOG_DATA || {}).specs || {})[p.model]) || {}, used = new Set(), out = [];
  const src = p.specs || [];
  for (const [id, label, re, key, fmt, only] of SPEC_STD){
    if (only && only !== p.fuel) continue;
    const i = src.findIndex(([k]) => re.test(k)); if (i >= 0) used.add(i);
    const cv = cd[key];
    if (cv != null && cv !== '') out.push([label, fmt(cv) + (id === 'power' && p.fuel === 'gas' ? ' (тепловая)' : '')]);
    else if (i >= 0) out.push([src[i][0], src[i][1]]);
    else out.push([label, 'уточняется', true]);
  }
  src.forEach(([k, v], i) => { if (!used.has(i)) out.push([k, v]); });
  return out;
}

// ---------- карточка товара ----------
function openProduct(id){
  const p = BY_ID[id]; if (!p) return;
  try { history.replaceState(null, '', '#' + id); } catch(e){}
  const specs = specRows(p).map(([k, v, pend]) => `<tr${pend ? ' class="spec-pend"' : ''}><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('') +
    `<tr${(((window.CATALOG_DATA||{}).specs||{})[p.model]||{}).warranty || p.warranty ? '' : ' class="spec-pend"'}><th>Гарантия</th><td>${esc(((((window.CATALOG_DATA||{}).specs||{})[p.model]||{}).warranty) || p.warranty || 'уточняется')}</td></tr>`;
  $('#productBody').innerHTML = `<div class="pm">
    <div class="pm-img"><img src="${esc(bigSrc(p))}" alt="${esc(isPhoto(p) ? p.name : 'Схематичный рисунок гриля, не фото')}" width="320" height="360">
      ${isPhoto(p) ? '' : '<p class="muted small">Схематичный рисунок, не фото модели.</p>'}
      ${((CFG.productGallery||{})[p.model]||[]).slice(1).map(u=>`<img class="pm-extra" src="${esc(u)}" alt="${esc(p.name)}" loading="lazy">`).join('')}</div>
    <div class="pm-info">
      ${p.hit ? '<span class="badge hit static">Хит</span>' : ''}
      <h2 id="pmTitle">${esc(p.name)}</h2>
      ${stockBadge(p)}
      <div class="price big">${priceText(p)}</div>
      ${priceOf(p) != null && CFG.pricesNote ? `<div class="muted small">${esc(CFG.pricesNote)}</div>` : ''}
      <table class="specs">${specs}</table>
      ${p.dimsKind === 'package' ? '<p class="muted small">Для этой модели указан размер упаковки; размеры самого гриля уточним.</p>' : ''}
      <div class="qty-row"><span>Количество</span><div class="qty"><button type="button" data-q="-1" aria-label="Меньше">−</button><input id="pmQty" type="number" min="1" value="1" inputmode="numeric" aria-label="Количество"><button type="button" data-q="1" aria-label="Больше">+</button></div></div>
      <div class="cta-row">
        <button class="btn big primary" type="button" id="pmAdd">${priceOf(p) == null ? 'Запросить цену' : 'Добавить в заявку'}</button>
        <a class="btn big wa" href="${esc(waLink(`Здравствуйте! Интересует ${p.name}. Пришлите фото и условия.`))}" target="_blank" rel="noopener">💬 Спросить в WhatsApp</a>
        <a class="btn big tg" id="pmInv" href="${esc(tgLink(''))}" target="_blank" rel="noopener">🧾 Запросить счёт в Telegram</a>
      </div>
      <p class="muted small">Счёт на оплату выставляем по запросу.</p>
    </div></div>`;
  const q = $('#pmQty');
  const invHref = () => { const n = Math.max(1, Math.round(Number(q.value) || 1)), pr = priceOf(p); $('#pmInv').href = tgLink(`${INVOICE_HELLO} ${p.name}, ${n} шт${pr != null ? ' × ' + money(pr) + ' = ' + money(pr * n) + ' (цена на складе в СПб, без доставки)' : ' (цену уточните)'}. Реквизиты для счёта (ИНН, название) напишу следующим сообщением.`); };
  invHref(); q.addEventListener('input', invHref);
  $$('[data-q]', $('#productBody')).forEach(b => b.onclick = () => { q.value = Math.max(1, (Number(q.value) || 1) + Number(b.dataset.q)); invHref(); });
  $('#pmAdd').onclick = () => { addToCart(p.id, Math.max(1, Math.round(Number(q.value) || 1))); closeModal('productModal'); };
  openModal('productModal');
}

// ---------- модалки, тост ----------
function openModal(id){ const m = $('#' + id); m.hidden = false; document.body.classList.add('noscroll'); const x = $('.modal-x', m); if (x) x.focus(); }
function closeModal(id){ $('#' + id).hidden = true; if (id === 'productModal' && BY_ID[location.hash.slice(1)]) { try { history.replaceState(null, '', location.pathname + location.search); } catch(e){} } if (!$$('.modal').some(m => !m.hidden)) document.body.classList.remove('noscroll'); }
function toast(t){ const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2200); }

// ---------- корзина ----------
let cart = load(LS_CART, {});
function cleanCart(){ for (const id of Object.keys(cart)) if (!BY_ID[id] || !(cart[id] > 0)) delete cart[id]; }
function addToCart(id, q = 1){ cart[id] = (cart[id] || 0) + q; save(LS_CART, cart); refreshCart(); toast('Добавлено в заявку: ' + BY_ID[id].model); }
function setQty(id, q){ if (q <= 0) delete cart[id]; else cart[id] = q; save(LS_CART, cart); refreshCart(); renderCartBody(); }
function calc(){
  const lines = Object.entries(cart).map(([id, qty]) => {
    const p = BY_ID[id], unit = priceOf(p), a = available(p), inStock = Math.min(a, qty);
    return { p, qty, unitPrice: unit, sum: unit == null ? null : unit * qty, inStockQty: inStock, madeToOrderQty: qty - inStock };
  });
  const priced = lines.every(l => l.unitPrice != null) && lines.length > 0;
  const total = lines.reduce((a, l) => a + (l.sum || 0), 0);
  return { lines, priced, total, qty: lines.reduce((a, l) => a + l.qty, 0) };
}
function refreshCart(){
  cleanCart();
  const n = Object.values(cart).reduce((a, b) => a + b, 0);
  $('#cartCount').textContent = n; $('#cartCountMobile').textContent = n;
  $('#cartBtn').classList.toggle('has', n > 0);
}
function cartInvoiceText(){
  const c = calc();
  const rows = c.lines.map((l, n) => `${n + 1}. ${l.p.name} — ${l.qty} шт${l.sum != null ? ' × ' + money(l.unitPrice) + ' = ' + money(l.sum) : ' (цена по запросу)'}`);
  return [INVOICE_HELLO, ...rows, c.priced ? `Итого: ${money(c.total)} (цена на складе в СПб, без доставки).` : '', 'Реквизиты для счёта (ИНН, название, почта) напишу следующим сообщением.'].filter(Boolean).join('\n');
}
function renderCartBody(){
  const c = calc();
  if (!c.lines.length){ $('#cartBody').innerHTML = '<p>Заявка пока пустая. Выберите гриль в каталоге.</p><a class="btn primary" href="#catalog" data-close-go>К каталогу</a>'; return; }
  $('#cartBody').innerHTML = `<ul class="cart-list">${c.lines.map(l => `<li>
      <img src="${esc(imgSrc(l.p))}" alt="" width="64" height="72">
      <div class="cl-info"><b>${esc(l.p.name)}</b><div class="muted small">${l.madeToOrderQty ? (l.inStockQty ? `${l.inStockQty} в наличии + ${l.madeToOrderQty} под заказ` : 'под заказ') : 'в наличии'}</div>
        <div class="cl-price">${l.unitPrice == null ? 'цена по запросу' : money(l.unitPrice) + ' × ' + l.qty + ' = <b>' + money(l.sum) + '</b>'}</div></div>
      <div class="qty"><button type="button" data-cq="${l.p.id}" data-d="-1" aria-label="Меньше">−</button><span>${l.qty}</span><button type="button" data-cq="${l.p.id}" data-d="1" aria-label="Больше">+</button></div>
    </li>`).join('')}</ul>
    <div class="cart-total">${c.priced ? `Итого: <b>${money(c.total)}</b>${CFG.pricesNote ? ` <span class="muted small">· ${esc(CFG.pricesNote)}</span>` : ''}` : 'В заявке есть позиции с ценой по запросу — пришлём предложение.'}</div>
    <div class="cta-row"><button class="btn big primary" type="button" id="toCheckout">Оформить заявку</button><a class="btn big tg" href="${esc(tgLink(cartInvoiceText()))}" target="_blank" rel="noopener">🧾 Запросить счёт в Telegram</a><button class="btn ghost" type="button" id="clearCart">Очистить</button></div>
    <p class="muted small">Счёт на оплату выставляем по запросу — реквизиты продавца пришлём в ответ.</p>`;
  $('#toCheckout').onclick = () => { closeModal('cartModal'); openCheckout(); };
  $('#clearCart').onclick = () => { cart = {}; save(LS_CART, cart); refreshCart(); renderCartBody(); };
}

// ---------- оформление заявки (счёт — только по запросу в Telegram) ----------
const selectedDlv = () => { const i = $('#orderForm input[name=delivery]:checked'); return i ? CFG.deliveryServices.find(d => d.id === i.value) : null; };
function renderDeliveryOptions(){
  $('#dlvOptions').innerHTML = CFG.deliveryServices.map((d, i) => `<label class="opt"><input type="radio" name="delivery" value="${d.id}" ${i === 0 ? 'checked' : ''}> ${esc(d.name)}${d.hint ? `<span class="muted small"> — ${esc(d.hint)}</span>` : ''}</label>`).join('') +
    `<p class="muted small">${esc(CFG.deliveryNotice)}</p>`;
}
function updateDeliveryFields(){
  const d = selectedDlv() || {};
  $('#dlvCityL').hidden = d.kind === 'pickup';
  $('#dlvAddrL').hidden = d.kind !== 'courier';
}
function renderCheckoutSummary(){
  const c = calc(), req = !c.priced;
  $('#coSummary').innerHTML = `<div class="sum-scroll"><table class="sum-table"><thead><tr><th>Позиция</th><th class="r">Кол-во</th><th class="r">Цена</th><th class="r">Сумма</th></tr></thead><tbody>${c.lines.map(l => `<tr><td>${esc(l.p.name)}<br><span class="muted small">${l.madeToOrderQty ? (l.inStockQty ? `${l.inStockQty} в наличии + ${l.madeToOrderQty} под заказ` : 'под заказ, ' + esc(leadText())) : 'в наличии'}</span></td><td class="r">${l.qty}</td><td class="r">${l.unitPrice == null ? 'по запросу' : money(l.unitPrice)}</td><td class="r">${l.sum == null ? '—' : money(l.sum)}</td></tr>`).join('')}</tbody></table></div>`;
  let t;
  if (req) t = 'Цену и условия пришлём ответом на заявку. Счёт выставим по запросу после согласования.';
  else t = `Итого: <b>${money(c.total)}</b><br><span class="muted small">Доставка в счёт не входит — оплачивается покупателем в транспортной компании, поможем рассчитать.</span><br><span class="muted small">Счёт на оплату выставим по запросу в Telegram после отправки заявки.</span>`;
  $('#coTotal').innerHTML = t;
  $('#orderSubmit').textContent = req ? 'Отправить запрос' : 'Отправить заявку';
}
function openCheckout(){
  if (!Object.keys(cart).length){ toast('Заявка пустая'); return; }
  renderCheckoutSummary(); updateDeliveryFields(); $('#orderErr').textContent = '';
  openModal('checkoutModal');
}
function newId(prefix){
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${prefix}-${d.getFullYear() % 100}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}
function validate(f){
  const errs = [];
  if (!f.elements.name.value.trim()) errs.push('Укажите имя');
  if (f.elements.phone.value.replace(/\D/g, '').length < 10) errs.push('Укажите телефон');
  const em = f.elements.email.value.trim(); if (em && !/^\S+@\S+\.\S+$/.test(em)) errs.push('Проверьте почту');
  const d = selectedDlv(); if (d && d.kind !== 'pickup' && !f.elements.dlvCity.value.trim()) errs.push('Укажите город доставки');
  if (!$$('[data-consent]', f).every(c => c.checked)) errs.push('Отметьте обязательные согласия (*)');
  return errs;
}
function buildOrder(f){
  const c = calc(), req = !c.priced, now = new Date(), d = selectedDlv() || {};
  return {
    id: newId(req ? 'RQ' : 'GR'), type: req ? 'request' : 'catalog', typeName: req ? 'Запрос цены' : 'Заявка', modeName: req ? 'Запрос' : 'Каталог',
    createdAt: now.toISOString(),
    contact: { name: f.elements.name.value.trim(), phone: f.elements.phone.value.trim(), email: f.elements.email.value.trim(), company: f.elements.company.value.trim(), city: f.elements.dlvCity.value.trim() },
    comment: f.elements.comment.value.trim(),
    delivery: { id: d.id, kind: d.kind, service: d.name, city: d.kind === 'pickup' ? '' : f.elements.dlvCity.value.trim(), address: d.kind === 'courier' ? f.elements.dlvAddress.value.trim() : '', payer: 'за счёт покупателя (ТК)' },
    consents: { pd: true, terms: true, at: now.toISOString(), version: CFG.legalDocs.version },
    items: c.lines.map(l => ({ id: l.p.id, model: l.p.model, name: l.p.name, category: 'grills', categoryName: l.p.fuel === 'gas' ? 'газовый гриль' : 'электрический гриль', unit: 'шт',
      qty: l.qty, unitPrice: l.unitPrice, sum: l.sum, inStockQty: l.inStockQty, madeToOrderQty: l.madeToOrderQty,
      availability: l.madeToOrderQty ? (l.inStockQty ? 'частично в наличии' : 'под заказ') : 'в наличии' })),
    totals: { total: c.total, grand: c.total }
  };
}
function pushToSheet(o){
  if (!CFG.appsScriptUrl) return;
  let body = '';
  try { body = JSON.stringify({ action: 'order', order: { ...o, customerComment: o.comment || '' } }); }
  catch(e){ console.warn('Apps Script payload', e); return; }
  try { fetch(CFG.appsScriptUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body }).catch(err => console.warn('Apps Script fetch', err)); }
  catch(e){ console.warn('Apps Script fetch', e); }
}
function orderText(o){
  const lines = o.items.map((i, n) => `${n + 1}. ${i.name} — ${i.qty} шт${i.sum != null ? ' × ' + money(i.unitPrice) + ' = ' + money(i.sum) : ' (цена по запросу)'} — ${i.availability}`);
  return [`${o.typeName} № ${o.id}`, o.type === 'catalog' ? INVOICE_HELLO + ' Итого: ' + money(o.totals.grand) + ' (без доставки).' : 'Прошу прислать цену и условия.', ...lines,
    `Имя: ${o.contact.name}, тел.: ${o.contact.phone}${o.contact.company ? ', ' + o.contact.company : ''}`,
    `Доставка: ${o.delivery.service}${o.delivery.city ? ', ' + o.delivery.city : ''}${o.delivery.address ? ', ' + o.delivery.address : ''}`,
    o.comment ? 'Комментарий: ' + o.comment : '', 'Реквизиты для счёта (ИНН, название) напишу следующим сообщением.'].filter(Boolean).join('\n');
}
function bindOrderForm(){
  const f = $('#orderForm');
  renderDeliveryOptions();
  f.addEventListener('change', e => { if (e.target.name === 'delivery') updateDeliveryFields(); });
  f.addEventListener('submit', e => {
    e.preventDefault();
    const errs = validate(f);
    $('#orderErr').innerHTML = errs.map(esc).join('<br>');
    if (errs.length) return;
    const o = buildOrder(f);
    ymGoal('order_submit', { type: o.type });
    pushToSheet(o);
    const hist = load(LS_ORDERS, []); hist.unshift({ id: o.id, at: o.createdAt, total: o.totals.total }); save(LS_ORDERS, hist.slice(0, 30));
    window.__lastOrder = o;
    const txt = orderText(o), req = o.type === 'request';
    closeModal('checkoutModal');
    $('#doneBody').innerHTML = `<h2>${req ? 'Запрос сформирован' : 'Заявка сформирована'}</h2>
      <p>${o.typeName} <b>№ ${esc(o.id)}</b>${req ? '' : ` · <b>${money(o.totals.total)}</b>`}</p>
      <p><b>Счёт на оплату выставляем по запросу.</b> Нажмите «Запросить счёт в Telegram» — текст заявки подставится сам, останется отправить сообщение. Мы ответим, пришлём счёт и реквизиты.</p>
      <div class="cta-row">
        <a class="btn big tg" href="${esc(tgLink(txt))}" target="_blank" rel="noopener">🧾 Запросить счёт в Telegram</a>
        <a class="btn big wa" href="${esc(waLink0(txt))}" target="_blank" rel="noopener">💬 Отправить в WhatsApp</a>
        <a class="btn big ghost" href="mailto:${esc(CFG.email)}?subject=${encodeURIComponent(o.typeName + ' ' + o.id)}&body=${encodeURIComponent(txt)}">✉️ Письмом</a>
      </div>`;
    cart = {}; save(LS_CART, cart); refreshCart(); renderCatalog(); renderHits();
    openModal('doneModal');
  });
}

// ---------- подбор ----------
function bindPicker(){
  $('#pickPerDay').innerHTML = CFG.picker.map((r, i) => `<label class="opt"><input type="radio" name="perDay" value="${i}" ${i === 0 ? 'required' : ''}> ${esc(r.label)}</label>`).join('');
  $('#pickerForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target, r = CFG.picker[Number(f.elements.perDay.value)], gas = f.elements.gas.value, v380 = f.elements.v380.value;
    if (!r || !gas || !v380){ toast('Ответьте на все 3 вопроса'); return; }
    const big = r.electric === 'big';
    const gasList = PRODUCTS.filter(p => p.fuel === 'gas' && r.gasSections.includes(p.sections));
    const elList = PRODUCTS.filter(p => p.fuel === 'electric' && (big ? p.powerKw > CFG.electricSmallMaxKw : p.powerKw <= CFG.electricSmallMaxKw));
    let list = [], note = '';
    if (gas === 'yes') { list = gasList; note = `Для ${esc(r.label)} подойдут газовые грили на ${r.gasSections.join('–')} горелки.`; }
    else if (gas === 'no') {
      list = elList; note = 'Без газа — электрический гриль.';
      if (v380 !== 'yes') note += ' Мощность электрогрилей 8–10,8 кВт: напишите нам, проверим, подойдёт ли ваша сеть.';
    } else { list = [...gasList, ...elList]; note = 'Показали и газовые, и электрические. Напишите, что есть на точке — поможем выбрать.'; }
    list.sort((a, b) => (b.hit - a.hit) || ((priceOf(a) ?? Infinity) - (priceOf(b) ?? Infinity)));
    const msg = `Здравствуйте! Помогите подобрать гриль. Шаурмы в день: ${r.label}. Газ: ${({yes:'есть',no:'нет',unknown:'не знаю'})[gas]}. 380 В: ${({yes:'есть',no:'нет',unknown:'не знаю'})[v380]}.`;
    $('#pickerResult').hidden = false;
    $('#pickerResult').innerHTML = `<p class="pick-note">${note} <span class="muted small">Это ориентир — точнее подскажем в мессенджере.</span></p>
      <div class="grid">${list.slice(0, 6).map(cardHTML).join('')}</div>
      <div class="cta-row"><a class="btn big wa" href="${esc(waLink(msg))}" target="_blank" rel="noopener">💬 Спросить в WhatsApp</a><a class="btn big tg" href="${esc(CFG.telegram)}" target="_blank" rel="noopener">✈️ Telegram</a></div>`;
    $('#pickerResult').scrollIntoView({behavior: 'smooth', block: 'start'});
  });
}

// ---------- FAQ ----------
function renderFaq(){
  const faq = [
    ['Газ или электро — что выбрать?', 'Если на точке есть газ (магистраль или баллон) — обычно берут газовый гриль. Если газа нет — электрический. Не уверены — напишите нам, подскажем по вашей точке.'],
    ['Сколько горелок нужно?', 'Чем больше продаж в день и чем больше вертел мяса, тем больше горелок. Воспользуйтесь блоком «Подобрать гриль» — покажем подходящие модели.'],
    ['Как оплатить?', 'Безналичным переводом по счёту. Счёт выставляем по запросу — нажмите «Запросить счёт в Telegram», пришлём счёт и реквизиты.'],
    ['Сколько стоит доставка?', 'Цена указана на нашем складе в Санкт-Петербурге. Самовывоз — бесплатно. Доставка по России — транспортной компанией за счёт покупателя, до терминала или до двери; поможем рассчитать стоимость.'],
    ['Что значит «под заказ»?', 'Грили поставляются под заказ — привозим под вашу заявку. ' + (CFG.madeToOrderLead ? `Срок поставки ${CFG.madeToOrderLead}.` : 'Срок поставки сообщим при заказе.')],
    ['Какая гарантия?', 'Гарантия 1 год на все модели.'],
    ['Есть фото и видео гриля?', 'Пришлём фото модели в WhatsApp или Telegram — напишите, какая модель интересует.'],
    ['Можно купить несколько грилей?', 'Да. Укажите нужное количество в заявке. Для нескольких точек — напишите, обсудим условия.']
  ];
  $('#faqList').innerHTML = faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('');
  $('#paymentInfo').textContent = 'Безналичная оплата по счёту (для ИП и ООО). Счёт выставляем по запросу в Telegram.';
}

// ---------- общие обработчики ----------
function bindGlobal(){
  document.addEventListener('click', e => {
    const open = e.target.closest('[data-open]'); if (open){ openProduct(open.dataset.open); return; }
    const add = e.target.closest('[data-add]'); if (add){ addToCart(add.dataset.add, 1); return; }
    const cq = e.target.closest('[data-cq]'); if (cq){ setQty(cq.dataset.cq, (cart[cq.dataset.cq] || 0) + Number(cq.dataset.d)); return; }
    if (e.target.closest('[data-close]')){ closeModal(e.target.closest('.modal').id); return; }
    if (e.target.closest('[data-close-go]')){ closeModal('cartModal'); return; }
    if (e.target.classList.contains('modal')) closeModal(e.target.id);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $$('.modal').filter(m => !m.hidden).forEach(m => closeModal(m.id)); });
  const oc = () => { renderCartBody(); openModal('cartModal'); };
  $('#cartBtn').onclick = oc; $('#cartBtnMobile').onclick = oc;
}

function init(){
  document.title = `Грили для шаурмы и донера — газ и электро | ${CFG.companyName}`;
  bindContacts(); renderHits(); bindFilters(); renderCatalog(); bindPicker(); renderFaq(); bindOrderForm(); bindGlobal(); refreshCart();
}
window.addEventListener('i18n:change', () => { bindContacts(); renderHits(); renderCatalog(); refreshCart(); });
init();
// Прямая ссылка на модель (для Авито и мессенджеров): …grillspb.ru/#zh91
if (BY_ID[decodeURIComponent(location.hash.slice(1)).toLowerCase()]) openProduct(decodeURIComponent(location.hash.slice(1)).toLowerCase());
window.addEventListener('hashchange', () => { const h = decodeURIComponent(location.hash.slice(1)).toLowerCase(); if (BY_ID[h] && $('#productModal').hidden) openProduct(h); });

document.addEventListener('click', e => {
  const b = e.target.closest('.cat-banner'); if (!b) return;
  const chip = document.querySelector(`.chip[data-f="fuel"][data-v="${b.dataset.cat}"]`);
  if (chip) chip.click();
  document.querySelector('#catalogGrid').scrollIntoView({behavior:'smooth', block:'start'});
});

// ---------- Газ или электро? ----------
(function(){
  const PAIRS = [['BGB-800','ZH890'],['BGB-950','ZH891'],['BGB-950','ZH884'],['BGB-1050','ZH885'],['ZH92','ZH894']];
  const KWH_PER_KG = 12.8;
  const by = m => PRODUCTS.find(p => p.model === m);
  const sel = document.getElementById('cPair'); if (!sel) return;
  sel.innerHTML = PAIRS.map((p,i) => `<option value="${i}">🔥 ${p[0]} ⟷ ⚡ ${p[1]}</option>`).join('');
  sel.value = '1';
  const $v = id => parseFloat(String(document.getElementById(id).value).replace(',', '.')) || 0;
  const rub = n => Math.round(n).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
  function calc(){
    const [g, e] = PAIRS[+sel.value].map(by); if (!g || !e) return;
    const hrs = $v('cHours') * 30, load = $v('cLoad') / 100, tar = $v('cTariff'), lpg = $v('cLpg');
    const gasM = g.powerKw * load * hrs * lpg / KWH_PER_KG, elM = e.powerKw * load * hrs * tar;
    document.getElementById('oGasM').textContent = rub(gasM);
    document.getElementById('oElM').textContent = rub(elM);
    document.getElementById('oGasModel').innerHTML = `<span translate="no">${g.model}</span> · <span>${String(g.powerKw).replace('.', ',')} кВт</span>`;
    document.getElementById('oElModel').innerHTML = `<span translate="no">${e.model}</span> · <span>${String(e.powerKw).replace('.', ',')} кВт</span>`;
    const save = elM - gasM, diff = (priceOf(e) != null && priceOf(g) != null) ? priceOf(e) - priceOf(g) : 0;
    const vg = document.getElementById('vGas'), ve = document.getElementById('vEl');
    vg.hidden = !(save > 0); ve.hidden = save > 0;
    if (save > 0){
      document.getElementById('vSave').textContent = rub(save);
      const pw = document.getElementById('vPayWrap');
      pw.hidden = !(diff > 0);
      if (diff > 0) document.getElementById('vPay').textContent = (diff / save).toFixed(1).replace('.', ',');
    }
  }
  document.getElementById('calcForm').addEventListener('input', calc);
  calc();
  window.addEventListener('i18n:change', calc);
})();

// ---------- Яндекс Метрика: цели ----------
const YM_ID = 114317415;
function ymGoal(name, params){ try { if (typeof ym === 'function') ym(YM_ID, 'reachGoal', name, params); } catch (e) {} }
document.addEventListener('click', e => {
  const a = e.target.closest('a, button'); if (!a) return;
  const href = a.getAttribute('href') || '';
  const card = a.closest('[data-open]');
  if (card) { ymGoal('card_open', { model: card.dataset.open }); return; }
  if (a.id === 'pmInv' || /Запросить счёт/.test(a.textContent)) { ymGoal('invoice_tg_click'); return; }
  if (a.hasAttribute('data-phone-link') || href.startsWith('tel:')) { ymGoal('phone_click'); return; }
  if (a.hasAttribute('data-tg') || /t\.me\//.test(href)) { ymGoal('tg_click'); return; }
  if (a.hasAttribute('data-wa') || /wa\.me\//.test(href)) { ymGoal('wa_click'); return; }
  if (a.hasAttribute('data-mail') || href.startsWith('mailto:')) { ymGoal('mail_click'); return; }
  if (a.id === 'toCheckout') { ymGoal('checkout_open'); return; }
}, true);

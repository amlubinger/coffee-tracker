/* Crema — home espresso tracker. All data lives in localStorage on this device. */
'use strict';

/* ---------- utilities ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const DAY = 864e5;
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const round = (n, d = 1) => (n == null ? '' : +n.toFixed(d));
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const fmtDate = (t, opts = { month: 'short', day: 'numeric' }) => (t ? new Date(t).toLocaleDateString(undefined, opts) : '');
const fmtTime = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const isoDate = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const localDT = (t) => { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const parseDate = (s) => (s ? new Date(s.length === 10 ? s + 'T00:00' : s).getTime() : null);
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);
const relDay = (t) => {
  const d = daysBetween(Date.now(), t);
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d === -1) return 'yesterday';
  if (d > 1 && d < 7) return new Date(t).toLocaleDateString(undefined, { weekday: 'long' });
  return fmtDate(t);
};

/* ---------- constants ---------- */
const DRINKS = [
  { id: 'cappuccino', label: 'Cappuccino', milk: 150 },
  { id: 'cortado', label: 'Cortado', milk: 60 },
  { id: 'flatwhite', label: 'Flat white', milk: 120 },
  { id: 'latte', label: 'Latte', milk: 240 },
  { id: 'macchiato', label: 'Macchiato', milk: 20 },
  { id: 'mocha', label: 'Mocha', milk: 200 },
  { id: 'espresso', label: 'Espresso', milk: 0 },
  { id: 'americano', label: 'Americano', milk: 0 },
  { id: 'hotchoc', label: 'Hot chocolate', milk: 240, noCoffee: true },
  { id: 'other', label: 'Other', milk: 0 },
];
const MILKS = ['Whole', '2%', 'Skim', 'Oat', 'Almond', 'Soy', 'None'];
const STYLES = [{ id: 'ristretto', label: 'Ristretto' }, { id: 'espresso', label: 'Espresso' }, { id: 'lungo', label: 'Lungo' }];
const EXTRACTION = [{ id: 'under', label: 'Under · sour' }, { id: 'right', label: 'Just right' }, { id: 'over', label: 'Over · bitter' }];
const UNITS = ['pump', 'tsp', 'tbsp', 'g', 'ml', 'oz'];
const DEFAULT_ADDINS = ['Vanilla', 'Caramel', 'Hazelnut', 'Chocolate', 'Mocha sauce', 'Honey', 'Maple', 'Sugar', 'Cinnamon'];
const isNoCoffee = (id) => !!DRINKS.find((d) => d.id === id)?.noCoffee;
const TASTE = [{ id: 'less', label: 'Not enough' }, { id: 'right', label: 'Just right' }, { id: 'more', label: 'Too much' }];
// Rough starting points (adjust to taste) used until you have your own go-to amounts.
const STARTERS = {
  hotchoc: { milkMl: 240, addins: [{ name: 'Chocolate', amount: 28, unit: 'g' }],
    tip: 'Starting point: ~25–30 g chocolate per 240 ml (8 oz) milk. Dark/bittersweet or ground drinking chocolate may need more (up to ~50 g per 200 ml for a rich cup).' },
};
const SYRUP_TIP = 'Starting point for syrups: ~2 pumps (≈15 ml / 1 tbsp) in an 8 oz drink, ~3 in 12 oz. Pump sizes vary (≈5–10 ml), so log in ml or tsp if you measure.';
const drinkLabel = (id, custom) => (id === 'other' && custom ? custom : DRINKS.find((d) => d.id === id)?.label || id);
/* Bag weights are always stored in grams; `unit` only controls how they're entered/shown. */
const OZ = 28.3495;
const toG = (v, u) => (v == null ? null : u === 'oz' ? +(v * OZ).toFixed(1) : v);
const fromG = (g, u) => (g == null || g === '' ? '' : u === 'oz' ? +(g / OZ).toFixed(2) : Math.round(g));
const fmtBagW = (g, u) => (u === 'oz' ? `${+(g / OZ).toFixed(1)} oz (${Math.round(g)} g)` : `${Math.round(g)} g`);
const styleFromRatio = (r) => (r == null ? 'espresso' : r < 1.6 ? 'ristretto' : r > 2.6 ? 'lungo' : 'espresso');

/* ---------- storage ---------- */
const KEY = 'crema.v1';
const defaults = () => ({
  version: 1,
  beans: [],   // a coffee you buy (roaster + name) with its dial-in recipe
  bags: [],    // a specific purchase of a bean
  shots: [],   // each drink you make
  queue: [],   // bean ids you want next, in order
  settings: { bagUnit: 'oz', bufferDays: 2, defaultLeadDays: 4, drinksPerDay: 1, grindStep: 1, notify: false, lastNotified: null },
  prefs: { addins: DEFAULT_ADDINS.slice(), lastByDrink: {}, goTo: {}, last: null },
});
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const d = JSON.parse(raw);
    const base = defaults();
    return { ...base, ...d, settings: { ...base.settings, ...d.settings }, prefs: { ...base.prefs, ...d.prefs } };
  } catch (e) {
    console.error(e);
    return defaults();
  }
}
let db = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { toast('Could not save — storage full?'); }
}

/* ---------- model helpers ---------- */
const bean = (id) => db.beans.find((b) => b.id === id);
const bag = (id) => db.bags.find((b) => b.id === id);
const beanName = (b) => (b ? [b.roaster, b.name].filter(Boolean).join(' · ') : 'Unknown beans');
const shotsForBag = (id) => db.shots.filter((s) => s.bagId === id);
const shotsForBean = (id) => db.shots.filter((s) => s.beanId === id).sort((a, b) => b.at - a.at);
const bagUsed = (b) => shotsForBag(b.id).reduce((t, s) => t + (s.dose || 0), 0);
const bagRemaining = (b) => Math.max(0, (b.weight || 0) - bagUsed(b) + (b.adjust || 0));
const onHandBags = () => db.bags.filter((b) => b.status === 'open' || b.status === 'sealed')
  .sort((a, b) => (a.status === b.status ? (a.openedAt || a.purchasedAt || 0) - (b.openedAt || b.purchasedAt || 0) : a.status === 'open' ? -1 : 1));
const orderedBags = () => db.bags.filter((b) => b.status === 'ordered').sort((a, b) => (a.expectedAt || 0) - (b.expectedAt || 0));

/** Actual grams/day over the last 14 days (shown in History; not used for the forecast). */
function gramsPerDay() {
  const now = Date.now();
  const recent = db.shots.filter((s) => s.at > now - 14 * DAY && s.dose);
  if (recent.length < 3) return { rate: null };
  const oldest = Math.min(...db.shots.map((s) => s.at));
  const span = Math.min(14, Math.max(1, (now - oldest) / DAY));
  return { rate: recent.reduce((t, s) => t + s.dose, 0) / span };
}
/** Dose used for forecasting a bean: your most recent "just right" dose, else your last dose. */
function doseFor(beanId) {
  return bean(beanId)?.recipe?.dose || shotsForBean(beanId).find((s) => s.dose)?.dose || db.prefs.last?.dose || 18;
}

function nextBean() {
  for (const id of db.queue) { const b = bean(id); if (b) return { bean: b, why: 'next in your queue' }; }
  const open = onHandBags()[0] || db.bags.filter((b) => b.status === 'finished').sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0))[0];
  if (open && bean(open.beanId)) return { bean: bean(open.beanId), why: 'same as current' };
  return null;
}

/** Forecast when beans run out and when you need to order. */
function forecast() {
  const bags = onHandBags();
  const stock = bags.reduce((t, b) => t + bagRemaining(b), 0);
  // Assume a fixed number of coffees a day (default 1), each using that bean's just-right dose.
  const perDay = db.settings.drinksPerDay || 1;
  const drinksLeft = Math.floor(bags.reduce((t, b) => t + bagRemaining(b) / doseFor(b.beanId), 0) + 1e-9);
  const dose = bags[0] ? doseFor(bags[0].beanId) : null;
  const daysLeft = drinksLeft / perDay;
  const runOut = Date.now() + daysLeft * DAY;
  const nb = nextBean();
  const lead = nb?.bean?.leadDays ?? db.settings.defaultLeadDays;
  const orderBy = runOut - (lead + db.settings.bufferDays) * DAY;
  const ordered = orderedBags();
  let status = 'ok';
  if (!bags.length && !ordered.length) status = db.bags.length || db.beans.length ? 'empty' : 'nodata';
  else if (ordered.length && (ordered[0].expectedAt || 0) <= runOut + DAY) status = 'ordered';
  else if (ordered.length && !bags.length) status = 'ordered';
  else if (orderBy <= Date.now()) status = 'due';
  else if (orderBy - Date.now() < 3 * DAY) status = 'soon';
  return { stock, perDay, drinksLeft, dose, daysLeft, runOut, lead, orderBy, next: nb, ordered, status, bags };
}

/** Best guess of settings to use for a bag: this bag's last shot → bean's dialed recipe → bean's last shot. */
function suggestedRecipe(bagId) {
  const b = bag(bagId);
  if (!b) return null;
  const own = shotsForBag(bagId).sort((x, y) => y.at - x.at)[0];
  if (own) return { ...pick(own), source: 'Your last shot from this bag' };
  const bn = bean(b.beanId);
  if (bn?.recipe?.dose) return { ...bn.recipe, source: 'Your dialed-in recipe for these beans' };
  const prev = shotsForBean(b.beanId)[0];
  if (prev) return { ...pick(prev), source: 'Your last shot of these beans' };
  return null;
}
const pick = (s) => ({ dose: s.dose, yield: s.yield, time: s.time, grind: s.grind });

/** The settings used at the end of the most recently finished bag of a bean. */
function lastBagEnd(beanId, excludeBagId) {
  const fin = db.bags.filter((b) => b.beanId === beanId && b.id !== excludeBagId && b.endRecipe)
    .sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0))[0];
  return fin ? { ...fin.endRecipe, finishedAt: fin.finishedAt } : null;
}

function bagLifeStats(beanId) {
  const fin = db.bags.filter((b) => (!beanId || b.beanId === beanId) && b.status === 'finished' && b.openedAt && b.finishedAt);
  if (!fin.length) return null;
  const days = fin.map((b) => Math.max(1, daysBetween(b.openedAt, b.finishedAt)));
  const grams = fin.map((b) => b.weight || 0);
  const avgDays = days.reduce((a, b) => a + b, 0) / days.length;
  const avgGrams = grams.reduce((a, b) => a + b, 0) / grams.length;
  return { count: fin.length, avgDays, avgGrams };
}

/* ---------- UI plumbing ---------- */
let tab = 'log';
let sub = null; // e.g. { kind: 'bean', id }
let editingShotId = null;
let form = null; // current log form state

function toast(msg, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  el.hidden = false;
  if (action) el.querySelector('button').onclick = () => { el.hidden = true; action.run(); };
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), action ? 5000 : 2500);
}

function openSheet(html, onMount) {
  const s = $('#sheet');
  s.innerHTML = `<div class="sheet-head"><div class="grab"></div><button type="button" class="sheet-close" aria-label="Close">✕</button></div>${html}`;
  s.hidden = false;
  s.scrollTop = 0;
  s.style.transform = '';
  $('#sheet-backdrop').hidden = false;
  $('.sheet-close', s).onclick = closeSheet;
  onMount?.(s);
}
// Swipe down to dismiss: from the handle anywhere, or from the content when it's scrolled to the top.
(() => {
  const s = $('#sheet');
  let y0 = null, dy = 0, fromHead = false;
  s.addEventListener('touchstart', (e) => {
    fromHead = !!e.target.closest('.sheet-head');
    if (!fromHead && s.scrollTop > 0) { y0 = null; return; }
    if (e.target.closest('input, textarea, select')) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0;
  }, { passive: true });
  s.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy <= 0 || (!fromHead && s.scrollTop > 0)) { s.style.transform = ''; return; }
    s.style.transition = 'none';
    s.style.transform = `translateY(${dy}px)`;
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  s.addEventListener('touchend', () => {
    if (y0 == null) return;
    s.style.transition = 'transform .2s ease-out';
    if (dy > 110) { s.style.transform = 'translateY(100%)'; setTimeout(closeSheet, 180); }
    else s.style.transform = '';
    y0 = null;
  });
})();
function closeSheet() { $('#sheet').style.transform = ''; $('#sheet').style.transition = ''; $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; $('#sheet').innerHTML = ''; }
$('#sheet-backdrop').onclick = closeSheet;

function setTab(t, keepSub) {
  tab = t;
  if (!keepSub) sub = null;
  $$('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t);
  render();
  window.scrollTo(0, 0);
}
$$('.tabbar button').forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));

function render() {
  const titles = { log: editingShotId ? 'Edit drink' : 'Log a drink', history: 'History', beans: 'Beans', settings: 'Settings' };
  $('#title').textContent = sub?.kind === 'bean' ? 'Bean details' : titles[tab];
  $('#topbar-action').innerHTML = '';
  const v = $('#view');
  if (tab === 'log') renderLog(v);
  else if (tab === 'history') renderHistory(v);
  else if (tab === 'beans') sub?.kind === 'bean' ? renderBean(v, sub.id) : renderBeans(v);
  else renderSettings(v);
}

/* ---------- reusable fragments ---------- */
function stepper(name, label, value, step, unit, extra = '') {
  return `<div><div class="stepper-label"><span>${esc(label)}</span><span>${esc(unit)}</span></div>
    <div class="stepper" data-step="${step}" data-name="${name}">
      <button type="button" data-dir="-1" aria-label="decrease ${esc(label)}">−</button>
      <input name="${name}" inputmode="decimal" type="text" value="${esc(value ?? '')}" ${extra}>
      <button type="button" data-dir="1" aria-label="increase ${esc(label)}">+</button>
    </div></div>`;
}
function wireSteppers(root, onChange) {
  $$('.stepper', root).forEach((st) => {
    const input = $('input', st);
    const step = parseFloat(st.dataset.step);
    $$('button', st).forEach((btn) => {
      btn.onclick = () => {
        const cur = num(input.value) ?? 0;
        const decimals = (String(step).split('.')[1] || '').length;
        input.value = Math.max(0, +(cur + step * +btn.dataset.dir).toFixed(decimals));
        onChange?.(st.dataset.name, input.value);
      };
    });
    input.oninput = () => onChange?.(st.dataset.name, input.value);
  });
}
function recipeBlock(r) {
  if (!r) return '';
  const ratio = r.dose && r.yield ? `1:${round(r.yield / r.dose, 1)}` : '—';
  return `<div class="recipe">
    <div><div class="v">${esc(r.dose ?? '—')}g</div><div class="l">Dose</div></div>
    <div><div class="v">${esc(r.yield ?? '—')}g</div><div class="l">Out · ${ratio}</div></div>
    <div><div class="v">${esc(r.grind ?? '—')}</div><div class="l">Grind</div></div>
    <div><div class="v">${r.time ? esc(r.time) + 's' : '—'}</div><div class="l">Time</div></div>
  </div>`;
}
const recipeLine = (r) => (r ? `${r.dose ?? '?'}g → ${r.yield ?? '?'}g · grind ${r.grind ?? '?'}${r.time ? ` · ${r.time}s` : ''}` : '');

function forecastCard(compact) {
  const f = forecast();
  if (f.status === 'nodata') {
    return `<div class="card forecast soon"><h2>Get started</h2>
      <div>Add the beans you have so Crema can remember your settings and tell you when to reorder.</div>
      <div class="row" style="margin-top:10px"><button class="btn primary sm" data-act="add-bean">+ Add beans</button></div></div>`;
  }
  const nextName = f.next ? beanName(f.next.bean) : 'your next beans';
  let big, body = '', cls = f.status;
  const daysTxt = f.daysLeft === Infinity ? '—' : f.daysLeft < 1 ? 'less than a day' : `${Math.floor(f.daysLeft)} day${Math.floor(f.daysLeft) === 1 ? '' : 's'}`;
  if (f.status === 'empty') {
    big = 'Out of beans';
    body = `Order <b>${esc(nextName)}</b> (${f.lead}-day lead time).`;
  } else if (f.status === 'ordered') {
    const o = f.ordered[0];
    big = `On the way: ${esc(beanName(bean(o.beanId)))}`;
    body = `Expected ${o.expectedAt ? relDay(o.expectedAt) : 'soon'} · ${daysTxt} of beans left (${Math.round(f.stock)} g).`;
  } else {
    big = f.status === 'due' ? `Order now` : f.status === 'soon' ? `Order by ${relDay(f.orderBy)}` : `${daysTxt} of beans left`;
    body = `${Math.round(f.stock)} g on hand ≈ ${f.drinksLeft} drink${f.drinksLeft === 1 ? '' : 's'} at ${f.dose} g, ${f.perDay}/day → runs out ${relDay(f.runOut)}.`
      + `<br>Next: <b>${esc(nextName)}</b> takes ~${f.lead} days to arrive`
      + (f.status === 'ok' ? `, so order by <b>${fmtDate(f.orderBy, { weekday: 'short', month: 'short', day: 'numeric' })}</b>.` : '.');
  }
  const actions = [];
  if (f.status !== 'ordered' && f.status !== 'ok' && f.next?.bean?.orderUrl) actions.push(`<a class="btn primary sm" href="${esc(f.next.bean.orderUrl)}" target="_blank" rel="noopener">Order ↗</a>`);
  if (f.status !== 'ordered' && (f.status !== 'ok' || !compact)) actions.push(`<button class="btn sm" data-act="mark-ordered">I ordered beans</button>`);
  if (f.status === 'ordered') actions.push(`<button class="btn sm" data-act="arrived" data-id="${f.ordered[0].id}">Arrived</button>`);
  return `<div class="card forecast ${cls}"><h2>Bean supply</h2><div class="big">${big}</div><div class="small muted">${body}</div>
    ${actions.length ? `<div class="row wrap" style="margin-top:10px">${actions.join('')}</div>` : ''}</div>`;
}

/* ---------- LOG ---------- */
/** Milk + add-ins to prefill for a drink: your go-to (last "just right") → your last one → a starting point. */
function drinkDefaults(drink) {
  return db.prefs.goTo?.[drink] || db.prefs.lastByDrink[drink] || STARTERS[drink] || {};
}
const addinsLine = (a) => (a || []).map((x) => `${x.amount ?? ''} ${x.unit || ''} ${x.name}`.replace(/\s+/g, ' ').trim()).join(', ');
function freshForm() {
  const last = db.prefs.last;
  const drink = last?.drink || 'cappuccino';
  const bags = onHandBags();
  let bagId = last?.bagId && bags.find((b) => b.id === last.bagId) ? last.bagId : bags[0]?.id || '';
  const rec = suggestedRecipe(bagId) || last || { dose: 18, yield: 36, time: 28, grind: '' };
  const byDrink = drinkDefaults(drink);
  const f = {
    at: Date.now(), drink, drinkCustom: '', bagId,
    dose: rec.dose ?? 18, yield: rec.yield ?? 36, time: rec.time ?? '', grind: rec.grind ?? '',
    style: null, extraction: 'right',
    milk: byDrink.milk ?? last?.milk ?? 'Whole', milkMl: byDrink.milkMl ?? DRINKS.find((d) => d.id === drink)?.milk ?? 0,
    addins: (byDrink.addins || []).map((a) => ({ ...a })), taste: 'right', rating: 0, notes: '',
  };
  f.style = styleFromRatio(f.dose && f.yield ? f.yield / f.dose : null);
  return f;
}

function renderLog(v) {
  if (!form) form = freshForm();
  const f = form;
  const bags = onHandBags();
  const editing = editingShotId ? db.shots.find((s) => s.id === editingShotId) : null;
  // A bag that's finished but referenced by the shot being edited should still be selectable.
  const bagOpts = [...bags];
  if (f.bagId && !bagOpts.find((b) => b.id === f.bagId) && bag(f.bagId)) bagOpts.push(bag(f.bagId));
  const ratio = num(f.dose) && num(f.yield) ? num(f.yield) / num(f.dose) : null;
  const sug = suggestedRecipe(f.bagId);
  const selBag = bag(f.bagId);
  const endPrev = selBag ? lastBagEnd(selBag.beanId, selBag.id) : null;
  const showMilk = !['espresso', 'americano'].includes(f.drink) || f.milkMl > 0;
  const noCoffee = isNoCoffee(f.drink);
  const goTo = db.prefs.goTo?.[f.drink];
  const lastD = db.prefs.lastByDrink[f.drink];
  const showTaste = noCoffee || f.addins.length > 0;

  v.innerHTML = `
    ${editing ? `<div class="edit-banner"><span>Editing drink from ${fmtDate(editing.at)} ${fmtTime(editing.at)}</span><button class="btn sm" data-act="cancel-edit">Cancel</button></div>` : forecastCard(true)}
    <form id="log-form" autocomplete="off">
      <div class="card">
        <h2>Drink</h2>
        <div class="chips" data-group="drink">
          ${DRINKS.map((d) => `<button type="button" class="chip ${f.drink === d.id ? 'on' : ''}" data-v="${d.id}">${d.label}</button>`).join('')}
        </div>
        ${f.drink === 'other' ? `<input type="text" name="drinkCustom" placeholder="What did you make?" value="${esc(f.drinkCustom)}" style="margin-top:10px">` : ''}
      </div>

      ${noCoffee ? '' : `<div class="card">
        <h2>Beans</h2>
        ${bagOpts.length ? `<select name="bagId">
            ${bagOpts.map((b) => `<option value="${b.id}" ${b.id === f.bagId ? 'selected' : ''}>${esc(beanName(bean(b.beanId)))} — ${b.status === 'sealed' ? 'sealed' : b.status === 'finished' ? 'finished' : `${Math.round(bagRemaining(b))} g left`}</option>`).join('')}
            <option value="" ${!f.bagId ? 'selected' : ''}>Other / not tracked</option>
          </select>` : `<div class="muted small">No beans on hand yet.</div>`}
        <div class="row" style="margin-top:8px"><button type="button" class="btn ghost sm" data-act="add-bean">+ Add beans</button></div>
        ${sug && !editing ? `<div class="hint">${esc(sug.source)}: <b>${esc(recipeLine(sug))}</b>${endPrev ? `<br>End of your last bag (${fmtDate(endPrev.finishedAt)}): <b>${esc(recipeLine(endPrev))}</b>` : ''}</div>`
          : endPrev && !editing ? `<div class="hint">End of your last bag: <b>${esc(recipeLine(endPrev))}</b></div>` : ''}
      </div>`}

      ${noCoffee ? '' : `<div class="card">
        <h2>Shot</h2>
        <div class="grid2">
          ${stepper('dose', 'Dose in', f.dose, 0.1, 'g')}
          ${stepper('yield', 'Yield out', f.yield, 0.5, 'g')}
          ${stepper('grind', 'Grind size', f.grind, db.settings.grindStep || 1, '')}
          ${stepper('time', 'Time', f.time, 1, 'sec')}
        </div>
        <div class="row spread" style="margin:12px 2px 8px"><span class="label" style="margin:0">Ratio</span><span class="ratio" id="ratio">${ratio ? '1 : ' + round(ratio, 2) : '—'}</span></div>
        <div class="seg" data-group="style">
          ${STYLES.map((s) => `<button type="button" class="${f.style === s.id ? 'on' : ''}" data-v="${s.id}">${s.label}</button>`).join('')}
        </div>
        <div class="label" style="margin-top:14px">Extraction</div>
        <div class="seg extraction" data-group="extraction">
          ${EXTRACTION.map((s) => `<button type="button" class="${f.extraction === s.id ? 'on' : ''}" data-v="${s.id}">${s.label}</button>`).join('')}
        </div>
      </div>`}

      <div class="card">
        <h2>Milk</h2>
        ${showMilk ? `
          <div class="chips" data-group="milk">${MILKS.map((m) => `<button type="button" class="chip small ${f.milk === m ? 'on' : ''}" data-v="${m}">${m}</button>`).join('')}</div>
          <div style="margin-top:10px">${stepper('milkMl', 'Milk amount', f.milkMl, 10, 'ml')}</div>`
          : `<button type="button" class="btn sm" data-act="show-milk">+ Add milk</button>`}
      </div>

      <div class="card">
        <h2>${noCoffee ? 'Chocolate & extras' : 'Syrups, sauces & extras'}</h2>
        ${!editing && goTo ? `<div class="hint" style="margin:0 0 10px">Your go-to ${esc(drinkLabel(f.drink).toLowerCase())}: <b>${esc([addinsLine(goTo.addins), goTo.milkMl ? `${goTo.milkMl} ml ${goTo.milk || 'milk'}` : ''].filter(Boolean).join(' · ') || 'no extras')}</b>${lastD && lastD.taste && lastD.taste !== 'right' ? `<br>Last time ${esc(addinsLine(lastD.addins))} was <b>${lastD.taste === 'more' ? 'too much' : 'not enough'}</b>` : ''}</div>`
          : !editing && STARTERS[f.drink] ? `<div class="hint" style="margin:0 0 10px">${esc(STARTERS[f.drink].tip)}</div>` : ''}
        <div class="chips" id="addin-chips">
          ${db.prefs.addins.map((a) => `<button type="button" class="chip small" data-addin="${esc(a)}">+ ${esc(a)}</button>`).join('')}
          <button type="button" class="chip small" data-addin="__custom">+ Other…</button>
        </div>
        <div id="addins">
          ${f.addins.map((a, i) => `<div class="addin-row" data-i="${i}">
            <input type="text" data-k="name" value="${esc(a.name)}" aria-label="Add-in name">
            <input type="text" inputmode="decimal" data-k="amount" value="${esc(a.amount ?? '')}" aria-label="Amount">
            <select data-k="unit" aria-label="Unit">${UNITS.map((u) => `<option ${a.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select>
            <button type="button" class="icon-btn" data-rm="${i}" aria-label="Remove">✕</button>
          </div>`).join('')}
        </div>
        ${!noCoffee && !goTo && f.addins.length && !editing ? `<div class="hint">${esc(SYRUP_TIP)}</div>` : ''}
        ${showTaste ? `<div class="label" style="margin-top:14px">${noCoffee ? 'How was it?' : 'Sweetness / flavor'}</div>
        <div class="seg extraction" data-group="taste">
          ${TASTE.map((s) => `<button type="button" class="${f.taste === s.id ? 'on' : ''}" data-v="${s.id}">${s.label}</button>`).join('')}
        </div>
        <div class="small muted" style="margin-top:6px">“Just right” saves these amounts as your go-to for this drink.</div>` : ''}
      </div>

      <div class="card">
        <details class="more" ${f.rating || f.notes || editing ? 'open' : ''}>
          <summary>Rating, notes & time</summary>
          <div class="stack" style="margin-top:10px">
            <div class="stars" data-group="rating">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${f.rating >= n ? 'on' : ''}" data-v="${n}" aria-label="${n} stars">★</button>`).join('')}</div>
            <label class="field"><span>Tasting notes</span><textarea name="notes" placeholder="Chocolatey, a bit sharp…">${esc(f.notes)}</textarea></label>
            <label class="field"><span>When</span><input type="datetime-local" name="at" value="${localDT(f.at)}"></label>
          </div>
        </details>
      </div>

      <div class="sticky-submit">
        <button type="submit" class="btn primary block">${editing ? 'Save changes' : 'Log it ☕'}</button>
      </div>
      ${editing ? `<button type="button" class="btn danger block" style="margin-top:10px" data-act="delete-shot">Delete this drink</button>` : ''}
    </form>`;

  const fm = $('#log-form', v);
  const updRatio = () => {
    const r = num(f.dose) && num(f.yield) ? num(f.yield) / num(f.dose) : null;
    $('#ratio', v).textContent = r ? '1 : ' + round(r, 2) : '—';
    if (!f.styleManual) {
      f.style = styleFromRatio(r);
      $$('[data-group=style] button', v).forEach((b) => b.classList.toggle('on', b.dataset.v === f.style));
    }
  };
  wireSteppers(fm, (name, val) => { f[name] = val; if (name === 'dose' || name === 'yield') updRatio(); });

  $$('[data-group]', fm).forEach((g) => {
    g.onclick = (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      const key = g.dataset.group;
      let val = b.dataset.v;
      if (key === 'rating') val = f.rating === +val ? 0 : +val;
      f[key] = val;
      if (key === 'style') f.styleManual = true;
      if (key === 'drink') {
        const byDrink = drinkDefaults(val);
        f.milkMl = byDrink.milkMl ?? DRINKS.find((d) => d.id === val).milk;
        if (byDrink.milk) f.milk = byDrink.milk;
        if (!editing) f.addins = (byDrink.addins || []).map((a) => ({ ...a }));
        f.taste = 'right';
        renderLog(v);
        return;
      }
      if (key === 'taste') {
        $$('button', g).forEach((x) => x.classList.toggle('on', x.dataset.v === val));
        return;
      }
      $$('button', g).forEach((x) => x.classList.toggle('on', key === 'rating' ? +x.dataset.v <= f.rating : x.dataset.v === String(val)));
    };
  });

  const bagSel = fm.elements.bagId;
  if (bagSel) bagSel.onchange = () => {
    f.bagId = bagSel.value;
    const r = suggestedRecipe(f.bagId);
    if (r && !editing) Object.assign(f, { dose: r.dose ?? f.dose, yield: r.yield ?? f.yield, time: r.time ?? f.time, grind: r.grind ?? f.grind });
    f.styleManual = false;
    renderLog(v);
  };
  if (fm.elements.drinkCustom) fm.elements.drinkCustom.oninput = (e) => (f.drinkCustom = e.target.value);
  fm.elements.notes.oninput = (e) => (f.notes = e.target.value);
  fm.elements.at.onchange = (e) => (f.at = parseDate(e.target.value) || Date.now());

  $('#addin-chips', fm).onclick = (e) => {
    const b = e.target.closest('[data-addin]');
    if (!b) return;
    let name = b.dataset.addin;
    if (name === '__custom') {
      name = prompt('Add-in name (e.g. Lavender syrup)');
      if (!name) return;
      name = name.trim();
      if (!db.prefs.addins.includes(name)) { db.prefs.addins.push(name); save(); }
    }
    const existing = f.addins.find((a) => a.name === name);
    if (existing) existing.amount = (num(existing.amount) || 0) + 1;
    else f.addins.push({ name, amount: /^chocolate$|cocoa/i.test(name) ? 20 : 1, unit: /^chocolate$|cocoa/i.test(name) ? 'g' : /sauce|honey|maple|sugar|cinnamon/i.test(name) ? 'tsp' : 'pump' });
    renderLog(v);
  };
  $('#addins', fm).oninput = (e) => {
    const row = e.target.closest('.addin-row');
    if (!row) return;
    f.addins[+row.dataset.i][e.target.dataset.k] = e.target.value;
  };
  $('#addins', fm).onclick = (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { f.addins.splice(+rm.dataset.rm, 1); renderLog(v); }
  };

  fm.onsubmit = (e) => { e.preventDefault(); submitShot(); };
}

function submitShot() {
  const f = form;
  const noCoffee = isNoCoffee(f.drink);
  const b = noCoffee ? null : bag(f.bagId);
  const shot = {
    id: editingShotId || uid(),
    at: f.at || Date.now(),
    drink: f.drink, drinkCustom: f.drink === 'other' ? f.drinkCustom.trim() : '',
    bagId: b?.id || null, beanId: b?.beanId || null,
    dose: noCoffee ? null : num(f.dose), yield: noCoffee ? null : num(f.yield), time: noCoffee ? null : num(f.time),
    grind: noCoffee ? '' : String(f.grind ?? '').trim(),
    style: noCoffee ? null : f.style, extraction: noCoffee ? null : f.extraction, taste: f.taste || null,
    milk: f.milkMl > 0 ? f.milk : null, milkMl: num(f.milkMl) || 0,
    addins: f.addins.filter((a) => a.name).map((a) => ({ name: a.name.trim(), amount: num(a.amount), unit: a.unit })),
    rating: f.rating || 0, notes: f.notes.trim(),
  };
  if (shot.grind && num(shot.grind) != null && String(num(shot.grind)) === shot.grind) shot.grind = num(shot.grind);

  const wasEditing = !!editingShotId;
  const prevState = JSON.stringify(db);
  if (wasEditing) db.shots = db.shots.map((s) => (s.id === shot.id ? shot : s));
  else db.shots.push(shot);

  if (b) {
    if (b.status === 'sealed') { b.status = 'open'; b.openedAt = b.openedAt || shot.at; }
    if (!b.openedAt) b.openedAt = shot.at;
    const bn = bean(b.beanId);
    // Remember the recipe that tasted right, so it's waiting next time you buy these beans.
    if (bn && shot.extraction === 'right' && shot.dose) {
      bn.recipe = { ...pick(shot), updatedAt: shot.at };
    }
  }
  if (!wasEditing) {
    db.prefs.last = noCoffee ? { ...db.prefs.last, drink: shot.drink } : { drink: shot.drink, bagId: shot.bagId, milk: shot.milk || db.prefs.last?.milk, ...pick(shot) };
    db.prefs.lastByDrink[shot.drink] = { milk: shot.milk, milkMl: shot.milkMl, addins: shot.addins, taste: shot.taste };
  }
  // Remember amounts that tasted right as this drink's go-to.
  if (shot.taste === 'right' && (shot.addins.length || noCoffee)) {
    db.prefs.goTo = db.prefs.goTo || {};
    db.prefs.goTo[shot.drink] = { milk: shot.milk, milkMl: shot.milkMl, addins: shot.addins, at: shot.at };
  }
  save();

  // Prompt to finish the bag if it's (nearly) empty.
  const emptyBag = b && b.status === 'open' && bagRemaining(b) < (shot.dose || 18) * 0.6 ? b : null;

  editingShotId = null;
  form = null;
  if (wasEditing) { toast('Drink updated'); setTab('history'); return; }
  render();
  window.scrollTo(0, 0);
  toast(`Logged ${drinkLabel(shot.drink, shot.drinkCustom).toLowerCase()} ☕`, { label: 'Undo', run: () => { db = JSON.parse(prevState); save(); form = null; render(); } });
  if (emptyBag) setTimeout(() => confirmFinishBag(emptyBag.id, true), 600);
  checkReorder();
}

/* ---------- HISTORY ---------- */
function renderHistory(v) {
  const shots = [...db.shots].sort((a, b) => b.at - a.at);
  if (!shots.length) {
    v.innerHTML = `<div class="empty-state"><div class="e">☕</div><p>No drinks yet. Log your first one from the Log tab.</p></div>`;
    return;
  }
  const now = Date.now();
  const week = shots.filter((s) => s.at > now - 7 * DAY);
  const { rate } = gramsPerDay();
  const coffee = week.filter((s) => s.extraction);
  const right = coffee.filter((s) => s.extraction === 'right').length;
  const life = bagLifeStats();
  let html = `<div class="stats">
      <div class="stat"><div class="v">${week.length}</div><div class="l">drinks this week</div></div>
      <div class="stat"><div class="v">${rate == null ? '—' : round(rate, 0) + 'g'}</div><div class="l">beans / day (14d)</div></div>
      <div class="stat"><div class="v">${coffee.length ? Math.round((right / coffee.length) * 100) : 0}%</div><div class="l">just right (7d)</div></div>
    </div>
    ${life ? `<p class="small muted" style="margin:10px 4px 0">A bag lasts you about <b>${round(life.avgDays, 0)} days</b> (avg of ${life.count} bag${life.count > 1 ? 's' : ''}, ~${Math.round(life.avgGrams)} g).</p>` : ''}`;
  let day = null;
  let open = false;
  for (const s of shots.slice(0, 300)) {
    const d = startOfDay(s.at);
    if (d !== day) {
      if (open) html += `</div>`;
      day = d;
      html += `<div class="day-head">${relDay(s.at).replace(/^./, (c) => c.toUpperCase())}${daysBetween(now, s.at) < -6 ? '' : ' · ' + fmtDate(s.at)}</div><div class="list">`;
      open = true;
    }
    const bn = bean(s.beanId);
    const extras = [s.milkMl ? `${s.milkMl}ml ${s.milk || 'milk'}` : '', addinsLine(s.addins), s.taste && s.taste !== 'right' && s.addins?.length ? (s.taste === 'more' ? '(too much)' : '(not enough)') : ''].filter(Boolean).join(', ');
    html += `<button class="item" data-shot="${s.id}">
      <div class="grow">
        <div class="row spread"><span class="t">${esc(drinkLabel(s.drink, s.drinkCustom))}</span><span class="small muted">${fmtTime(s.at)}</span></div>
        ${s.dose ? `<div class="s">${esc(bn ? beanName(bn) : 'Untracked beans')}</div>
        <div class="s">${esc(recipeLine(s))} · ${esc(s.style || '')} <span class="badge ${s.extraction}">${s.extraction === 'right' ? 'just right' : s.extraction || ''}</span>${s.rating ? ' ' + '★'.repeat(s.rating) : ''}</div>` : s.rating ? `<div class="s">${'★'.repeat(s.rating)}</div>` : ''}
        ${extras ? `<div class="s">${esc(extras)}</div>` : ''}
        ${s.notes ? `<div class="s"><i>${esc(s.notes)}</i></div>` : ''}
      </div></button>`;
  }
  if (open) html += `</div>`;
  v.innerHTML = html;
  $$('[data-shot]', v).forEach((el) => (el.onclick = () => editShot(el.dataset.shot)));
}

function editShot(id) {
  const s = db.shots.find((x) => x.id === id);
  if (!s) return;
  editingShotId = id;
  form = { ...s, taste: s.taste || 'right', extraction: s.extraction || 'right', drinkCustom: s.drinkCustom || '', bagId: s.bagId || '', milk: s.milk || 'Whole', addins: (s.addins || []).map((a) => ({ ...a })), notes: s.notes || '', styleManual: true, dose: s.dose ?? '', yield: s.yield ?? '', time: s.time ?? '', grind: s.grind ?? '' };
  setTab('log');
}

/* ---------- BEANS ---------- */
const BEAN_SORTS = [
  { id: 'recent', label: 'Recent' }, { id: 'rating', label: 'Rating' }, { id: 'name', label: 'Name' },
  { id: 'roaster', label: 'Roaster' }, { id: 'most', label: 'Most made' },
];
const BEAN_FILTERS = [
  { id: 'all', label: 'All' }, { id: 'unrated', label: 'Unrated' }, { id: 'untried', label: 'Not tried yet' }, { id: 'tried', label: 'Tried' },
];
const lastUsed = (id) => Math.max(bean(id)?.createdAt || 0, ...shotsForBean(id).map((s) => s.at), ...db.bags.filter((b) => b.beanId === id).map((b) => b.purchasedAt || b.orderedAt || 0));
/** Tried = you've had it: drinks logged, a bag opened/finished, rated, or added as "Tried before". */
const isTried = (bn) => !!(bn.tried || bn.rating || shotsForBean(bn.id).length || db.bags.some((b) => b.beanId === bn.id && (b.status === 'open' || b.status === 'finished')));

function beanLibrary() {
  const sort = db.prefs.beanSort || 'recent';
  const filter = db.prefs.beanFilter || 'all';
  const q = (beanSearch || '').trim().toLowerCase();
  const byName = (a, b) => beanName(a).localeCompare(beanName(b), undefined, { sensitivity: 'base' });
  const cmp = {
    recent: (a, b) => lastUsed(b.id) - lastUsed(a.id),
    rating: (a, b) => (b.rating || 0) - (a.rating || 0) || lastUsed(b.id) - lastUsed(a.id),
    name: (a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }) || byName(a, b),
    roaster: byName,
    most: (a, b) => shotsForBean(b.id).length - shotsForBean(a.id).length || lastUsed(b.id) - lastUsed(a.id),
  }[sort];
  return db.beans
    .filter((bn) => filter === 'all' || (filter === 'unrated' ? !bn.rating : filter === 'untried' ? !isTried(bn) : isTried(bn)))
    .filter((bn) => !q || [bn.roaster, bn.name, bn.origin, bn.process, bn.notes].some((x) => (x || '').toLowerCase().includes(q)))
    .sort(cmp);
}
function libraryHTML() {
  const list = beanLibrary();
  if (!db.beans.length) return `<div class="card muted small">No beans yet.</div>`;
  if (!list.length) return `<div class="card muted small">No beans match.</div>`;
  return `<div class="list">${list.map((bn) => {
    const n = shotsForBean(bn.id).length;
    const bagsN = db.bags.filter((b) => b.beanId === bn.id).length;
    const tried = isTried(bn);
    return `<button class="item" data-bean="${bn.id}"><div class="grow">
      <div class="row spread"><span class="t">${esc(beanName(bn))}</span>${bn.rating ? `<span class="rating-sm">${'★'.repeat(bn.rating)}</span>` : tried ? '' : '<span class="badge">not tried</span>'}</div>
      <div class="s">${bn.recipe ? esc(recipeLine(bn.recipe)) : 'No recipe yet'}</div>
      <div class="s">${bagsN} bag${bagsN === 1 ? '' : 's'} · ${n} drink${n === 1 ? '' : 's'}${db.queue.includes(bn.id) ? ' · up next' : ''}</div></div><span class="chev">›</span></button>`;
  }).join('')}</div>`;
}
let beanSearch = '';

function renderBeans(v) {
  const bags = onHandBags();
  const ordered = orderedBags();
  const sort = db.prefs.beanSort || 'recent';
  const filter = db.prefs.beanFilter || 'all';
  $('#topbar-action').innerHTML = `<button class="btn primary sm" data-act="add-bean">+ Add</button>`;

  v.innerHTML = `
    ${forecastCard(false)}
    <div class="section-title"><span>On hand</span></div>
    ${bags.length ? `<div class="list">${bags.map((b) => bagItem(b)).join('')}</div>` : `<div class="card muted small">Nothing on the shelf. Tap a bean below and choose “Bought a bag”.</div>`}
    ${ordered.length ? `<div class="section-title"><span>On the way</span></div><div class="list">${ordered.map((b) => bagItem(b)).join('')}</div>` : ''}
    <div class="section-title"><span>Up next</span><span class="small" style="text-transform:none;letter-spacing:0">used for reorder timing</span></div>
    ${db.queue.length ? `<div class="list">${db.queue.map((id, i) => {
      const bn = bean(id);
      if (!bn) return '';
      return `<div class="item"><div class="grow"><div class="t">${i + 1}. ${esc(beanName(bn))}</div><div class="s">${bn.leadDays ?? db.settings.defaultLeadDays}-day lead time${bn.orderUrl ? ' · has order link' : ''}</div></div>
        <button class="icon-btn" data-q-up="${i}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon-btn" data-q-rm="${i}" aria-label="Remove">✕</button></div>`;
    }).join('')}</div>` : `<div class="card muted small">Queue beans you want to try next (or rebuy). Without a queue, Crema assumes you'll rebuy what you're drinking.</div>`}
    <div class="section-title" id="lib-top"><span>All beans (${db.beans.length})</span></div>
    ${db.beans.length > 1 ? `<div class="lib-controls">
      <input type="search" id="bean-search" placeholder="Search roaster, name, notes…" value="${esc(beanSearch)}" autocomplete="off">
      <div class="lib-row"><span class="label">Sort</span><div class="chips scroll" data-lib="beanSort">${BEAN_SORTS.map((o) => `<button type="button" class="chip small ${sort === o.id ? 'on' : ''}" data-v="${o.id}">${o.label}</button>`).join('')}</div></div>
      <div class="lib-row"><span class="label">Show</span><div class="chips scroll" data-lib="beanFilter">${BEAN_FILTERS.map((o) => `<button type="button" class="chip small ${filter === o.id ? 'on' : ''}" data-v="${o.id}">${o.label}</button>`).join('')}</div></div>
    </div>` : ''}
    <div id="bean-lib">${libraryHTML()}</div>
  `;
  const wireLib = () => $$('[data-bean]', v).forEach((el) => (el.onclick = () => { sub = { kind: 'bean', id: el.dataset.bean }; render(); window.scrollTo(0, 0); }));
  wireLib();
  const search = $('#bean-search', v);
  if (search) search.oninput = () => { beanSearch = search.value; $('#bean-lib', v).innerHTML = libraryHTML(); wireLib(); };
  $$('[data-lib]', v).forEach((g) => (g.onclick = (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    db.prefs[g.dataset.lib] = b.dataset.v;
    save();
    $$('button', g).forEach((x) => x.classList.toggle('on', x === b));
    $('#bean-lib', v).innerHTML = libraryHTML();
    wireLib();
  }));
  $$('[data-q-up]', v).forEach((el) => (el.onclick = () => { const i = +el.dataset.qUp; [db.queue[i - 1], db.queue[i]] = [db.queue[i], db.queue[i - 1]]; save(); render(); }));
  $$('[data-q-rm]', v).forEach((el) => (el.onclick = () => { db.queue.splice(+el.dataset.qRm, 1); save(); render(); }));
  $$('[data-bag]', v).forEach((el) => (el.onclick = () => bagActions(el.dataset.bag)));
}

function bagItem(b) {
  const bn = bean(b.beanId);
  const rem = bagRemaining(b);
  const pct = b.weight ? Math.min(100, (rem / b.weight) * 100) : 0;
  let sub;
  if (b.status === 'ordered') sub = `Ordered ${fmtDate(b.orderedAt)} · expected ${b.expectedAt ? relDay(b.expectedAt) : '?'}`;
  else if (b.status === 'sealed') sub = `Sealed · ${fmtBagW(b.weight, b.unit)}${b.roastedAt ? ` · roasted ${fmtDate(b.roastedAt)}` : ''}`;
  else sub = `${Math.round(rem)} of ${Math.round(b.weight)} g left · opened ${fmtDate(b.openedAt)}${b.roastedAt ? ` · roasted ${fmtDate(b.roastedAt)}` : ''}`;
  return `<button class="item" data-bag="${b.id}"><div class="grow">
    <div class="row spread"><span class="t">${esc(beanName(bn))}</span><span class="badge ${b.status === 'open' ? 'open' : ''}">${b.status}</span></div>
    <div class="s">${sub}</div>
    ${b.status === 'open' ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ''}
  </div></button>`;
}

function bagActions(id) {
  const b = bag(id);
  const bn = bean(b.beanId);
  openSheet(`<h3>${esc(beanName(bn))}</h3>
    <p class="muted small" style="margin-top:-6px">${fmtBagW(b.weight, b.unit)} bag · ${b.status}</p>
    <div class="stack">
      ${b.status === 'ordered' ? `<button class="btn block" data-a="arrived">It arrived</button>` : ''}
      ${b.status === 'sealed' ? `<button class="btn block" data-a="open">Open this bag</button>` : ''}
      ${b.status === 'open' ? `<button class="btn block" data-a="finish">Finished this bag</button><button class="btn block" data-a="adjust">Correct how much is left</button>` : ''}
      <button class="btn block" data-a="edit">Edit bag details</button>
      <button class="btn block" data-a="bean">View bean & recipe</button>
      <button class="btn block danger" data-a="delete">Delete bag</button>
    </div>`, (s) => {
    s.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      if (a === 'arrived') { markArrived(id); closeSheet(); }
      if (a === 'open') { b.status = 'open'; b.openedAt = Date.now(); save(); closeSheet(); render(); }
      if (a === 'finish') { closeSheet(); confirmFinishBag(id); }
      if (a === 'adjust') {
        const v = num(prompt('How many grams are left in the bag?', Math.round(bagRemaining(b))));
        if (v != null) { b.adjust = (b.adjust || 0) + (v - bagRemaining(b)); save(); }
        closeSheet(); render();
      }
      if (a === 'edit') { closeSheet(); bagForm(b.beanId, id); }
      if (a === 'bean') { closeSheet(); sub = { kind: 'bean', id: b.beanId }; setTab('beans', true); }
      if (a === 'delete') {
        if (confirm('Delete this bag? Drinks logged from it are kept.')) { db.bags = db.bags.filter((x) => x.id !== id); save(); }
        closeSheet(); render();
      }
    };
  });
}

function confirmFinishBag(id, auto) {
  const b = bag(id);
  if (!b || b.status === 'finished') return;
  const last = shotsForBag(id).sort((x, y) => y.at - x.at)[0];
  const bn = bean(b.beanId);
  openSheet(`<h3>${auto ? 'Bag empty?' : 'Finish bag'}</h3>
    <p class="small muted">${esc(beanName(bn))}${auto ? ` — looks like about ${Math.round(bagRemaining(b))} g is left.` : ''}</p>
    <p>Crema will save the settings you ended on so they're ready next time you buy these beans:</p>
    <form id="fin" class="stack">
      <div class="grid2">
        ${stepper('dose', 'Dose', last?.dose ?? bn?.recipe?.dose ?? '', 0.1, 'g')}
        ${stepper('yield', 'Yield', last?.yield ?? bn?.recipe?.yield ?? '', 0.5, 'g')}
        ${stepper('grind', 'Grind', last?.grind ?? bn?.recipe?.grind ?? '', db.settings.grindStep || 1, '')}
        ${stepper('time', 'Time', last?.time ?? bn?.recipe?.time ?? '', 1, 's')}
      </div>
      <label class="field"><span>Notes for next time</span><textarea name="notes" placeholder="e.g. went 1 finer as beans aged">${esc(b.endNotes || '')}</textarea></label>
      <div class="label">How did you like these beans?</div>
      <div class="stars" id="fin-stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${(bn?.rating || 0) >= n ? 'on' : ''}" data-v="${n}">★</button>`).join('')}</div>
      <label class="row"><input type="checkbox" name="queue" ${db.queue.includes(b.beanId) ? 'checked' : ''} style="width:22px;height:22px"> <span>Add to “Up next” (buy again)</span></label>
      <button class="btn primary block" type="submit">Mark finished</button>
      ${auto ? `<button class="btn block" type="button" data-a="notyet">Not yet</button>` : ''}
    </form>`, (s) => {
    const fm = $('#fin', s);
    wireSteppers(fm);
    let rating = bn?.rating || 0;
    $('#fin-stars', s).onclick = (e) => {
      const btn = e.target.closest('[data-v]');
      if (!btn) return;
      rating = +btn.dataset.v;
      $$('#fin-stars button', s).forEach((x) => x.classList.toggle('on', +x.dataset.v <= rating));
    };
    const nb = $('[data-a=notyet]', s);
    if (nb) nb.onclick = closeSheet;
    fm.onsubmit = (e) => {
      e.preventDefault();
      const el = fm.elements;
      b.status = 'finished';
      b.finishedAt = Date.now();
      b.endRecipe = { dose: num(el.dose.value), yield: num(el.yield.value), grind: el.grind.value.trim(), time: num(el.time.value) };
      b.endNotes = el.notes.value.trim();
      if (bn) {
        if (rating) bn.rating = rating;
        if (!bn.recipe && b.endRecipe.dose) bn.recipe = { ...b.endRecipe, updatedAt: Date.now() };
        if (el.queue.checked && !db.queue.includes(bn.id)) db.queue.push(bn.id);
        if (!el.queue.checked) db.queue = db.queue.filter((q) => q !== bn.id);
      }
      save();
      closeSheet();
      form = null;
      const days = b.openedAt ? Math.max(1, daysBetween(b.openedAt, b.finishedAt)) : null;
      toast(days ? `Bag finished — it lasted ${days} day${days > 1 ? 's' : ''}` : 'Bag finished');
      render();
      checkReorder();
    };
  });
}

function renderBean(v, id) {
  const bn = bean(id);
  if (!bn) { sub = null; return renderBeans(v); }
  const bags = db.bags.filter((b) => b.beanId === id).sort((a, b) => (b.purchasedAt || b.orderedAt || 0) - (a.purchasedAt || a.orderedAt || 0));
  const shots = shotsForBean(id);
  const end = lastBagEnd(id);
  const life = bagLifeStats(id);
  const inQueue = db.queue.includes(id);
  $('#topbar-action').innerHTML = `<button class="btn sm" data-act="back">‹ Beans</button>`;
  v.innerHTML = `
    <div class="card">
      <div style="font-size:22px;font-weight:700">${esc(bn.name || 'Unnamed')}</div>
      <div class="muted">${esc(bn.roaster || '')}${bn.origin ? ' · ' + esc(bn.origin) : ''}${bn.process ? ' · ' + esc(bn.process) : ''}${bn.roast ? ' · ' + esc(bn.roast) + ' roast' : ''}</div>
      <div class="row" style="margin-top:6px"><div class="stars" id="bean-stars" aria-label="Your rating">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${(bn.rating || 0) >= n ? 'on' : ''}" data-rate="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}</div>
        <span class="small muted">${bn.rating ? 'Your rating' : 'Tap to rate'}</span></div>
      ${bn.notes ? `<p class="small">${esc(bn.notes)}</p>` : ''}
      <div class="small muted" style="margin-top:6px">Bag: ${fmtBagW(bn.bagSize || 250, bn.bagUnit)}${bn.price ? ` · $${esc(bn.price)}` : ''} · ${bn.leadDays ?? db.settings.defaultLeadDays}-day delivery</div>
      <div class="row wrap" style="margin-top:12px">
        ${bn.orderUrl ? `<a class="btn primary sm" href="${esc(bn.orderUrl)}" target="_blank" rel="noopener">Order ↗</a>` : ''}
        <button class="btn sm" data-b="bought">Bought a bag</button>
        <button class="btn sm" data-b="ordered">Ordered</button>
        <button class="btn sm" data-b="queue">${inQueue ? '✓ In Up next' : '+ Up next'}</button>
        <button class="btn sm" data-b="edit">Edit</button>
      </div>
    </div>
    <div class="card"><h2>Dialed-in recipe</h2>
      ${bn.recipe ? recipeBlock(bn.recipe) + `<div class="small muted" style="margin-top:6px">Last “just right” shot${bn.recipe.updatedAt ? ', ' + fmtDate(bn.recipe.updatedAt) : ''}. <a href="#" data-b="edit-recipe">Edit</a></div>`
        : `<div class="muted small">Log a shot marked “Just right” with these beans and it’ll be saved here. <a href="#" data-b="edit-recipe">Enter manually</a></div>`}
    </div>
    ${end ? `<div class="card"><h2>End of last bag · ${fmtDate(end.finishedAt)}</h2>${recipeBlock(end)}</div>` : ''}
    ${life ? `<div class="card"><h2>How long it lasts</h2><div>A ${fmtBagW(life.avgGrams, bn.bagUnit)} bag lasted you <b>${round(life.avgDays, 1)} days</b> on average (${life.count} bag${life.count > 1 ? 's' : ''}).</div></div>` : ''}
    <div class="section-title"><span>Bags (${bags.length})</span></div>
    ${bags.length ? `<div class="list">${bags.map((b) => {
      const n = shotsForBag(b.id).length;
      const lasted = b.finishedAt && b.openedAt ? Math.max(1, daysBetween(b.openedAt, b.finishedAt)) : null;
      return `<button class="item" data-bag="${b.id}"><div class="grow">
        <div class="row spread"><span class="t">${fmtBagW(b.weight, b.unit)} · ${b.purchasedAt ? fmtDate(b.purchasedAt, { month: 'short', day: 'numeric', year: 'numeric' }) : b.orderedAt ? 'ordered ' + fmtDate(b.orderedAt) : ''}</span><span class="badge ${b.status === 'open' ? 'open' : ''}">${b.status}</span></div>
        <div class="s">${n} drink${n === 1 ? '' : 's'}${lasted ? ` · lasted ${lasted} days` : ''}${b.status === 'open' ? ` · ${Math.round(bagRemaining(b))} g left` : ''}</div>
        ${b.endRecipe ? `<div class="s">Ended on: ${esc(recipeLine(b.endRecipe))}</div>` : ''}
        ${b.endNotes ? `<div class="s"><i>${esc(b.endNotes)}</i></div>` : ''}
      </div></button>`;
    }).join('')}</div>` : `<div class="card muted small">No bags yet.</div>`}
    <div class="section-title"><span>Recent drinks (${shots.length})</span></div>
    ${shots.length ? `<div class="list">${shots.slice(0, 15).map((s) => `<button class="item" data-shot="${s.id}"><div class="grow">
        <div class="row spread"><span class="t">${esc(drinkLabel(s.drink, s.drinkCustom))}</span><span class="small muted">${fmtDate(s.at)}</span></div>
        <div class="s">${esc(recipeLine(s))} <span class="badge ${s.extraction}">${s.extraction === 'right' ? 'just right' : s.extraction}</span></div></div></button>`).join('')}</div>` : `<div class="card muted small">No drinks with these beans yet.</div>`}
    <button class="btn danger block" style="margin-top:22px" data-b="delete">Delete bean</button>
  `;
  v.onclick = null;
  $$('[data-b]', v).forEach((el) => (el.onclick = (e) => {
    e.preventDefault();
    const a = el.dataset.b;
    if (a === 'bought') bagForm(id);
    if (a === 'ordered') orderedForm(id);
    if (a === 'queue') { db.queue = inQueue ? db.queue.filter((q) => q !== id) : [...db.queue, id]; save(); render(); }
    if (a === 'edit') beanForm(id);
    if (a === 'edit-recipe') recipeForm(id);
    if (a === 'delete') {
      if (confirm(`Delete ${beanName(bn)} and its bags? Logged drinks are kept.`)) {
        db.beans = db.beans.filter((b) => b.id !== id);
        db.bags = db.bags.filter((b) => b.beanId !== id);
        db.queue = db.queue.filter((q) => q !== id);
        save(); sub = null; render();
      }
    }
  }));
  $$('[data-bag]', v).forEach((el) => (el.onclick = () => bagActions(el.dataset.bag)));
  $$('[data-shot]', v).forEach((el) => (el.onclick = () => editShot(el.dataset.shot)));
  $$('[data-rate]', v).forEach((el) => (el.onclick = () => {
    const n = +el.dataset.rate;
    bn.rating = bn.rating === n ? 0 : n; // tap the same star again to clear
    save();
    render();
  }));
}

/* ---------- forms (sheets) ---------- */
function weightInput(name, label, grams, unit) {
  unit = unit || db.settings.bagUnit;
  return `<div class="field"><span class="label">${esc(label)}</span><div class="wt">
    <input type="number" inputmode="decimal" step="any" name="${name}" value="${fromG(grams, unit)}">
    <div class="seg unit" data-unit-for="${name}">${['g', 'oz'].map((u) => `<button type="button" data-u="${u}" class="${u === unit ? 'on' : ''}">${u}</button>`).join('')}</div>
    <input type="hidden" name="${name}Unit" value="${unit}"></div></div>`;
}
function setWeight(fm, name, grams, unit) {
  fm.elements[name].value = fromG(grams, unit);
  fm.elements[name].dataset.g = grams ?? ''; // exact grams, so toggling units doesn't drift
  fm.elements[name + 'Unit'].value = unit;
  $$(`[data-unit-for="${name}"] button`, fm).forEach((b) => b.classList.toggle('on', b.dataset.u === unit));
}
function wireWeights(fm) {
  $$('[data-unit-for]', fm).forEach((seg) => {
    const inp = fm.elements[seg.dataset.unitFor];
    inp.dataset.g = toG(num(inp.value), fm.elements[seg.dataset.unitFor + 'Unit'].value) ?? '';
    inp.addEventListener('input', () => (inp.dataset.g = toG(num(inp.value), fm.elements[seg.dataset.unitFor + 'Unit'].value) ?? ''));
  });
  $$('[data-unit-for]', fm).forEach((seg) => (seg.onclick = (e) => {
    const b = e.target.closest('[data-u]');
    if (!b) return;
    const name = seg.dataset.unitFor;
    const old = fm.elements[name + 'Unit'].value;
    if (old === b.dataset.u) return;
    setWeight(fm, name, num(fm.elements[name].dataset.g), b.dataset.u);
    db.settings.bagUnit = b.dataset.u; // remember preferred unit
    save();
  }));
}
const readWeight = (fm, name) => ({ grams: num(fm.elements[name].dataset.g) ?? toG(num(fm.elements[name].value), fm.elements[name + 'Unit'].value), unit: fm.elements[name + 'Unit'].value });

function beanForm(id) {
  const bn = id ? bean(id) : { bagSize: db.settings.bagUnit === 'oz' ? toG(12, 'oz') : 250, bagUnit: db.settings.bagUnit, leadDays: db.settings.defaultLeadDays };
  openSheet(`<h3>${id ? 'Edit beans' : 'Add beans'}</h3>
    <form id="bf" class="stack">
      <div class="grid2">
        <label class="field"><span>Roaster</span><input type="text" name="roaster" value="${esc(bn.roaster)}" placeholder="Methodical" list="roasters"></label>
        <label class="field"><span>Name</span><input type="text" name="name" value="${esc(bn.name)}" placeholder="Late Night" required></label>
      </div>
      <datalist id="roasters">${[...new Set(db.beans.map((b) => b.roaster).filter(Boolean))].map((r) => `<option value="${esc(r)}">`).join('')}</datalist>
      <div class="grid2">
        <label class="field"><span>Origin</span><input type="text" name="origin" value="${esc(bn.origin)}" placeholder="Blend / Ethiopia…"></label>
        <label class="field"><span>Process</span><input type="text" name="process" value="${esc(bn.process)}" placeholder="Washed, natural…"></label>
      </div>
      <label class="field"><span>Roast</span><select name="roast">${['', 'Light', 'Medium-light', 'Medium', 'Medium-dark', 'Dark'].map((r) => `<option ${bn.roast === r ? 'selected' : ''} value="${r}">${r || '—'}</option>`).join('')}</select></label>
      ${weightInput('bagSize', 'Bag size', bn.bagSize, bn.bagUnit || 'g')}
      <div class="grid2">
        <label class="field"><span>Price</span><input type="number" inputmode="decimal" step="any" name="price" value="${esc(bn.price)}"></label>
        <label class="field"><span>Delivery days</span><input type="number" inputmode="numeric" name="leadDays" value="${esc(bn.leadDays)}"></label>
      </div>
      <label class="field"><span>Where to order (link)</span><input type="url" name="orderUrl" value="${esc(bn.orderUrl)}" placeholder="https://…"></label>
      <label class="field"><span>Tasting notes</span><textarea name="notes" placeholder="Chocolate, cherry, toffee…">${esc(bn.notes)}</textarea></label>
      <div><div class="label">Your rating</div>
        <div class="stars" id="bf-stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${(bn.rating || 0) >= n ? 'on' : ''}" data-v="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}</div></div>
      ${id ? '' : `<div class="label">Do you have these now?</div>
      <div class="seg" id="bf-have">
        <button type="button" class="on" data-v="open">Open bag</button>
        <button type="button" data-v="sealed">Sealed bag</button>
        <button type="button" data-v="ordered">Ordered</button>
        <button type="button" data-v="want">Want next</button>
        <button type="button" data-v="none">Tried before</button>
      </div>
      <details class="more"><summary>Already know your recipe?</summary>
        <div class="grid2" style="margin-top:8px">
          ${stepper('dose', 'Dose', '', 0.1, 'g')}${stepper('yield', 'Yield', '', 0.5, 'g')}
          ${stepper('grind', 'Grind', '', db.settings.grindStep || 1, '')}${stepper('time', 'Time', '', 1, 's')}
        </div></details>`}
      <button class="btn primary block" type="submit">${id ? 'Save' : 'Add beans'}</button>
    </form>`, (s) => {
    const fm = $('#bf', s);
    wireSteppers(fm);
    wireWeights(fm);
    let have = 'open';
    let rating = bn.rating || 0;
    $('#bf-stars', s).onclick = (e) => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      rating = rating === +b.dataset.v ? 0 : +b.dataset.v;
      $$('#bf-stars button', s).forEach((x) => x.classList.toggle('on', +x.dataset.v <= rating));
    };
    const seg = $('#bf-have', s);
    if (seg) seg.onclick = (e) => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      have = b.dataset.v;
      $$('button', seg).forEach((x) => x.classList.toggle('on', x === b));
    };
    fm.onsubmit = (e) => {
      e.preventDefault();
      const el = fm.elements;
      const data = {
        roaster: el.roaster.value.trim(), name: el.name.value.trim(), origin: el.origin.value.trim(), process: el.process.value.trim(),
        roast: el.roast.value, bagSize: readWeight(fm, 'bagSize').grams || 250, bagUnit: readWeight(fm, 'bagSize').unit, price: num(el.price.value), leadDays: num(el.leadDays.value) ?? db.settings.defaultLeadDays,
        orderUrl: el.orderUrl.value.trim(), notes: el.notes.value.trim(), rating,
      };
      if (id) { Object.assign(bn, data); save(); closeSheet(); render(); return; }
      const nb = { id: uid(), createdAt: Date.now(), recipe: null, ...data };
      if (el.dose?.value) nb.recipe = { dose: num(el.dose.value), yield: num(el.yield.value), grind: el.grind.value.trim(), time: num(el.time.value), updatedAt: Date.now() };
      db.beans.push(nb);
      const now = Date.now();
      if (have === 'open' || have === 'sealed') db.bags.push({ id: uid(), beanId: nb.id, weight: nb.bagSize, unit: nb.bagUnit, status: have, purchasedAt: now, openedAt: have === 'open' ? now : null });
      if (have === 'ordered') db.bags.push({ id: uid(), beanId: nb.id, weight: nb.bagSize, unit: nb.bagUnit, status: 'ordered', orderedAt: now, expectedAt: now + nb.leadDays * DAY });
      if (have === 'want') db.queue.push(nb.id);
      if (have === 'none') nb.tried = true;
      save();
      closeSheet();
      form = null;
      toast(`Added ${beanName(nb)}`);
      render();
    };
  });
}

function bagForm(beanId, bagId) {
  const bn = bean(beanId);
  const b = bagId ? bag(bagId) : { weight: bn.bagSize || 250, unit: bn.bagUnit || 'g', status: 'sealed', purchasedAt: Date.now() };
  const end = lastBagEnd(beanId, bagId);
  openSheet(`<h3>${bagId ? 'Edit bag' : 'Bought a bag'}</h3>
    <p class="small muted" style="margin-top:-6px">${esc(beanName(bn))}</p>
    ${!bagId && (bn.recipe || end) ? `<div class="hint" style="margin-bottom:12px">Welcome back! ${bn.recipe ? `Your dialed-in recipe: <b>${esc(recipeLine(bn.recipe))}</b>` : ''}${end ? `<br>End of last bag: <b>${esc(recipeLine(end))}</b>` : ''}</div>` : ''}
    <form id="bagf" class="stack">
      <div class="grid2">
        ${weightInput('weight', 'Bag size', b.weight, b.unit || 'g')}
        <label class="field"><span>Status</span><select name="status">${['sealed', 'open', 'ordered', 'finished'].map((s) => `<option ${b.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Bought</span><input type="date" name="purchasedAt" value="${b.purchasedAt ? isoDate(b.purchasedAt) : ''}"></label>
        <label class="field"><span>Roast date</span><input type="date" name="roastedAt" value="${b.roastedAt ? isoDate(b.roastedAt) : ''}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Opened</span><input type="date" name="openedAt" value="${b.openedAt ? isoDate(b.openedAt) : ''}"></label>
        <label class="field"><span>Finished</span><input type="date" name="finishedAt" value="${b.finishedAt ? isoDate(b.finishedAt) : ''}"></label>
      </div>
      <button class="btn primary block" type="submit">Save</button>
    </form>`, (s) => {
    const fm = $('#bagf', s);
    wireWeights(fm);
    fm.onsubmit = (e) => {
      e.preventDefault();
      const el = fm.elements;
      const data = {
        weight: readWeight(fm, 'weight').grams || 250, unit: readWeight(fm, 'weight').unit, status: el.status.value,
        purchasedAt: parseDate(el.purchasedAt.value), roastedAt: parseDate(el.roastedAt.value),
        openedAt: parseDate(el.openedAt.value), finishedAt: parseDate(el.finishedAt.value),
      };
      if (data.status === 'open' && !data.openedAt) data.openedAt = Date.now();
      if (data.status === 'finished' && !data.finishedAt) data.finishedAt = Date.now();
      if (bagId) Object.assign(b, data);
      else {
        db.bags.push({ id: uid(), beanId, ...data });
        // Bought what was first in the queue → take it off.
        if (db.queue[0] === beanId) db.queue.shift();
      }
      save(); closeSheet(); form = null; render(); checkReorder();
    };
  });
}

function orderedForm(beanId) {
  const options = db.beans.slice().sort((a, b) => (db.queue.indexOf(a.id) + 1 || 999) - (db.queue.indexOf(b.id) + 1 || 999));
  if (!options.length) { beanForm(); return; }
  const sel = beanId || nextBean()?.bean?.id || options[0].id;
  const lead = (id) => bean(id)?.leadDays ?? db.settings.defaultLeadDays;
  openSheet(`<h3>I ordered beans</h3>
    <form id="of" class="stack">
      <label class="field"><span>Which beans?</span><select name="beanId">${options.map((b) => `<option value="${b.id}" ${b.id === sel ? 'selected' : ''}>${esc(beanName(b))}</option>`).join('')}</select></label>
      <div class="grid2">
        ${weightInput('weight', 'Bag size', bean(sel).bagSize || 250, bean(sel).bagUnit || 'g')}
        <label class="field"><span>Expected</span><input type="date" name="expectedAt" value="${isoDate(Date.now() + lead(sel) * DAY)}"></label>
      </div>
      <button class="btn primary block" type="submit">Save order</button>
      <button class="btn ghost block" type="button" data-a="new">+ It's a new bean</button>
    </form>`, (s) => {
    const fm = $('#of', s);
    wireWeights(fm);
    fm.elements.beanId.onchange = () => {
      const id = fm.elements.beanId.value;
      setWeight(fm, 'weight', bean(id).bagSize || 250, bean(id).bagUnit || 'g');
      fm.elements.expectedAt.value = isoDate(Date.now() + lead(id) * DAY);
    };
    $('[data-a=new]', s).onclick = () => { closeSheet(); beanForm(); };
    fm.onsubmit = (e) => {
      e.preventDefault();
      const id = fm.elements.beanId.value;
      db.bags.push({ id: uid(), beanId: id, weight: readWeight(fm, 'weight').grams || 250, unit: readWeight(fm, 'weight').unit, status: 'ordered', orderedAt: Date.now(), expectedAt: parseDate(fm.elements.expectedAt.value) });
      if (db.queue[0] === id) db.queue.shift();
      save(); closeSheet(); toast('Order saved'); render(); checkReorder();
    };
  });
}

function markArrived(id) {
  const b = bag(id);
  if (!b) return;
  b.status = 'sealed';
  b.purchasedAt = Date.now();
  // Learn the real delivery time for this bean.
  const bn = bean(b.beanId);
  if (bn && b.orderedAt) {
    const actual = Math.max(1, daysBetween(b.orderedAt, Date.now()));
    bn.leadDays = bn.leadDays ? Math.round((bn.leadDays + actual) / 2) : actual;
  }
  save();
  form = null;
  const r = bn?.recipe;
  toast(r ? `Arrived! Start at ${recipeLine(r)}` : 'Marked as arrived');
  render();
  checkReorder();
}

function recipeForm(beanId) {
  const bn = bean(beanId);
  const r = bn.recipe || {};
  openSheet(`<h3>Recipe · ${esc(bn.name)}</h3>
    <form id="rf" class="stack">
      <div class="grid2">
        ${stepper('dose', 'Dose', r.dose ?? 18, 0.1, 'g')}${stepper('yield', 'Yield', r.yield ?? 36, 0.5, 'g')}
        ${stepper('grind', 'Grind', r.grind ?? '', db.settings.grindStep || 1, '')}${stepper('time', 'Time', r.time ?? '', 1, 's')}
      </div>
      <button class="btn primary block" type="submit">Save recipe</button>
    </form>`, (s) => {
    const fm = $('#rf', s);
    wireSteppers(fm);
    fm.onsubmit = (e) => {
      e.preventDefault();
      const el = fm.elements;
      bn.recipe = { dose: num(el.dose.value), yield: num(el.yield.value), grind: el.grind.value.trim(), time: num(el.time.value), updatedAt: Date.now() };
      save(); closeSheet(); form = null; render();
    };
  });
}

/* ---------- SETTINGS ---------- */
function renderSettings(v) {
  const s = db.settings;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const notifState = !('Notification' in window) ? 'unsupported' : Notification.permission;
  v.innerHTML = `
    ${!standalone ? `<div class="card forecast soon"><h2>Install on your iPhone</h2>
      <div class="small">In Safari, tap <b>Share</b> → <b>Add to Home Screen</b>. Notifications and the home-screen badge only work once installed.</div></div>` : ''}
    <div class="card"><h2>Reorder reminders</h2>
      <div class="stack">
        <div class="row spread"><div class="grow"><div>Notifications</div><div class="small muted">${notifState === 'granted' ? 'On — you’ll get an alert & app badge when it’s time to order.' : notifState === 'denied' ? 'Blocked. Enable in iOS Settings → Notifications → Crema.' : notifState === 'unsupported' ? 'Install to Home Screen first (iOS 16.4+).' : 'Off'}</div></div>
          ${notifState === 'default' || (notifState === 'granted' && !s.notify) ? `<button class="btn sm primary" data-s="notify">Enable</button>` : notifState === 'granted' ? `<button class="btn sm" data-s="test">Test</button>` : ''}</div>
        <div class="row spread"><div class="grow"><div>Calendar reminder</div><div class="small muted">Most reliable on iPhone: adds an alert to your Calendar on your order-by date.</div></div>
          <button class="btn sm" data-s="ics">Add</button></div>
        <div class="grid3">
          <label class="field"><span>Safety buffer (days)</span><input type="number" inputmode="numeric" name="bufferDays" value="${s.bufferDays}"></label>
          <label class="field"><span>Default delivery (days)</span><input type="number" inputmode="numeric" name="defaultLeadDays" value="${s.defaultLeadDays}"></label>
          <label class="field"><span>Coffees / day</span><input type="number" inputmode="decimal" name="drinksPerDay" value="${s.drinksPerDay}"></label>
        </div>
        <div class="small muted">Run-out date assumes ${s.drinksPerDay} coffee${s.drinksPerDay === 1 ? '' : 's'} a day, each using that bean's most recent “just right” dose.</div>
      </div>
    </div>
    <div class="card"><h2>Grinder</h2>
      <label class="field"><span>Grind size +/− step</span><select name="grindStep">${[1, 0.5, 0.25, 0.1].map((n) => `<option value="${n}" ${+s.grindStep === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    </div>
    <div class="card"><h2>Add-in shortcuts</h2>
      <div class="chips">${db.prefs.addins.map((a, i) => `<span class="chip small">${esc(a)} <button class="icon-btn" style="font-size:13px;padding:0 0 0 4px" data-rm-addin="${i}" aria-label="Remove ${esc(a)}">✕</button></span>`).join('')}</div>
      <button class="btn sm" style="margin-top:10px" data-s="add-addin">+ Add</button>
    </div>
    <div class="card"><h2>Your data</h2>
      <p class="small muted" style="margin-top:0">Everything is stored only on this device (${db.beans.length} beans, ${db.bags.length} bags, ${db.shots.length} drinks). Back up now and then — deleting the app deletes the data.</p>
      <div class="row wrap">
        <button class="btn sm" data-s="export">Export backup</button>
        <button class="btn sm" data-s="import">Import backup</button>
        <button class="btn sm" data-s="csv">Export drinks CSV</button>
      </div>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
      <button class="btn sm danger" style="margin-top:14px" data-s="reset">Erase all data</button>
    </div>
    <div class="card"><h2>App</h2>
      <div class="row spread"><div class="small muted">Version ${APP_VERSION}. Updates install automatically when you open the app.<br><span id="diag"></span></div>
      <button class="btn sm" data-s="update">Check for update</button></div></div>
    <p class="small muted" style="text-align:center">Crema · data stays on your phone</p>`;

  $$('input[name], select[name]', v).forEach((inp) => (inp.onchange = () => { const n = num(inp.value); if (n != null) { s[inp.name] = n; save(); checkReorder(); } }));
  $$('[data-rm-addin]', v).forEach((b) => (b.onclick = () => { db.prefs.addins.splice(+b.dataset.rmAddin, 1); save(); render(); }));
  const d = $('#diag', v);
  if (d) {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top);visibility:hidden';
    document.body.appendChild(probe);
    d.textContent = `${standalone ? 'Home-screen app' : 'Browser'} · top inset ${Math.round(probe.getBoundingClientRect().height)}px · ${screen.width}×${screen.height}`;
    probe.remove();
  }
  $('#import-file', v).onchange = (e) => importBackup(e.target.files[0]);
  $$('[data-s]', v).forEach((b) => (b.onclick = async () => {
    const a = b.dataset.s;
    if (a === 'notify') await enableNotifications();
    if (a === 'test') notify('Crema test', 'Notifications are working ☕');
    if (a === 'ics') calendarReminder();
    if (a === 'update') forceUpdate();
    if (a === 'add-addin') { const n = prompt('Name (e.g. White chocolate)'); if (n?.trim()) { db.prefs.addins.push(n.trim()); save(); render(); } }
    if (a === 'export') exportBackup();
    if (a === 'import') $('#import-file').click();
    if (a === 'csv') exportCSV();
    if (a === 'reset' && confirm('Erase ALL beans, bags and drinks on this device? This cannot be undone.') && confirm('Really erase everything?')) {
      db = defaults(); save(); form = null; render();
    }
  }));
}

/* ---------- notifications, badge, calendar ---------- */
async function enableNotifications() {
  if (!('Notification' in window)) { toast('Add Crema to your Home Screen first'); return; }
  const p = await Notification.requestPermission();
  db.settings.notify = p === 'granted';
  db.settings.lastNotified = null;
  save();
  render();
  if (p === 'granted') { toast('Reorder alerts on'); checkReorder(); }
}
async function notify(title, body) {
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg?.showNotification) await reg.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'crema-reorder' });
    else new Notification(title, { body });
  } catch (e) { console.warn(e); }
}
/** Called on launch, when the app comes back to the foreground, and after changes. */
function checkReorder() {
  const f = forecast();
  const needs = f.status === 'due' || f.status === 'empty';
  try {
    if (needs) navigator.setAppBadge?.(1);
    else navigator.clearAppBadge?.();
  } catch {}
  if (!needs || !db.settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  const today = isoDate(Date.now());
  if (db.settings.lastNotified === today) return;
  db.settings.lastNotified = today;
  save();
  const name = f.next ? beanName(f.next.bean) : 'more beans';
  notify('Time to order beans ☕', f.status === 'empty' ? `You're out — order ${name}.` : `About ${Math.max(0, Math.floor(f.daysLeft))} days left. Order ${name} now (${f.lead}-day delivery).`);
}
function download(name, text, type) {
  const blob = new Blob([text], { type });
  const file = new File([blob], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file], title: name }).catch(() => {});
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function calendarReminder() {
  const f = forecast();
  if (f.status === 'nodata' || f.daysLeft === Infinity) { toast('Add beans first'); return; }
  const when = new Date(Math.max(Date.now() + 3600e3, f.orderBy));
  when.setHours(9, 0, 0, 0);
  if (when.getTime() < Date.now()) when.setTime(Date.now() + 3600e3);
  const end = new Date(when.getTime() + 15 * 60e3);
  const z = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const name = f.next ? beanName(f.next.bean) : 'beans';
  const url = f.next?.bean?.orderUrl || '';
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Crema//EN', 'BEGIN:VEVENT',
    `UID:${uid()}@crema`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(when)}`, `DTEND:${z(end)}`,
    `SUMMARY:Order ${name.replace(/[,;]/g, ' ')} ☕`,
    `DESCRIPTION:About ${Math.floor(f.daysLeft)} days of beans left. ${f.lead}-day delivery.${url ? ' ' + url : ''}`,
    url ? `URL:${url}` : '',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Order beans', 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
  download('order-beans.ics', ics, 'text/calendar');
}
function exportBackup() {
  download(`crema-backup-${isoDate(Date.now())}.json`, JSON.stringify(db, null, 2), 'application/json');
}
function importBackup(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!Array.isArray(d.beans) || !Array.isArray(d.shots)) throw new Error('bad file');
      if (!confirm(`Replace current data with backup (${d.beans.length} beans, ${d.shots.length} drinks)?`)) return;
      localStorage.setItem(KEY, JSON.stringify(d));
      db = load();
      form = null;
      toast('Backup restored');
      render();
    } catch { toast('That file isn’t a Crema backup'); }
  };
  r.readAsText(file);
}
function exportCSV() {
  const cols = ['date', 'drink', 'beans', 'dose_g', 'yield_g', 'ratio', 'time_s', 'grind', 'style', 'extraction', 'milk', 'milk_ml', 'addins', 'rating', 'notes'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [...db.shots].sort((a, b) => a.at - b.at).map((s) => [
    new Date(s.at).toISOString(), drinkLabel(s.drink, s.drinkCustom), beanName(bean(s.beanId)), s.dose, s.yield,
    s.dose && s.yield ? round(s.yield / s.dose, 2) : '', s.time, s.grind, s.style, s.extraction, s.milk, s.milkMl,
    (s.addins || []).map((a) => `${a.amount ?? ''} ${a.unit} ${a.name}`).join('; '), s.rating || '', s.notes,
  ].map(q).join(','));
  download(`crema-drinks-${isoDate(Date.now())}.csv`, [cols.join(','), ...rows].join('\n'), 'text/csv');
}

/* ---------- global actions ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const a = el.dataset.act;
  if (a === 'add-bean') beanForm();
  if (a === 'mark-ordered') orderedForm();
  if (a === 'arrived') markArrived(el.dataset.id);
  if (a === 'back') { sub = null; render(); }
  if (a === 'cancel-edit') { editingShotId = null; form = null; setTab('history'); }
  if (a === 'show-milk') { form.milkMl = 60; render(); }
  if (a === 'delete-shot' && confirm('Delete this drink?')) {
    db.shots = db.shots.filter((s) => s.id !== editingShotId);
    save(); editingShotId = null; form = null; toast('Drink deleted'); setTab('history');
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    // Coming back later → start a fresh form with the current time, unless mid-edit.
    if (tab === 'log' && !editingShotId && form && Date.now() - form.at > 30 * 60e3) { form = null; render(); }
    checkReorder();
  }
});

/* ---------- boot ---------- */
/* Updates: check for a new version on every launch / return to the app, and reload into it. */
const APP_VERSION = '6';
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}));
  }).catch(console.warn);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    const busy = !$('#sheet').hidden || editingShotId;
    if (busy) { toast('Update ready', { label: 'Reload', run: () => location.reload() }); return; }
    reloading = true;
    location.reload();
  });
}
async function forceUpdate() {
  toast('Updating…');
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) || [];
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = (await caches?.keys()) || [];
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch (e) { console.warn(e); }
  location.reload();
}
navigator.storage?.persist?.().catch(() => {});
const initial = location.hash.slice(1);
setTab(['log', 'history', 'beans', 'settings'].includes(initial) ? initial : 'log');
checkReorder();

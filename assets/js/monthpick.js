// 3.47: every month field is a drop-down (Month Year), the same in every browser. Firefox and Safari show
// <input type="month"> as a text box where the month had to be typed as 2026-11. The input stays (hidden) and keeps
// working for the page's code: .value, 'change' / 'input' events, min / max; the drop-down follows it both ways.
const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const FIRST = '2011-04';   // the Society's records start in 2011-12; a little earlier for safety
const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number), t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
const thisMonth = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 7);   // India time
export const monthName = (ym) => (/^\d{4}-\d{2}$/.test(ym) ? `${NAMES[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}` : ym);

function fill(input, sel) {
  const v = desc.get.call(input);
  const lo = /^\d{4}-\d{2}$/.test(input.min) ? input.min : FIRST, hi = /^\d{4}-\d{2}$/.test(input.max) ? input.max : addMonths(thisMonth(), 12);
  const months = [];
  for (let m = hi; m >= lo; m = addMonths(m, -1)) months.push(m);
  if (v && /^\d{4}-\d{2}$/.test(v) && !months.includes(v)) { months.push(v); months.sort().reverse(); }
  const years = new Map();
  for (const m of months) { const y = m.slice(0, 4); if (!years.has(y)) years.set(y, []); years.get(y).push(m); }
  const empty = input.dataset.empty ?? (input.required ? 'Choose a month' : '—');
  sel.innerHTML = `<option value="">${empty}</option>` + [...years].map(([y, ms]) => `<optgroup label="${y}">${ms.map((m) => `<option value="${m}">${monthName(m)}</option>`).join('')}</optgroup>`).join('');
  sel.value = v || '';
}

/** Turns each <input type="month"> under root into a drop-down. Safe to call again (done once per input). */
export function enhanceMonths(root = document) {
  for (const input of root.querySelectorAll('input[type="month"]:not([data-month-picker])')) {
    input.dataset.monthPicker = '1';
    const sel = document.createElement('select');
    sel.className = 'month-pick';
    if (input.id) sel.id = `${input.id}-pick`;
    sel.setAttribute('aria-label', input.getAttribute('aria-label') || input.closest('label')?.firstChild?.textContent?.trim() || 'Month');
    sel.required = input.required; input.required = false;
    sel.disabled = input.disabled;
    // kept on the page, out of sight (the drop-down is what people use)
    input.classList.add('month-src'); input.tabIndex = -1; input.setAttribute('aria-hidden', 'true');
    input.after(sel);
    fill(input, sel);
    // the page sets .value: the drop-down follows
    Object.defineProperty(input, 'value', {
      configurable: true,
      get() { return desc.get.call(this); },
      set(v) { desc.set.call(this, v); if (v && ![...sel.options].some((o) => o.value === v)) fill(this, sel); sel.value = desc.get.call(this) || ''; }
    });
    // the person chooses: the input changes, and tells the page
    sel.addEventListener('change', () => {
      desc.set.call(input, sel.value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // typed into directly (or filled by a script): the drop-down follows
    input.addEventListener('input', () => { const v = desc.get.call(input); if (v && ![...sel.options].some((o) => o.value === v)) fill(input, sel); sel.value = v || ''; });
    // min / max / disabled changed by the page
    new MutationObserver(() => { sel.disabled = input.disabled; fill(input, sel); }).observe(input, { attributes: true, attributeFilter: ['min', 'max', 'disabled'] });
    // a form reset empties the input: the drop-down too
    input.form?.addEventListener('reset', () => setTimeout(() => { sel.value = desc.get.call(input) || ''; }));
  }
}

/** Month fields added later (forms built by the page) become drop-downs too. */
export function autoMonths() {
  enhanceMonths(document);
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; if (document.querySelector('input[type="month"]:not([data-month-picker])')) enhanceMonths(document); });
  }).observe(document.body, { childList: true, subtree: true });
}

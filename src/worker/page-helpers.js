'use strict';

// These functions run inside the browser via page.evaluate(). They must be
// self-contained — they have no access to require() or to the worker's
// closures, only to what's passed in as arguments.

/**
 * Inject helpers into the page's window for ad-hoc use during the cycle.
 * Returns nothing; subsequent page.evaluate(...) calls can refer to
 * window.__pab.* helpers.
 */
async function injectHelpers(page) {
  await page.evaluate(() => {
    if (window.__pab) return;
    const pab = {};

    pab.isVisible = (el) => {
      if (!el) return false;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    pab.findByText = (text, tags = ['button', 'span', 'a', 'div', 'label']) => {
      const lower = text.toLowerCase();
      for (const tag of tags) {
        for (const el of document.querySelectorAll(tag)) {
          const t = (el.textContent || '').trim().toLowerCase();
          if (t.includes(lower) && pab.isVisible(el)) return el;
        }
      }
      return null;
    };

    // Resolve a "compound" selector entry from selectors.js. Accepts:
    //   string (plain CSS)
    //   { css }
    //   { contains, tags }
    //   { css, contains } — element matching CSS whose text contains string
    pab.resolve = (entry) => {
      if (typeof entry === 'string') {
        const el = document.querySelector(entry);
        return el && pab.isVisible(el) ? el : null;
      }
      if (entry.contains && !entry.css) return pab.findByText(entry.contains, entry.tags);
      if (entry.css && entry.contains) {
        const lower = entry.contains.toLowerCase();
        for (const el of document.querySelectorAll(entry.css)) {
          const t = (el.textContent || '').trim().toLowerCase();
          if (t.includes(lower) && pab.isVisible(el)) return el;
        }
        return null;
      }
      if (entry.css) {
        const el = document.querySelector(entry.css);
        return el && pab.isVisible(el) ? el : null;
      }
      return null;
    };

    pab.resolveAny = (entries) => {
      for (const e of entries) {
        const el = pab.resolve(e);
        if (el) return el;
      }
      return null;
    };

    pab.humanClick = async (el) => {
      if (!el) return false;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await new Promise((r) => setTimeout(r, 200 + Math.random() * 200));
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      for (const type of ['mouseover', 'mousedown', 'mouseup', 'click']) {
        el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
        await new Promise((r) => setTimeout(r, 30 + Math.random() * 50));
      }
      el.click?.();
      if (el.type === 'radio' || el.type === 'checkbox') {
        el.checked = true;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return true;
    };

    /**
     * Returns visible time-slot elements found on the current page.
     * The site shows times like "08h30" in <label>/<button>/<span>; we look
     * for that pattern. Also tries to find a parent header with a date,
     * yielding { date: "YYYY-MM-DD", time: "HH:MM", text } per slot.
     */
    pab.scanSlots = () => {
      const tagFilter = ['label', 'button', 'div', 'span', 'a'];
      const time = /^\s*(\d{1,2})h(\d{2})\s*$/;
      const found = [];
      for (const tag of tagFilter) {
        for (const el of document.querySelectorAll(tag)) {
          const txt = (el.textContent || '').trim();
          const m = time.exec(txt);
          if (!m || !pab.isVisible(el)) continue;
          const hours = String(Number(m[1])).padStart(2, '0');
          const minutes = m[2];
          // Walk up looking for a date in any ancestor's text. Matches
          // dd/mm/yyyy and dd Month yyyy (French locale).
          const date = pab.extractDate(el);
          found.push({
            date,
            time: `${hours}:${minutes}`,
            text: txt,
            tag,
          });
        }
      }
      return found;
    };

    pab.extractDate = (el) => {
      const months = {
        janvier: 1, février: 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6,
        juillet: 7, août: 8, aout: 8, septembre: 9, octobre: 10, novembre: 11, décembre: 12, decembre: 12,
      };
      let cur = el;
      let depth = 0;
      while (cur && depth < 8) {
        const t = cur.getAttribute?.('aria-label') || cur.dataset?.date || cur.textContent || '';
        // dd/mm/yyyy
        let m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
        if (m) return `${m[3]}-${String(+m[2]).padStart(2,'0')}-${String(+m[1]).padStart(2,'0')}`;
        // ISO yyyy-mm-dd
        m = /(20\d{2})-(\d{2})-(\d{2})/.exec(t);
        if (m) return `${m[1]}-${m[2]}-${m[3]}`;
        // dd Month yyyy
        m = /(\d{1,2})\s+([A-Za-zéèêû]+)\s+(20\d{2})/.exec(t);
        if (m) {
          const mm = months[m[2].toLowerCase()];
          if (mm) return `${m[3]}-${String(mm).padStart(2,'0')}-${String(+m[1]).padStart(2,'0')}`;
        }
        cur = cur.parentElement;
        depth++;
      }
      return null;
    };

    pab.hasTextAnywhere = (texts) => {
      const body = (document.body?.textContent || '').toLowerCase();
      return texts.some((t) => body.includes(t.toLowerCase()));
    };

    window.__pab = pab;
  });
}

module.exports = { injectHelpers };

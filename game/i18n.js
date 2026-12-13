// Locale boot. The game ships Korean only. An inlined table (offline single-file build) wins over fetch.
(() => {
  document.documentElement.lang = 'ko';
  const load = window.HK_I18N ? Promise.resolve(window.HK_I18N)
    : fetch(new URL('i18n/ko.json', document.currentScript.src)).then((r) => {
      if (!r.ok) throw new Error(`Cannot load locale ko: HTTP ${r.status}`);
      return r.json();
    });
  // 은(는)·이(가)·을(를)·와(과)·(으)로 → the right form for the last syllable before it (quotes and brackets skipped).
  function josa(text) {
    const pairs = { '은(는)': ['은', '는'], '이(가)': ['이', '가'], '을(를)': ['을', '를'], '와(과)': ['과', '와'], '(으)로': ['으로', '로'] };
    return text.replace(/([가-힣0-9A-Za-z])([’'"」』)\]]*)(은\(는\)|이\(가\)|을\(를\)|와\(과\)|\(으\)로)/g, (all, ch, close, p) => {
      const code = ch.charCodeAt(0) - 0xac00;
      const jong = code >= 0 && code < 11172 ? code % 28 : (/[013678]$/.test(ch) ? 1 : 0);
      const [withBatchim, without] = pairs[p];
      const form = p === '(으)로' ? (jong === 0 || jong === 8 ? without : withBatchim) : (jong ? withBatchim : without);
      return ch + close + form;
    });
  }
  window.GAI18n = load.then((table) => {
    function t(key, vars = {}) {
      if (!Object.hasOwn(table, key)) throw new Error(`Missing ko translation: ${key}`);
      const out = table[key].replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`));
      return josa(out);
    }
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of document.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', t(el.dataset.i18nLabel));
    return t;
  });
})();

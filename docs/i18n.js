'use strict';
// Only translate app-owned copy. Player data and protocol values stay unchanged.
globalThis.duelI18n = (() => {
  const languages = {en:'English', lt:'Lietuvių', es:'Español', fr:'Français', de:'Deutsch'};
  const codes = Object.keys(languages);
  const preference = 'duel-language';
  const messages = globalThis.duelMessages;
  let language = 'en';
  try {
    const saved = localStorage.getItem(preference);
    if (codes.includes(saved)) language = saved;
  } catch { /* Storage may be disabled in private browsing. */ }

  function t(key, ...values) {
    const pattern = messages[key]?.[codes.indexOf(language)-1] ?? key;
    return values.length ? pattern.replace(/\{(\d+)\}/g, (_, i) => values[i]) : pattern;
  }

  // Capture the original HTML before game scripts insert names, codes and scores.
  const bindings = [];
  function bind(node, attr, source) {
    const key = source.trim();
    if (!Object.hasOwn(messages, key)) return;
    let last = source;
    bindings.push(() => {
      if ((attr ? node.getAttribute(attr) : node.data) !== last) return;
      last = source.replace(key, () => t(key));
      if (attr) node.setAttribute(attr, last);
      else node.data = last;
    });
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) bind(walker.currentNode, null, walker.currentNode.data);
  for (const attr of ['aria-label','placeholder','title','alt']) {
    for (const element of document.querySelectorAll('['+attr+']')) bind(element,attr,element.getAttribute(attr));
  }
  const title = document.title;
  function refresh() {
    const root = document.documentElement;
    root.lang = language;
    document.title = t(title);
    root.style.setProperty('--ready-label', JSON.stringify(t('Get ready')));
    root.style.setProperty('--next-label', JSON.stringify(t('Next')));
    bindings.forEach(update => update());
  }
  function select(code) {
    if (!codes.includes(code) || language === code) return;
    language = code;
    try { localStorage.setItem(preference,code); } catch { /* Keep this page usable. */ }
    refresh();
    window.dispatchEvent(new Event('duel-language'));
  }
  refresh();
  return {languages,t,select,get language(){return language;}};
})();

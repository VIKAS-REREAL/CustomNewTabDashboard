// Pure helpers: URL handling and typo-tolerant search.
(function (root) {
  function normalizeUrl(raw) {
    let s = String(raw || '').trim();
    if (!s || /\s/.test(s)) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = (/^(localhost|127\.0\.0\.1)(:|\/|$)/.test(s) ? 'http://' : 'https://') + s;
    try {
      const u = new URL(s);
      return ['http:', 'https:', 'file:'].includes(u.protocol) ? u.href : '';
    } catch { return ''; }
  }
  const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

  // Edit distance with swapped letters counted as one mistake.
  function distance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }

  function scoreToken(token, text) {
    if (!text) return 0;
    const words = text.split(/[^a-z0-9]+/).filter(Boolean);
    if (text.startsWith(token)) return 100;
    if (words.some((w) => w.startsWith(token))) return 85;
    if (text.includes(token)) return 70;
    if (token.length >= 2 && words.map((w) => w[0]).join('').startsWith(token)) return 65; // "vsc" -> Visual Studio Code
    if (token.length >= 3) {
      const allowed = token.length >= 6 ? 2 : 1;
      if (words.some((w) => Math.min(distance(token, w), distance(token, w.slice(0, token.length))) <= allowed)) return 50;
      let i = 0; // letters in order: "gthb" -> github
      for (const c of text) if (c === token[i]) i++;
      if (i === token.length && token[0] === text[0]) return 40;
    }
    return 0;
  }

  // Every typed word must match something: name, address or group.
  function score(query, item) {
    const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const name = (item.name || '').toLowerCase();
    const address = (item.url || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '');
    const group = (item.group || '').toLowerCase();
    let total = 0;
    for (const t of tokens) {
      const s = Math.max(scoreToken(t, name), scoreToken(t, address) * 0.8, scoreToken(t, group) * 0.6);
      if (!s) return 0;
      total += s;
    }
    return tokens.length ? total / tokens.length : 0;
  }

  const api = { normalizeUrl, host, score };
  if (typeof module !== 'undefined') module.exports = api; else root.Lib = api;
})(this);

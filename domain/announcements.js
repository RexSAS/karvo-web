// News from Karvo, as Android domain/Announcements.kt: karvo.rxsas.it/announcements.json is a list of
// { id, title{en,it}, text{en,it}, button{en,it,url}, notify, big, until "yyyy-mm-dd", below "4.1", kevin }.
// A kevin this version doesn't know is a drawing to download: kevin/<name>.svg on the site.
// A broken file, or a broken entry, shows nothing rather than something wrong.

/** "4.0" vs "4.1": negative, zero or positive, number by number ("4.10" is after "4.9"). */
export function compareVersions(a, b) {
  const x = a.split('.').map(n => parseInt(n, 10) || 0), y = b.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

const inLang = (o, lang) => (o && typeof o === 'object' && ((lang === 'it' && o.it) || o.en)) || null;
const KEVINS = ['idle', 'sleepy', 'athletes', 'xmas', 'none'];
/** It becomes part of an address: nothing but letters, digits and dashes. */
const DRAWING = /^[a-z0-9-]{1,40}$/;

/** The announcements to show today to this version ([version] as Android's, e.g. "4.0.2"), in [lang] ("it" or English). */
export function parseAnnouncements(json, lang, version, today) {
  let list;
  try { list = JSON.parse(json); } catch { return []; }
  if (!Array.isArray(list)) return [];
  return list.flatMap(a => {
    try {
      const text = inLang(a.text, lang);
      if (!a.id || typeof a.id !== 'string' || !text) return [];
      if (a.until && today > a.until) return [];
      if (a.below && compareVersions(version, a.below) >= 0) return [];
      const url = typeof a.button?.url === 'string' && a.button.url.startsWith('https://') ? a.button.url : null;
      const kevin = String(a.kevin ?? '').toLowerCase();
      return [{ id: a.id, title: inLang(a.title, lang), text, button: url ? inLang(a.button, lang) : null, url,
        notify: a.notify === true, big: a.big === true, kevin: KEVINS.includes(kevin) ? kevin : 'idle',
        drawing: !KEVINS.includes(kevin) && DRAWING.test(kevin) ? kevin : null }];
    } catch { return []; }
  });
}

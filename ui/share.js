// share.html: one button that shares Karvo's Google Play link with the phone's share sheet, or copies it where there's none.
import { PLAY_URL } from './phone.js';
import { kevinIdle } from '../domain/dates.js';

const it = (navigator.language || '').startsWith('it');
const T = it ? {
  title: 'Condividi Karvo', body: 'Conosci un maestro di sci? Mandagli Karvo: è gratis su Google Play.',
  share: 'Condividi', copy: 'Copia il link', play: 'Apri su Google Play', copied: 'Link copiato.',
  text: 'Karvo, il registro delle lezioni per maestri di sci. Gratis su Google Play:',
} : {
  title: 'Share Karvo', body: 'Know a ski instructor? Send them Karvo: it’s free on Google Play.',
  share: 'Share', copy: 'Copy the link', play: 'Open on Google Play', copied: 'Link copied.',
  text: 'Karvo, the lesson log for ski instructors. Free on Google Play:',
};
const $ = id => document.getElementById(id);

document.documentElement.lang = it ? 'it' : 'en';
document.title = T.title;
$('kevin').src = kevinIdle();
$('title').textContent = T.title;
$('body').textContent = T.body;
$('share').textContent = navigator.share ? T.share : T.copy;
$('play').textContent = T.play;
$('play').href = PLAY_URL;

$('share').onclick = async () => {
  if (navigator.share) {
    try { return await navigator.share({ text: T.text, url: PLAY_URL }); }
    catch (e) { if (e.name === 'AbortError') return; } // closed without sharing; anything else: copy it
  }
  try { await navigator.clipboard.writeText(`${T.text} ${PLAY_URL}`); $('done').textContent = T.copied; }
  catch { $('done').textContent = PLAY_URL; }
};

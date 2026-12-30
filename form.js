import { client, Failure } from './delete.js';

const $ = (id) => document.getElementById(id);
const t = JSON.parse($('texts').textContent);
const api = client();
let found;

const message = (e) => {
  const code = e instanceof Failure ? e.code : '';
  if (/^(INVALID_LOGIN_CREDENTIALS|EMAIL_NOT_FOUND|INVALID_PASSWORD|USER_DISABLED|INVALID_EMAIL)/.test(code)) return t.wrong;
  if (/^TOO_MANY/.test(code)) return t.tooMany;
  if (code === 'NETWORK') return t.network;
  return t.failed;
};
function say(text, good = false) {
  const s = $('status');
  s.textContent = text;
  s.className = good ? 'good' : 'bad';
  s.hidden = !text;
}
async function busy(button, label, job) {
  const before = button.textContent;
  const all = document.querySelectorAll('#panel button, #panel input');
  say('');
  button.textContent = label;
  all.forEach((x) => { x.disabled = true; });
  try {
    await job();
  } catch (e) {
    say(message(e));
  } finally {
    button.textContent = before;
    all.forEach((x) => { x.disabled = false; });
  }
}
function show(step) {
  for (const s of ['sign', 'confirm', 'done']) $(s).hidden = s !== step;
}

$('sign').addEventListener('submit', (ev) => {
  ev.preventDefault();
  busy($('next'), t.checking, async () => {
    const email = $('email').value.trim();
    await api.signIn(email, $('password').value);
    found = await api.look();
    $('password').value = '';
    $('who').textContent = email;
    $('what').textContent = !found.biz ? t.onlyAccount
      : (found.founder ? t.founder : t.member).replace('{name}', found.name);
    show('confirm');
    $('confirm').focus();
  });
});
$('forgot').addEventListener('click', () => {
  if (!$('email').reportValidity()) return;
  busy($('forgot'), t.sending, async () => {
    try {
      await api.sendReset($('email').value.trim());
    } catch (e) {
      if (e.code !== 'EMAIL_NOT_FOUND') throw e; // Do not reveal who has an account.
    }
    say(t.resetSent, true);
  });
});
$('cancel').addEventListener('click', () => { say(''); show('sign'); });
$('erase').addEventListener('click', () => busy($('erase'), t.deleting, async () => {
  await api.removeAll(found);
  show('done');
  $('done').focus();
}));
window.addEventListener('beforeunload', (ev) => { if ($('erase').disabled) ev.preventDefault(); });
$('sign').hidden = false;

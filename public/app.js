const categories = {
  feeding: { name: 'Menyusui', icon: '♧', action: 'Catat menyusui', label: 'Jenis menyusui', example: 'Contoh: menyusu 15 menit', options: ['ASI kiri', 'ASI kanan', 'ASI kedua sisi', 'ASI perah', 'Susu formula'] },
  diaper: { name: 'Ganti popok', icon: '◈', action: 'Catat ganti popok', label: 'Isi popok', example: 'Contoh: popok cukup basah', options: ['Pipis', 'BAB', 'Pipis dan BAB'] },
  condition: { name: 'Kondisi bayi', icon: '♡', action: 'Catat kondisi bayi', label: 'Kondisi saat ini', example: 'Contoh: tenang setelah menyusu', options: ['Tenang', 'Aktif', 'Tidur', 'Rewel', 'Lainnya'] },
};
const el = id => document.getElementById(id);
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Makassar';
const shortDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone });
const longDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: timezone });
let kind;
let page = 0;
let requestVersion = 0;
let draftId;

async function api(params, body) {
  const response = await fetch('/api/records?' + new URLSearchParams(params), body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw Object.assign(new Error(data?.error || 'Sambungan bermasalah. Coba lagi.'), { status: response.status, loginMethod: data?.loginMethod });
  }
  return data;
}

function signedIn(value) {
  el('login').hidden = value;
  el('dashboard').hidden = !value;
  el('logout').hidden = !value;
}

function render({ records, hasMore, today, latest }) {
  el('date').textContent = longDate.format(new Date());
  el('cards').replaceChildren(...Object.entries(categories).map(([key, category]) => {
    const card = el('card').content.firstElementChild.cloneNode(true);
    const last = latest.find(item => item.kind === key);
    const count = today.find(item => item.kind === key)?.count ?? 0;
    card.dataset.kind = key;
    card.querySelector('.icon').textContent = category.icon;
    card.querySelector('h3').textContent = key === 'condition' ? 'Kondisi terkini' : category.name;
    card.querySelector('.stat').textContent = key === 'condition' ? last?.detail ?? 'Belum dicatat' : count + ' kali';
    card.querySelector('.latest').textContent = last
      ? (key === 'condition' ? '' : last.detail + ' · ') + shortDate.format(new Date(last.happened_at))
      : 'Belum ada catatan';
    const button = card.querySelector('button');
    button.textContent = '+ ' + category.action;
    button.addEventListener('click', () => openEntry(key));
    return card;
  }));
  el('records').replaceChildren(...records.map(record => {
    const row = el('row').content.firstElementChild.cloneNode(true);
    row.dataset.kind = record.kind;
    row.querySelector('.icon').textContent = categories[record.kind].icon;
    row.querySelector('strong').textContent = categories[record.kind].name + ' · ' + record.detail;
    const note = row.querySelector('.note');
    note.textContent = record.notes;
    note.hidden = !record.notes;
    const time = row.querySelector('time');
    time.dateTime = record.happened_at;
    time.textContent = shortDate.format(new Date(record.happened_at));
    return row;
  }));
  el('empty').hidden = records.length > 0;
  el('empty').textContent = 'Belum ada catatan di kategori ini.';
  el('pages').hidden = page === 0 && !hasMore;
  el('prev').disabled = page === 0;
  el('next').disabled = !hasMore;
  el('page-label').textContent = 'Halaman ' + (page + 1);
}

async function load(message = '') {
  const version = ++requestVersion;
  el('status').textContent = 'Memuat catatan…';
  el('retry').hidden = true;
  el('prev').disabled = true;
  el('next').disabled = true;
  try {
    const data = await api({ tz: timezone, kind: el('filter').value, page });
    if (version !== requestVersion) return;
    signedIn(true);
    render(data);
    el('status').textContent = message;
  } catch (error) {
    if (version !== requestVersion) return;
    if (error.status === 401) {
      const google = error.loginMethod === 'google';
      el('google-form').hidden = !google;
      el('google-description').hidden = !google;
      el('login-form').hidden = google;
      el('key-description').hidden = google;
      signedIn(false);
      el('status').textContent = '';
    } else {
      el('status').textContent = error.message;
      el('retry').hidden = false;
    }
  }
}

function openEntry(key) {
  kind = key;
  draftId = crypto.randomUUID();
  const category = categories[key];
  el('entry-form').reset();
  el('entry-title').textContent = category.action;
  el('detail-label').textContent = category.label;
  el('detail').replaceChildren(...category.options.map(option => new Option(option, option)));
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  el('time').value = local;
  el('notes').placeholder = category.example;
  el('entry-error').textContent = '';
  el('entry').showModal();
}

async function submit(form, errorId, callback) {
  const button = form.querySelector('button[type=submit], button:not([type])');
  button.disabled = true;
  const close = form === el('entry-form') ? el('close') : null;
  if (close) close.disabled = true;
  el(errorId).textContent = '';
  try {
    await callback();
  } catch (error) {
    el(errorId).textContent = error.status === 401 && errorId === 'entry-error'
      ? 'Sesi berakhir. Salin catatan, lalu masuk kembali.'
      : error.message;
  } finally {
    button.disabled = false;
    if (close) close.disabled = false;
  }
}

el('login-form').addEventListener('submit', event => {
  event.preventDefault();
  submit(event.currentTarget, 'login-error', async () => {
    await api({ action: 'login' }, { key: el('key').value });
    event.target.reset();
    el('login').hidden = true;
    await load();
  });
});
el('entry-form').addEventListener('submit', event => {
  event.preventDefault();
  submit(event.currentTarget, 'entry-error', async () => {
    const time = new Date(el('time').value);
    if (!Number.isFinite(time.getTime()) || time > new Date()) {
      throw new Error('Pilih tanggal dan jam yang sudah berlalu.');
    }
    await api({}, { id: draftId, kind, detail: el('detail').value, happened_at: time.toISOString(), notes: el('notes').value });
    el('entry').close();
    page = 0;
    el('filter').value = 'all';
    await load('Catatan tersimpan.');
  });
});
el('close').addEventListener('click', () => el('entry').close());
el('entry').addEventListener('cancel', event => {
  if (el('entry-form').querySelector('.primary').disabled) event.preventDefault();
});
el('logout').addEventListener('click', async () => {
  el('logout').disabled = true;
  try {
    await api({ action: 'logout' }, {});
    ++requestVersion;
    page = 0;
    el('filter').value = 'all';
    el('records').replaceChildren();
    el('cards').replaceChildren();
    el('status').textContent = '';
    el('retry').hidden = true;
    signedIn(false);
    (el('google-form').hidden ? el('key') : el('google-form').querySelector('button')).focus();
  } catch (error) {
    el('status').textContent = error.message;
  } finally {
    el('logout').disabled = false;
  }
});
for (const [value, category] of Object.entries(categories)) {
  el('filter').add(new Option(category.name, value));
}
el('filter').addEventListener('change', () => { page = 0; load(); });
el('prev').addEventListener('click', () => { page -= 1; load(); });
el('next').addEventListener('click', () => { page += 1; load(); });
el('retry').addEventListener('click', () => load());
const loginResult = new URLSearchParams(location.search).get('login');
if (loginResult) {
  el('google-error').textContent = loginResult === 'denied'
    ? 'Akun Google ini tidak terdaftar untuk Baby-Boo.'
    : 'Login Google gagal. Coba lagi.';
  history.replaceState(null, '', location.pathname);
}
load();

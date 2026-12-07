const storageKey = 'ruang-bayi-reminder-v1';
const hour = 60 * 60 * 1000;
const message = 'Waktunya cek dan catat kebutuhan bayi.';

export function setupReminder(document) {
  const form = document.getElementById('reminder-form');
  const hours = document.getElementById('reminder-hours');
  const stop = document.getElementById('reminder-stop');
  const status = document.getElementById('reminder-status');
  const notice = document.getElementById('reminder-notice');
  const capability = document.getElementById('reminder-capability');
  const timeFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  const supported = 'Notification' in window && 'serviceWorker' in navigator;
  let timer;
  let active = false;
  let registration;

  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(storageKey));
      if (value && Number.isInteger(value.interval / (hour / 4)) && value.interval >= hour / 4 &&
          value.interval <= hour * 24 && Number.isSafeInteger(value.due) && value.due > 0) return value;
    } catch {
      // The browser may restrict local storage.
    }
    return null;
  }

  function store(value) {
    try {
      if (value) localStorage.setItem(storageKey, JSON.stringify(value));
      else localStorage.removeItem(storageKey);
      return true;
    } catch {
      status.textContent = 'Pengaturan pengingat tidak bisa disimpan di browser ini.';
      return false;
    }
  }

  function update() {
    clearTimeout(timer);
    if (!active) return;
    const schedule = read();
    stop.hidden = !schedule;
    status.textContent = schedule
      ? 'Pengingat berikutnya ' + timeFormat.format(schedule.due) + '.'
      : 'Pengingat belum aktif.';
    if (schedule) timer = setTimeout(check, Math.max(0, schedule.due - Date.now()));
  }

  async function notify() {
    if (!supported || Notification.permission !== 'granted') return;
    try {
      registration ??= navigator.serviceWorker.register('/reminder-worker.js');
      await registration;
      const worker = await navigator.serviceWorker.ready;
      await worker.showNotification('Ruang Bayi', { body: message, tag: 'ruang-bayi-reminder' });
    } catch {
      registration = undefined;
      capability.textContent = 'Notifikasi perangkat tidak tersedia. Pengingat tetap tampil di halaman.';
    }
  }

  function fire() {
    if (!active) return;
    const schedule = read();
    const now = Date.now();
    if (schedule && schedule.due <= now) {
      const due = schedule.due + (Math.floor((now - schedule.due) / schedule.interval) + 1) * schedule.interval;
      if (!store({ ...schedule, due })) return;
      notice.textContent = message;
      void notify();
    }
    update();
  }

  function check() {
    if (navigator.locks) {
      void navigator.locks.request(storageKey, fire).catch(fire);
    } else {
      fire();
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const interval = hours.valueAsNumber * hour;
    if (!Number.isInteger(interval / (hour / 4)) || interval < hour / 4 || interval > hour * 24) return;
    if (!store({ interval, due: Date.now() + interval })) return;
    notice.textContent = '';
    update();
    try {
      if (supported && Notification.permission === 'default') await Notification.requestPermission();
    } catch {
      // The in-app reminder remains available.
    }
    capability.textContent = supported && Notification.permission === 'granted' ? ''
      : 'Notifikasi perangkat belum diizinkan. Pengingat tetap tampil di halaman.';
  });

  stop.addEventListener('click', () => {
    if (!store(null)) return;
    notice.textContent = '';
    capability.textContent = '';
    update();
  });
  window.addEventListener('storage', event => {
    if (event.key === storageKey) update();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && active) check();
  });
  window.addEventListener('pageshow', () => {
    if (active) check();
  });

  return signedIn => {
    if (active === signedIn) return;
    active = signedIn;
    if (signedIn) {
      const schedule = read();
      if (schedule) hours.value = schedule.interval / hour;
      check();
    } else {
      notice.textContent = '';
      clearTimeout(timer);
    }
  };
}

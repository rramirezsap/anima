let swRegistration = null;

async function getVapidKey() {
  const res = await fetch('/vapid-public-key');
  const { key } = await res.json();
  return key;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
}

async function registerSW() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    showStatus('Tu navegador no soporta notificaciones push.', 'error');
    return;
  }

  swRegistration = await navigator.serviceWorker.register('/sw.js');
  await checkSubscriptionState();
}

async function checkSubscriptionState() {
  const sub = await swRegistration.pushManager.getSubscription();
  updateUI(!!sub);
}

function updateUI(isSubscribed) {
  const btn = document.getElementById('btn-subscribe');
  const statusEl = document.getElementById('status');

  if (isSubscribed) {
    btn.textContent = 'Desactivar recordatorios';
    btn.classList.add('subscribed');
    statusEl.textContent = 'Recibirás 5 recordatorios al día.';
  } else {
    btn.textContent = 'Activar recordatorios';
    btn.classList.remove('subscribed');
    statusEl.textContent = '';
  }
}

async function subscribe() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    showStatus('Necesitas permitir notificaciones.', 'error');
    return;
  }

  const vapidKey = await getVapidKey();
  const sub = await swRegistration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidKey)
  });

  await fetch('/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sub)
  });

  updateUI(true);
  showStatus('Listo. Morirás será tu recordatorio.', 'success');
}

async function unsubscribe() {
  const sub = await swRegistration.pushManager.getSubscription();
  if (!sub) return;

  await fetch('/subscribe', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: sub.endpoint })
  });

  await sub.unsubscribe();
  updateUI(false);
}

async function toggleSubscription() {
  const sub = await swRegistration.pushManager.getSubscription();
  if (sub) await unsubscribe();
  else await subscribe();
}

function showStatus(msg, type) {
  const el = document.getElementById('status');
  el.textContent = msg;
  el.className = type;
  setTimeout(() => { el.textContent = ''; el.className = ''; }, 4000);
}

document.getElementById('btn-subscribe').addEventListener('click', toggleSubscription);
document.getElementById('btn-test').addEventListener('click', async () => {
  await fetch('/test-notification');
  showStatus('Notificación enviada. Revisa tu pantalla.', 'success');
});

registerSW();

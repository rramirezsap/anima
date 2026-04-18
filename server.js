require('dotenv').config();
const express = require('express');
const webpush = require('web-push');
const cron = require('node-cron');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PHRASES = require('./phrases.json');
const SUBS_FILE = path.join(__dirname, 'subscriptions.json');

webpush.setVapidDetails(
  'mailto:' + (process.env.VAPID_EMAIL || 'tu@email.com'),
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

function loadSubscriptions() {
  if (!fs.existsSync(SUBS_FILE)) return [];
  try { return JSON.parse(fs.readFileSync(SUBS_FILE, 'utf8')); }
  catch { return []; }
}

function saveSubscriptions(subs) {
  fs.writeFileSync(SUBS_FILE, JSON.stringify(subs, null, 2));
}

function randomPhrase() {
  return PHRASES[Math.floor(Math.random() * PHRASES.length)];
}

async function sendToAll() {
  const subs = loadSubscriptions();
  if (subs.length === 0) return;

  const phrase = randomPhrase();
  const payload = JSON.stringify({
    title: 'Ánima',
    body: `"${phrase.text}" — ${phrase.author}`,
    url: '/'
  });

  const results = await Promise.allSettled(
    subs.map(sub => webpush.sendNotification(sub, payload))
  );

  // Remove expired/invalid subscriptions
  const valid = subs.filter((_, i) => results[i].status === 'fulfilled');
  if (valid.length !== subs.length) saveSubscriptions(valid);
}

// Simple approach: pick 5 random hours at midnight and schedule them
let todaySchedule = [];

function generateDailySchedule() {
  const hours = [];
  while (hours.length < 5) {
    const h = Math.floor(Math.random() * 14) + 8; // 8am to 9pm
    if (!hours.includes(h)) hours.push(h);
  }
  todaySchedule = hours.map(h => ({
    hour: h,
    minute: Math.floor(Math.random() * 60),
    sent: false
  }));
}

generateDailySchedule();

// Reset schedule at midnight
cron.schedule('0 0 * * *', generateDailySchedule, { timezone: 'America/Mexico_City' });

// Check every minute if it's time to send
cron.schedule('* * * * *', () => {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Mexico_City' }));
  const h = now.getHours();
  const m = now.getMinutes();

  todaySchedule.forEach(slot => {
    if (!slot.sent && slot.hour === h && slot.minute === m) {
      slot.sent = true;
      sendToAll().catch(console.error);
    }
  });
});

// Routes
app.post('/subscribe', (req, res) => {
  const sub = req.body;
  if (!sub || !sub.endpoint) return res.status(400).json({ error: 'Invalid subscription' });

  const subs = loadSubscriptions();
  const exists = subs.some(s => s.endpoint === sub.endpoint);
  if (!exists) {
    subs.push(sub);
    saveSubscriptions(subs);
  }
  res.status(201).json({ ok: true });
});

app.delete('/subscribe', (req, res) => {
  const { endpoint } = req.body;
  const subs = loadSubscriptions().filter(s => s.endpoint !== endpoint);
  saveSubscriptions(subs);
  res.json({ ok: true });
});

// Manual trigger for testing
app.get('/test-notification', async (req, res) => {
  await sendToAll();
  res.json({ ok: true, sent: loadSubscriptions().length });
});

app.get('/vapid-public-key', (req, res) => {
  res.json({ key: process.env.VAPID_PUBLIC_KEY });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Ánima corriendo en http://localhost:${PORT}`));

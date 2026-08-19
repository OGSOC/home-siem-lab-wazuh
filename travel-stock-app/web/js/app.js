const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function timeFmt(iso) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
function dateFmt(iso) {
  return new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

// ---------- navigation ----------

function showView(name) {
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  if (name === 'today') loadToday();
  if (name === 'travel') loadTravel();
  if (name === 'stocks') loadStocks();
}

$$('.nav-btn').forEach((btn) => btn.addEventListener('click', () => showView(btn.dataset.view)));

// ---------- Today ----------

async function loadToday() {
  const card = $('#today-card');
  try {
    const today = await getJson('/api/shift/today');
    if (!today.onShift) {
      card.innerHTML = `<span class="badge off">OFF TODAY</span><p>No commute today. Enjoy your day off.</p>`;
    } else {
      const legs = today.legs.map((leg) => legRow(leg)).join('');
      card.innerHTML = `
        <span class="badge ${today.shiftType === 'day' ? 'ok' : 'warn'}">${today.shiftType === 'day' ? 'DAY SHIFT' : 'NIGHT SHIFT'} - day ${today.onDayNumber}/4</span>
        <p>${timeFmt(today.start)} &ndash; ${timeFmt(today.end)}</p>
        ${legs}
      `;
    }
  } catch (err) {
    card.textContent = `Could not load today's status: ${err.message}`;
  }

  const list = $('#schedule-list');
  try {
    const days = await getJson('/api/shift/schedule?days=8');
    list.innerHTML = days.map((d) => `
      <div class="card">
        <strong>${dateFmt(d.date)}</strong>
        ${d.onShift
          ? `<span class="badge ${d.shift.shiftType === 'day' ? 'ok' : 'warn'}">${d.shift.shiftType === 'day' ? 'Day' : 'Night'} ${timeFmt(d.shift.start)}-${timeFmt(d.shift.end)}</span>`
          : `<span class="badge off">Off</span>`}
      </div>
    `).join('');
  } catch (err) {
    list.textContent = `Could not load schedule: ${err.message}`;
  }
}

function legRow(leg) {
  const label = leg.direction === 'to_work' ? 'To work' : 'To home';
  return `<p>${label}: ${leg.from} &rarr; ${leg.to}, leave by <strong>${timeFmt(leg.recommendedDeparture)}</strong></p>`;
}

// ---------- Travel ----------

let travelDirection = 'home-work';

$$('.tab-btn').forEach((btn) => btn.addEventListener('click', () => {
  $$('.tab-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  travelDirection = btn.dataset.dir;
  loadTravelBoard();
}));

async function loadTravelBoard() {
  const board = $('#travel-board');
  board.textContent = 'Loading live departures...';
  try {
    const url = travelDirection === 'home-work' ? '/api/travel/live' : '/api/travel/live?from=STP&to=STE';
    const data = await getJson(url);
    if (data.nrccMessages?.length) {
      board.innerHTML = `<p class="badge warn">Disruption notice</p><p>${data.nrccMessages.join('<br>')}</p>`;
    } else {
      board.innerHTML = '';
    }
    const rows = data.services.map((s) => `
      <div class="card">
        <strong>${s.scheduledDeparture}</strong>
        <span class="badge ${s.isCancelled ? 'danger' : s.isDelayed ? 'warn' : 'ok'}">${s.estimatedDeparture}</span>
        ${s.platform ? `<span class="muted">Platform ${s.platform}</span>` : ''}
        ${s.delayReason ? `<p class="muted">${s.delayReason}</p>` : ''}
      </div>
    `).join('');
    board.innerHTML += rows || '<p class="muted">No services found.</p>';
  } catch (err) {
    board.innerHTML = `<p class="muted">Could not load live departures: ${err.message}</p>`;
  }
}

async function loadLegsList() {
  const list = $('#legs-list');
  try {
    const legs = await getJson('/api/travel/next-legs?days=4');
    list.innerHTML = legs.map((leg) => `
      <div class="card">
        <strong>${leg.direction === 'to_work' ? 'To work' : 'To home'}</strong>
        <span class="muted">${leg.from} &rarr; ${leg.to}</span>
        <p>Leave by <strong>${timeFmt(leg.recommendedDeparture)}</strong> on ${dateFmt(leg.recommendedDeparture)}</p>
      </div>
    `).join('') || '<p class="muted">No upcoming shift days in range.</p>';
  } catch (err) {
    list.textContent = `Could not load upcoming legs: ${err.message}`;
  }
}

function loadTravel() {
  loadTravelBoard();
  loadLegsList();
}

// ---------- Stocks ----------

async function loadStocks() {
  const meta = $('#digest-meta');
  const list = $('#stocks-list');
  meta.textContent = 'Loading...';
  list.innerHTML = '';
  try {
    const digest = await getJson('/api/stocks/digest');
    meta.textContent = `Updated ${new Date(digest.generatedAt).toLocaleString('en-GB')}`;
    list.innerHTML = digest.tickers.map((t) => tickerCard(t)).join('');
  } catch (err) {
    meta.textContent = '';
    list.textContent = `Could not load stock digest: ${err.message}`;
  }
}

function tickerCard(t) {
  const earnings = Array.isArray(t.earnings) && t.earnings.length
    ? t.earnings.map((e) => `<span class="badge warn">Earnings ${e.date}${e.hour ? ` (${e.hour})` : ''}</span>`).join(' ')
    : '';
  const dividends = Array.isArray(t.dividends) && t.dividends.length
    ? t.dividends.map((d) => `<span class="badge ok">Ex-div ${d.exDate}${d.amount ? ` &middot; ${d.amount}` : ''}</span>`).join(' ')
    : '';
  const news = Array.isArray(t.news) && t.news.length
    ? t.news.map((n) => `<p><a href="${n.url}" target="_blank" rel="noopener">${n.headline}</a> <span class="muted">(${n.source})</span></p>`).join('')
    : '<p class="muted">No recent news.</p>';

  return `
    <div class="card">
      <strong>${t.symbol}</strong>
      <div>${earnings} ${dividends}</div>
      ${news}
    </div>
  `;
}

$('#save-watchlist').addEventListener('click', async () => {
  const raw = $('#watchlist-input').value;
  const watchlist = raw.split(',').map((s) => s.trim()).filter(Boolean);
  await fetch('/api/stocks/watchlist', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ watchlist }),
  });
  alert('Watchlist saved.');
});

async function loadWatchlistIntoSettings() {
  try {
    const { watchlist } = await getJson('/api/stocks/watchlist');
    $('#watchlist-input').value = watchlist.join(',');
  } catch {
    // ignore, leave input blank
  }
}

// ---------- Notifications ----------

$('#notify-btn').addEventListener('click', async () => {
  const ok = await window.PushClient.enablePushNotifications();
  $('#notify-btn').textContent = ok ? 'Alerts on' : 'Enable alerts';
});

// ---------- boot ----------

window.PushClient.registerServiceWorker();
loadWatchlistIntoSettings();
loadToday();

if (location.hash === '#stocks') showView('stocks');
else if (location.hash === '#travel') showView('travel');

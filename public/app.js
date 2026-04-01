const loginBtn = document.getElementById('loginBtn');
const logoutBtn = document.getElementById('logoutBtn');
const controls = document.getElementById('controls');
const followingList = document.getElementById('followingList');
const loadTweetsBtn = document.getElementById('loadTweetsBtn');
const refreshBtn = document.getElementById('refreshBtn');
const board = document.getElementById('board');
const refreshMeta = document.getElementById('refreshMeta');
const welcome = document.getElementById('welcome');

let followingUsers = [];
let selectedUserIds = [];
let refreshTimer = null;

async function fetchJSON(url, options = {}) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

function renderFollowing() {
  followingList.innerHTML = '';

  for (const user of followingUsers) {
    const row = document.createElement('label');
    row.className = 'follow-item';
    row.innerHTML = `
      <input type="checkbox" value="${user.id}" />
      <img src="${user.profile_image_url ?? ''}" width="24" height="24" alt="" />
      <strong>${user.name}</strong>
      <span>@${user.username}</span>
    `;

    const checkbox = row.querySelector('input');
    checkbox.addEventListener('change', () => {
      selectedUserIds = [...followingList.querySelectorAll('input:checked')].map((el) => el.value);
    });

    followingList.appendChild(row);
  }
}

function renderBoard(timelines) {
  board.innerHTML = '';
  for (const item of timelines) {
    const user = followingUsers.find((u) => u.id === item.userId);
    const column = document.createElement('article');
    column.className = 'column';
    column.innerHTML = `<h3>${user ? `${user.name} (@${user.username})` : item.userId}</h3>`;

    for (const tweet of item.tweets) {
      const el = document.createElement('div');
      el.className = 'tweet';
      el.innerHTML = `${tweet.text}<time>${new Date(tweet.created_at).toLocaleString()}</time>`;
      column.appendChild(el);
    }

    if (!item.tweets.length) {
      const empty = document.createElement('p');
      empty.textContent = 'No recent tweets.';
      column.appendChild(empty);
    }

    board.appendChild(column);
  }
}

async function loadTweets() {
  if (!selectedUserIds.length) {
    alert('Select at least one followed account.');
    return;
  }

  const data = await fetchJSON('/api/tweets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userIds: selectedUserIds }),
  });

  renderBoard(data.timelines);
  refreshMeta.textContent = `Last refresh: ${new Date(data.fetchedAt).toLocaleString()} (auto refresh every 1 hour)`;
}

function scheduleAutoRefresh() {
  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => {
    loadTweets().catch((err) => {
      refreshMeta.textContent = `Auto refresh failed: ${err.message}`;
    });
  }, 60 * 60 * 1000);
}

async function initialize() {
  try {
    const me = await fetchJSON('/api/me');
    welcome.textContent = `Connected as @${me.user.username}`;

    const following = await fetchJSON('/api/following');
    followingUsers = following.users;

    renderFollowing();
    controls.classList.remove('hidden');
    logoutBtn.classList.remove('hidden');
    loginBtn.classList.add('hidden');

    scheduleAutoRefresh();
  } catch {
    controls.classList.add('hidden');
    logoutBtn.classList.add('hidden');
    loginBtn.classList.remove('hidden');
  }
}

loginBtn.addEventListener('click', () => {
  window.location.href = '/auth/twitter';
});

logoutBtn.addEventListener('click', async () => {
  await fetchJSON('/api/logout', { method: 'POST' });
  window.location.reload();
});

loadTweetsBtn.addEventListener('click', () => {
  loadTweets().catch((err) => {
    refreshMeta.textContent = `Error: ${err.message}`;
  });
});

refreshBtn.addEventListener('click', () => {
  loadTweets().catch((err) => {
    refreshMeta.textContent = `Error: ${err.message}`;
  });
});

initialize();

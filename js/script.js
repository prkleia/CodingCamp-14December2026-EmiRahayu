/* ==========================================================
   Cozy Productivity Dashboard - vanilla JS
   Local Storage keys: pd_name, pd_theme, pd_tasks, pd_links
   ========================================================== */
(function () {
  'use strict';

  var KEYS = { name: 'pd_name', theme: 'pd_theme', tasks: 'pd_tasks', links: 'pd_links' };

  /* ---------- Helpers ---------- */
  var $ = function (id) { return document.getElementById(id); };

  /** Read JSON from Local Storage; returns fallback on missing/corrupt data. */
  function load(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  /** Write JSON to Local Storage (ignores quota/private-mode errors). */
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function showError(el, msg) {
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  /* ==========================================================
     Theme
     ========================================================== */
  var themeBtn = $('theme-toggle');

  /** Apply light/dark theme and update the toggle's accessible label. */
  function applyTheme(theme) {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    themeBtn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  }

  applyTheme(load(KEYS.theme, 'light'));
  themeBtn.addEventListener('click', function () {
    var next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
    applyTheme(next);
    save(KEYS.theme, next);
  });

  /* ==========================================================
     Greeting, date and clock
     ========================================================== */
  var userName = load(KEYS.name, '');
  if (typeof userName !== 'string') userName = '';

  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /** Pick a greeting based on the hour of day. */
  function greetingFor(hour) {
    if (hour < 12) return 'Good Morning';
    if (hour < 18) return 'Good Afternoon';
    return 'Good Evening';
  }

  /** Render name part of the greeting. */
  function renderName() {
    $('greeting-name').textContent = userName;
    $('greeting-comma').hidden = !userName;
  }

  /** Update clock, date and greeting; called every second. */
  function tickClock() {
    var d = new Date();
    $('clock').textContent = pad(d.getHours()) + ':' + pad(d.getMinutes());
    $('clock-seconds').textContent = pad(d.getSeconds());
    $('date-display').textContent = DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
    $('greeting-prefix').textContent = greetingFor(d.getHours());
  }

  $('name-input').value = userName;
  renderName();
  tickClock();
  setInterval(tickClock, 1000);

  $('name-form').addEventListener('submit', function (e) {
    e.preventDefault();
    userName = $('name-input').value.trim();
    if (userName) save(KEYS.name, userName);
    else { try { localStorage.removeItem(KEYS.name); } catch (err) { /* ignore */ } }
    renderName();
  });

  /* ==========================================================
     Monthly calendar (Monday-first, always 6 rows / 42 cells).
     Not persisted: it always opens on the current month.
     ========================================================== */
  var calGrid = $('cal-grid');
  var calView = new Date();            // month currently shown
  calView = new Date(calView.getFullYear(), calView.getMonth(), 1);
  var calTodayKey = '';

  /** Draw the month in calView. Date() rolls over days automatically,
      so month lengths and leap years need no special cases. */
  function renderCalendar() {
    var year = calView.getFullYear(), month = calView.getMonth();
    var now = new Date();
    calTodayKey = now.getFullYear() + '-' + now.getMonth() + '-' + now.getDate();
    $('cal-title').textContent = MONTHS[month] + ' ' + year;

    var offset = (new Date(year, month, 1).getDay() + 6) % 7;   // Monday = 0
    calGrid.textContent = '';
    for (var i = 0; i < 42; i++) {
      var d = new Date(year, month, 1 - offset + i);
      var cell = document.createElement('div');
      cell.className = 'cal-day';
      cell.setAttribute('role', 'gridcell');
      cell.textContent = d.getDate();
      if (d.getMonth() !== month) cell.classList.add('other');
      if (d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate() === calTodayKey) {
        cell.classList.add('today');
        cell.setAttribute('aria-current', 'date');
      }
      calGrid.appendChild(cell);
    }
  }

  /** Move the view by delta months (-1 / +1). */
  function shiftMonth(delta) {
    calView = new Date(calView.getFullYear(), calView.getMonth() + delta, 1);
    renderCalendar();
  }

  $('cal-prev').addEventListener('click', function () { shiftMonth(-1); });
  $('cal-next').addEventListener('click', function () { shiftMonth(1); });
  renderCalendar();

  // Refresh today's highlight if the page stays open past midnight.
  setInterval(function () {
    var n = new Date();
    if (n.getFullYear() + '-' + n.getMonth() + '-' + n.getDate() !== calTodayKey) renderCalendar();
  }, 60000);

  /* ==========================================================
     Focus timer (25 min). Uses an end timestamp so it stays
     accurate even if the browser throttles background tabs.
     ========================================================== */
  var DURATION = 25 * 60;           // seconds
  var CIRC = 2 * Math.PI * 90;      // ring circumference (r = 90)
  var remaining = DURATION;         // seconds left while stopped
  var endTime = 0;                  // ms timestamp when running
  var timerId = null;

  var displayEl = $('timer-display');
  var ringEl = $('timer-ring');
  var progressEl = $('ring-progress');
  var msgEl = $('timer-message');
  var baseTitle = document.title;

  /** Draw MM:SS and ring progress for the given seconds remaining. */
  function renderTimer(secs) {
    var s = Math.max(0, Math.ceil(secs));
    displayEl.textContent = pad(Math.floor(s / 60)) + ':' + pad(s % 60);
    progressEl.style.strokeDashoffset = String(CIRC * (1 - secs / DURATION));
    if (timerId) document.title = displayEl.textContent + ' · ' + baseTitle;
  }

  function setMessage(text, finished) {
    msgEl.textContent = text;
    msgEl.classList.toggle('finished', !!finished);
  }

  function timerTick() {
    var left = (endTime - Date.now()) / 1000;
    if (left <= 0) { finishTimer(); return; }
    renderTimer(left);
  }

  /** Start (or resume) the countdown. */
  function startTimer() {
    if (timerId) return;                       // already running
    if (remaining <= 0) remaining = DURATION;
    endTime = Date.now() + remaining * 1000;
    ringEl.classList.remove('done');
    ringEl.classList.add('running');
    setMessage('Stay with it. You are doing great.');
    timerId = setInterval(timerTick, 250);
    timerTick();
  }

  /** Stop clears the interval and keeps the remaining time. */
  function stopTimer() {
    if (!timerId) return;
    remaining = Math.max(0, (endTime - Date.now()) / 1000);
    clearInterval(timerId);
    timerId = null;
    ringEl.classList.remove('running');
    document.title = baseTitle;
    renderTimer(remaining);
    setMessage('Paused. Take a breath.');
  }

  /** Reset back to a full 25:00. */
  function resetTimer() {
    clearInterval(timerId);
    timerId = null;
    remaining = DURATION;
    ringEl.classList.remove('running', 'done');
    document.title = baseTitle;
    renderTimer(remaining);
    setMessage('Ready when you are.');
  }

  /** Called when the countdown reaches zero. */
  function finishTimer() {
    clearInterval(timerId);
    timerId = null;
    remaining = DURATION;
    ringEl.classList.remove('running');
    ringEl.classList.add('done');
    document.title = baseTitle;
    displayEl.textContent = '00:00';
    progressEl.style.strokeDashoffset = String(CIRC);
    setMessage('Time is up! Great focus session ✦ Take a short break.', true);
  }

  progressEl.style.strokeDasharray = String(CIRC);
  renderTimer(remaining);
  $('timer-start').addEventListener('click', startTimer);
  $('timer-stop').addEventListener('click', stopTimer);
  $('timer-reset').addEventListener('click', resetTimer);

  /* ==========================================================
     To-do list
     Task shape: { id, text, done }
     ========================================================== */
  var tasks = load(KEYS.tasks, []);
  if (!Array.isArray(tasks)) tasks = [];
  // Safe migration: keep any valid entries, give missing ids/fields defaults.
  tasks = tasks
    .map(function (t) {
      if (typeof t === 'string') return { id: uid(), text: t, done: false };
      return t && typeof t.text === 'string' ? { id: t.id || uid(), text: t.text, done: !!t.done } : null;
    })
    .filter(Boolean);

  var taskList = $('task-list');
  var taskError = $('task-error');
  var editingId = null;

  /** Duplicate check ignoring case and surrounding/extra whitespace. */
  function normalize(s) { return s.trim().replace(/\s+/g, ' ').toLowerCase(); }
  function isDuplicate(text, exceptId) {
    var n = normalize(text);
    return tasks.some(function (t) { return t.id !== exceptId && normalize(t.text) === n; });
  }

  function makeBtn(cls, label, html) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.setAttribute('aria-label', label);
    b.title = label;
    b.innerHTML = html;
    return b;
  }

  var ICON_CHECK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var ICON_EDIT = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  var ICON_TRASH = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>';

  /** Update progress bar and counter from current tasks. */
  function renderProgress() {
    var total = tasks.length;
    var done = tasks.filter(function (t) { return t.done; }).length;
    var pct = total ? Math.round((done / total) * 100) : 0;
    $('task-progress').style.width = pct + '%';
    $('task-progress-wrap').setAttribute('aria-valuenow', String(pct));
    $('task-count').textContent = done + ' / ' + total + ' done';
    $('task-empty').hidden = total > 0;
  }

  /** Rebuild the task list DOM (text is set via textContent, so it's XSS-safe). */
  function renderTasks() {
    taskList.textContent = '';
    tasks.forEach(function (t) {
      var li = document.createElement('li');
      li.className = 'task-item' + (t.done ? ' done' : '');
      li.dataset.id = t.id;

      var check = makeBtn('check', t.done ? 'Mark as not done' : 'Mark as done', ICON_CHECK);
      check.dataset.action = 'toggle';
      li.appendChild(check);

      if (editingId === t.id) {
        var input = document.createElement('input');
        input.className = 'input task-edit';
        input.type = 'text';
        input.maxLength = 120;
        input.value = t.text;
        input.setAttribute('aria-label', 'Edit task');
        input.dataset.role = 'edit-input';
        li.appendChild(input);
        var actions = document.createElement('div');
        actions.className = 'task-actions';
        var ok = makeBtn('task-btn', 'Save task', ICON_CHECK); ok.dataset.action = 'save';
        actions.appendChild(ok);
        li.appendChild(actions);
      } else {
        var span = document.createElement('span');
        span.className = 'task-text';
        span.textContent = t.text;
        li.appendChild(span);
        var acts = document.createElement('div');
        acts.className = 'task-actions';
        var ed = makeBtn('task-btn', 'Edit task', ICON_EDIT); ed.dataset.action = 'edit';
        var del = makeBtn('task-btn danger', 'Delete task', ICON_TRASH); del.dataset.action = 'delete';
        acts.appendChild(ed); acts.appendChild(del);
        li.appendChild(acts);
      }
      taskList.appendChild(li);
    });
    renderProgress();
    var ei = taskList.querySelector('[data-role="edit-input"]');
    if (ei) { ei.focus(); ei.setSelectionRange(ei.value.length, ei.value.length); }
  }

  function saveTasks() { save(KEYS.tasks, tasks); }

  /** Add a task after validating empty / duplicate input. */
  $('task-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('task-input');
    var text = input.value.trim().replace(/\s+/g, ' ');
    if (!text) { showError(taskError, 'Please type a task first.'); return; }
    if (isDuplicate(text)) { showError(taskError, 'That task already exists.'); return; }
    showError(taskError, '');
    tasks.push({ id: uid(), text: text, done: false });
    saveTasks();
    input.value = '';
    renderTasks();
  });

  /** Commit an inline edit (validates empty/duplicate). */
  function commitEdit(id, value) {
    var text = value.trim().replace(/\s+/g, ' ');
    if (!text) { showError(taskError, 'A task cannot be empty.'); return; }
    if (isDuplicate(text, id)) { showError(taskError, 'That task already exists.'); return; }
    showError(taskError, '');
    tasks.forEach(function (t) { if (t.id === id) t.text = text; });
    editingId = null;
    saveTasks();
    renderTasks();
  }

  // One delegated listener handles all task actions (no per-item listeners).
  taskList.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-action]');
    if (!btn) return;
    var li = btn.closest('.task-item');
    var id = li.dataset.id;
    var action = btn.dataset.action;

    if (action === 'toggle') {
      tasks.forEach(function (t) { if (t.id === id) t.done = !t.done; });
      saveTasks();
      li.classList.toggle('done');          // keep element so CSS transition plays
      btn.setAttribute('aria-label', li.classList.contains('done') ? 'Mark as not done' : 'Mark as done');
      renderProgress();
    } else if (action === 'edit') {
      editingId = id;
      showError(taskError, '');
      renderTasks();
    } else if (action === 'save') {
      commitEdit(id, li.querySelector('[data-role="edit-input"]').value);
    } else if (action === 'delete') {
      tasks = tasks.filter(function (t) { return t.id !== id; });
      saveTasks();
      renderProgress();
      li.classList.add('removing');
      setTimeout(function () { if (li.parentNode) li.parentNode.removeChild(li); }, 320);
    }
  });

  taskList.addEventListener('keydown', function (e) {
    if (!e.target.matches('[data-role="edit-input"]')) return;
    if (e.key === 'Enter') { e.preventDefault(); commitEdit(e.target.closest('.task-item').dataset.id, e.target.value); }
    if (e.key === 'Escape') { editingId = null; showError(taskError, ''); renderTasks(); }
  });

  renderTasks();

  /* ==========================================================
     Quick links
     Link shape: { id, name, url }
     ========================================================== */
  var links = load(KEYS.links, []);
  if (!Array.isArray(links)) links = [];
  links = links.filter(function (l) { return l && typeof l.url === 'string'; }).map(function (l) {
    return { id: l.id || uid(), name: l.name || l.url, url: l.url };
  });

  var linkList = $('link-list');
  var linkError = $('link-error');

  /**
   * Turn user input into a safe http(s) URL, or return '' if invalid.
   * Adds https:// when no scheme is given; blocks javascript:, data:, etc.
   */
  function sanitizeUrl(input) {
    var v = input.trim();
    if (!v) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
    try {
      var u = new URL(v);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      if (u.hostname.indexOf('.') === -1 && u.hostname !== 'localhost') return '';
      return u.href;
    } catch (e) { return ''; }
  }

  function renderLinks() {
    linkList.textContent = '';
    links.forEach(function (l) {
      var safe = sanitizeUrl(l.url);        // re-validate stored data too
      if (!safe) return;
      var li = document.createElement('li');
      li.className = 'link-item';
      li.dataset.id = l.id;

      var a = document.createElement('a');
      a.href = safe;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';

      var icon = document.createElement('span');
      icon.className = 'link-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = (l.name || '?').charAt(0).toUpperCase();

      var label = document.createElement('span');
      label.className = 'link-label';
      label.textContent = l.name;
      a.appendChild(icon);
      a.appendChild(label);

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'link-del';
      del.setAttribute('aria-label', 'Delete link ' + l.name);
      del.title = 'Delete link';
      del.dataset.action = 'delete';
      del.textContent = '×';

      li.appendChild(a);
      li.appendChild(del);
      linkList.appendChild(li);
    });
    $('link-empty').hidden = linkList.children.length > 0;
  }

  $('link-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var nameEl = $('link-name'), urlEl = $('link-url');
    var url = sanitizeUrl(urlEl.value);
    if (!url) { showError(linkError, 'Please enter a valid website address.'); return; }
    var name = nameEl.value.trim();
    if (!name) name = new URL(url).hostname.replace(/^www\./, '');
    if (links.some(function (l) { return sanitizeUrl(l.url) === url; })) { showError(linkError, 'That link is already saved.'); return; }
    showError(linkError, '');
    links.push({ id: uid(), name: name, url: url });
    save(KEYS.links, links);
    nameEl.value = ''; urlEl.value = '';
    renderLinks();
  });

  linkList.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-action="delete"]');
    if (!btn) return;
    var li = btn.closest('.link-item');
    links = links.filter(function (l) { return l.id !== li.dataset.id; });
    save(KEYS.links, links);
    li.classList.add('removing');
    setTimeout(function () { renderLinks(); }, 280);
  });

  renderLinks();
})();

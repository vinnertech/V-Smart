/**
 * VinnerTECH - Advanced Smart Calendar, Reminder & Alarm Management System
 */
window.SPT = window.SPT || {};

window.SPT.Calendar = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  let eventsCache = [];
  let alarmsCache = [];
  let reminderHistory = [];
  let alarmPrefs = {
    volume: 0.8,
    defaultTone: 'chime',
    repeatUntilAck: true,
    repeatIntervalSec: 3
  };

  let activeSection = 'dashboard'; // 'dashboard' | 'calendar' | 'alarms' | 'history'
  let calendarViewMode = 'month'; // 'day' | 'week' | 'month'
  let viewYear = new Date().getFullYear();
  let viewMonth = new Date().getMonth();
  let selectedDate = toYmd(new Date());

  let searchQuery = '';
  let filterCat = '';
  let filterPriority = '';
  let filterStatus = 'all'; // 'all' | 'pending' | 'overdue' | 'completed'

  let eventDraft = null;
  let alarmDraft = null;

  let tickerTimer = null;
  let audioCtx = null;
  let ringInterval = null;
  let activeRingItem = null; // { kind: 'alarm'|'reminder', id, title, detail, soundType, occurrenceDate }
  const triggeredKeys = new Set();

  const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS_FULL = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const EVENT_CATEGORIES = ['Personal', 'Work', 'Meeting', 'Birthday', 'Bill', 'Health', 'Study', 'Other'];
  const PRIORITIES = [
    { id: 'low', label: 'Low', badge: 'secondary' },
    { id: 'medium', label: 'Medium', badge: 'info' },
    { id: 'high', label: 'High', badge: 'warning' },
    { id: 'urgent', label: 'Urgent', badge: 'danger' }
  ];
  const REMINDER_PRESETS = [
    { val: 0, label: 'At event time' },
    { val: 5, label: '5 min before' },
    { val: 10, label: '10 min before' },
    { val: 15, label: '15 min before' },
    { val: 30, label: '30 min before' },
    { val: 60, label: '1 hour before' },
    { val: 1440, label: '1 day before' }
  ];
  const ALARM_TONES = [
    { id: 'chime', label: 'Gentle Chime' },
    { id: 'bell', label: 'Digital Bell' },
    { id: 'beep', label: 'Classic Beep' },
    { id: 'marimba', label: 'Soft Marimba' },
    { id: 'urgent', label: 'Urgent Pulse' }
  ];

  function toYmd(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseYmd(str) {
    const [y, m, d] = String(str || '').split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function addDays(dateStr, days) {
    const d = parseYmd(dateStr);
    d.setDate(d.getDate() + days);
    return toYmd(d);
  }

  function occursOnDate(ev, targetDateStr) {
    if (!ev || !ev.date || targetDateStr < ev.date) return false;
    if (ev.date === targetDateStr) return true;
    const rec = ev.recurrence || 'none';
    if (rec === 'none') return false;

    const start = parseYmd(ev.date);
    const target = parseYmd(targetDateStr);
    if (rec === 'daily') return true;
    if (rec === 'weekly') return start.getDay() === target.getDay();
    if (rec === 'monthly') return start.getDate() === target.getDate();
    if (rec === 'yearly') return start.getMonth() === target.getMonth() && start.getDate() === target.getDate();
    return false;
  }

  function getEventsForDate(dateStr) {
    return eventsCache
      .filter((ev) => occursOnDate(ev, dateStr))
      .sort((a, b) => (a.startTime || '00:00').localeCompare(b.startTime || '00:00'));
  }

  function isEventOverdue(ev) {
    if (ev.completed) return false;
    if ((ev.recurrence || 'none') !== 'none') return false; // Recurring events roll forward
    const now = new Date();
    const today = toYmd(now);
    if (ev.date < today) return true;
    if (ev.date === today && ev.startTime) {
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      return ev.startTime < hhmm;
    }
    return false;
  }

  async function loadData() {
    const [evts, alms, histRec, prefsRec, trigRec] = await Promise.all([
      DB.getAll(DB.STORES.CALENDAR_EVENTS),
      DB.getAll(DB.STORES.ALARMS),
      DB.get(DB.STORES.APP_SETTINGS, 'reminderHistory'),
      DB.get(DB.STORES.APP_SETTINGS, 'alarmPrefs'),
      DB.get(DB.STORES.APP_SETTINGS, 'triggeredReminderKeys')
    ]);
    eventsCache = evts.sort((a, b) => `${a.date} ${a.startTime || ''}`.localeCompare(`${b.date} ${b.startTime || ''}`));
    alarmsCache = alms.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    if (histRec && Array.isArray(histRec.value)) reminderHistory = histRec.value;
    if (prefsRec && prefsRec.value) alarmPrefs = { ...alarmPrefs, ...prefsRec.value };
    if (trigRec && Array.isArray(trigRec.value)) trigRec.value.forEach((k) => triggeredKeys.add(k));
  }

  async function saveAlarmPrefs() {
    await DB.put(DB.STORES.APP_SETTINGS, { key: 'alarmPrefs', value: alarmPrefs });
  }

  async function logHistory(entry) {
    reminderHistory.unshift({ id: Utils.generateId('rhist'), at: Date.now(), ...entry });
    reminderHistory = reminderHistory.slice(0, 100);
    await DB.put(DB.STORES.APP_SETTINGS, { key: 'reminderHistory', value: reminderHistory });
  }

  async function markTriggered(key) {
    triggeredKeys.add(key);
    const arr = Array.from(triggeredKeys).slice(-300);
    await DB.put(DB.STORES.APP_SETTINGS, { key: 'triggeredReminderKeys', value: arr });
  }

  // ==================== WEB AUDIO ALARM ENGINE ====================
  function ensureAudioCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playToneOnce(soundType = alarmPrefs.defaultTone || 'chime') {
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    const vol = Math.max(0.02, Math.min(1, Number(alarmPrefs.volume ?? 0.8)));

    const playNote = (freq, startOffset, duration, type = 'sine', scale = 0.28) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.01, vol * scale), ctx.currentTime + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + duration + 0.02);
    };

    if (soundType === 'urgent') {
      playNote(880, 0, 0.14, 'square', 0.22);
      playNote(880, 0.18, 0.14, 'square', 0.22);
      playNote(1046.5, 0.36, 0.22, 'square', 0.25);
    } else if (soundType === 'beep') {
      playNote(800, 0, 0.2, 'triangle', 0.3);
      playNote(800, 0.28, 0.2, 'triangle', 0.3);
    } else if (soundType === 'bell') {
      playNote(1046.5, 0, 0.45, 'sine', 0.32);
      playNote(1318.5, 0.2, 0.5, 'sine', 0.28);
    } else if (soundType === 'marimba') {
      playNote(440, 0, 0.18, 'triangle', 0.3);
      playNote(554.37, 0.14, 0.18, 'triangle', 0.3);
      playNote(659.25, 0.28, 0.28, 'triangle', 0.32);
    } else {
      playNote(523.25, 0, 0.28, 'sine', 0.28);
      playNote(659.25, 0.16, 0.28, 'sine', 0.28);
      playNote(783.99, 0.32, 0.45, 'sine', 0.32);
    }
  }

  async function dispatchBrowserNotification({ title, body, eventId, kind }) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const options = {
      body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: eventId ? `vtech-${eventId}` : `vtech-${kind}`,
      requireInteraction: true,
      data: {
        eventId: eventId || '',
        kind: kind || 'event',
        url: `./index.html?view=calendar${eventId ? '&event=' + encodeURIComponent(eventId) : ''}`
      },
      actions: [
        { action: 'open', title: 'Open' },
        { action: 'snooze', title: 'Snooze 5m' },
        { action: 'complete', title: 'Mark Completed' }
      ]
    };

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, options);
          return;
        }
      }
    } catch (_) {}

    try {
      new Notification(title, { body, icon: './icons/icon-192.png' });
    } catch (_) {}
  }

  function stopRinging() {
    if (ringInterval) {
      clearInterval(ringInterval);
      ringInterval = null;
    }
    activeRingItem = null;
    const modalEl = document.getElementById('sptAlarmRingModal');
    if (modalEl && window.bootstrap) {
      const inst = window.bootstrap.Modal.getInstance(modalEl);
      if (inst) inst.hide();
    }
  }

  function startRinging(item) {
    stopRinging();
    activeRingItem = item;
    playToneOnce(item.soundType || alarmPrefs.defaultTone);

    if (alarmPrefs.repeatUntilAck) {
      const intervalMs = Math.max(1500, (Number(alarmPrefs.repeatIntervalSec) || 3) * 1000);
      ringInterval = setInterval(() => {
        playToneOnce(item.soundType || alarmPrefs.defaultTone);
      }, intervalMs);
    }

    dispatchBrowserNotification({
      title: `VinnerTECH ${item.kind === 'alarm' ? 'Alarm' : 'Reminder'}`,
      body: `${item.title}${item.detail ? ' — ' + item.detail : ''}`,
      eventId: item.id,
      kind: item.kind
    });

    const modalEl = document.getElementById('sptAlarmRingModal');
    if (modalEl && window.bootstrap) {
      document.getElementById('ringModalTitle').textContent = item.kind === 'alarm' ? 'Alarm Ringing' : 'Event Reminder';
      document.getElementById('ringModalLabel').textContent = item.title;
      document.getElementById('ringModalDetail').textContent = item.detail || '';
      const compBtn = document.getElementById('ringCompleteBtn');
      if (compBtn) compBtn.classList.toggle('d-none', item.kind !== 'reminder');
      window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
    } else {
      Utils.showToast(`${item.title} (${item.detail || 'Now'})`, 'warning');
    }
  }

  // ==================== SCHEDULER & RECOVERY ====================
  async function checkScheduledTriggers(isRecoveryCheck = false) {
    const now = new Date();
    const todayStr = toYmd(now);
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const dayIdx = now.getDay();
    const minuteKey = `${todayStr} ${hhmm}`;

    // 1. Check Alarms
    for (const a of alarmsCache) {
      if (!a.enabled) continue;
      if (a.snoozeUntil && Date.now() >= a.snoozeUntil) {
        a.snoozeUntil = null;
        await DB.put(DB.STORES.ALARMS, a);
        await logHistory({ kind: 'alarm', title: a.label, status: 'triggered (snooze)' });
        startRinging({ kind: 'alarm', id: a.id, title: a.label || 'Alarm', detail: `Snoozed Alarm (${hhmm})`, soundType: a.soundType || alarmPrefs.defaultTone });
        return;
      }
      if (a.time === hhmm && a.lastTriggeredKey !== minuteKey) {
        const repeats = Array.isArray(a.repeatDays) ? a.repeatDays : [];
        if (repeats.length === 0 || repeats.includes(dayIdx)) {
          a.lastTriggeredKey = minuteKey;
          if (repeats.length === 0) a.enabled = false;
          await DB.put(DB.STORES.ALARMS, a);
          await logHistory({ kind: 'alarm', title: a.label, status: 'triggered' });
          if (window.SPT.State?.currentView === 'calendar') renderCalendarView();
          startRinging({ kind: 'alarm', id: a.id, title: a.label || 'Alarm', detail: `Scheduled for ${a.time}`, soundType: a.soundType || alarmPrefs.defaultTone });
          return;
        }
      }
    }

    // 2. Check Event Reminders (today's occurrences + snoozed events)
    for (const ev of eventsCache) {
      if (ev.completed) continue;

      if (ev.snoozeUntil && Date.now() >= ev.snoozeUntil) {
        ev.snoozeUntil = null;
        await DB.put(DB.STORES.CALENDAR_EVENTS, ev);
        await logHistory({ kind: 'reminder', title: ev.title, status: 'triggered (snooze)' });
        startRinging({ kind: 'reminder', id: ev.id, title: ev.title, detail: `Snoozed reminder (${ev.startTime || ''})`, soundType: ev.soundType || alarmPrefs.defaultTone });
        return;
      }

      if (!occursOnDate(ev, todayStr) || !ev.startTime) continue;

      const reminders = Array.isArray(ev.reminders) && ev.reminders.length > 0
        ? ev.reminders
        : (typeof ev.reminderMinutes === 'number' && ev.reminderMinutes >= 0 ? [ev.reminderMinutes] : []);

      const [ey, em, ed] = todayStr.split('-').map(Number);
      const [eh, eMin] = ev.startTime.split(':').map(Number);
      const evTime = new Date(ey, em - 1, ed, eh, eMin, 0).getTime();

      for (const offsetMin of reminders) {
        const triggerAt = evTime - offsetMin * 60000;
        const trigKey = `${ev.id}_${todayStr}_${ev.startTime}_${offsetMin}`;
        const windowMs = isRecoveryCheck ? 3600000 * 12 : 90000; // Recover missed reminders from last 12h on reopen

        if (!triggeredKeys.has(trigKey) && Date.now() >= triggerAt && Date.now() <= triggerAt + windowMs) {
          await markTriggered(trigKey);
          const detailText = `${todayStr} at ${ev.startTime}${ev.location ? ' • ' + ev.location : ''} (${offsetMin === 0 ? 'Now' : offsetMin + 'm before'})`;
          await logHistory({ kind: 'reminder', title: ev.title, status: isRecoveryCheck && Date.now() - triggerAt > 90000 ? 'recovered' : 'triggered' });

          if (ev.alarmEnabled || ev.priority === 'high' || ev.priority === 'urgent') {
            startRinging({
              kind: 'reminder',
              id: ev.id,
              title: ev.title,
              detail: detailText,
              soundType: ev.soundType || alarmPrefs.defaultTone
            });
            return;
          } else {
            Utils.showToast(`Reminder: ${ev.title} (${ev.startTime})`, 'info');
            dispatchBrowserNotification({
              title: `VinnerTECH Reminder: ${ev.title}`,
              body: detailText,
              eventId: ev.id,
              kind: 'reminder'
            });
          }
        }
      }
    }
  }

  function exportIcs() {
    if (eventsCache.length === 0) return Utils.showToast('No calendar events to export', 'warning');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vinnertech Solution//VinnerTECH//EN'];
    for (const ev of eventsCache) {
      const dtDate = ev.date.replace(/-/g, '');
      const st = (ev.startTime || '09:00').replace(':', '') + '00';
      const et = (ev.endTime || ev.startTime || '10:00').replace(':', '') + '00';
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${ev.id}@vinnertech.github.io`);
      lines.push(`DTSTART:${dtDate}T${st}`);
      lines.push(`DTEND:${dtDate}T${et}`);
      lines.push(`SUMMARY:${(ev.title || '').replace(/[\r\n]/g, ' ')}`);
      if (ev.location) lines.push(`LOCATION:${ev.location.replace(/[\r\n]/g, ' ')}`);
      if (ev.description || ev.notes) lines.push(`DESCRIPTION:${(ev.description || ev.notes).replace(/[\r\n]/g, '\\n')}`);
      if (ev.recurrence && ev.recurrence !== 'none') lines.push(`RRULE:FREQ=${ev.recurrence.toUpperCase()}`);
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    Utils.downloadFile('vinnertech-calendar.ics', lines.join('\r\n'), 'text/calendar;charset=utf-8');
    Utils.showToast('Calendar exported as .ics', 'success');
  }

  // ==================== MAIN VIEW RENDERER ====================
  function renderCalendarView() {
    const container = document.getElementById('view-calendar');
    if (!container) return;

    const notifSupported = 'Notification' in window;
    const notifPerm = notifSupported ? Notification.permission : 'unsupported';
    const enabledAlarmsCount = alarmsCache.filter((a) => a.enabled).length;

    container.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div class="btn-group flex-wrap" role="group">
          <button type="button" class="btn btn-sm ${activeSection === 'dashboard' ? 'btn-primary' : 'btn-outline-primary'}" data-csec="dashboard"><i class="bi bi-speedometer2 me-1"></i>Reminder Hub</button>
          <button type="button" class="btn btn-sm ${activeSection === 'calendar' ? 'btn-primary' : 'btn-outline-primary'}" data-csec="calendar"><i class="bi bi-calendar3 me-1"></i>Calendar</button>
          <button type="button" class="btn btn-sm ${activeSection === 'alarms' ? 'btn-primary' : 'btn-outline-primary'}" data-csec="alarms"><i class="bi bi-alarm me-1"></i>Alarms (${enabledAlarmsCount})</button>
          <button type="button" class="btn btn-sm ${activeSection === 'history' ? 'btn-primary' : 'btn-outline-primary'}" data-csec="history"><i class="bi bi-clock-history me-1"></i>History</button>
        </div>
        <div class="d-flex flex-wrap gap-2">
          ${notifSupported && notifPerm !== 'granted' ? `<button type="button" class="btn btn-sm btn-warning" id="calEnableNotifBtn"><i class="bi bi-bell-fill me-1"></i>Enable Notifications</button>` : ''}
          <button type="button" class="btn btn-sm btn-outline-secondary" id="calExportIcsBtn"><i class="bi bi-download me-1"></i>Export .ICS</button>
          <button type="button" class="btn btn-sm btn-primary" id="calQuickAddBtn"><i class="bi bi-plus-lg me-1"></i>Add Reminder</button>
        </div>
      </div>

      ${eventDraft ? renderEventFormHtml(eventDraft) : ''}
      ${alarmDraft ? renderAlarmFormHtml(alarmDraft) : ''}

      <div id="calSectionBody">
        ${activeSection === 'dashboard' ? renderReminderDashboardHtml() : ''}
        ${activeSection === 'calendar' ? renderCalendarPaneHtml() : ''}
        ${activeSection === 'alarms' ? renderAlarmsPaneHtml() : ''}
        ${activeSection === 'history' ? renderHistoryPaneHtml() : ''}
      </div>
    `;

    bindCalendarEvents(container);
  }

  function getFilteredEvents() {
    return eventsCache.filter((ev) => {
      const overdue = isEventOverdue(ev);
      if (filterStatus === 'pending' && (ev.completed || overdue)) return false;
      if (filterStatus === 'overdue' && !overdue) return false;
      if (filterStatus === 'completed' && !ev.completed) return false;
      if (filterCat && ev.category !== filterCat) return false;
      if (filterPriority && (ev.priority || 'medium') !== filterPriority) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const hay = `${ev.title} ${ev.description || ev.notes || ''} ${ev.location || ''} ${ev.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderEventCard(ev) {
    const overdue = isEventOverdue(ev);
    const pObj = PRIORITIES.find((p) => p.id === (ev.priority || 'medium')) || PRIORITIES[1];
    return `
      <div class="p-2 p-md-3 rounded-3 border ${overdue ? 'border-danger bg-danger-subtle' : 'bg-body-tertiary'} d-flex justify-content-between align-items-start gap-2">
        <div class="min-w-0">
          <div class="d-flex flex-wrap align-items-center gap-1 mb-1">
            <span class="badge bg-${pObj.badge}">${pObj.label}</span>
            <span class="badge bg-primary-subtle text-primary">${Utils.escapeHtml(ev.category || 'Personal')}</span>
            ${ev.recurrence && ev.recurrence !== 'none' ? `<span class="badge bg-info-subtle text-info"><i class="bi bi-arrow-repeat me-1"></i>${ev.recurrence}</span>` : ''}
            ${ev.alarmEnabled ? `<span class="badge bg-warning-subtle text-warning"><i class="bi bi-alarm-fill"></i> Alarm</span>` : ''}
            ${overdue ? `<span class="badge bg-danger">Overdue</span>` : ''}
          </div>
          <div class="fw-bold ${ev.completed ? 'text-decoration-line-through text-muted' : ''}">${Utils.escapeHtml(ev.title)}</div>
          <div class="small text-muted">
            <i class="bi bi-calendar3 me-1"></i>${ev.date} ${ev.startTime ? `at ${ev.startTime}` : ''}${ev.endTime ? ` – ${ev.endTime}` : ''}
            ${ev.location ? ` • <i class="bi bi-geo-alt"></i> ${Utils.escapeHtml(ev.location)}` : ''}
          </div>
          ${ev.description || ev.notes ? `<div class="small text-muted mt-1">${Utils.escapeHtml(ev.description || ev.notes)}</div>` : ''}
        </div>
        <div class="d-flex gap-1 flex-shrink-0">
          <button class="btn btn-sm ${ev.completed ? 'btn-success' : 'btn-outline-success'}" data-evdone="${ev.id}" title="Mark Completed"><i class="bi bi-check2"></i></button>
          <button class="btn btn-sm btn-outline-secondary" data-evedit="${ev.id}" title="Edit"><i class="bi bi-pencil"></i></button>
          <button class="btn btn-sm btn-outline-danger" data-evdel="${ev.id}" title="Delete"><i class="bi bi-trash"></i></button>
        </div>
      </div>
    `;
  }

  function renderReminderDashboardHtml() {
    const todayStr = toYmd(new Date());
    const todaysEvents = getEventsForDate(todayStr);
    const overdueEvents = eventsCache.filter((ev) => isEventOverdue(ev));
    const completedEvents = eventsCache.filter((ev) => ev.completed);
    const upcomingEvents = eventsCache.filter((ev) => !ev.completed && ev.date >= todayStr).slice(0, 6);
    const importantAlarms = alarmsCache.filter((a) => a.enabled);
    const nextEvent = upcomingEvents[0] || null;
    const filteredList = getFilteredEvents();

    return `
      <div class="row g-3 mb-3">
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">Today's Events</div><div class="fs-4 fw-bold text-primary">${todaysEvents.length}</div></div></div>
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">Overdue Tasks</div><div class="fs-4 fw-bold text-danger">${overdueEvents.length}</div></div></div>
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">Completed</div><div class="fs-4 fw-bold text-success">${completedEvents.length}</div></div></div>
        <div class="col-6 col-md-3"><div class="spt-card p-3"><div class="small text-muted">Active Alarms</div><div class="fs-4 fw-bold text-warning">${importantAlarms.length}</div></div></div>
      </div>

      ${nextEvent ? `
        <div class="spt-card p-3 mb-3 border-primary">
          <div class="small text-uppercase fw-bold text-primary mb-1"><i class="bi bi-lightning-charge-fill me-1"></i>Next Scheduled Event</div>
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div>
              <div class="fw-bold fs-6">${Utils.escapeHtml(nextEvent.title)}</div>
              <div class="small text-muted">${nextEvent.date} ${nextEvent.startTime || ''} ${nextEvent.location ? '• ' + Utils.escapeHtml(nextEvent.location) : ''}</div>
            </div>
            <button class="btn btn-sm btn-outline-primary" data-evedit="${nextEvent.id}">Edit / Reschedule</button>
          </div>
        </div>
      ` : ''}

      <div class="spt-card p-3 mb-3">
        <div class="row g-2">
          <div class="col-12 col-md-4"><input type="search" class="form-control form-control-sm" id="calSearchInput" placeholder="Search title, description, location..." value="${Utils.escapeHtml(searchQuery)}"></div>
          <div class="col-4 col-md-3">
            <select class="form-select form-select-sm" id="calFilterCat">
              <option value="">All Categories</option>
              ${EVENT_CATEGORIES.map((c) => `<option ${filterCat === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          <div class="col-4 col-md-2">
            <select class="form-select form-select-sm" id="calFilterPri">
              <option value="">All Priorities</option>
              ${PRIORITIES.map((p) => `<option value="${p.id}" ${filterPriority === p.id ? 'selected' : ''}>${p.label}</option>`).join('')}
            </select>
          </div>
          <div class="col-4 col-md-3">
            <select class="form-select form-select-sm" id="calFilterStatus">
              <option value="all" ${filterStatus === 'all' ? 'selected' : ''}>All Status (${eventsCache.length})</option>
              <option value="pending" ${filterStatus === 'pending' ? 'selected' : ''}>Pending</option>
              <option value="overdue" ${filterStatus === 'overdue' ? 'selected' : ''}>Overdue (${overdueEvents.length})</option>
              <option value="completed" ${filterStatus === 'completed' ? 'selected' : ''}>Completed (${completedEvents.length})</option>
            </select>
          </div>
        </div>
      </div>

      ${filteredList.length === 0 ? `
        <div class="spt-empty-state">
          <i class="bi bi-calendar-check"></i>
          <h6 class="fw-bold">No Events or Reminders Found</h6>
          <p class="text-muted small mb-3">Schedule meetings, bills, birthdays, or daily tasks with custom reminders and alarms.</p>
          <button type="button" class="btn btn-primary btn-sm" id="calEmptyAddBtn"><i class="bi bi-plus-lg me-1"></i>Add Reminder</button>
        </div>
      ` : `
        <div class="d-flex flex-column gap-2">
          ${filteredList.map(renderEventCard).join('')}
        </div>
      `}
    `;
  }

  function renderCalendarPaneHtml() {
    const todayStr = toYmd(new Date());
    const dayEvents = getEventsForDate(selectedDate);

    let gridHtml = '';
    if (calendarViewMode === 'month') {
      const firstDay = new Date(viewYear, viewMonth, 1).getDay();
      const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
      const cells = [];
      for (let i = 0; i < firstDay; i++) cells.push(`<div class="border rounded-3 p-1 bg-body-tertiary opacity-50" style="min-height: 62px;"></div>`);
      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const evs = getEventsForDate(dateStr);
        const hasPending = evs.some((e) => !e.completed);
        const isToday = dateStr === todayStr;
        const isSel = dateStr === selectedDate;
        cells.push(`
          <button type="button" class="btn text-start p-2 rounded-3 border ${isSel ? 'border-primary bg-primary-subtle' : (hasPending ? 'border-info-subtle bg-body' : 'bg-body')}" style="min-height: 62px;" data-calday="${dateStr}">
            <div class="fw-bold small ${isToday ? 'badge bg-primary rounded-pill' : ''}">${d}</div>
            ${evs.length > 0 ? `<div class="mt-1"><span class="badge ${hasPending ? 'bg-warning-subtle text-warning' : 'bg-success-subtle text-success'}" style="font-size:0.68rem;">${evs.length}</span></div>` : ''}
          </button>
        `);
      }
      gridHtml = `
        <div class="d-grid gap-1 mb-1 text-center small fw-semibold text-muted" style="grid-template-columns: repeat(7, 1fr);">
          ${DAYS_SHORT.map((d) => `<div>${d}</div>`).join('')}
        </div>
        <div class="d-grid gap-1" style="grid-template-columns: repeat(7, 1fr);">${cells.join('')}</div>
      `;
    } else if (calendarViewMode === 'week') {
      const sel = parseYmd(selectedDate);
      const startOfWeek = new Date(sel);
      startOfWeek.setDate(sel.getDate() - sel.getDay());
      const weekCols = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(startOfWeek);
        d.setDate(startOfWeek.getDate() + i);
        const dateStr = toYmd(d);
        const evs = getEventsForDate(dateStr);
        weekCols.push(`
          <div class="p-2 rounded-3 border ${dateStr === selectedDate ? 'border-primary bg-primary-subtle' : 'bg-body-tertiary'}" style="cursor:pointer;" data-calday="${dateStr}">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <span class="fw-bold small">${DAYS_SHORT[i]} ${d.getDate()}</span>
              <span class="badge bg-secondary">${evs.length}</span>
            </div>
            ${evs.slice(0, 3).map((e) => `<div class="small text-truncate">• ${Utils.escapeHtml(e.startTime || '')} ${Utils.escapeHtml(e.title)}</div>`).join('')}
          </div>
        `);
      }
      gridHtml = `<div class="d-flex flex-column gap-2">${weekCols.join('')}</div>`;
    } else {
      gridHtml = `
        <div class="d-flex flex-column gap-2">
          ${dayEvents.length === 0 ? `<div class="small text-muted text-center py-4">No events scheduled for ${selectedDate}.</div>` : dayEvents.map(renderEventCard).join('')}
        </div>
      `;
    }

    return `
      <div class="row g-3">
        <div class="col-12 col-lg-7">
          <div class="spt-card p-3">
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
              <div class="btn-group btn-group-sm">
                <button class="btn ${calendarViewMode === 'day' ? 'btn-primary' : 'btn-outline-secondary'}" data-calmode="day">Day</button>
                <button class="btn ${calendarViewMode === 'week' ? 'btn-primary' : 'btn-outline-secondary'}" data-calmode="week">Week</button>
                <button class="btn ${calendarViewMode === 'month' ? 'btn-primary' : 'btn-outline-secondary'}" data-calmode="month">Month</button>
              </div>
              <div class="d-flex align-items-center gap-2">
                <button type="button" class="btn btn-sm btn-outline-secondary" id="calPrevBtn"><i class="bi bi-chevron-left"></i></button>
                <span class="fw-bold small">${MONTHS_FULL[viewMonth]} ${viewYear}</span>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="calNextBtn"><i class="bi bi-chevron-right"></i></button>
                <button type="button" class="btn btn-sm btn-outline-primary" id="calTodayBtn">Today</button>
              </div>
            </div>
            ${gridHtml}
          </div>
        </div>

        <div class="col-12 col-lg-5">
          <div class="spt-card p-3">
            <div class="d-flex align-items-center justify-content-between mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-calendar-check text-primary me-1"></i>Agenda: ${Utils.escapeHtml(selectedDate)}</h6>
              <button type="button" class="btn btn-sm btn-primary" id="calAddOnDateBtn"><i class="bi bi-plus-lg me-1"></i>Add</button>
            </div>
            ${dayEvents.length === 0 ? `<div class="small text-muted py-3 text-center">No events for ${selectedDate}.</div>` : `
              <div class="d-flex flex-column gap-2">${dayEvents.map(renderEventCard).join('')}</div>
            `}
          </div>
        </div>
      </div>
    `;
  }

  function renderEventFormHtml(d) {
    const rems = Array.isArray(d.reminders) ? d.reminders : [15];
    const customVals = rems.filter((r) => !REMINDER_PRESETS.some((p) => p.val === r));
    return `
      <div class="spt-card p-3 p-md-4 mb-3 border-primary">
        <div class="d-flex justify-content-between align-items-center mb-3">
          <h6 class="fw-bold mb-0">${d.id ? 'Edit Event / Reminder' : 'Create Event / Reminder'}</h6>
          <button type="button" class="btn-close" id="evCancelTop"></button>
        </div>
        <form id="calEventForm" class="row g-2">
          <div class="col-md-5"><label class="form-label small fw-semibold">Title *</label><input type="text" class="form-control form-control-sm" id="evTitle" required value="${Utils.escapeHtml(d.title)}"></div>
          <div class="col-md-3"><label class="form-label small fw-semibold">Date *</label><input type="date" class="form-control form-control-sm" id="evDate" required value="${Utils.escapeHtml(d.date)}"></div>
          <div class="col-6 col-md-2"><label class="form-label small fw-semibold">Start Time</label><input type="time" class="form-control form-control-sm" id="evStart" value="${Utils.escapeHtml(d.startTime)}"></div>
          <div class="col-6 col-md-2"><label class="form-label small fw-semibold">End Time</label><input type="time" class="form-control form-control-sm" id="evEnd" value="${Utils.escapeHtml(d.endTime)}"></div>
          <div class="col-md-3"><label class="form-label small fw-semibold">Category</label>
            <select class="form-select form-select-sm" id="evCat">${EVENT_CATEGORIES.map((c) => `<option ${d.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
          </div>
          <div class="col-md-3"><label class="form-label small fw-semibold">Priority</label>
            <select class="form-select form-select-sm" id="evPri">${PRIORITIES.map((p) => `<option value="${p.id}" ${d.priority === p.id ? 'selected' : ''}>${p.label}</option>`).join('')}</select>
          </div>
          <div class="col-md-3"><label class="form-label small fw-semibold">Recurrence</label>
            <select class="form-select form-select-sm" id="evRec">
              <option value="none" ${d.recurrence === 'none' ? 'selected' : ''}>Does not repeat</option>
              <option value="daily" ${d.recurrence === 'daily' ? 'selected' : ''}>Daily</option>
              <option value="weekly" ${d.recurrence === 'weekly' ? 'selected' : ''}>Weekly</option>
              <option value="monthly" ${d.recurrence === 'monthly' ? 'selected' : ''}>Monthly</option>
              <option value="yearly" ${d.recurrence === 'yearly' ? 'selected' : ''}>Yearly</option>
            </select>
          </div>
          <div class="col-md-3"><label class="form-label small fw-semibold">Location</label><input type="text" class="form-control form-control-sm" id="evLoc" placeholder="Office, Zoom..." value="${Utils.escapeHtml(d.location || '')}"></div>
          <div class="col-12">
            <label class="form-label small fw-semibold d-block">Multiple Reminders (select all that apply)</label>
            <div class="d-flex flex-wrap gap-2 align-items-center">
              ${REMINDER_PRESETS.map((p) => `
                <div class="form-check form-check-inline mb-0">
                  <input class="form-check-input ev-rem-cb" type="checkbox" value="${p.val}" id="evRem_${p.val}" ${rems.includes(p.val) ? 'checked' : ''}>
                  <label class="form-check-label small" for="evRem_${p.val}">${p.label}</label>
                </div>
              `).join('')}
              <input type="number" min="0" class="form-control form-control-sm" id="evCustomRem" placeholder="Custom min" style="width: 110px;" value="${customVals[0] !== undefined ? customVals[0] : ''}">
            </div>
          </div>
          <div class="col-md-8"><label class="form-label small fw-semibold">Description / Notes</label><input type="text" class="form-control form-control-sm" id="evDesc" value="${Utils.escapeHtml(d.description || d.notes || '')}"></div>
          <div class="col-md-4 d-flex align-items-end">
            <div class="form-check">
              <input class="form-check-input" type="checkbox" id="evAlarmCb" ${d.alarmEnabled ? 'checked' : ''}>
              <label class="form-check-label small fw-semibold" for="evAlarmCb">High-Priority Sound Alarm</label>
            </div>
          </div>
          <div class="col-12 d-flex justify-content-end gap-2 mt-2">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="evCancelBtn">Cancel</button>
            <button type="submit" class="btn btn-sm btn-primary"><i class="bi bi-check2 me-1"></i>Save Event</button>
          </div>
        </form>
      </div>
    `;
  }

  function renderAlarmsPaneHtml() {
    const notifPerm = 'Notification' in window ? Notification.permission : 'unsupported';
    return `
      <div class="spt-card p-3 mb-3">
        <h6 class="fw-bold mb-2"><i class="bi bi-sliders me-1 text-primary"></i>Alarm Sound &amp; Notification Preferences</h6>
        <div class="row g-2 align-items-center">
          <div class="col-12 col-md-4">
            <label class="form-label small fw-semibold mb-1">Alarm Volume (${Math.round(alarmPrefs.volume * 100)}%)</label>
            <input type="range" class="form-range" min="0.1" max="1" step="0.1" id="alVolRange" value="${alarmPrefs.volume}">
          </div>
          <div class="col-6 col-md-3">
            <label class="form-label small fw-semibold mb-1">Default Tone</label>
            <select class="form-select form-select-sm" id="alDefTone">
              ${ALARM_TONES.map((t) => `<option value="${t.id}" ${alarmPrefs.defaultTone === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}
            </select>
          </div>
          <div class="col-6 col-md-3">
            <div class="form-check mt-3">
              <input class="form-check-input" type="checkbox" id="alRepeatAckCb" ${alarmPrefs.repeatUntilAck ? 'checked' : ''}>
              <label class="form-check-label small fw-semibold" for="alRepeatAckCb">Repeat until stopped</label>
            </div>
          </div>
          <div class="col-12 col-md-2 d-flex gap-1 justify-content-md-end mt-2 mt-md-3">
            <button type="button" class="btn btn-sm btn-outline-primary" id="alTestSoundBtn"><i class="bi bi-volume-up me-1"></i>Test</button>
            <button type="button" class="btn btn-sm btn-primary" id="alNewBtn"><i class="bi bi-plus-lg me-1"></i>Alarm</button>
          </div>
        </div>
        <div class="small text-muted mt-2 pt-2 border-top">
          Notification Status: <span class="badge bg-${notifPerm === 'granted' ? 'success' : 'warning'}">${notifPerm}</span> •
          Audible Web Audio alarms ring while VinnerTECH is open. True background push when the browser is closed requires a server-side Web Push service; on iOS, Safari restricts background audio/timers when locked.
        </div>
      </div>

      ${alarmsCache.length === 0 ? `
        <div class="spt-empty-state">
          <i class="bi bi-alarm"></i>
          <h6 class="fw-bold">No Alarms Configured</h6>
          <p class="text-muted small mb-3">Create one-time or recurring daily alarms with custom tones and snooze.</p>
          <button type="button" class="btn btn-primary btn-sm" id="alEmptyNewBtn">Create First Alarm</button>
        </div>
      ` : `
        <div class="row g-3">
          ${alarmsCache.map((a) => `
            <div class="col-12 col-md-6 col-xl-4">
              <div class="spt-card p-3 d-flex align-items-center justify-content-between gap-2">
                <div>
                  <div class="fs-3 fw-bold lh-1">${Utils.escapeHtml(a.time)}</div>
                  <div class="fw-semibold small mt-1">${Utils.escapeHtml(a.label || 'Alarm')}</div>
                  <div class="small text-muted">
                    ${(a.repeatDays && a.repeatDays.length) ? a.repeatDays.map((d) => DAYS_SHORT[d]).join(', ') : 'One-time'} • ${Utils.escapeHtml(a.soundType || 'chime')}
                  </div>
                </div>
                <div class="d-flex flex-column align-items-end gap-2">
                  <div class="form-check form-switch mb-0">
                    <input class="form-check-input al-toggle" type="checkbox" data-id="${a.id}" ${a.enabled ? 'checked' : ''}>
                  </div>
                  <div class="d-flex gap-1">
                    <button class="btn btn-sm btn-outline-secondary" data-aledit="${a.id}"><i class="bi bi-pencil"></i></button>
                    <button class="btn btn-sm btn-outline-danger" data-aldel="${a.id}"><i class="bi bi-trash"></i></button>
                  </div>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    `;
  }

  function renderAlarmFormHtml(d) {
    return `
      <div class="spt-card p-3 p-md-4 mb-3 border-primary">
        <h6 class="fw-bold mb-3">${d.id ? 'Edit Alarm' : 'Create Alarm'}</h6>
        <form id="calAlarmForm" class="row g-2">
          <div class="col-md-3"><label class="form-label small fw-semibold">Time *</label><input type="time" class="form-control form-control-sm" id="alTime" required value="${Utils.escapeHtml(d.time)}"></div>
          <div class="col-md-5"><label class="form-label small fw-semibold">Label</label><input type="text" class="form-control form-control-sm" id="alLabel" value="${Utils.escapeHtml(d.label)}"></div>
          <div class="col-md-4"><label class="form-label small fw-semibold">Alarm Tone</label>
            <select class="form-select form-select-sm" id="alSound">${ALARM_TONES.map((t) => `<option value="${t.id}" ${d.soundType === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}</select>
          </div>
          <div class="col-12">
            <label class="form-label small fw-semibold d-block">Repeat Days (leave unchecked for one-time)</label>
            <div class="d-flex flex-wrap gap-2">
              ${DAYS_SHORT.map((lbl, idx) => `
                <div class="form-check form-check-inline">
                  <input class="form-check-input al-day-cb" type="checkbox" value="${idx}" id="alDay_${idx}" ${(d.repeatDays || []).includes(idx) ? 'checked' : ''}>
                  <label class="form-check-label small" for="alDay_${idx}">${lbl}</label>
                </div>
              `).join('')}
            </div>
          </div>
          <div class="col-12 d-flex justify-content-end gap-2 mt-2">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="alCancelBtn">Cancel</button>
            <button type="submit" class="btn btn-sm btn-primary">Save Alarm</button>
          </div>
        </form>
      </div>
    `;
  }

  function renderHistoryPaneHtml() {
    if (reminderHistory.length === 0) {
      return `<div class="spt-empty-state"><i class="bi bi-clock-history"></i><h6 class="fw-bold">No Reminder History Yet</h6><p class="text-muted small mb-0">Triggered, snoozed, completed, and recovered reminders are logged here.</p></div>`;
    }
    return `
      <div class="spt-card p-3">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <h6 class="fw-bold mb-0">Reminder &amp; Alarm Activity Log</h6>
          <button type="button" class="btn btn-sm btn-outline-danger" id="calClearHistBtn">Clear Log</button>
        </div>
        <div class="d-flex flex-column gap-1">
          ${reminderHistory.map((h) => `
            <div class="d-flex justify-content-between align-items-center small py-1 border-bottom">
              <div>
                <span class="badge bg-${h.kind === 'alarm' ? 'warning' : 'primary'}-subtle text-${h.kind === 'alarm' ? 'warning' : 'primary'} me-1">${Utils.escapeHtml(h.kind)}</span>
                <span class="fw-semibold">${Utils.escapeHtml(h.title)}</span>
                <span class="text-muted ms-1">(${Utils.escapeHtml(h.status)})</span>
              </div>
              <span class="text-muted flex-shrink-0">${Utils.formatDateTime(h.at)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function bindCalendarEvents(container) {
    container.querySelectorAll('[data-csec]').forEach((b) => {
      b.addEventListener('click', () => { activeSection = b.getAttribute('data-csec'); renderCalendarView(); });
    });
    container.querySelector('#calExportIcsBtn')?.addEventListener('click', exportIcs);
    container.querySelector('#calEnableNotifBtn')?.addEventListener('click', async () => {
      const perm = await Notification.requestPermission();
      Utils.showToast(perm === 'granted' ? 'Notifications enabled!' : 'Notification permission not granted', perm === 'granted' ? 'success' : 'warning');
      renderCalendarView();
    });

    const openNewEvent = (dateOverride) => {
      ensureAudioCtx();
      eventDraft = {
        id: null, title: '', description: '', location: '',
        date: dateOverride || selectedDate, startTime: '09:00', endTime: '10:00',
        category: 'Personal', priority: 'medium', recurrence: 'none',
        reminders: [15], alarmEnabled: true
      };
      renderCalendarView();
    };
    container.querySelector('#calQuickAddBtn')?.addEventListener('click', () => openNewEvent());
    container.querySelector('#calEmptyAddBtn')?.addEventListener('click', () => openNewEvent());
    container.querySelector('#calAddOnDateBtn')?.addEventListener('click', () => openNewEvent(selectedDate));
    container.querySelector('#evCancelBtn')?.addEventListener('click', () => { eventDraft = null; renderCalendarView(); });
    container.querySelector('#evCancelTop')?.addEventListener('click', () => { eventDraft = null; renderCalendarView(); });

    container.querySelector('#calSearchInput')?.addEventListener('input', (e) => { searchQuery = e.target.value; renderCalendarView(); });
    container.querySelector('#calFilterCat')?.addEventListener('change', (e) => { filterCat = e.target.value; renderCalendarView(); });
    container.querySelector('#calFilterPri')?.addEventListener('change', (e) => { filterPriority = e.target.value; renderCalendarView(); });
    container.querySelector('#calFilterStatus')?.addEventListener('change', (e) => { filterStatus = e.target.value; renderCalendarView(); });

    container.querySelectorAll('[data-calmode]').forEach((b) => {
      b.addEventListener('click', () => { calendarViewMode = b.getAttribute('data-calmode'); renderCalendarView(); });
    });
    container.querySelector('#calPrevBtn')?.addEventListener('click', () => {
      if (calendarViewMode === 'month') { viewMonth--; if (viewMonth < 0) { viewMonth = 11; viewYear--; } }
      else if (calendarViewMode === 'week') { selectedDate = addDays(selectedDate, -7); const d = parseYmd(selectedDate); viewYear = d.getFullYear(); viewMonth = d.getMonth(); }
      else { selectedDate = addDays(selectedDate, -1); const d = parseYmd(selectedDate); viewYear = d.getFullYear(); viewMonth = d.getMonth(); }
      renderCalendarView();
    });
    container.querySelector('#calNextBtn')?.addEventListener('click', () => {
      if (calendarViewMode === 'month') { viewMonth++; if (viewMonth > 11) { viewMonth = 0; viewYear++; } }
      else if (calendarViewMode === 'week') { selectedDate = addDays(selectedDate, 7); const d = parseYmd(selectedDate); viewYear = d.getFullYear(); viewMonth = d.getMonth(); }
      else { selectedDate = addDays(selectedDate, 1); const d = parseYmd(selectedDate); viewYear = d.getFullYear(); viewMonth = d.getMonth(); }
      renderCalendarView();
    });
    container.querySelector('#calTodayBtn')?.addEventListener('click', () => {
      const now = new Date();
      viewYear = now.getFullYear(); viewMonth = now.getMonth(); selectedDate = toYmd(now);
      renderCalendarView();
    });
    container.querySelectorAll('[data-calday]').forEach((b) => {
      b.addEventListener('click', () => { selectedDate = b.getAttribute('data-calday'); renderCalendarView(); });
    });

    container.querySelector('#calEventForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      ensureAudioCtx();
      const rems = Array.from(container.querySelectorAll('.ev-rem-cb:checked')).map((cb) => parseInt(cb.value, 10));
      const customVal = container.querySelector('#evCustomRem').value.trim();
      if (customVal !== '' && !Number.isNaN(parseInt(customVal, 10))) {
        rems.push(Math.max(0, parseInt(customVal, 10)));
      }
      const now = Date.now();
      const existing = eventDraft.id ? eventsCache.find((x) => x.id === eventDraft.id) : null;
      const rec = {
        id: existing ? existing.id : Utils.generateId('evt'),
        title: container.querySelector('#evTitle').value.trim(),
        date: container.querySelector('#evDate').value,
        startTime: container.querySelector('#evStart').value,
        endTime: container.querySelector('#evEnd').value,
        category: container.querySelector('#evCat').value,
        priority: container.querySelector('#evPri').value,
        recurrence: container.querySelector('#evRec').value,
        location: container.querySelector('#evLoc').value.trim(),
        description: container.querySelector('#evDesc').value.trim(),
        reminders: Array.from(new Set(rems)),
        alarmEnabled: container.querySelector('#evAlarmCb').checked,
        completed: existing ? existing.completed : false,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      await DB.put(DB.STORES.CALENDAR_EVENTS, rec);
      if (existing) eventsCache = eventsCache.map((x) => (x.id === rec.id ? rec : x));
      else eventsCache.push(rec);
      eventsCache.sort((a, b) => `${a.date} ${a.startTime || ''}`.localeCompare(`${b.date} ${b.startTime || ''}`));
      selectedDate = rec.date;
      eventDraft = null;
      Utils.showToast('Event & reminders saved', 'success');
      renderCalendarView();
    });

    container.querySelectorAll('[data-evdone]').forEach((b) => {
      b.addEventListener('click', async () => {
        const ev = eventsCache.find((x) => x.id === b.getAttribute('data-evdone'));
        if (!ev) return;
        ev.completed = !ev.completed;
        ev.updatedAt = Date.now();
        await DB.put(DB.STORES.CALENDAR_EVENTS, ev);
        if (ev.completed) await logHistory({ kind: 'reminder', title: ev.title, status: 'completed' });
        renderCalendarView();
      });
    });
    container.querySelectorAll('[data-evedit]').forEach((b) => {
      b.addEventListener('click', () => {
        const ev = eventsCache.find((x) => x.id === b.getAttribute('data-evedit'));
        if (ev) { eventDraft = { ...ev }; renderCalendarView(); }
      });
    });
    container.querySelectorAll('[data-evdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-evdel');
        const ok = await Utils.confirmDialog({ title: 'Delete Event', message: 'Delete this scheduled event and its reminders?', confirmText: 'Delete' });
        if (!ok) return;
        await DB.remove(DB.STORES.CALENDAR_EVENTS, id);
        eventsCache = eventsCache.filter((x) => x.id !== id);
        renderCalendarView();
      });
    });

    // Alarm Preferences & CRUD
    container.querySelector('#alVolRange')?.addEventListener('change', async (e) => {
      alarmPrefs.volume = parseFloat(e.target.value);
      await saveAlarmPrefs();
      playToneOnce(alarmPrefs.defaultTone);
    });
    container.querySelector('#alDefTone')?.addEventListener('change', async (e) => {
      alarmPrefs.defaultTone = e.target.value;
      await saveAlarmPrefs();
      playToneOnce(alarmPrefs.defaultTone);
    });
    container.querySelector('#alRepeatAckCb')?.addEventListener('change', async (e) => {
      alarmPrefs.repeatUntilAck = e.target.checked;
      await saveAlarmPrefs();
    });
    container.querySelector('#alTestSoundBtn')?.addEventListener('click', () => {
      playToneOnce(alarmPrefs.defaultTone);
      dispatchBrowserNotification({ title: 'VinnerTECH Test Alert', body: 'Your alarm sound and notification are working!', kind: 'alarm' });
      Utils.showToast('Playing test alarm tone', 'info');
    });

    const newAlarm = () => {
      ensureAudioCtx();
      const now = new Date();
      now.setMinutes(now.getMinutes() + 5);
      const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      alarmDraft = { id: null, time: t, label: 'Important Alarm', soundType: alarmPrefs.defaultTone, repeatDays: [], enabled: true };
      renderCalendarView();
    };
    container.querySelector('#alNewBtn')?.addEventListener('click', newAlarm);
    container.querySelector('#alEmptyNewBtn')?.addEventListener('click', newAlarm);
    container.querySelector('#alCancelBtn')?.addEventListener('click', () => { alarmDraft = null; renderCalendarView(); });

    container.querySelector('#calAlarmForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      ensureAudioCtx();
      const days = Array.from(container.querySelectorAll('.al-day-cb:checked')).map((cb) => parseInt(cb.value, 10));
      const now = Date.now();
      const existing = alarmDraft.id ? alarmsCache.find((x) => x.id === alarmDraft.id) : null;
      const rec = {
        id: existing ? existing.id : Utils.generateId('alm'),
        time: container.querySelector('#alTime').value,
        label: container.querySelector('#alLabel').value.trim() || 'Alarm',
        soundType: container.querySelector('#alSound').value,
        repeatDays: days,
        enabled: true,
        lastTriggeredKey: '',
        snoozeUntil: null,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      await DB.put(DB.STORES.ALARMS, rec);
      if (existing) alarmsCache = alarmsCache.map((x) => (x.id === rec.id ? rec : x));
      else alarmsCache.push(rec);
      alarmsCache.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      alarmDraft = null;
      Utils.showToast(`Alarm set for ${rec.time}`, 'success');
      renderCalendarView();
    });

    container.querySelectorAll('.al-toggle').forEach((cb) => {
      cb.addEventListener('change', async () => {
        ensureAudioCtx();
        const a = alarmsCache.find((x) => x.id === cb.getAttribute('data-id'));
        if (!a) return;
        a.enabled = cb.checked;
        await DB.put(DB.STORES.ALARMS, a);
        renderCalendarView();
      });
    });
    container.querySelectorAll('[data-aledit]').forEach((b) => {
      b.addEventListener('click', () => {
        const a = alarmsCache.find((x) => x.id === b.getAttribute('data-aledit'));
        if (a) { alarmDraft = { ...a }; renderCalendarView(); }
      });
    });
    container.querySelectorAll('[data-aldel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-aldel');
        await DB.remove(DB.STORES.ALARMS, id);
        alarmsCache = alarmsCache.filter((x) => x.id !== id);
        renderCalendarView();
      });
    });

    container.querySelector('#calClearHistBtn')?.addEventListener('click', async () => {
      reminderHistory = [];
      await DB.put(DB.STORES.APP_SETTINGS, { key: 'reminderHistory', value: [] });
      renderCalendarView();
    });
  }

  async function handleNotificationAction(action, eventId, kind) {
    if (action === 'snooze') {
      if (kind === 'alarm') {
        const a = alarmsCache.find((x) => x.id === eventId);
        if (a) { a.enabled = true; a.snoozeUntil = Date.now() + 5 * 60000; await DB.put(DB.STORES.ALARMS, a); }
      } else {
        const ev = eventsCache.find((x) => x.id === eventId);
        if (ev) { ev.snoozeUntil = Date.now() + 5 * 60000; await DB.put(DB.STORES.CALENDAR_EVENTS, ev); }
      }
      stopRinging();
      Utils.showToast('Snoozed for 5 minutes', 'info');
    } else if (action === 'complete') {
      const ev = eventsCache.find((x) => x.id === eventId);
      if (ev) {
        ev.completed = true;
        ev.updatedAt = Date.now();
        await DB.put(DB.STORES.CALENDAR_EVENTS, ev);
        await logHistory({ kind: 'reminder', title: ev.title, status: 'completed' });
      }
      stopRinging();
      if (window.SPT.State?.currentView === 'calendar') renderCalendarView();
    }
  }

  function bindRingModal() {
    document.getElementById('ringDismissBtn')?.addEventListener('click', async () => {
      if (activeRingItem) await logHistory({ kind: activeRingItem.kind, title: activeRingItem.title, status: 'dismissed' });
      stopRinging();
    });
    document.getElementById('ringSnoozeBtn')?.addEventListener('click', async () => {
      if (activeRingItem) await handleNotificationAction('snooze', activeRingItem.id, activeRingItem.kind);
      else stopRinging();
    });
    document.getElementById('ringCompleteBtn')?.addEventListener('click', async () => {
      if (activeRingItem) await handleNotificationAction('complete', activeRingItem.id, activeRingItem.kind);
      else stopRinging();
    });
  }

  async function init() {
    await loadData();
    bindRingModal();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'NOTIFICATION_ACTION') {
          handleNotificationAction(event.data.action, event.data.eventId, event.data.kind);
        }
      });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkScheduledTriggers(true);
    });
    // Recover missed reminders from recent window on startup, then poll every 5s
    setTimeout(() => checkScheduledTriggers(true), 1200);
    if (!tickerTimer) {
      tickerTimer = setInterval(() => checkScheduledTriggers(false), 5000);
    }
  }

  return {
    init,
    reload: loadData,
    renderCalendarView,
    occursOnDate,
    handleNotificationAction,
    getEvents: () => eventsCache,
    getAlarms: () => alarmsCache
  };
})();

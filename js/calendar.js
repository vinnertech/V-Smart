/**
 * VinnerTECH - Smart Calendar, Reminders & Alarm Manager
 */
window.SPT = window.SPT || {};

window.SPT.Calendar = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  let eventsCache = [];
  let alarmsCache = [];
  let activeTab = 'calendar'; // 'calendar' | 'alarms'
  let viewYear = new Date().getFullYear();
  let viewMonth = new Date().getMonth(); // 0-11
  let selectedDate = toYmd(new Date());
  let eventDraft = null;
  let alarmDraft = null;

  let tickerTimer = null;
  let audioCtx = null;
  let ringInterval = null;
  let activeRingItem = null; // { kind: 'alarm'|'reminder', id, title, detail, soundType }
  const triggeredReminders = new Set();

  const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS_FULL = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const EVENT_CATEGORIES = ['Personal', 'Work', 'Meeting', 'Birthday', 'Bill', 'Health', 'Other'];

  function toYmd(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  async function loadData() {
    const [evts, alms] = await Promise.all([
      DB.getAll(DB.STORES.CALENDAR_EVENTS),
      DB.getAll(DB.STORES.ALARMS)
    ]);
    eventsCache = evts.sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
    alarmsCache = alms.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  }

  // ==================== WEB AUDIO SYNTHESIZED ALARM TONES ====================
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

  function playToneOnce(soundType = 'chime') {
    const ctx = ensureAudioCtx();
    if (!ctx) return;

    const playBeep = (freq, startOffset, duration, type = 'sine', gainVal = 0.22) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + duration + 0.02);
    };

    if (soundType === 'urgent') {
      playBeep(880, 0, 0.14, 'square', 0.16);
      playBeep(880, 0.2, 0.14, 'square', 0.16);
      playBeep(1046, 0.4, 0.2, 'square', 0.18);
    } else if (soundType === 'beep') {
      playBeep(784, 0, 0.2, 'triangle', 0.22);
      playBeep(784, 0.3, 0.2, 'triangle', 0.22);
    } else {
      // Gentle Chime
      playBeep(523.25, 0, 0.3, 'sine', 0.2);
      playBeep(659.25, 0.18, 0.3, 'sine', 0.2);
      playBeep(783.99, 0.36, 0.45, 'sine', 0.22);
    }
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
    playToneOnce(item.soundType || 'chime');
    ringInterval = setInterval(() => {
      playToneOnce(item.soundType || 'chime');
    }, 2000);

    // Web Notification if granted
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(`VinnerTECH ${item.kind === 'alarm' ? 'Alarm' : 'Reminder'}`, {
          body: `${item.title}${item.detail ? ' — ' + item.detail : ''}`,
          icon: './icons/icon-192.png'
        });
      } catch (_) {}
    }

    const modalEl = document.getElementById('sptAlarmRingModal');
    if (modalEl && window.bootstrap) {
      document.getElementById('ringModalTitle').textContent = item.kind === 'alarm' ? 'Alarm Ringing' : 'Event Reminder';
      document.getElementById('ringModalLabel').textContent = item.title;
      document.getElementById('ringModalDetail').textContent = item.detail || '';
      window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
    } else {
      Utils.showToast(`${item.title} (${item.detail || 'Now'})`, 'warning');
    }
  }

  function checkScheduledTriggers() {
    const now = new Date();
    const todayStr = toYmd(now);
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const dayIdx = now.getDay(); // 0=Sun..6=Sat
    const minuteKey = `${todayStr} ${hhmm}`;

    // 1. Check Alarms
    for (const a of alarmsCache) {
      if (!a.enabled) continue;
      if (a.snoozeUntil && Date.now() >= a.snoozeUntil) {
        a.snoozeUntil = null;
        DB.put(DB.STORES.ALARMS, a);
        startRinging({ kind: 'alarm', id: a.id, title: a.label || 'Alarm', detail: `Snoozed Alarm (${hhmm})`, soundType: a.soundType || 'chime' });
        return;
      }
      if (a.time === hhmm && a.lastTriggeredKey !== minuteKey) {
        const repeats = Array.isArray(a.repeatDays) ? a.repeatDays : [];
        if (repeats.length === 0 || repeats.includes(dayIdx)) {
          a.lastTriggeredKey = minuteKey;
          if (repeats.length === 0) a.enabled = false; // One-time alarm auto-disables
          DB.put(DB.STORES.ALARMS, a);
          if (window.SPT.State?.currentView === 'calendar' && activeTab === 'alarms') renderCalendarView();
          startRinging({ kind: 'alarm', id: a.id, title: a.label || 'Alarm', detail: `Scheduled for ${a.time}`, soundType: a.soundType || 'chime' });
          return;
        }
      }
    }

    // 2. Check Event Reminders
    for (const ev of eventsCache) {
      if (ev.completed || !ev.startTime || ev.reminderMinutes === null || ev.reminderMinutes === undefined || ev.reminderMinutes < 0) continue;
      const [ey, em, ed] = ev.date.split('-').map(Number);
      const [eh, eMin] = ev.startTime.split(':').map(Number);
      const evTime = new Date(ey, em - 1, ed, eh, eMin, 0).getTime();
      const triggerAt = evTime - ev.reminderMinutes * 60000;
      const trigKey = `${ev.id}_${ev.date}_${ev.startTime}_${ev.reminderMinutes}`;

      if (!triggeredReminders.has(trigKey) && Date.now() >= triggerAt && Date.now() <= triggerAt + 60000) {
        triggeredReminders.add(trigKey);
        if (ev.alarmEnabled) {
          startRinging({
            kind: 'reminder',
            id: ev.id,
            title: ev.title,
            detail: `${ev.date} at ${ev.startTime} (${ev.reminderMinutes === 0 ? 'Now' : ev.reminderMinutes + 'm before'})`,
            soundType: 'chime'
          });
        } else {
          Utils.showToast(`Reminder: ${ev.title} at ${ev.startTime}`, 'info');
          if ('Notification' in window && Notification.permission === 'granted') {
            try {
              new Notification('VinnerTECH Reminder', { body: `${ev.title} (${ev.date} ${ev.startTime})`, icon: './icons/icon-192.png' });
            } catch (_) {}
          }
        }
      }
    }
  }

  // ==================== ICS EXPORT ====================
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
      lines.push(`SUMMARY:${ev.title.replace(/[\r\n]/g, ' ')}`);
      if (ev.notes) lines.push(`DESCRIPTION:${ev.notes.replace(/[\r\n]/g, '\\n')}`);
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    Utils.downloadFile('vinnertech-calendar.ics', lines.join('\r\n'), 'text/calendar;charset=utf-8');
    Utils.showToast('Calendar exported as .ics', 'success');
  }

  // ==================== UI RENDERING ====================
  function renderCalendarView() {
    const container = document.getElementById('view-calendar');
    if (!container) return;

    const notifSupported = 'Notification' in window;
    const notifGranted = notifSupported && Notification.permission === 'granted';

    container.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div class="btn-group" role="group">
          <button type="button" class="btn btn-sm ${activeTab === 'calendar' ? 'btn-primary' : 'btn-outline-primary'}" id="calTabEvents">
            <i class="bi bi-calendar-event me-1"></i>Calendar &amp; Reminders
          </button>
          <button type="button" class="btn btn-sm ${activeTab === 'alarms' ? 'btn-primary' : 'btn-outline-primary'}" id="calTabAlarms">
            <i class="bi bi-alarm me-1"></i>Smart Alarms (${alarmsCache.filter((a) => a.enabled).length})
          </button>
        </div>
        <div class="d-flex flex-wrap gap-2">
          ${notifSupported && !notifGranted ? `<button type="button" class="btn btn-sm btn-outline-warning" id="calEnableNotifBtn"><i class="bi bi-bell me-1"></i>Enable Notifications</button>` : ''}
          ${activeTab === 'calendar' ? `<button type="button" class="btn btn-sm btn-outline-secondary" id="calExportIcsBtn"><i class="bi bi-download me-1"></i>Export .ICS</button>` : ''}
        </div>
      </div>

      <div class="alert alert-info py-2 small mb-3">
        <i class="bi bi-info-circle me-1"></i>
        <strong>Browser Alarm Note:</strong> Reminders and Web Audio alarms ring automatically while VinnerTECH is open in your browser or installed PWA window.
      </div>

      ${activeTab === 'calendar' ? renderCalendarPaneHtml() : renderAlarmsPaneHtml()}
    `;

    bindCalendarEvents(container);
  }

  function renderCalendarPaneHtml() {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const todayStr = toYmd(new Date());

    const dayEvents = eventsCache.filter((e) => e.date === selectedDate);
    const upcoming = eventsCache.filter((e) => !e.completed && e.date >= todayStr).slice(0, 6);

    const cells = [];
    for (let i = 0; i < firstDay; i++) cells.push(`<div class="border rounded-3 p-1 bg-body-tertiary opacity-50" style="min-height: 62px;"></div>`);
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const count = eventsCache.filter((e) => e.date === dateStr).length;
      const isToday = dateStr === todayStr;
      const isSel = dateStr === selectedDate;
      cells.push(`
        <button type="button" class="btn text-start p-2 rounded-3 border ${isSel ? 'border-primary bg-primary-subtle' : 'bg-body'} position-relative" style="min-height: 62px;" data-calday="${dateStr}">
          <div class="fw-bold small ${isToday ? 'badge bg-primary rounded-pill' : ''}">${d}</div>
          ${count > 0 ? `<div class="mt-1"><span class="badge bg-info-subtle text-info" style="font-size:0.68rem;">${count} event${count > 1 ? 's' : ''}</span></div>` : ''}
        </button>
      `);
    }

    return `
      ${eventDraft ? renderEventFormHtml(eventDraft) : ''}
      <div class="row g-3">
        <div class="col-12 col-lg-7">
          <div class="spt-card p-3">
            <div class="d-flex align-items-center justify-content-between mb-3">
              <button type="button" class="btn btn-sm btn-outline-secondary" id="calPrevMonth"><i class="bi bi-chevron-left"></i></button>
              <div class="d-flex align-items-center gap-2">
                <h6 class="fw-bold mb-0">${MONTHS_FULL[viewMonth]} ${viewYear}</h6>
                <button type="button" class="btn btn-sm btn-outline-primary py-0 px-2" id="calTodayBtn">Today</button>
              </div>
              <button type="button" class="btn btn-sm btn-outline-secondary" id="calNextMonth"><i class="bi bi-chevron-right"></i></button>
            </div>
            <div class="d-grid gap-1 mb-1 text-center small fw-semibold text-muted" style="grid-template-columns: repeat(7, 1fr);">
              ${DAYS_SHORT.map((d) => `<div>${d}</div>`).join('')}
            </div>
            <div class="d-grid gap-1" style="grid-template-columns: repeat(7, 1fr);">
              ${cells.join('')}
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-5">
          <div class="spt-card p-3 mb-3">
            <div class="d-flex align-items-center justify-content-between mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-calendar-check text-primary me-1"></i>${Utils.escapeHtml(selectedDate)}</h6>
              <button type="button" class="btn btn-sm btn-primary" id="calAddEventBtn"><i class="bi bi-plus-lg me-1"></i>Add Event</button>
            </div>
            ${dayEvents.length === 0 ? `<div class="small text-muted py-3 text-center">No events or reminders for ${selectedDate}.</div>` : `
              <div class="d-flex flex-column gap-2">
                ${dayEvents.map((ev) => `
                  <div class="p-2 rounded-3 border bg-body-tertiary d-flex justify-content-between align-items-start gap-2">
                    <div class="min-w-0">
                      <div class="fw-semibold small ${ev.completed ? 'text-decoration-line-through text-muted' : ''}">
                        ${ev.alarmEnabled ? '<i class="bi bi-alarm-fill text-warning me-1"></i>' : ''}
                        ${Utils.escapeHtml(ev.title)}
                      </div>
                      <div class="small text-muted">
                        ${ev.startTime || 'All day'}${ev.endTime ? ' – ' + ev.endTime : ''} • <span class="badge bg-primary-subtle text-primary">${Utils.escapeHtml(ev.category)}</span>
                      </div>
                      ${ev.notes ? `<div class="small text-muted mt-1">${Utils.escapeHtml(ev.notes)}</div>` : ''}
                    </div>
                    <div class="d-flex gap-1 flex-shrink-0">
                      <button class="btn btn-sm ${ev.completed ? 'btn-success' : 'btn-outline-success'}" data-evdone="${ev.id}" title="Toggle Done"><i class="bi bi-check2"></i></button>
                      <button class="btn btn-sm btn-outline-secondary" data-evedit="${ev.id}" title="Edit"><i class="bi bi-pencil"></i></button>
                      <button class="btn btn-sm btn-outline-danger" data-evdel="${ev.id}" title="Delete"><i class="bi bi-trash"></i></button>
                    </div>
                  </div>
                `).join('')}
              </div>
            `}
          </div>

          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2"><i class="bi bi-bell-fill text-warning me-1"></i>Upcoming Reminders</h6>
            ${upcoming.length === 0 ? `<div class="small text-muted">No upcoming events.</div>` : `
              <div class="d-flex flex-column gap-1">
                ${upcoming.map((u) => `
                  <div class="d-flex justify-content-between align-items-center small py-1 border-bottom">
                    <span class="text-truncate fw-semibold me-2">${Utils.escapeHtml(u.title)}</span>
                    <span class="text-muted flex-shrink-0">${u.date} ${u.startTime || ''}</span>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        </div>
      </div>
    `;
  }

  function renderEventFormHtml(d) {
    return `
      <div class="spt-card p-3 p-md-4 mb-3 border-primary">
        <div class="d-flex justify-content-between align-items-center mb-3">
          <h6 class="fw-bold mb-0">${d.id ? 'Edit Event / Reminder' : 'New Event / Reminder'}</h6>
          <button type="button" class="btn-close" id="evCancelTop"></button>
        </div>
        <form id="calEventForm" class="row g-2">
          <div class="col-md-5"><label class="form-label small fw-semibold">Title *</label><input type="text" class="form-control form-control-sm" id="evTitle" required value="${Utils.escapeHtml(d.title)}"></div>
          <div class="col-md-3"><label class="form-label small fw-semibold">Date *</label><input type="date" class="form-control form-control-sm" id="evDate" required value="${Utils.escapeHtml(d.date)}"></div>
          <div class="col-6 col-md-2"><label class="form-label small fw-semibold">Start</label><input type="time" class="form-control form-control-sm" id="evStart" value="${Utils.escapeHtml(d.startTime)}"></div>
          <div class="col-6 col-md-2"><label class="form-label small fw-semibold">End</label><input type="time" class="form-control form-control-sm" id="evEnd" value="${Utils.escapeHtml(d.endTime)}"></div>
          <div class="col-md-4"><label class="form-label small fw-semibold">Category</label>
            <select class="form-select form-select-sm" id="evCat">${EVENT_CATEGORIES.map((c) => `<option ${d.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
          </div>
          <div class="col-md-4"><label class="form-label small fw-semibold">Reminder</label>
            <select class="form-select form-select-sm" id="evRem">
              <option value="-1" ${d.reminderMinutes === -1 ? 'selected' : ''}>No Reminder</option>
              <option value="0" ${d.reminderMinutes === 0 ? 'selected' : ''}>At event time</option>
              <option value="5" ${d.reminderMinutes === 5 ? 'selected' : ''}>5 min before</option>
              <option value="15" ${d.reminderMinutes === 15 ? 'selected' : ''}>15 min before</option>
              <option value="30" ${d.reminderMinutes === 30 ? 'selected' : ''}>30 min before</option>
              <option value="60" ${d.reminderMinutes === 60 ? 'selected' : ''}>1 hour before</option>
            </select>
          </div>
          <div class="col-md-4 d-flex align-items-end">
            <div class="form-check">
              <input class="form-check-input" type="checkbox" id="evAlarmCb" ${d.alarmEnabled ? 'checked' : ''}>
              <label class="form-check-label small fw-semibold" for="evAlarmCb">Ring Sound Alarm</label>
            </div>
          </div>
          <div class="col-12"><label class="form-label small fw-semibold">Notes</label><input type="text" class="form-control form-control-sm" id="evNotes" value="${Utils.escapeHtml(d.notes)}"></div>
          <div class="col-12 d-flex justify-content-end gap-2 mt-2">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="evCancelBtn">Cancel</button>
            <button type="submit" class="btn btn-sm btn-primary">Save Event</button>
          </div>
        </form>
      </div>
    `;
  }

  function renderAlarmsPaneHtml() {
    return `
      ${alarmDraft ? renderAlarmFormHtml(alarmDraft) : ''}
      <div class="d-flex justify-content-between align-items-center mb-3">
        <h6 class="fw-bold mb-0">Configured Alarms</h6>
        <div class="d-flex gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="alTestSoundBtn"><i class="bi bi-volume-up me-1"></i>Test Sound</button>
          <button type="button" class="btn btn-sm btn-primary" id="alNewBtn"><i class="bi bi-plus-lg me-1"></i>New Alarm</button>
        </div>
      </div>

      ${alarmsCache.length === 0 ? `
        <div class="spt-empty-state">
          <i class="bi bi-alarm"></i>
          <h6 class="fw-bold">No Alarms Set</h6>
          <p class="text-muted small mb-3">Create one-time or recurring daily alarms with custom Web Audio ringtones.</p>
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
          <div class="col-md-5"><label class="form-label small fw-semibold">Label</label><input type="text" class="form-control form-control-sm" id="alLabel" placeholder="Wake up, Standup..." value="${Utils.escapeHtml(d.label)}"></div>
          <div class="col-md-4"><label class="form-label small fw-semibold">Sound</label>
            <select class="form-select form-select-sm" id="alSound">
              <option value="chime" ${d.soundType === 'chime' ? 'selected' : ''}>Gentle Chime</option>
              <option value="beep" ${d.soundType === 'beep' ? 'selected' : ''}>Classic Beep</option>
              <option value="urgent" ${d.soundType === 'urgent' ? 'selected' : ''}>Urgent Pulse</option>
            </select>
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

  function bindCalendarEvents(container) {
    container.querySelector('#calTabEvents')?.addEventListener('click', () => { activeTab = 'calendar'; renderCalendarView(); });
    container.querySelector('#calTabAlarms')?.addEventListener('click', () => { activeTab = 'alarms'; renderCalendarView(); });
    container.querySelector('#calExportIcsBtn')?.addEventListener('click', exportIcs);

    container.querySelector('#calEnableNotifBtn')?.addEventListener('click', async () => {
      const perm = await Notification.requestPermission();
      Utils.showToast(perm === 'granted' ? 'Notifications enabled!' : 'Notification permission not granted', perm === 'granted' ? 'success' : 'warning');
      renderCalendarView();
    });

    container.querySelector('#calPrevMonth')?.addEventListener('click', () => {
      viewMonth--;
      if (viewMonth < 0) { viewMonth = 11; viewYear--; }
      renderCalendarView();
    });
    container.querySelector('#calNextMonth')?.addEventListener('click', () => {
      viewMonth++;
      if (viewMonth > 11) { viewMonth = 0; viewYear++; }
      renderCalendarView();
    });
    container.querySelector('#calTodayBtn')?.addEventListener('click', () => {
      const now = new Date();
      viewYear = now.getFullYear();
      viewMonth = now.getMonth();
      selectedDate = toYmd(now);
      renderCalendarView();
    });

    container.querySelectorAll('[data-calday]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedDate = b.getAttribute('data-calday');
        renderCalendarView();
      });
    });

    container.querySelector('#calAddEventBtn')?.addEventListener('click', () => {
      eventDraft = { id: null, title: '', date: selectedDate, startTime: '09:00', endTime: '10:00', category: 'Personal', reminderMinutes: 15, alarmEnabled: true, notes: '' };
      renderCalendarView();
    });
    container.querySelector('#evCancelBtn')?.addEventListener('click', () => { eventDraft = null; renderCalendarView(); });
    container.querySelector('#evCancelTop')?.addEventListener('click', () => { eventDraft = null; renderCalendarView(); });

    container.querySelector('#calEventForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      ensureAudioCtx();
      const now = Date.now();
      const existing = eventDraft.id ? eventsCache.find((x) => x.id === eventDraft.id) : null;
      const rec = {
        id: existing ? existing.id : Utils.generateId('evt'),
        title: container.querySelector('#evTitle').value.trim(),
        date: container.querySelector('#evDate').value,
        startTime: container.querySelector('#evStart').value,
        endTime: container.querySelector('#evEnd').value,
        category: container.querySelector('#evCat').value,
        reminderMinutes: parseInt(container.querySelector('#evRem').value, 10),
        alarmEnabled: container.querySelector('#evAlarmCb').checked,
        notes: container.querySelector('#evNotes').value.trim(),
        completed: existing ? existing.completed : false,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      await DB.put(DB.STORES.CALENDAR_EVENTS, rec);
      if (existing) eventsCache = eventsCache.map((x) => (x.id === rec.id ? rec : x));
      else eventsCache.push(rec);
      eventsCache.sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
      selectedDate = rec.date;
      eventDraft = null;
      Utils.showToast('Event saved', 'success');
      renderCalendarView();
    });

    container.querySelectorAll('[data-evdone]').forEach((b) => {
      b.addEventListener('click', async () => {
        const ev = eventsCache.find((x) => x.id === b.getAttribute('data-evdone'));
        if (!ev) return;
        ev.completed = !ev.completed;
        await DB.put(DB.STORES.CALENDAR_EVENTS, ev);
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
        await DB.remove(DB.STORES.CALENDAR_EVENTS, id);
        eventsCache = eventsCache.filter((x) => x.id !== id);
        renderCalendarView();
      });
    });

    // Alarms bindings
    const newAlarm = () => {
      ensureAudioCtx();
      const now = new Date();
      now.setMinutes(now.getMinutes() + 5);
      const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      alarmDraft = { id: null, time: t, label: 'Reminder Alarm', soundType: 'chime', repeatDays: [], enabled: true };
      renderCalendarView();
    };
    container.querySelector('#alNewBtn')?.addEventListener('click', newAlarm);
    container.querySelector('#alEmptyNewBtn')?.addEventListener('click', newAlarm);
    container.querySelector('#alCancelBtn')?.addEventListener('click', () => { alarmDraft = null; renderCalendarView(); });
    container.querySelector('#alTestSoundBtn')?.addEventListener('click', () => {
      playToneOnce('chime');
      Utils.showToast('Playing test chime', 'info');
    });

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
  }

  function bindRingModal() {
    document.getElementById('ringDismissBtn')?.addEventListener('click', stopRinging);
    document.getElementById('ringSnoozeBtn')?.addEventListener('click', async () => {
      if (activeRingItem && activeRingItem.kind === 'alarm') {
        const a = alarmsCache.find((x) => x.id === activeRingItem.id);
        if (a) {
          a.enabled = true;
          a.snoozeUntil = Date.now() + 5 * 60000;
          await DB.put(DB.STORES.ALARMS, a);
          Utils.showToast('Alarm snoozed for 5 minutes', 'info');
        }
      }
      stopRinging();
    });
  }

  async function init() {
    await loadData();
    bindRingModal();
    if (!tickerTimer) {
      tickerTimer = setInterval(checkScheduledTriggers, 5000);
    }
  }

  return {
    init,
    reload: loadData,
    renderCalendarView,
    getEvents: () => eventsCache,
    getAlarms: () => alarmsCache
  };
})();

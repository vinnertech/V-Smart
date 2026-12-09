/**
 * V-SmartApp by VinnerTECH - Health & Fitness Tracker Module
 * Offline-first IndexedDB storage, accelerometer step detection (with manual fallback),
 * optional GPS walk/run tracker, workouts, hydration, goals, body measurements & reports.
 */
window.SPT = window.SPT || {};

window.SPT.Fitness = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  const WORKOUT_TYPES = [
    { id: 'walking', label: 'Walking', icon: '🚶', met: 3.5 },
    { id: 'running', label: 'Running', icon: '🏃', met: 8.5 },
    { id: 'cycling', label: 'Cycling', icon: '🚴', met: 7.0 },
    { id: 'yoga', label: 'Yoga', icon: '🧘', met: 3.0 },
    { id: 'gym', label: 'Gym Workout', icon: '🏋️', met: 6.0 },
    { id: 'strength', label: 'Strength Training', icon: '💪', met: 5.5 },
    { id: 'cardio', label: 'Cardio', icon: '❤️‍🔥', met: 7.5 },
    { id: 'stretching', label: 'Stretching', icon: '🤸', met: 2.5 },
    { id: 'home', label: 'Home Workout', icon: '🏠', met: 5.0 },
    { id: 'custom', label: 'Custom Activity', icon: '⚡', met: 4.5 }
  ];

  const DEFAULT_GOALS = {
    key: 'userGoals',
    stepsTarget: 10000,
    distanceTargetKm: 7.0,
    activeMinutesTarget: 30,
    weeklyWorkoutsTarget: 5,
    waterTargetMl: 2500,
    weightGoalKg: 0,
    strideCm: 75,
    weightKgForCal: 68,
    customGoals: [],
    remindersEnabled: false,
    waterReminderMins: 60,
    walkBreakMins: 90,
    stepGoalAlert: true,
    quietStart: '22:00',
    quietEnd: '07:00'
  };

  let activeTab = 'dash'; // 'dash' | 'steps' | 'workouts' | 'water' | 'goals' | 'reports'
  let reportPeriod = '7d'; // '1d' | '7d' | '30d'
  let dailyMap = new Map();
  let workoutsCache = [];
  let measurementsCache = [];
  let goals = { ...DEFAULT_GOALS };

  // Live Step Counter state (DeviceMotion accelerometer)
  let stepTracker = {
    status: 'idle', // 'idle' | 'running' | 'paused'
    sensorState: 'ready', // 'ready' | 'active' | 'denied' | 'unsupported'
    sessionSteps: 0,
    startedAt: 0,
    elapsedMs: 0,
    lastPeakAt: 0,
    lastMag: 9.8,
    timerId: null,
    handler: null
  };

  // Live Walk / Run GPS Session state
  let runSession = {
    status: 'idle', // 'idle' | 'running' | 'paused'
    activityType: 'walking',
    useGps: false,
    gpsStatus: 'off', // 'off' | 'tracking' | 'denied' | 'unavailable'
    watchId: null,
    lastPos: null,
    distanceKm: 0,
    elapsedMs: 0,
    startedAt: 0,
    timerId: null
  };

  // Live Workout Stopwatch & Exercise builder state
  let workoutTimer = { status: 'idle', elapsedMs: 0, startedAt: 0, timerId: null };
  let draftExercises = [];
  let reminderIntervalId = null;
  let lastWaterReminderAt = 0;
  let stepGoalNotifiedDate = '';

  function getLocalDateKey(d = new Date()) {
    const dt = d instanceof Date ? d : new Date(d);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getPastDateKeys(days) {
    const out = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      out.push(getLocalDateKey(d));
    }
    return out;
  }

  function getDayRecord(dateKey = getLocalDateKey()) {
    return dailyMap.get(dateKey) || {
      date: dateKey,
      steps: 0,
      distanceKm: 0,
      calories: 0,
      activeMinutes: 0,
      stepSource: 'manual',
      waterMl: 0,
      waterEntries: [],
      updatedAt: 0
    };
  }

  function calcDistanceFromSteps(steps) {
    const strideM = Math.max(30, Number(goals.strideCm) || 75) / 100;
    return Number(((steps * strideM) / 1000).toFixed(2));
  }

  function calcCaloriesFromSteps(steps) {
    const wt = Math.max(30, Number(goals.weightKgForCal) || 68);
    return Math.round(steps * 0.04 * (wt / 68));
  }

  function calcWorkoutCalories(typeId, minutes) {
    const meta = WORKOUT_TYPES.find((t) => t.id === typeId) || WORKOUT_TYPES[0];
    const wt = Math.max(30, Number(goals.weightKgForCal) || 68);
    return Math.round((meta.met * wt * (Math.max(0, minutes) / 60)));
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2
      + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function isQuietHours() {
    if (!goals.quietStart || !goals.quietEnd) return false;
    const now = new Date();
    const cur = now.getHours() * 60 + now.getMinutes();
    const [sh, sm] = goals.quietStart.split(':').map(Number);
    const [eh, em] = goals.quietEnd.split(':').map(Number);
    const start = (sh || 0) * 60 + (sm || 0);
    const end = (eh || 0) * 60 + (em || 0);
    if (start <= end) return cur >= start && cur <= end;
    return cur >= start || cur <= end;
  }

  function triggerFitnessNotification(title, body) {
    if (isQuietHours()) return;
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, { body, icon: './icons/vsmart-icon.svg' });
        return;
      } catch (_) {}
    }
    Utils.showToast(`${title}: ${body}`, 'info');
  }

  async function init() {
    await reload();
    startReminderLoop();
  }

  async function reload() {
    const [dailyRows, workouts, meas, goalRec] = await Promise.all([
      DB.getAll(DB.STORES.FITNESS_DAILY),
      DB.getAll(DB.STORES.FITNESS_WORKOUTS),
      DB.getAll(DB.STORES.FITNESS_MEASUREMENTS),
      DB.get(DB.STORES.FITNESS_GOALS, 'userGoals')
    ]);
    dailyMap = new Map((dailyRows || []).map((r) => [r.date, r]));
    workoutsCache = (workouts || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    measurementsCache = (meas || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    goals = { ...DEFAULT_GOALS, ...(goalRec || {}) };
    if (!Array.isArray(goals.customGoals)) goals.customGoals = [];
  }

  async function saveDayRecord(rec) {
    rec.updatedAt = Date.now();
    dailyMap.set(rec.date, rec);
    await DB.put(DB.STORES.FITNESS_DAILY, rec);
    if (goals.stepGoalAlert && rec.date === getLocalDateKey() && rec.steps >= goals.stepsTarget && stepGoalNotifiedDate !== rec.date) {
      stepGoalNotifiedDate = rec.date;
      if (goals.remindersEnabled) {
        triggerFitnessNotification('Daily Step Goal Reached!', `You reached ${rec.steps.toLocaleString()} steps today!`);
      }
    }
  }

  async function saveGoals() {
    goals.key = 'userGoals';
    await DB.put(DB.STORES.FITNESS_GOALS, goals);
  }

  function startReminderLoop() {
    if (reminderIntervalId) clearInterval(reminderIntervalId);
    reminderIntervalId = setInterval(() => {
      if (!goals.remindersEnabled || isQuietHours()) return;
      const now = Date.now();
      const mins = Math.max(15, Number(goals.waterReminderMins) || 60);
      if (now - lastWaterReminderAt >= mins * 60000) {
        lastWaterReminderAt = now;
        const today = getDayRecord();
        if (today.waterMl < goals.waterTargetMl) {
          triggerFitnessNotification('Hydration Reminder', `You've had ${today.waterMl} ml / ${goals.waterTargetMl} ml water today.`);
        }
      }
    }, 60000);
  }

  // ==================== SENSOR STEP COUNTER ====================
  async function startStepCounter() {
    if (typeof window.DeviceMotionEvent === 'undefined') {
      stepTracker.sensorState = 'unsupported';
      Utils.showToast('Motion sensor is not available on this device/browser. Use Manual Step Entry.', 'warning');
      renderFitnessView();
      return;
    }

    if (typeof window.DeviceMotionEvent.requestPermission === 'function') {
      try {
        const res = await window.DeviceMotionEvent.requestPermission();
        if (res !== 'granted') {
          stepTracker.sensorState = 'denied';
          Utils.showToast('Motion sensor permission denied. Use Manual Step Entry.', 'warning');
          renderFitnessView();
          return;
        }
      } catch (_) {
        stepTracker.sensorState = 'denied';
        Utils.showToast('Could not request motion sensor permission.', 'warning');
        renderFitnessView();
        return;
      }
    }

    stepTracker.sensorState = 'active';
    stepTracker.status = 'running';
    stepTracker.startedAt = Date.now();
    let lastPersistAt = Date.now();
    let baselineMag = null;
    let receivedValidSample = false;

    stepTracker.handler = (e) => {
      if (stepTracker.status !== 'running') return;
      const acc = e.acceleration || e.accelerationIncludingGravity;
      if (!acc || (acc.x === null && acc.y === null && acc.z === null)) return;
      receivedValidSample = true;
      const mag = Math.sqrt((acc.x || 0) ** 2 + (acc.y || 0) ** 2 + (acc.z || 0) ** 2);
      if (baselineMag === null) {
        baselineMag = mag;
        return;
      }
      baselineMag = baselineMag * 0.85 + mag * 0.15;
      const delta = mag - baselineMag;
      const now = Date.now();
      if (delta > 1.15 && now - stepTracker.lastPeakAt > 260) {
        stepTracker.lastPeakAt = now;
        stepTracker.sessionSteps += 1;
        const today = getDayRecord();
        today.steps += 1;
        today.distanceKm = calcDistanceFromSteps(today.steps);
        today.calories = Math.max(today.calories, calcCaloriesFromSteps(today.steps));
        today.stepSource = 'sensor';
        dailyMap.set(today.date, today);
        const liveNum = document.getElementById('fitLiveStepNum');
        if (liveNum) liveNum.textContent = today.steps.toLocaleString();
        const tabNum = document.getElementById('fitStepsTabNum');
        if (tabNum) tabNum.textContent = today.steps.toLocaleString();
        const tabMeta = document.getElementById('fitStepsTabMeta');
        if (tabMeta) tabMeta.textContent = `Goal: ${goals.stepsTarget.toLocaleString()} • ${today.distanceKm.toFixed(2)} km • ${today.calories} kcal`;
        if (now - lastPersistAt > 3000) {
          lastPersistAt = now;
          saveDayRecord(today);
        }
      }
    };

    window.addEventListener('devicemotion', stepTracker.handler);
    setTimeout(() => {
      if (stepTracker.status === 'running' && !receivedValidSample) {
        stepTracker.sensorState = 'unsupported';
        Utils.showToast('No accelerometer data received from this device. Use Manual Step Entry.', 'warning');
        renderFitnessView();
      }
    }, 2500);
    stepTracker.timerId = setInterval(() => {
      if (stepTracker.status === 'running') {
        const el = document.getElementById('fitStepElapsed');
        if (el) el.textContent = formatDuration(stepTracker.elapsedMs + (Date.now() - stepTracker.startedAt));
      }
    }, 1000);
    renderFitnessView();
  }

  function pauseStepCounter() {
    if (stepTracker.status !== 'running') return;
    stepTracker.elapsedMs += Date.now() - stepTracker.startedAt;
    stepTracker.status = 'paused';
    saveDayRecord(getDayRecord());
    renderFitnessView();
  }

  function resumeStepCounter() {
    if (stepTracker.status !== 'paused') return;
    stepTracker.startedAt = Date.now();
    stepTracker.status = 'running';
    renderFitnessView();
  }

  async function stopStepCounter() {
    if (stepTracker.handler) {
      window.removeEventListener('devicemotion', stepTracker.handler);
      stepTracker.handler = null;
    }
    if (stepTracker.timerId) {
      clearInterval(stepTracker.timerId);
      stepTracker.timerId = null;
    }
    if (stepTracker.status === 'running') {
      stepTracker.elapsedMs += Date.now() - stepTracker.startedAt;
    }
    const mins = Math.round(stepTracker.elapsedMs / 60000);
    const today = getDayRecord();
    if (mins > 0) today.activeMinutes += mins;
    await saveDayRecord(today);
    stepTracker.status = 'idle';
    stepTracker.sessionSteps = 0;
    stepTracker.elapsedMs = 0;
    renderFitnessView();
  }

  // ==================== WALK / RUN + GPS TRACKER ====================
  function startRunSession(activityType, useGps) {
    runSession.activityType = activityType || 'walking';
    runSession.useGps = !!useGps;
    runSession.status = 'running';
    runSession.distanceKm = 0;
    runSession.elapsedMs = 0;
    runSession.lastPos = null;
    runSession.startedAt = Date.now();

    if (runSession.useGps) {
      if (!('geolocation' in navigator)) {
        runSession.gpsStatus = 'unavailable';
        Utils.showToast('GPS is unavailable in this browser. Timing session without GPS.', 'warning');
      } else {
        runSession.gpsStatus = 'tracking';
        runSession.watchId = navigator.geolocation.watchPosition(
          (pos) => {
            if (runSession.status !== 'running') return;
            const { latitude, longitude, accuracy } = pos.coords;
            if (accuracy && accuracy > 65) return;
            if (runSession.lastPos) {
              const d = haversineKm(runSession.lastPos.lat, runSession.lastPos.lng, latitude, longitude);
              if (d >= 0.004 && d <= 0.5) runSession.distanceKm = Number((runSession.distanceKm + d).toFixed(3));
            }
            runSession.lastPos = { lat: latitude, lng: longitude };
            const dEl = document.getElementById('fitRunDist');
            if (dEl) dEl.textContent = `${runSession.distanceKm.toFixed(2)} km`;
          },
          (err) => {
            runSession.gpsStatus = err.code === 1 ? 'denied' : 'unavailable';
            Utils.showToast(err.code === 1 ? 'GPS permission denied. Continuing timer only.' : 'GPS signal unavailable.', 'warning');
            renderFitnessView();
          },
          { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
        );
      }
    } else {
      runSession.gpsStatus = 'off';
    }

    runSession.timerId = setInterval(() => {
      if (runSession.status === 'running') {
        const el = document.getElementById('fitRunTimer');
        if (el) el.textContent = formatDuration(runSession.elapsedMs + (Date.now() - runSession.startedAt));
      }
    }, 1000);
    renderFitnessView();
  }

  async function stopRunSession(saveSession = true) {
    if (runSession.watchId !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(runSession.watchId);
      runSession.watchId = null;
    }
    if (runSession.timerId) {
      clearInterval(runSession.timerId);
      runSession.timerId = null;
    }
    if (runSession.status === 'running') {
      runSession.elapsedMs += Date.now() - runSession.startedAt;
    }
    const mins = Math.max(1, Math.round(runSession.elapsedMs / 60000));
    const dist = Number(runSession.distanceKm.toFixed(2));
    if (saveSession) {
      const cals = calcWorkoutCalories(runSession.activityType, mins);
      const dateKey = getLocalDateKey();
      const workout = {
        id: Utils.generateId('fitwk'),
        date: dateKey,
        type: runSession.activityType,
        durationMin: mins,
        distanceKm: dist,
        calories: cals,
        exercises: [],
        notes: runSession.gpsStatus === 'tracking' ? 'GPS-tracked session' : 'Timed session',
        createdAt: Date.now()
      };
      await DB.put(DB.STORES.FITNESS_WORKOUTS, workout);
      workoutsCache.unshift(workout);

      const today = getDayRecord(dateKey);
      today.activeMinutes += mins;
      today.calories += cals;
      if (dist > 0) today.distanceKm = Number((today.distanceKm + dist).toFixed(2));
      await saveDayRecord(today);
      Utils.showToast(`Saved ${runSession.activityType} session (${mins} min, ${dist} km)`, 'success');
    }
    runSession.status = 'idle';
    runSession.elapsedMs = 0;
    runSession.distanceKm = 0;
    runSession.gpsStatus = 'off';
    renderFitnessView();
  }

  // ==================== SVG CHARTS ====================
  function renderStepRingSvg(steps, target) {
    const pct = Math.min(100, Math.round((steps / Math.max(1, target)) * 100));
    const r = 64;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - pct / 100);
    return `
      <div class="spt-fit-ring-wrap">
        <svg width="164" height="164" viewBox="0 0 164 164">
          <circle cx="82" cy="82" r="${r}" fill="none" stroke="rgba(16,185,129,0.16)" stroke-width="14"></circle>
          <circle cx="82" cy="82" r="${r}" fill="none" stroke="#10b981" stroke-width="14" stroke-linecap="round"
            stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"
            transform="rotate(-90 82 82)" style="transition:stroke-dashoffset 0.35s ease;"></circle>
        </svg>
        <div class="spt-fit-ring-center">
          <div class="fs-3 fw-bold lh-1" id="fitLiveStepNum">${steps.toLocaleString()}</div>
          <div class="small text-muted">/ ${target.toLocaleString()}</div>
          <span class="badge bg-success-subtle text-success mt-1">${pct}%</span>
        </div>
      </div>
    `;
  }

  function renderBarChartSvg(dateKeys, valueFn, color = '#4f46e5', unit = '') {
    const vals = dateKeys.map(valueFn);
    const maxVal = Math.max(1, ...vals);
    const w = 320;
    const h = 115;
    const barW = Math.floor((w - 20) / dateKeys.length) - 6;
    return `
      <svg viewBox="0 0 ${w} ${h + 22}" class="w-100" style="max-height:150px;">
        ${dateKeys.map((dk, i) => {
          const val = vals[i];
          const bh = Math.max(3, Math.round((val / maxVal) * (h - 18)));
          const x = 10 + i * (barW + 6);
          const y = h - bh;
          const lbl = dk.slice(5);
          return `
            <g>
              <rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="5" fill="${color}" opacity="${val > 0 ? '0.9' : '0.2'}">
                <title>${dk}: ${val}${unit}</title>
              </rect>
              <text x="${x + barW / 2}" y="${h + 14}" text-anchor="middle" font-size="9" fill="currentColor" opacity="0.65">${lbl}</text>
            </g>
          `;
        }).join('')}
      </svg>
    `;
  }

  function renderWeightTrendSvg(records) {
    const pts = [...records].filter((m) => m.weightKg > 0).slice(0, 12).reverse();
    if (pts.length < 2) {
      return '<div class="small text-muted py-3 text-center">Record at least 2 weight entries to view trend chart.</div>';
    }
    const minW = Math.min(...pts.map((p) => p.weightKg)) - 1;
    const maxW = Math.max(...pts.map((p) => p.weightKg)) + 1;
    const span = Math.max(1, maxW - minW);
    const w = 320;
    const h = 110;
    const coords = pts.map((p, i) => {
      const x = 18 + (i * (w - 36)) / (pts.length - 1);
      const y = h - 14 - ((p.weightKg - minW) / span) * (h - 28);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return `
      <svg viewBox="0 0 ${w} ${h}" class="w-100" style="max-height:130px;">
        <polyline fill="none" stroke="#ec4899" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${coords.join(' ')}"></polyline>
        ${pts.map((p, i) => {
          const [cx, cy] = coords[i].split(',');
          return `<circle cx="${cx}" cy="${cy}" r="4" fill="#ec4899"><title>${p.date}: ${p.weightKg} kg</title></circle>`;
        }).join('')}
      </svg>
    `;
  }

  // ==================== MAIN VIEW RENDERER ====================
  function renderFitnessView() {
    const container = document.getElementById('view-fitness');
    if (!container) return;

    const todayKey = getLocalDateKey();
    const today = getDayRecord(todayKey);
    const weekKeys = getPastDateKeys(7);
    const weekWorkouts = workoutsCache.filter((w) => weekKeys.includes(w.date));
    const todayWorkoutMin = workoutsCache.filter((w) => w.date === todayKey).reduce((s, w) => s + (w.durationMin || 0), 0);

    const tabs = [
      { id: 'dash', label: 'Dashboard', icon: 'bi-speedometer2' },
      { id: 'steps', label: 'Steps & Run', icon: 'bi-person-walking' },
      { id: 'workouts', label: 'Workouts', icon: 'bi-lightning-charge-fill' },
      { id: 'water', label: 'Water', icon: 'bi-droplet-fill' },
      { id: 'goals', label: 'Body & Goals', icon: 'bi-bullseye' },
      { id: 'reports', label: 'Reports', icon: 'bi-bar-chart-line-fill' }
    ];

    container.innerHTML = `
      <div class="spt-card p-3 mb-3 spt-fit-hero">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
          <div>
            <h5 class="fw-bold mb-0"><i class="bi bi-heart-pulse-fill me-2"></i>Health &amp; Fitness Tracker</h5>
            <small class="opacity-75">${todayKey} • Offline-First Private Storage</small>
          </div>
          <span class="badge bg-light text-dark fw-semibold">Goal: ${Math.min(100, Math.round((today.steps / Math.max(1, goals.stepsTarget)) * 100))}%</span>
        </div>
        <div class="d-flex flex-nowrap overflow-auto gap-1 pt-1" style="scrollbar-width:none;">
          ${tabs.map((t) => `
            <button type="button" class="btn btn-sm flex-shrink-0 rounded-pill px-3 ${activeTab === t.id ? 'btn-light text-dark fw-bold' : 'btn-outline-light'}" data-fittab="${t.id}">
              <i class="bi ${t.icon} me-1"></i>${t.label}
            </button>
          `).join('')}
        </div>
      </div>

      <div id="fitTabHost">
        ${activeTab === 'dash' ? renderDashboardTab(today, weekKeys, weekWorkouts, todayWorkoutMin) : ''}
        ${activeTab === 'steps' ? renderStepsTab(today, weekKeys) : ''}
        ${activeTab === 'workouts' ? renderWorkoutsTab(weekKeys, weekWorkouts) : ''}
        ${activeTab === 'water' ? renderWaterTab(today, weekKeys) : ''}
        ${activeTab === 'goals' ? renderGoalsBodyTab() : ''}
        ${activeTab === 'reports' ? renderReportsTab() : ''}
      </div>
    `;

    bindFitnessEvents(container);
  }

  function renderDashboardTab(today, weekKeys, weekWorkouts, todayWorkoutMin) {
    const waterPct = Math.min(100, Math.round((today.waterMl / Math.max(1, goals.waterTargetMl)) * 100));
    const stepPct = Math.min(100, Math.round((today.steps / Math.max(1, goals.stepsTarget)) * 100));
    const activePct = Math.min(100, Math.round((today.activeMinutes / Math.max(1, goals.activeMinutesTarget)) * 100));
    const overallPct = Math.round((stepPct + waterPct + activePct) / 3);
    const monthKeys = getPastDateKeys(30);
    const monthSteps = monthKeys.reduce((s, k) => s + getDayRecord(k).steps, 0);

    return `
      <div class="row g-3 mb-3">
        <div class="col-12 col-lg-5">
          <div class="spt-card p-3 p-md-4 h-100 text-center d-flex flex-column justify-content-center align-items-center">
            ${renderStepRingSvg(today.steps, goals.stepsTarget)}
            <div class="mt-2 small text-muted">
              Source: <span class="badge bg-secondary-subtle text-secondary">${today.stepSource === 'sensor' ? 'Motion Sensor' : 'Manual / Activity'}</span>
            </div>
            <div class="d-flex gap-2 mt-3 w-100 justify-content-center">
              <button type="button" class="btn btn-sm btn-success" data-fitjump="steps"><i class="bi bi-play-fill me-1"></i>Track Steps / Run</button>
              <button type="button" class="btn btn-sm btn-outline-primary" data-fitjump="workouts"><i class="bi bi-plus-lg me-1"></i>Log Workout</button>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-7">
          <div class="row g-2 h-100">
            <div class="col-6"><div class="spt-card p-3 h-100"><div class="small text-muted">Distance</div><div class="fs-4 fw-bold text-primary">${today.distanceKm.toFixed(2)} km</div><small class="text-muted">Goal: ${goals.distanceTargetKm} km</small></div></div>
            <div class="col-6"><div class="spt-card p-3 h-100"><div class="small text-muted">Calories Burned</div><div class="fs-4 fw-bold text-danger">${today.calories} kcal</div><small class="text-muted">Estimated</small></div></div>
            <div class="col-6"><div class="spt-card p-3 h-100"><div class="small text-muted">Active Minutes</div><div class="fs-4 fw-bold text-warning">${today.activeMinutes} min</div><small class="text-muted">Goal: ${goals.activeMinutesTarget} min</small></div></div>
            <div class="col-6"><div class="spt-card p-3 h-100"><div class="small text-muted">Workout Duration</div><div class="fs-4 fw-bold text-info">${todayWorkoutMin} min</div><small class="text-muted">Week: ${weekWorkouts.length}/${goals.weeklyWorkoutsTarget}</small></div></div>
            <div class="col-12">
              <div class="spt-card p-3">
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <span class="fw-semibold small"><i class="bi bi-droplet-fill text-info me-1"></i>Water Intake: ${today.waterMl} / ${goals.waterTargetMl} ml</span>
                  <span class="small fw-bold text-info">${waterPct}%</span>
                </div>
                <div class="progress mb-2" style="height:8px;"><div class="progress-bar bg-info" style="width:${waterPct}%"></div></div>
                <div class="d-flex flex-wrap gap-1">
                  <button type="button" class="btn btn-sm btn-outline-info" data-wateradd="150">+150 ml</button>
                  <button type="button" class="btn btn-sm btn-outline-info" data-wateradd="250">+250 ml</button>
                  <button type="button" class="btn btn-sm btn-outline-info" data-wateradd="500">+500 ml</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="row g-3">
        <div class="col-12 col-md-7">
          <div class="spt-card p-3 h-100">
            <h6 class="fw-bold mb-2"><i class="bi bi-bar-chart-fill text-primary me-1"></i>7-Day Steps Progress</h6>
            ${renderBarChartSvg(weekKeys, (k) => getDayRecord(k).steps, '#10b981', ' steps')}
          </div>
        </div>
        <div class="col-12 col-md-5">
          <div class="spt-card p-3 h-100">
            <h6 class="fw-bold mb-2"><i class="bi bi-calendar3 text-success me-1"></i>Monthly Overview</h6>
            <div class="d-flex justify-content-between py-2 border-bottom small"><span>30-Day Total Steps</span><strong>${monthSteps.toLocaleString()}</strong></div>
            <div class="d-flex justify-content-between py-2 border-bottom small"><span>30-Day Avg Steps</span><strong>${Math.round(monthSteps / 30).toLocaleString()}/day</strong></div>
            <div class="d-flex justify-content-between py-2 border-bottom small"><span>Weekly Workouts</span><strong>${weekWorkouts.length} / ${goals.weeklyWorkoutsTarget}</strong></div>
            <div class="d-flex justify-content-between py-2 small"><span>Today's Overall Goal</span><strong class="text-success">${overallPct}%</strong></div>
          </div>
        </div>
      </div>
    `;
  }

  function renderStepsTab(today, weekKeys) {
    const runDurationMin = runSession.elapsedMs > 0 ? runSession.elapsedMs / 60000 : 0;
    const avgSpeed = runDurationMin > 0 ? (runSession.distanceKm / (runDurationMin / 60)).toFixed(1) : '0.0';
    const pace = runSession.distanceKm > 0 && runDurationMin > 0 ? (runDurationMin / runSession.distanceKm).toFixed(1) : '—';

    return `
      <div class="row g-3 mb-3">
        <!-- Step Counter Card -->
        <div class="col-12 col-lg-6">
          <div class="spt-card p-3 h-100">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-activity text-success me-1"></i>Live Step Counter</h6>
              <span class="badge ${stepTracker.sensorState === 'active' ? 'bg-success' : 'bg-secondary'}">${stepTracker.sensorState.toUpperCase()}</span>
            </div>
            <div class="text-center py-2">
              <div class="display-6 fw-bold text-success" id="fitStepsTabNum">${today.steps.toLocaleString()}</div>
              <div class="small text-muted" id="fitStepsTabMeta">Goal: ${goals.stepsTarget.toLocaleString()} • ${today.distanceKm.toFixed(2)} km • ${today.calories} kcal</div>
              <div class="small text-muted mt-1">Session Timer: <strong id="fitStepElapsed">${formatDuration(stepTracker.elapsedMs)}</strong></div>
            </div>
            <div class="d-flex flex-wrap justify-content-center gap-2 my-2">
              ${stepTracker.status === 'idle' ? '<button type="button" class="btn btn-success btn-sm" id="fitStepStartBtn"><i class="bi bi-play-fill me-1"></i>Start Sensor</button>' : ''}
              ${stepTracker.status === 'running' ? '<button type="button" class="btn btn-warning btn-sm" id="fitStepPauseBtn"><i class="bi bi-pause-fill me-1"></i>Pause</button>' : ''}
              ${stepTracker.status === 'paused' ? '<button type="button" class="btn btn-success btn-sm" id="fitStepResumeBtn"><i class="bi bi-play-fill me-1"></i>Resume</button>' : ''}
              ${stepTracker.status !== 'idle' ? '<button type="button" class="btn btn-danger btn-sm" id="fitStepStopBtn"><i class="bi bi-stop-fill me-1"></i>Stop &amp; Save</button>' : ''}
            </div>
            <div class="small text-muted bg-body-tertiary p-2 rounded-3 mb-2">
              <i class="bi bi-info-circle me-1"></i>Browsers cannot count steps continuously when closed. Use Start Sensor while walking or add steps manually below.
            </div>
            <div class="input-group input-group-sm">
              <input type="number" min="0" class="form-control" id="fitManualStepsInp" placeholder="Add manual steps (e.g. 1500)">
              <button type="button" class="btn btn-outline-success" id="fitManualStepsAddBtn">+ Add Steps</button>
            </div>
          </div>
        </div>

        <!-- Walking & Running Live Tracker (with optional GPS) -->
        <div class="col-12 col-lg-6">
          <div class="spt-card p-3 h-100">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-geo-alt-fill text-primary me-1"></i>Walking &amp; Running Tracker</h6>
              <span class="badge bg-primary-subtle text-primary">GPS: ${runSession.gpsStatus}</span>
            </div>
            <div class="row g-2 text-center my-2">
              <div class="col-4"><div class="p-2 rounded-3 bg-body-tertiary"><div class="fs-5 fw-bold" id="fitRunTimer">${formatDuration(runSession.elapsedMs)}</div><small class="text-muted">Duration</small></div></div>
              <div class="col-4"><div class="p-2 rounded-3 bg-body-tertiary"><div class="fs-5 fw-bold text-primary" id="fitRunDist">${runSession.distanceKm.toFixed(2)} km</div><small class="text-muted">Distance</small></div></div>
              <div class="col-4"><div class="p-2 rounded-3 bg-body-tertiary"><div class="fs-5 fw-bold">${avgSpeed}</div><small class="text-muted">km/h (${pace} m/km)</small></div></div>
            </div>
            ${runSession.status === 'idle' ? `
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <select class="form-select form-select-sm" id="fitRunTypeSel">
                    <option value="walking">Walking</option>
                    <option value="running">Running</option>
                    <option value="cycling">Cycling</option>
                  </select>
                </div>
                <div class="col-6 d-flex align-items-center">
                  <label class="form-check form-switch small mb-0">
                    <input class="form-check-input" type="checkbox" id="fitRunGpsChk">
                    <span class="form-check-label">Use GPS Route</span>
                  </label>
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-sm w-100" id="fitRunStartBtn"><i class="bi bi-play-circle me-1"></i>Start Activity Session</button>
            ` : `
              <div class="d-flex gap-2">
                <button type="button" class="btn btn-danger btn-sm flex-fill" id="fitRunStopSaveBtn"><i class="bi bi-stop-circle me-1"></i>Stop &amp; Save</button>
                <button type="button" class="btn btn-outline-secondary btn-sm" id="fitRunDiscardBtn">Discard</button>
              </div>
            `}
          </div>
        </div>
      </div>

      <div class="spt-card p-3">
        <h6 class="fw-bold mb-2">7-Day Step History</h6>
        <div class="table-responsive">
          <table class="table table-sm align-middle mb-0">
            <thead><tr><th>Date</th><th>Steps</th><th>Distance</th><th>Calories</th><th>Source</th></tr></thead>
            <tbody>
              ${[...weekKeys].reverse().map((k) => {
                const r = getDayRecord(k);
                return `<tr><td>${k}</td><td class="fw-semibold">${r.steps.toLocaleString()}</td><td>${r.distanceKm.toFixed(2)} km</td><td>${r.calories} kcal</td><td><span class="badge bg-secondary-subtle text-secondary">${r.stepSource || 'manual'}</span></td></tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderWorkoutsTab(weekKeys, weekWorkouts) {
    return `
      <div class="row g-3 mb-3">
        <div class="col-12 col-lg-5">
          <div class="spt-card p-3 h-100">
            <h6 class="fw-bold mb-2"><i class="bi bi-stopwatch text-warning me-1"></i>Log / Track Workout</h6>
            <div class="d-flex align-items-center justify-content-between p-2 rounded-3 bg-body-tertiary mb-3">
              <span class="fs-4 fw-bold" id="fitWkWatch">${formatDuration(workoutTimer.elapsedMs)}</span>
              <div class="d-flex gap-1">
                ${workoutTimer.status === 'running'
                  ? '<button type="button" class="btn btn-sm btn-warning" id="fitWkWatchStop">Pause</button>'
                  : '<button type="button" class="btn btn-sm btn-success" id="fitWkWatchStart"><i class="bi bi-play-fill"></i> Timer</button>'}
              </div>
            </div>
            <form id="fitWorkoutForm" class="row g-2">
              <div class="col-7">
                <label class="form-label small fw-semibold mb-1">Activity Type</label>
                <select class="form-select form-select-sm" id="fitWkType">
                  ${WORKOUT_TYPES.map((w) => `<option value="${w.id}">${w.icon} ${w.label}</option>`).join('')}
                </select>
              </div>
              <div class="col-5">
                <label class="form-label small fw-semibold mb-1">Duration (min)</label>
                <input type="number" min="1" class="form-control form-control-sm" id="fitWkDur" value="${Math.max(15, Math.round(workoutTimer.elapsedMs / 60000) || 30)}" required>
              </div>
              <div class="col-6">
                <label class="form-label small fw-semibold mb-1">Distance (km, opt)</label>
                <input type="number" min="0" step="0.1" class="form-control form-control-sm" id="fitWkDist" placeholder="0.0">
              </div>
              <div class="col-6">
                <label class="form-label small fw-semibold mb-1">Date</label>
                <input type="date" class="form-control form-control-sm" id="fitWkDate" value="${getLocalDateKey()}">
              </div>
              <div class="col-12">
                <label class="form-label small fw-semibold mb-1">Exercises (Sets / Reps / Weight)</label>
                <div class="input-group input-group-sm mb-1">
                  <input type="text" class="form-control" id="fitExName" placeholder="Exercise">
                  <input type="number" class="form-control" id="fitExSets" placeholder="Sets" style="max-width:64px;">
                  <input type="number" class="form-control" id="fitExReps" placeholder="Reps" style="max-width:64px;">
                  <input type="number" class="form-control" id="fitExWt" placeholder="kg" style="max-width:64px;">
                  <button type="button" class="btn btn-outline-primary" id="fitExAddBtn">+</button>
                </div>
                ${draftExercises.length ? `<div class="small text-muted">${draftExercises.map((ex, i) => `<span class="badge bg-primary-subtle text-primary me-1">${Utils.escapeHtml(ex.name)} ${ex.sets}x${ex.reps} (${ex.weightKg}kg) <a href="#" data-fitexrem="${i}" class="text-danger ms-1">×</a></span>`).join('')}</div>` : ''}
              </div>
              <div class="col-12">
                <input type="text" class="form-control form-control-sm" id="fitWkNotes" placeholder="Workout notes (optional)">
              </div>
              <div class="col-12">
                <button type="submit" class="btn btn-primary btn-sm w-100 fw-semibold">Save Workout</button>
              </div>
            </form>
          </div>
        </div>

        <div class="col-12 col-lg-7">
          <div class="spt-card p-3 mb-3">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <h6 class="fw-bold mb-0">Weekly Consistency (${weekWorkouts.length} / ${goals.weeklyWorkoutsTarget} workouts)</h6>
              <span class="badge bg-primary-subtle text-primary">${Math.min(100, Math.round((weekWorkouts.length / Math.max(1, goals.weeklyWorkoutsTarget)) * 100))}%</span>
            </div>
            ${renderBarChartSvg(weekKeys, (k) => workoutsCache.filter((w) => w.date === k).reduce((s, w) => s + (w.durationMin || 0), 0), '#f59e0b', ' min')}
          </div>

          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">Previous Workouts (${workoutsCache.length})</h6>
            ${workoutsCache.length === 0 ? '<div class="small text-muted text-center py-3">No workouts recorded yet.</div>' : `
              <div class="d-flex flex-column gap-2" style="max-height:320px;overflow:auto;">
                ${workoutsCache.slice(0, 20).map((w) => {
                  const meta = WORKOUT_TYPES.find((t) => t.id === w.type) || WORKOUT_TYPES[9];
                  return `
                    <div class="p-2 rounded-3 bg-body-tertiary d-flex justify-content-between align-items-start gap-2">
                      <div>
                        <div class="fw-semibold small">${meta.icon} ${meta.label} • ${w.durationMin} min (${w.calories} kcal)</div>
                        <div class="small text-muted">${w.date}${w.distanceKm ? ` • ${w.distanceKm} km` : ''}${w.notes ? ` • ${Utils.escapeHtml(w.notes)}` : ''}</div>
                        ${(w.exercises || []).length ? `<div class="small text-primary mt-1">${w.exercises.map((e) => `${Utils.escapeHtml(e.name)} ${e.sets}x${e.reps}@${e.weightKg}kg`).join(', ')}</div>` : ''}
                      </div>
                      <button type="button" class="btn btn-sm btn-outline-danger py-0 px-1" data-fitwkdel="${w.id}"><i class="bi bi-trash"></i></button>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>
        </div>
      </div>
    `;
  }

  function renderWaterTab(today, weekKeys) {
    const pct = Math.min(100, Math.round((today.waterMl / Math.max(1, goals.waterTargetMl)) * 100));
    const rem = Math.max(0, goals.waterTargetMl - today.waterMl);
    return `
      <div class="row g-3">
        <div class="col-12 col-md-5">
          <div class="spt-card p-3 text-center h-100">
            <h6 class="fw-bold mb-2"><i class="bi bi-droplet-fill text-info me-1"></i>Daily Hydration</h6>
            <div class="display-6 fw-bold text-info">${today.waterMl} ml</div>
            <div class="small text-muted mb-2">Goal: ${goals.waterTargetMl} ml • Remaining: ${rem} ml (${pct}%)</div>
            <div class="progress mb-3" style="height:12px;"><div class="progress-bar bg-info" style="width:${pct}%"></div></div>
            <div class="d-flex justify-content-center gap-2 mb-3">
              <button type="button" class="btn btn-info text-white btn-sm fw-semibold" data-wateradd="150">+150 ml</button>
              <button type="button" class="btn btn-info text-white btn-sm fw-semibold" data-wateradd="250">+250 ml</button>
              <button type="button" class="btn btn-info text-white btn-sm fw-semibold" data-wateradd="500">+500 ml</button>
            </div>
            <div class="input-group input-group-sm">
              <input type="number" min="10" class="form-control" id="fitWaterCustomInp" placeholder="Custom ml (e.g. 330)">
              <button type="button" class="btn btn-outline-info" id="fitWaterCustomBtn">Add</button>
            </div>
          </div>
        </div>
        <div class="col-12 col-md-7">
          <div class="spt-card p-3 mb-3">
            <h6 class="fw-bold mb-2">7-Day Hydration Chart (ml)</h6>
            ${renderBarChartSvg(weekKeys, (k) => getDayRecord(k).waterMl, '#0ea5e9', ' ml')}
          </div>
          <div class="spt-card p-3">
            <h6 class="fw-bold mb-2">Today's Water Log (${(today.waterEntries || []).length})</h6>
            ${!(today.waterEntries || []).length ? '<div class="small text-muted">No water logged today yet.</div>' : `
              <div class="d-flex flex-wrap gap-2">
                ${today.waterEntries.map((e, idx) => `
                  <span class="badge bg-info-subtle text-info p-2">${e.ml} ml (${e.time}) <a href="#" data-waterdel="${idx}" class="text-danger ms-1">×</a></span>
                `).join('')}
              </div>
            `}
          </div>
        </div>
      </div>
    `;
  }

  function renderGoalsBodyTab() {
    const latest = measurementsCache[0] || null;
    return `
      <div class="row g-3">
        <!-- Weight & Body Measurements -->
        <div class="col-12 col-lg-6">
          <div class="spt-card p-3 mb-3">
            <h6 class="fw-bold mb-2"><i class="bi bi-rulers text-danger me-1"></i>Weight &amp; Body Measurements</h6>
            <form id="fitMeasForm" class="row g-2 mb-3">
              <div class="col-4"><label class="form-label small mb-1">Weight (kg)</label><input type="number" step="0.1" min="20" class="form-control form-control-sm" id="fitMeasWt" value="${latest?.weightKg || goals.weightKgForCal}" required></div>
              <div class="col-4"><label class="form-label small mb-1">Height (cm)</label><input type="number" step="0.5" min="80" class="form-control form-control-sm" id="fitMeasHt" value="${latest?.heightCm || 170}" required></div>
              <div class="col-4"><label class="form-label small mb-1">Waist (cm)</label><input type="number" step="0.5" min="30" class="form-control form-control-sm" id="fitMeasWaist" value="${latest?.waistCm || ''}" placeholder="Optional"></div>
              <div class="col-8"><input type="text" class="form-control form-control-sm" id="fitMeasNote" placeholder="Chest / Arm / Hip note (optional)"></div>
              <div class="col-4"><button type="submit" class="btn btn-primary btn-sm w-100">Save Entry</button></div>
            </form>
            ${latest ? `
              <div class="p-2 rounded-3 bg-body-tertiary small mb-2">
                Latest: <strong>${latest.weightKg} kg</strong> • BMI: <strong>${latest.bmi}</strong> ${latest.waistCm ? `• Waist: ${latest.waistCm} cm` : ''}
                <div class="text-muted mt-1" style="font-size:0.75rem;">Note: BMI is a general screening measure and is not a medical diagnosis.</div>
              </div>
            ` : ''}
            ${renderWeightTrendSvg(measurementsCache)}
          </div>
        </div>

        <!-- Personal Goals & Notification Reminders -->
        <div class="col-12 col-lg-6">
          <div class="spt-card p-3 mb-3">
            <h6 class="fw-bold mb-2"><i class="bi bi-bullseye text-success me-1"></i>Personal Fitness Goals</h6>
            <form id="fitGoalsForm" class="row g-2">
              <div class="col-6"><label class="form-label small mb-1">Daily Steps</label><input type="number" min="500" class="form-control form-control-sm" id="fitGSteps" value="${goals.stepsTarget}"></div>
              <div class="col-6"><label class="form-label small mb-1">Water Goal (ml)</label><input type="number" min="500" class="form-control form-control-sm" id="fitGWater" value="${goals.waterTargetMl}"></div>
              <div class="col-4"><label class="form-label small mb-1">Distance (km)</label><input type="number" step="0.5" min="0.5" class="form-control form-control-sm" id="fitGDist" value="${goals.distanceTargetKm}"></div>
              <div class="col-4"><label class="form-label small mb-1">Active Min</label><input type="number" min="5" class="form-control form-control-sm" id="fitGAct" value="${goals.activeMinutesTarget}"></div>
              <div class="col-4"><label class="form-label small mb-1">Wk Workouts</label><input type="number" min="1" class="form-control form-control-sm" id="fitGWk" value="${goals.weeklyWorkoutsTarget}"></div>
              <div class="col-6"><label class="form-label small mb-1">Stride (cm)</label><input type="number" min="30" class="form-control form-control-sm" id="fitGStride" value="${goals.strideCm}"></div>
              <div class="col-6"><label class="form-label small mb-1">Target Weight (kg)</label><input type="number" step="0.5" min="0" class="form-control form-control-sm" id="fitGWtGoal" value="${goals.weightGoalKg || ''}"></div>
              <div class="col-12 pt-2 border-top mt-2">
                <div class="d-flex justify-content-between align-items-center mb-2">
                  <label class="form-check form-switch small fw-semibold mb-0">
                    <input class="form-check-input" type="checkbox" id="fitGRemOn" ${goals.remindersEnabled ? 'checked' : ''}>
                    <span class="form-check-label">Enable In-App &amp; Browser Reminders</span>
                  </label>
                  <button type="button" class="btn btn-sm btn-outline-secondary" id="fitReqNotifBtn">Permission</button>
                </div>
                <div class="row g-2 small">
                  <div class="col-4"><label class="form-label mb-0">Water (min)</label><input type="number" min="15" class="form-control form-control-sm" id="fitGWaterMins" value="${goals.waterReminderMins}"></div>
                  <div class="col-4"><label class="form-label mb-0">Quiet Start</label><input type="time" class="form-control form-control-sm" id="fitGQuietStart" value="${goals.quietStart}"></div>
                  <div class="col-4"><label class="form-label mb-0">Quiet End</label><input type="time" class="form-control form-control-sm" id="fitGQuietEnd" value="${goals.quietEnd}"></div>
                </div>
              </div>
              <div class="col-12 mt-2"><button type="submit" class="btn btn-success btn-sm w-100 fw-semibold">Save Goals &amp; Reminders</button></div>
            </form>
          </div>
        </div>
      </div>
    `;
  }

  function renderReportsTab() {
    const daysCount = reportPeriod === '1d' ? 1 : (reportPeriod === '30d' ? 30 : 7);
    const keys = getPastDateKeys(daysCount);
    const dayRows = keys.map(getDayRecord);
    const totalSteps = dayRows.reduce((s, r) => s + r.steps, 0);
    const totalDist = dayRows.reduce((s, r) => s + r.distanceKm, 0);
    const totalActive = dayRows.reduce((s, r) => s + r.activeMinutes, 0);
    const totalCal = dayRows.reduce((s, r) => s + r.calories, 0);
    const avgWater = Math.round(dayRows.reduce((s, r) => s + r.waterMl, 0) / daysCount);
    const periodWorkouts = workoutsCache.filter((w) => keys.includes(w.date));
    const wkMins = periodWorkouts.reduce((s, w) => s + (w.durationMin || 0), 0);
    const goalDaysMet = dayRows.filter((r) => r.steps >= goals.stepsTarget).length;

    return `
      <div class="spt-card p-3 mb-3">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <div class="btn-group btn-group-sm">
            <button type="button" class="btn ${reportPeriod === '1d' ? 'btn-primary' : 'btn-outline-primary'}" data-fitrep="1d">Today</button>
            <button type="button" class="btn ${reportPeriod === '7d' ? 'btn-primary' : 'btn-outline-primary'}" data-fitrep="7d">Weekly (7D)</button>
            <button type="button" class="btn ${reportPeriod === '30d' ? 'btn-primary' : 'btn-outline-primary'}" data-fitrep="30d">Monthly (30D)</button>
          </div>
          <div class="d-flex flex-wrap gap-2">
            <button type="button" class="btn btn-sm btn-outline-success" id="fitExpCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Export CSV</button>
            <button type="button" class="btn btn-sm btn-outline-primary" id="fitExpJsonBtn"><i class="bi bi-filetype-json me-1"></i>Export JSON</button>
            <button type="button" class="btn btn-sm btn-outline-danger" id="fitDeleteAllBtn"><i class="bi bi-trash me-1"></i>Delete All</button>
          </div>
        </div>

        <div class="row g-2">
          <div class="col-6 col-md-3"><div class="p-3 rounded-3 bg-body-tertiary"><small class="text-muted">Total Steps</small><div class="fs-5 fw-bold">${totalSteps.toLocaleString()}</div><small class="text-muted">Avg: ${Math.round(totalSteps / daysCount).toLocaleString()}/d</small></div></div>
          <div class="col-6 col-md-3"><div class="p-3 rounded-3 bg-body-tertiary"><small class="text-muted">Total Distance</small><div class="fs-5 fw-bold text-primary">${totalDist.toFixed(2)} km</div><small class="text-muted">${totalCal.toLocaleString()} kcal</small></div></div>
          <div class="col-6 col-md-3"><div class="p-3 rounded-3 bg-body-tertiary"><small class="text-muted">Workouts</small><div class="fs-5 fw-bold text-warning">${periodWorkouts.length} sessions</div><small class="text-muted">${wkMins} min (${totalActive} active)</small></div></div>
          <div class="col-6 col-md-3"><div class="p-3 rounded-3 bg-body-tertiary"><small class="text-muted">Avg Water / Goal</small><div class="fs-5 fw-bold text-info">${avgWater} ml/d</div><small class="text-muted">Goal met: ${goalDaysMet}/${daysCount}d</small></div></div>
        </div>
      </div>
    `;
  }

  function bindFitnessEvents(container) {
    container.querySelectorAll('[data-fittab]').forEach((b) => {
      b.addEventListener('click', () => { activeTab = b.getAttribute('data-fittab'); renderFitnessView(); });
    });
    container.querySelectorAll('[data-fitjump]').forEach((b) => {
      b.addEventListener('click', () => { activeTab = b.getAttribute('data-fitjump'); renderFitnessView(); });
    });

    // Water add / delete
    const addWater = async (ml) => {
      const amount = Math.max(10, Math.round(Number(ml) || 0));
      if (!amount) return;
      const today = getDayRecord();
      today.waterMl += amount;
      today.waterEntries = [...(today.waterEntries || []), { ml: amount, time: new Date().toTimeString().slice(0, 5) }];
      await saveDayRecord(today);
      Utils.showToast(`Added ${amount} ml water`, 'success');
      renderFitnessView();
    };
    container.querySelectorAll('[data-wateradd]').forEach((b) => {
      b.addEventListener('click', () => addWater(Number(b.getAttribute('data-wateradd'))));
    });
    container.querySelector('#fitWaterCustomBtn')?.addEventListener('click', () => {
      addWater(container.querySelector('#fitWaterCustomInp')?.value);
    });
    container.querySelectorAll('[data-waterdel]').forEach((a) => {
      a.addEventListener('click', async (e) => {
        e.preventDefault();
        const idx = Number(a.getAttribute('data-waterdel'));
        const today = getDayRecord();
        const removed = (today.waterEntries || []).splice(idx, 1)[0];
        if (removed) today.waterMl = Math.max(0, today.waterMl - removed.ml);
        await saveDayRecord(today);
        renderFitnessView();
      });
    });

    // Step Counter controls
    container.querySelector('#fitStepStartBtn')?.addEventListener('click', () => startStepCounter());
    container.querySelector('#fitStepPauseBtn')?.addEventListener('click', () => pauseStepCounter());
    container.querySelector('#fitStepResumeBtn')?.addEventListener('click', () => resumeStepCounter());
    container.querySelector('#fitStepStopBtn')?.addEventListener('click', () => stopStepCounter());
    container.querySelector('#fitManualStepsAddBtn')?.addEventListener('click', async () => {
      const add = Math.max(0, Math.round(Number(container.querySelector('#fitManualStepsInp')?.value || 0)));
      if (!add) return Utils.showToast('Enter steps to add', 'warning');
      const today = getDayRecord();
      today.steps += add;
      today.distanceKm = calcDistanceFromSteps(today.steps);
      today.calories = Math.max(today.calories, calcCaloriesFromSteps(today.steps));
      today.stepSource = today.stepSource === 'sensor' ? 'sensor+manual' : 'manual';
      await saveDayRecord(today);
      Utils.showToast(`Added ${add.toLocaleString()} steps`, 'success');
      renderFitnessView();
    });

    // Walk / Run GPS session
    container.querySelector('#fitRunStartBtn')?.addEventListener('click', () => {
      const type = container.querySelector('#fitRunTypeSel')?.value || 'walking';
      const gps = !!container.querySelector('#fitRunGpsChk')?.checked;
      startRunSession(type, gps);
    });
    container.querySelector('#fitRunStopSaveBtn')?.addEventListener('click', () => stopRunSession(true));
    container.querySelector('#fitRunDiscardBtn')?.addEventListener('click', () => stopRunSession(false));

    // Workout Stopwatch & Form
    container.querySelector('#fitWkWatchStart')?.addEventListener('click', () => {
      workoutTimer.status = 'running';
      workoutTimer.startedAt = Date.now();
      if (workoutTimer.timerId) clearInterval(workoutTimer.timerId);
      workoutTimer.timerId = setInterval(() => {
        const el = document.getElementById('fitWkWatch');
        if (el && workoutTimer.status === 'running') {
          el.textContent = formatDuration(workoutTimer.elapsedMs + (Date.now() - workoutTimer.startedAt));
        }
      }, 1000);
      renderFitnessView();
    });
    container.querySelector('#fitWkWatchStop')?.addEventListener('click', () => {
      if (workoutTimer.status === 'running') workoutTimer.elapsedMs += Date.now() - workoutTimer.startedAt;
      workoutTimer.status = 'paused';
      if (workoutTimer.timerId) { clearInterval(workoutTimer.timerId); workoutTimer.timerId = null; }
      renderFitnessView();
    });
    container.querySelector('#fitExAddBtn')?.addEventListener('click', () => {
      const name = (container.querySelector('#fitExName')?.value || '').trim();
      if (!name) return;
      draftExercises.push({
        name,
        sets: Math.max(1, Number(container.querySelector('#fitExSets')?.value || 3)),
        reps: Math.max(1, Number(container.querySelector('#fitExReps')?.value || 10)),
        weightKg: Math.max(0, Number(container.querySelector('#fitExWt')?.value || 0))
      });
      renderFitnessView();
    });
    container.querySelectorAll('[data-fitexrem]').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        draftExercises.splice(Number(a.getAttribute('data-fitexrem')), 1);
        renderFitnessView();
      });
    });
    container.querySelector('#fitWorkoutForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const type = container.querySelector('#fitWkType').value;
      const durationMin = Math.max(1, Number(container.querySelector('#fitWkDur').value || 30));
      const distanceKm = Math.max(0, Number(container.querySelector('#fitWkDist').value || 0));
      const date = container.querySelector('#fitWkDate').value || getLocalDateKey();
      const notes = container.querySelector('#fitWkNotes').value.trim();
      const calories = calcWorkoutCalories(type, durationMin);
      const rec = {
        id: Utils.generateId('fitwk'),
        date,
        type,
        durationMin,
        distanceKm,
        calories,
        exercises: [...draftExercises],
        notes,
        createdAt: Date.now()
      };
      await DB.put(DB.STORES.FITNESS_WORKOUTS, rec);
      workoutsCache.unshift(rec);
      const day = getDayRecord(date);
      day.activeMinutes += durationMin;
      day.calories += calories;
      if (distanceKm > 0) day.distanceKm = Number((day.distanceKm + distanceKm).toFixed(2));
      await saveDayRecord(day);
      draftExercises = [];
      workoutTimer.elapsedMs = 0;
      workoutTimer.status = 'idle';
      Utils.showToast('Workout saved', 'success');
      renderFitnessView();
    });
    container.querySelectorAll('[data-fitwkdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-fitwkdel');
        await DB.remove(DB.STORES.FITNESS_WORKOUTS, id);
        workoutsCache = workoutsCache.filter((w) => w.id !== id);
        renderFitnessView();
      });
    });

    // Measurements & Goals
    container.querySelector('#fitMeasForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const weightKg = Number(container.querySelector('#fitMeasWt').value);
      const heightCm = Number(container.querySelector('#fitMeasHt').value);
      const waistCm = Number(container.querySelector('#fitMeasWaist').value || 0);
      const note = container.querySelector('#fitMeasNote').value.trim();
      const bmi = Number((weightKg / ((heightCm / 100) ** 2)).toFixed(1));
      const rec = { id: Utils.generateId('fitm'), date: getLocalDateKey(), weightKg, heightCm, waistCm, bmi, note, createdAt: Date.now() };
      await DB.put(DB.STORES.FITNESS_MEASUREMENTS, rec);
      measurementsCache.unshift(rec);
      goals.weightKgForCal = weightKg;
      await saveGoals();
      Utils.showToast('Measurement saved', 'success');
      renderFitnessView();
    });

    container.querySelector('#fitReqNotifBtn')?.addEventListener('click', async () => {
      if (typeof Notification === 'undefined') return Utils.showToast('Browser notifications not supported here.', 'warning');
      const perm = await Notification.requestPermission();
      Utils.showToast(`Notification permission: ${perm}`, perm === 'granted' ? 'success' : 'warning');
    });
    container.querySelector('#fitGoalsForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      goals.stepsTarget = Math.max(500, Number(container.querySelector('#fitGSteps').value || 10000));
      goals.waterTargetMl = Math.max(500, Number(container.querySelector('#fitGWater').value || 2500));
      goals.distanceTargetKm = Math.max(0.5, Number(container.querySelector('#fitGDist').value || 7));
      goals.activeMinutesTarget = Math.max(5, Number(container.querySelector('#fitGAct').value || 30));
      goals.weeklyWorkoutsTarget = Math.max(1, Number(container.querySelector('#fitGWk').value || 5));
      goals.strideCm = Math.max(30, Number(container.querySelector('#fitGStride').value || 75));
      goals.weightGoalKg = Math.max(0, Number(container.querySelector('#fitGWtGoal').value || 0));
      goals.remindersEnabled = !!container.querySelector('#fitGRemOn').checked;
      goals.waterReminderMins = Math.max(15, Number(container.querySelector('#fitGWaterMins').value || 60));
      goals.quietStart = container.querySelector('#fitGQuietStart').value || '22:00';
      goals.quietEnd = container.querySelector('#fitGQuietEnd').value || '07:00';
      await saveGoals();
      startReminderLoop();
      Utils.showToast('Fitness goals & reminder settings saved', 'success');
      renderFitnessView();
    });

    // Reports & Export
    container.querySelectorAll('[data-fitrep]').forEach((b) => {
      b.addEventListener('click', () => { reportPeriod = b.getAttribute('data-fitrep'); renderFitnessView(); });
    });
    container.querySelector('#fitExpCsvBtn')?.addEventListener('click', () => {
      const daysCount = reportPeriod === '1d' ? 1 : (reportPeriod === '30d' ? 30 : 7);
      const keys = getPastDateKeys(daysCount);
      const csv = Utils.toCsv(
        ['Date', 'Steps', 'Distance_Km', 'Calories', 'Active_Minutes', 'Water_Ml', 'Step_Source'],
        keys.map((k) => {
          const r = getDayRecord(k);
          return [k, r.steps, r.distanceKm.toFixed(2), r.calories, r.activeMinutes, r.waterMl, r.stepSource];
        })
      );
      Utils.downloadFile(`fitness-report-${reportPeriod}.csv`, csv, 'text/csv;charset=utf-8');
    });
    container.querySelector('#fitExpJsonBtn')?.addEventListener('click', () => {
      const payload = {
        exportedAt: new Date().toISOString(),
        goals,
        daily: Array.from(dailyMap.values()),
        workouts: workoutsCache,
        measurements: measurementsCache
      };
      Utils.downloadFile(`fitness-backup-${getLocalDateKey()}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
    });
    container.querySelector('#fitDeleteAllBtn')?.addEventListener('click', async () => {
      const ok = await Utils.confirmDialog({
        title: 'Delete All Fitness Data',
        message: 'Erase all daily steps, workouts, water logs, and body measurements?',
        confirmText: 'Delete All',
        confirmVariant: 'danger'
      });
      if (!ok) return;
      await Promise.all([
        DB.clearStore(DB.STORES.FITNESS_DAILY),
        DB.clearStore(DB.STORES.FITNESS_WORKOUTS),
        DB.clearStore(DB.STORES.FITNESS_MEASUREMENTS),
        DB.clearStore(DB.STORES.FITNESS_GOALS)
      ]);
      dailyMap.clear();
      workoutsCache = [];
      measurementsCache = [];
      goals = { ...DEFAULT_GOALS };
      Utils.showToast('All fitness records deleted', 'success');
      renderFitnessView();
    });
  }

  return {
    init,
    reload,
    renderFitnessView,
    getTodaySummary: () => getDayRecord()
  };
})();

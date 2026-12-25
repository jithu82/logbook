import { clearDraft, getAllGoals, getDraft, saveDraft, saveSession } from './db.js';
import { formatDuration, formatTime, formatTimer } from './time.js';

export function initSessionsPage({ confirmAction, onSessionsChanged }) {
  const idlePanel = document.getElementById('session-idle');
  const runningPanel = document.getElementById('session-running');
  const unsavedNotice = document.getElementById('session-unsaved-notice');
  const reopenSaveModalBtn = document.getElementById('reopen-save-modal-btn');

  const saveModal = document.getElementById('session-save-modal');
  const formPanel = document.getElementById('session-form');

  const startBtn = document.getElementById('start-btn');
  const stopBtn = document.getElementById('stop-btn');
  const breakBtn = document.getElementById('break-btn');
  const endBreakBtn = document.getElementById('end-break-btn');
  const interruptionBtn = document.getElementById('interruption-btn');
  const endInterruptionBtn = document.getElementById('end-interruption-btn');
  const statusPill = document.getElementById('running-status-pill');

  const timerDisplay = document.getElementById('timer-display');
  const timerStartedAt = document.getElementById('timer-started-at');

  const unsavedSummary = document.getElementById('unsaved-summary');
  const nameInput = document.getElementById('session-name');
  const nameError = document.getElementById('session-name-error');
  const goalSelect = document.getElementById('session-goal');
  const descInput = document.getElementById('session-description');
  const discardBtn = document.getElementById('discard-btn');

  let currentDraft = null;
  let timerInterval = null;

  function stopTimerLoop() {
    if (timerInterval !== null) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function updateTimerText() {
    if (!currentDraft || currentDraft.status !== 'running') return;
    timerDisplay.textContent = formatTimer(Date.now() - currentDraft.startTime);
  }

  async function populateGoalOptions(selectedGoalId = '') {
    const goals = await getAllGoals();
    goalSelect.innerHTML = '<option value="">None</option>';
    for (const g of goals) {
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = g.name;
      if (g.id === selectedGoalId) opt.selected = true;
      goalSelect.appendChild(opt);
    }
  }

  function updateRunningControls(mode) {
    if (mode === 'break') {
      statusPill.innerHTML = '<span class="live-dot is-break" aria-hidden="true"></span>On break';
      statusPill.className = 'live-pill is-break';
      breakBtn.hidden = true;
      endBreakBtn.hidden = false;
      interruptionBtn.hidden = false;
      endInterruptionBtn.hidden = true;
    } else if (mode === 'interruption') {
      statusPill.innerHTML = '<span class="live-dot is-interruption" aria-hidden="true"></span>Interrupted';
      statusPill.className = 'live-pill is-interruption';
      breakBtn.hidden = false;
      endBreakBtn.hidden = true;
      interruptionBtn.hidden = true;
      endInterruptionBtn.hidden = false;
    } else {
      statusPill.innerHTML = '<span class="live-dot" aria-hidden="true"></span>Session in progress';
      statusPill.className = 'live-pill';
      breakBtn.hidden = false;
      endBreakBtn.hidden = true;
      interruptionBtn.hidden = false;
      endInterruptionBtn.hidden = true;
    }
  }

  function renderIdle() {
    stopTimerLoop();
    currentDraft = null;
    idlePanel.hidden = false;
    runningPanel.hidden = true;
    unsavedNotice.hidden = true;
    if (saveModal.open) saveModal.close();
    nameError.hidden = true;
  }

  function renderRunning(draft) {
    stopTimerLoop();
    currentDraft = {
      ...draft,
      mode: draft.mode || 'work',
      segments: Array.isArray(draft.segments) ? draft.segments : [],
    };
    idlePanel.hidden = true;
    runningPanel.hidden = false;
    unsavedNotice.hidden = true;
    if (saveModal.open) saveModal.close();
    timerStartedAt.textContent = `Started at ${formatTime(currentDraft.startTime)}`;
    updateRunningControls(currentDraft.mode);
    updateTimerText();
    timerInterval = setInterval(updateTimerText, 250);
  }

  async function renderStopped(draft) {
    stopTimerLoop();
    currentDraft = {
      ...draft,
      segments: Array.isArray(draft.segments) ? draft.segments : [],
    };
    idlePanel.hidden = true;
    runningPanel.hidden = true;
    unsavedNotice.hidden = false;
    nameError.hidden = true;

    const duration = formatDuration(currentDraft.endTime - currentDraft.startTime);
    const breaksMs = currentDraft.segments
      .filter((s) => s.type === 'break')
      .reduce((sum, s) => sum + Math.max(0, (s.endTime ?? currentDraft.endTime) - s.startTime), 0);
    const interMs = currentDraft.segments
      .filter((s) => s.type === 'interruption')
      .reduce((sum, s) => sum + Math.max(0, (s.endTime ?? currentDraft.endTime) - s.startTime), 0);

    const parts = [`${formatTime(currentDraft.startTime)} – ${formatTime(currentDraft.endTime)} (${duration})`];
    if (breaksMs > 0) parts.push(`Break: ${formatDuration(breaksMs)}`);
    if (interMs > 0) parts.push(`Interruption: ${formatDuration(interMs)}`);
    unsavedSummary.textContent = parts.join(' · ');

    nameInput.value = currentDraft.name || '';
    descInput.value = currentDraft.description || '';
    await populateGoalOptions(currentDraft.goalId || '');

    if (!saveModal.open) {
      saveModal.showModal();
    }
    nameInput.focus();
  }

  function closeOpenSegment(segments, now) {
    return segments.map((seg) => (seg.endTime == null ? { ...seg, endTime: now } : seg));
  }

  async function switchMode(nextMode) {
    if (!currentDraft || currentDraft.status !== 'running') return;
    const now = Date.now();
    let segments = closeOpenSegment(currentDraft.segments || [], now);
    if (nextMode === 'break' || nextMode === 'interruption') {
      segments = [...segments, { type: nextMode, startTime: now, endTime: null }];
    }
    const updated = {
      ...currentDraft,
      mode: nextMode,
      segments,
    };
    await saveDraft(updated);
    currentDraft = updated;
    updateRunningControls(nextMode);
  }

  startBtn.addEventListener('click', async () => {
    if (currentDraft) return;
    const draft = {
      status: 'running',
      mode: 'work',
      startTime: Date.now(),
      segments: [],
    };
    await saveDraft(draft);
    renderRunning(draft);
  });

  breakBtn.addEventListener('click', () => switchMode('break'));
  endBreakBtn.addEventListener('click', () => switchMode('work'));
  interruptionBtn.addEventListener('click', () => switchMode('interruption'));
  endInterruptionBtn.addEventListener('click', () => switchMode('work'));

  stopBtn.addEventListener('click', async () => {
    if (!currentDraft || currentDraft.status !== 'running') return;
    const endTime = Date.now();
    const closedSegments = closeOpenSegment(currentDraft.segments || [], endTime);
    const draft = {
      status: 'stopped',
      startTime: currentDraft.startTime,
      endTime,
      segments: closedSegments,
      name: '',
      goalId: '',
      description: '',
    };
    await saveDraft(draft);
    await renderStopped(draft);
  });

  reopenSaveModalBtn.addEventListener('click', () => {
    if (currentDraft && currentDraft.status === 'stopped' && !saveModal.open) {
      saveModal.showModal();
      nameInput.focus();
    }
  });

  saveModal.addEventListener('cancel', (e) => {
    e.preventDefault();
  });

  async function persistFormInputs() {
    if (!currentDraft || currentDraft.status !== 'stopped') return;
    currentDraft = {
      ...currentDraft,
      name: nameInput.value,
      goalId: goalSelect.value,
      description: descInput.value,
    };
    await saveDraft(currentDraft);
  }

  nameInput.addEventListener('input', () => {
    if (nameInput.value.trim().length > 0) {
      nameError.hidden = true;
    }
    persistFormInputs();
  });

  goalSelect.addEventListener('change', () => {
    persistFormInputs();
  });

  descInput.addEventListener('input', () => {
    persistFormInputs();
  });

  formPanel.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentDraft || currentDraft.status !== 'stopped') return;

    const name = nameInput.value.trim();
    if (!name) {
      nameError.hidden = false;
      nameInput.focus();
      return;
    }

    const session = {
      id: crypto.randomUUID(),
      name,
      goalId: goalSelect.value || '',
      description: descInput.value.trim(),
      startTime: currentDraft.startTime,
      endTime: currentDraft.endTime,
      segments: currentDraft.segments || [],
    };

    await saveSession(session);
    await clearDraft();
    renderIdle();
    onSessionsChanged();
  });

  discardBtn.addEventListener('click', async () => {
    if (!currentDraft || currentDraft.status !== 'stopped') return;
    if (saveModal.open) saveModal.close();
    const confirmed = await confirmAction('Discard this unsaved session? This cannot be undone.');
    if (!confirmed) {
      if (currentDraft && currentDraft.status === 'stopped' && !saveModal.open) {
        saveModal.showModal();
      }
      return;
    }

    await clearDraft();
    renderIdle();
  });

  async function restore() {
    const draft = await getDraft();
    if (!draft) {
      renderIdle();
    } else if (draft.status === 'running') {
      renderRunning(draft);
    } else if (draft.status === 'stopped') {
      await renderStopped(draft);
    } else {
      renderIdle();
    }
  }

  return { restore, refreshGoals: () => populateGoalOptions(goalSelect.value) };
}

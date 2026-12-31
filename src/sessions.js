import {
  clearDraft,
  getAllGoals,
  getAllProjects,
  getDraft,
  getSessionCategories,
  saveDraft,
  saveSession,
  saveSessionCategories,
} from './db.js?v=11';
import { formatDuration, formatTime, formatTimer } from './time.js?v=11';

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
  const categorySelect = document.getElementById('session-category');
  const goalField = document.getElementById('session-goal-field');
  const goalSelect = document.getElementById('session-goal');
  const projectField = document.getElementById('session-project-field');
  const projectSelect = document.getElementById('session-project');
  const variablesField = document.getElementById('session-variables-field');
  const variablesList = document.getElementById('session-variables-list');
  const editCatBtn = document.getElementById('edit-session-categories-btn');
  const catEditorPanel = document.getElementById('session-categories-editor');
  const closeCatEditorBtn = document.getElementById('close-cat-editor-btn');
  const catEditList = document.getElementById('session-categories-edit-list');
  const newCatInput = document.getElementById('new-session-category-input');
  const addCatBtn = document.getElementById('add-session-category-btn');
  const descInput = document.getElementById('session-description');
  const discardBtn = document.getElementById('discard-btn');

  let currentDraft = null;
  let timerInterval = null;
  let goalsCache = [];
  let projectsCache = [];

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

  function isGoalsCategory(value) {
    return typeof value === 'string' && value.trim().toLowerCase() === 'goals';
  }

  function isProjectsCategory(value) {
    const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return normalized === 'projects' || normalized === 'project';
  }

  function getSelectedVariables() {
    return Array.from(variablesList.querySelectorAll('input[type="checkbox"]:checked')).map(
      (cb) => cb.value
    );
  }

  function renderVariablesOptions(selectedVars = []) {
    let vars = [];
    if (isGoalsCategory(categorySelect.value) && goalSelect.value) {
      const goal = goalsCache.find((g) => g.id === goalSelect.value);
      vars = Array.isArray(goal?.variables) ? goal.variables : [];
    } else if (isProjectsCategory(categorySelect.value) && projectSelect.value) {
      const project = projectsCache.find((p) => p.id === projectSelect.value);
      vars = Array.isArray(project?.variables) ? project.variables : [];
    }

    variablesList.innerHTML = '';
    if (vars.length === 0) {
      variablesField.hidden = true;
      return;
    }

    variablesField.hidden = false;
    const selectedSet = new Set(Array.isArray(selectedVars) ? selectedVars : []);
    for (const variable of vars) {
      const label = document.createElement('label');
      label.className = 'checkbox-row session-variable-chip';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = variable;
      cb.checked = selectedSet.has(variable);
      cb.addEventListener('change', () => {
        persistFormInputs();
      });
      const span = document.createElement('span');
      span.textContent = variable;
      label.append(cb, span);
      variablesList.appendChild(label);
    }
  }

  function syncCategoryDependentFields(selectedVars = getSelectedVariables()) {
    const showGoal = isGoalsCategory(categorySelect.value);
    goalField.hidden = !showGoal;
    if (!showGoal) {
      goalSelect.value = '';
    }

    const showProject = isProjectsCategory(categorySelect.value);
    projectField.hidden = !showProject;
    if (!showProject) {
      projectSelect.value = '';
    }

    renderVariablesOptions(selectedVars);
  }

  async function populateCategoryOptions(selectedCategory = '') {
    const categories = await getSessionCategories();
    categorySelect.innerHTML = '<option value="">Select a category</option>';
    let matched = false;
    for (const cat of categories) {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      if (cat === selectedCategory) {
        opt.selected = true;
        matched = true;
      }
      categorySelect.appendChild(opt);
    }
    if (selectedCategory && !matched) {
      const opt = document.createElement('option');
      opt.value = selectedCategory;
      opt.textContent = selectedCategory;
      opt.selected = true;
      categorySelect.appendChild(opt);
    }
    syncCategoryDependentFields();
  }

  async function renderCategoryEditor() {
    const categories = await getSessionCategories();
    catEditList.innerHTML = '';

    categories.forEach((cat, idx) => {
      const li = document.createElement('li');
      li.className = 'cat-editor-item';

      const input = document.createElement('input');
      input.type = 'text';
      input.value = cat;
      input.setAttribute('aria-label', `Category ${cat}`);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          input.blur();
        }
      });
      input.addEventListener('change', async () => {
        const trimmed = input.value.trim();
        if (!trimmed) {
          input.value = cat;
          return;
        }
        const list = await getSessionCategories();
        const prevSelected = categorySelect.value;
        const oldVal = list[idx];
        list[idx] = trimmed;
        await saveSessionCategories(list);
        await populateCategoryOptions(prevSelected === oldVal ? trimmed : prevSelected);
        await persistFormInputs();
        await renderCategoryEditor();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'todo-del-btn';
      delBtn.textContent = '×';
      delBtn.title = `Remove ${cat}`;
      delBtn.setAttribute('aria-label', `Remove ${cat}`);
      delBtn.addEventListener('click', async () => {
        const list = await getSessionCategories();
        const removed = list[idx];
        list.splice(idx, 1);
        await saveSessionCategories(list);
        const nextSelected = categorySelect.value === removed ? '' : categorySelect.value;
        await populateCategoryOptions(nextSelected);
        await persistFormInputs();
        await renderCategoryEditor();
      });

      li.append(input, delBtn);
      catEditList.appendChild(li);
    });
  }

  async function addNewCategory() {
    const name = newCatInput.value.trim();
    if (!name) return;
    const list = await getSessionCategories();
    if (!list.some((c) => c.toLowerCase() === name.toLowerCase())) {
      list.push(name);
      await saveSessionCategories(list);
    }
    newCatInput.value = '';
    await populateCategoryOptions(name);
    await persistFormInputs();
    await renderCategoryEditor();
  }

  async function populateGoalOptions(selectedGoalId = '') {
    goalsCache = await getAllGoals();
    goalSelect.innerHTML = '<option value="">None</option>';
    for (const g of goalsCache) {
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = g.name;
      if (g.id === selectedGoalId) opt.selected = true;
      goalSelect.appendChild(opt);
    }
  }

  async function populateProjectOptions(selectedProjectId = '') {
    projectsCache = await getAllProjects();
    projectSelect.innerHTML = '<option value="">None</option>';
    for (const p of projectsCache) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      if (p.id === selectedProjectId) opt.selected = true;
      projectSelect.appendChild(opt);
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
    catEditorPanel.hidden = true;
    newCatInput.value = '';
    await populateCategoryOptions(currentDraft.category || '');
    await Promise.all([
      populateGoalOptions(currentDraft.goalId || ''),
      populateProjectOptions(currentDraft.projectId || ''),
    ]);
    syncCategoryDependentFields(currentDraft.variables || []);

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
      category: '',
      goalId: '',
      projectId: '',
      variables: [],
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
    const category = categorySelect.value;
    currentDraft = {
      ...currentDraft,
      name: nameInput.value,
      category,
      goalId: isGoalsCategory(category) ? goalSelect.value : '',
      projectId: isProjectsCategory(category) ? projectSelect.value : '',
      variables:
        isGoalsCategory(category) || isProjectsCategory(category) ? getSelectedVariables() : [],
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

  categorySelect.addEventListener('change', () => {
    syncCategoryDependentFields();
    persistFormInputs();
  });

  editCatBtn.addEventListener('click', async () => {
    const willOpen = catEditorPanel.hidden;
    catEditorPanel.hidden = !willOpen;
    if (willOpen) {
      await renderCategoryEditor();
      newCatInput.focus();
    }
  });

  closeCatEditorBtn.addEventListener('click', () => {
    catEditorPanel.hidden = true;
  });

  addCatBtn.addEventListener('click', addNewCategory);
  newCatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addNewCategory();
    }
  });

  goalSelect.addEventListener('change', () => {
    renderVariablesOptions([]);
    persistFormInputs();
  });

  projectSelect.addEventListener('change', () => {
    renderVariablesOptions([]);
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

    const category = categorySelect.value || '';
    const session = {
      id: crypto.randomUUID(),
      name,
      category,
      goalId: isGoalsCategory(category) ? (goalSelect.value || '') : '',
      projectId: isProjectsCategory(category) ? (projectSelect.value || '') : '',
      variables:
        isGoalsCategory(category) || isProjectsCategory(category) ? getSelectedVariables() : [],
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

  return {
    restore,
    refreshGoals: async () => {
      const selected = getSelectedVariables();
      await populateGoalOptions(goalSelect.value);
      renderVariablesOptions(selected);
    },
    refreshProjects: async () => {
      const selected = getSelectedVariables();
      await populateProjectOptions(projectSelect.value);
      renderVariablesOptions(selected);
    },
  };
}

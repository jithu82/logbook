import {
  deleteGoal,
  deleteNote,
  deleteProject,
  deleteTodo,
  getAllCategories,
  getAllGoals,
  getAllNotes,
  getAllProjects,
  getAllSessions,
  getAllTodos,
  saveCategory,
  saveGoal,
  saveNote,
  saveProject,
  saveTodo,
  toggleGoalCurrent,
} from './db.js?v=11';
import { formatDuration } from './time.js?v=11';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function initDashboard({ confirmAction, onGoalsChanged, onProjectsChanged }) {
  const goalsTree = document.getElementById('goals-tree');
  const projectsList = document.getElementById('projects-list');
  const addGoalBtn = document.getElementById('add-goal-btn');
  const addCategoryBtn = document.getElementById('add-category-btn');
  const addProjectBtn = document.getElementById('add-project-btn');
  const sidebarAddCategoryBtn = document.getElementById('sidebar-add-category-btn');
  const sidebarAddProjectBtn = document.getElementById('sidebar-add-project-btn');

  const expandedCategoryIds = new Set();

  const statsList = document.getElementById('current-goals-stats');
  const todoForm = document.getElementById('todo-form');
  const todoInput = document.getElementById('todo-input');
  const todoList = document.getElementById('todo-list');

  // Home Dashboard vs Note Editor
  const dashboardCards = document.getElementById('home-dashboard-cards');
  const noteEditorView = document.getElementById('note-editor-view');
  const noteBreadcrumbs = document.getElementById('note-breadcrumbs');
  const noteBackHomeBtn = document.getElementById('note-back-home-btn');
  const goalSettingsWrap = document.getElementById('goal-settings-wrap');
  const goalSettingsBtn = document.getElementById('goal-settings-btn');
  const goalSettingsMenu = document.getElementById('goal-settings-menu');
  const goalSettingActive = document.getElementById('goal-setting-active');
  const goalSettingActiveLabel = document.getElementById('goal-setting-active-label');
  const goalSettingTestingRow = document.getElementById('goal-setting-testing-row');
  const goalSettingTesting = document.getElementById('goal-setting-testing');
  const goalVariablesList = document.getElementById('goal-variables-list');
  const goalVariableInput = document.getElementById('goal-variable-input');
  const goalVariableAddBtn = document.getElementById('goal-variable-add-btn');
  const noteTitleInput = document.getElementById('note-title-input');
  const noteBodyInput = document.getElementById('note-body-input');
  const addSubnoteBtn = document.getElementById('add-subnote-btn');
  const subnotesList = document.getElementById('subnotes-list');

  let noteStack = []; // [{ kind: 'goal' | 'note', id: string }]

  // Category Modal
  const catModal = document.getElementById('category-modal');
  const catForm = document.getElementById('category-form');
  const catNameInput = document.getElementById('category-name-input');
  const catNameError = document.getElementById('category-name-error');
  const catCloseBtn = document.getElementById('category-close-btn');
  const catCancelBtn = document.getElementById('category-cancel-btn');

  // Goal Modal
  const goalModal = document.getElementById('goal-modal');
  const goalForm = document.getElementById('goal-form');
  const goalNameInput = document.getElementById('goal-name-input');
  const goalNameError = document.getElementById('goal-name-error');
  const goalCategoriesList = document.getElementById('goal-categories-list');
  const goalCurrentInput = document.getElementById('goal-current-input');
  const goalCloseBtn = document.getElementById('goal-close-btn');
  const goalCancelBtn = document.getElementById('goal-cancel-btn');

  // Project Modal
  const projectModal = document.getElementById('project-modal');
  const projectForm = document.getElementById('project-form');
  const projectNameInput = document.getElementById('project-name-input');
  const projectNameError = document.getElementById('project-name-error');
  const projectCloseBtn = document.getElementById('project-close-btn');
  const projectCancelBtn = document.getElementById('project-cancel-btn');

  function openCategoryModal() {
    catNameInput.value = '';
    catNameError.hidden = true;
    catModal.showModal();
    catNameInput.focus();
  }

  function closeCategoryModal() {
    if (catModal.open) catModal.close();
  }

  addCategoryBtn.addEventListener('click', openCategoryModal);
  sidebarAddCategoryBtn.addEventListener('click', openCategoryModal);
  catCloseBtn.addEventListener('click', closeCategoryModal);
  catCancelBtn.addEventListener('click', closeCategoryModal);
  catModal.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeCategoryModal();
  });

  catForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = catNameInput.value.trim();
    if (!name) {
      catNameError.hidden = false;
      catNameInput.focus();
      return;
    }
    await saveCategory({
      id: crypto.randomUUID(),
      name,
      createdAt: Date.now(),
    });
    closeCategoryModal();
    await render();
  });

  async function openGoalModal(preselectedCategoryId = null) {
    const categories = await getAllCategories();
    goalNameInput.value = '';
    goalNameError.hidden = true;
    goalCurrentInput.checked = false;
    goalCategoriesList.innerHTML = '';

    if (categories.length === 0) {
      const hint = document.createElement('p');
      hint.className = 'empty-hint';
      hint.textContent = 'No categories yet. You can still add a goal or create a category first.';
      goalCategoriesList.appendChild(hint);
    } else {
      for (const cat of categories) {
        const label = document.createElement('label');
        label.className = 'checkbox-row';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = cat.id;
        cb.checked = cat.id === preselectedCategoryId;
        const span = document.createElement('span');
        span.textContent = cat.name;
        label.append(cb, span);
        goalCategoriesList.appendChild(label);
      }
    }

    goalModal.showModal();
    goalNameInput.focus();
  }

  function closeGoalModal() {
    if (goalModal.open) goalModal.close();
  }

  addGoalBtn.addEventListener('click', () => openGoalModal(null));
  goalCloseBtn.addEventListener('click', closeGoalModal);
  goalCancelBtn.addEventListener('click', closeGoalModal);
  goalModal.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeGoalModal();
  });

  goalForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = goalNameInput.value.trim();
    if (!name) {
      goalNameError.textContent = 'Please enter a goal name.';
      goalNameError.hidden = false;
      goalNameInput.focus();
      return;
    }

    const existingGoals = await getAllGoals();
    if (existingGoals.some((g) => g.name.trim().toLowerCase() === name.toLowerCase())) {
      goalNameError.textContent = 'A goal with this name already exists.';
      goalNameError.hidden = false;
      goalNameInput.focus();
      return;
    }

    const checkedBoxes = goalCategoriesList.querySelectorAll('input[type="checkbox"]:checked');
    const categoryIds = Array.from(checkedBoxes).map((cb) => cb.value);

    await saveGoal({
      id: crypto.randomUUID(),
      name,
      content: '',
      categoryIds,
      isCurrent: goalCurrentInput.checked,
      requiresTesting: false,
      variables: [],
      createdAt: Date.now(),
    });
    for (const cid of categoryIds) {
      expandedCategoryIds.add(cid);
    }
    closeGoalModal();
    await render();
    onGoalsChanged();
  });

  function openProjectModal() {
    projectNameInput.value = '';
    projectNameError.hidden = true;
    projectModal.showModal();
    projectNameInput.focus();
  }

  function closeProjectModal() {
    if (projectModal.open) projectModal.close();
  }

  addProjectBtn.addEventListener('click', openProjectModal);
  sidebarAddProjectBtn.addEventListener('click', openProjectModal);
  projectCloseBtn.addEventListener('click', closeProjectModal);
  projectCancelBtn.addEventListener('click', closeProjectModal);
  projectModal.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeProjectModal();
  });

  projectForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = projectNameInput.value.trim();
    if (!name) {
      projectNameError.textContent = 'Please enter a project name.';
      projectNameError.hidden = false;
      projectNameInput.focus();
      return;
    }

    const existingProjects = await getAllProjects();
    if (existingProjects.some((p) => p.name.trim().toLowerCase() === name.toLowerCase())) {
      projectNameError.textContent = 'A project with this name already exists.';
      projectNameError.hidden = false;
      projectNameInput.focus();
      return;
    }

    await saveProject({
      id: crypto.randomUUID(),
      name,
      content: '',
      isActive: false,
      variables: [],
      createdAt: Date.now(),
    });
    closeProjectModal();
    await renderProjectsList();
    if (onProjectsChanged) onProjectsChanged();
  });

  todoForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = todoInput.value.trim();
    if (!text) return;
    await saveTodo({
      id: crypto.randomUUID(),
      text,
      done: false,
      createdAt: Date.now(),
    });
    todoInput.value = '';
    await renderTodos();
  });

  function closeGoalSettingsMenu() {
    goalSettingsMenu.hidden = true;
    goalSettingsBtn.setAttribute('aria-expanded', 'false');
  }

  function closeNoteEditor() {
    noteStack = [];
    closeGoalSettingsMenu();
    goalSettingsWrap.hidden = true;
    noteEditorView.hidden = true;
    dashboardCards.hidden = false;
    renderGoalsTree();
    renderProjectsList();
  }

  noteBackHomeBtn.addEventListener('click', closeNoteEditor);

  goalSettingsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const nextOpen = goalSettingsMenu.hidden;
    goalSettingsMenu.hidden = !nextOpen;
    goalSettingsBtn.setAttribute('aria-expanded', String(nextOpen));
  });

  document.addEventListener('click', (e) => {
    if (!goalSettingsMenu.hidden && !e.target.closest('#goal-settings-wrap')) {
      closeGoalSettingsMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !goalSettingsMenu.hidden) {
      closeGoalSettingsMenu();
      goalSettingsBtn.focus();
    }
  });

  async function getTopEntity() {
    if (noteStack.length === 0) return null;
    const top = noteStack[noteStack.length - 1];
    if (top.kind === 'goal') {
      const goals = await getAllGoals();
      const item = goals.find((g) => g.id === top.id);
      return item ? { kind: 'goal', item } : null;
    }
    if (top.kind === 'project') {
      const projects = await getAllProjects();
      const item = projects.find((p) => p.id === top.id);
      return item ? { kind: 'project', item } : null;
    }
    return null;
  }

  async function updateCurrentEntitySetting(patch) {
    const entity = await getTopEntity();
    if (!entity) return null;
    const updated = { ...entity.item, ...patch };
    if (entity.kind === 'goal') {
      await saveGoal(updated);
    } else {
      await saveProject(updated);
    }
    return { kind: entity.kind, item: updated };
  }

  function renderVariablesList(variables = []) {
    const list = Array.isArray(variables) ? variables : [];
    goalVariablesList.innerHTML = '';

    if (list.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'goal-variable-empty';
      empty.textContent = 'No variables defined.';
      goalVariablesList.appendChild(empty);
      return;
    }

    list.forEach((variable, idx) => {
      const li = document.createElement('li');
      li.className = 'goal-variable-item';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'goal-variable-name';
      nameSpan.textContent = variable;

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'todo-del-btn';
      delBtn.textContent = '×';
      delBtn.title = `Remove ${variable}`;
      delBtn.setAttribute('aria-label', `Remove ${variable}`);
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const entity = await getTopEntity();
        if (!entity) return;
        const currentVars = Array.isArray(entity.item.variables) ? [...entity.item.variables] : [];
        currentVars.splice(idx, 1);
        await updateCurrentEntitySetting({ variables: currentVars });
        renderVariablesList(currentVars);
        if (entity.kind === 'goal') onGoalsChanged();
        else if (onProjectsChanged) onProjectsChanged();
      });

      li.append(nameSpan, delBtn);
      goalVariablesList.appendChild(li);
    });
  }

  async function addVariableToCurrentEntity() {
    const name = goalVariableInput.value.trim();
    if (!name) return;
    const entity = await getTopEntity();
    if (!entity) return;
    const currentVars = Array.isArray(entity.item.variables) ? [...entity.item.variables] : [];
    if (!currentVars.some((v) => v.toLowerCase() === name.toLowerCase())) {
      currentVars.push(name);
      await updateCurrentEntitySetting({ variables: currentVars });
      if (entity.kind === 'goal') onGoalsChanged();
      else if (onProjectsChanged) onProjectsChanged();
    }
    goalVariableInput.value = '';
    renderVariablesList(currentVars);
    goalVariableInput.focus();
  }

  goalVariableAddBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    addVariableToCurrentEntity();
  });

  goalVariableInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      addVariableToCurrentEntity();
    }
  });

  goalSettingActive.addEventListener('change', async () => {
    const entity = await getTopEntity();
    if (!entity) return;
    if (entity.kind === 'goal') {
      await updateCurrentEntitySetting({ isCurrent: goalSettingActive.checked });
      await renderGoalsTree();
      await renderStats();
      onGoalsChanged();
    } else {
      await updateCurrentEntitySetting({ isActive: goalSettingActive.checked });
      await renderProjectsList();
      if (onProjectsChanged) onProjectsChanged();
    }
  });

  goalSettingTesting.addEventListener('change', async () => {
    await updateCurrentEntitySetting({ requiresTesting: goalSettingTesting.checked });
  });

  async function openGoalNote(goalId) {
    noteStack = [{ kind: 'goal', id: goalId }];
    await renderNoteEditor();
    await renderGoalsTree();
    await renderProjectsList();
  }

  async function openProjectNote(projectId) {
    noteStack = [{ kind: 'project', id: projectId }];
    await renderNoteEditor();
    await renderGoalsTree();
    await renderProjectsList();
  }

  async function renderNoteEditor() {
    if (noteStack.length === 0) {
      noteEditorView.hidden = true;
      dashboardCards.hidden = false;
      return;
    }

    const [goals, projects, notes] = await Promise.all([getAllGoals(), getAllProjects(), getAllNotes()]);
    const goalMap = new Map(goals.map((g) => [g.id, g]));
    const projectMap = new Map(projects.map((p) => [p.id, p]));
    const noteMap = new Map(notes.map((n) => [n.id, n]));

    // Validate stack
    const validStack = [];
    for (const entry of noteStack) {
      const obj =
        entry.kind === 'goal'
          ? goalMap.get(entry.id)
          : entry.kind === 'project'
            ? projectMap.get(entry.id)
            : noteMap.get(entry.id);
      if (!obj) break;
      validStack.push({ ...entry, obj });
    }

    if (validStack.length === 0) {
      closeNoteEditor();
      return;
    }
    noteStack = validStack.map(({ kind, id }) => ({ kind, id }));

    dashboardCards.hidden = true;
    noteEditorView.hidden = false;

    const current = validStack[validStack.length - 1];
    const currentId = current.id;

    closeGoalSettingsMenu();
    if (current.kind === 'goal') {
      goalSettingsWrap.hidden = false;
      goalSettingsBtn.setAttribute('aria-label', 'Goal settings');
      goalSettingsBtn.title = 'Goal settings';
      goalSettingActiveLabel.textContent = 'Active goal';
      goalSettingActive.checked = Boolean(current.obj.isCurrent);
      goalSettingTestingRow.hidden = false;
      goalSettingTesting.checked = Boolean(current.obj.requiresTesting);
      goalVariableInput.value = '';
      renderVariablesList(current.obj.variables);
    } else if (current.kind === 'project') {
      goalSettingsWrap.hidden = false;
      goalSettingsBtn.setAttribute('aria-label', 'Project settings');
      goalSettingsBtn.title = 'Project settings';
      goalSettingActiveLabel.textContent = 'Active project';
      goalSettingActive.checked = Boolean(current.obj.isActive);
      goalSettingTestingRow.hidden = true;
      goalVariableInput.value = '';
      renderVariablesList(current.obj.variables);
    } else {
      goalSettingsWrap.hidden = true;
    }

    // Breadcrumbs
    noteBreadcrumbs.innerHTML = '';
    const homeCrumb = document.createElement('button');
    homeCrumb.type = 'button';
    homeCrumb.className = 'note-crumb-btn';
    homeCrumb.textContent = 'Home';
    homeCrumb.addEventListener('click', closeNoteEditor);
    noteBreadcrumbs.appendChild(homeCrumb);

    validStack.forEach((entry, idx) => {
      const sep = document.createElement('span');
      sep.className = 'note-crumb-sep';
      sep.textContent = '›';
      noteBreadcrumbs.appendChild(sep);

      const crumb = document.createElement('button');
      crumb.type = 'button';
      crumb.className = 'note-crumb-btn';
      if (idx === validStack.length - 1) crumb.classList.add('is-current');
      crumb.textContent =
        entry.kind === 'goal' || entry.kind === 'project'
          ? entry.obj.name
          : entry.obj.title || 'Untitled';
      crumb.addEventListener('click', async () => {
        noteStack = noteStack.slice(0, idx + 1);
        await renderNoteEditor();
      });
      noteBreadcrumbs.appendChild(crumb);
    });

    noteTitleInput.value =
      current.kind === 'goal' || current.kind === 'project'
        ? current.obj.name
        : current.obj.title || '';
    noteBodyInput.value = current.obj.content || '';

    // Sub-notes inside this note
    const children = notes.filter((n) => n.parentId === currentId);
    subnotesList.innerHTML = '';
    if (children.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'subnote-empty';
      empty.textContent = 'No notes inside yet. Click + to add one.';
      subnotesList.appendChild(empty);
    } else {
      for (const child of children) {
        const li = document.createElement('li');
        li.className = 'subnote-row';

        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'subnote-open-btn';
        openBtn.innerHTML = '<span aria-hidden="true">📄</span>';
        const titleSpan = document.createElement('span');
        titleSpan.textContent = child.title || 'Untitled';
        openBtn.appendChild(titleSpan);
        openBtn.addEventListener('click', async () => {
          noteStack.push({ kind: 'note', id: child.id });
          await renderNoteEditor();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'todo-del-btn habit-ev-del';
        delBtn.textContent = '×';
        delBtn.title = 'Delete note';
        delBtn.setAttribute('aria-label', 'Delete note');
        delBtn.addEventListener('click', async () => {
          await deleteNote(child.id);
          await renderNoteEditor();
        });

        li.append(openBtn, delBtn);
        subnotesList.appendChild(li);
      }
    }
  }

  async function saveCurrentNoteEdits() {
    if (noteStack.length === 0) return;
    const top = noteStack[noteStack.length - 1];
    if (top.kind === 'goal') {
      const goals = await getAllGoals();
      const g = goals.find((item) => item.id === top.id);
      if (!g) return;
      const candidateName = noteTitleInput.value.trim();
      const isDuplicate =
        candidateName &&
        goals.some(
          (item) => item.id !== g.id && item.name.trim().toLowerCase() === candidateName.toLowerCase()
        );
      const newName = !candidateName || isDuplicate ? g.name : candidateName;
      await saveGoal({ ...g, name: newName, content: noteBodyInput.value });
      await renderGoalsTree();
      await renderStats();
      onGoalsChanged();
    } else if (top.kind === 'project') {
      const projects = await getAllProjects();
      const p = projects.find((item) => item.id === top.id);
      if (!p) return;
      const candidateName = noteTitleInput.value.trim();
      const isDuplicate =
        candidateName &&
        projects.some(
          (item) => item.id !== p.id && item.name.trim().toLowerCase() === candidateName.toLowerCase()
        );
      const newName = !candidateName || isDuplicate ? p.name : candidateName;
      await saveProject({ ...p, name: newName, content: noteBodyInput.value });
      await renderProjectsList();
      if (onProjectsChanged) onProjectsChanged();
    } else {
      const notes = await getAllNotes();
      const n = notes.find((item) => item.id === top.id);
      if (!n) return;
      await saveNote({
        ...n,
        title: noteTitleInput.value.trim() || 'Untitled',
        content: noteBodyInput.value,
      });
    }
    const lastCrumb = noteBreadcrumbs.querySelector('.note-crumb-btn.is-current');
    if (lastCrumb) {
      lastCrumb.textContent = noteTitleInput.value.trim() || 'Untitled';
    }
  }

  noteTitleInput.addEventListener('input', saveCurrentNoteEdits);
  noteBodyInput.addEventListener('input', saveCurrentNoteEdits);

  addSubnoteBtn.addEventListener('click', async () => {
    if (noteStack.length === 0) return;
    const parent = noteStack[noteStack.length - 1];
    const newNote = {
      id: crypto.randomUUID(),
      parentId: parent.id,
      title: 'Untitled',
      content: '',
      createdAt: Date.now(),
    };
    await saveNote(newNote);
    noteStack.push({ kind: 'note', id: newNote.id });
    await renderNoteEditor();
    noteTitleInput.focus();
    noteTitleInput.select();
  });

  async function renderGoalsTree() {
    const [categories, goals] = await Promise.all([getAllCategories(), getAllGoals()]);
    goalsTree.innerHTML = '';

    if (categories.length === 0 && goals.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'sidebar-empty';
      empty.textContent = 'Add a category or goal below.';
      goalsTree.appendChild(empty);
      return;
    }

    const activeGoalId = noteStack.length > 0 && noteStack[0].kind === 'goal' ? noteStack[0].id : null;

    function createGoalRow(goal) {
      const item = document.createElement('div');
      item.className = 'goal-item';
      if (goal.id === activeGoalId) item.classList.add('is-open');

      const nameSpan = document.createElement('span');
      nameSpan.className = 'goal-item-name';
      nameSpan.textContent = goal.name;

      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'goal-item-actions';

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'goal-pin-btn';
      if (goal.isCurrent) pinBtn.classList.add('is-active');
      pinBtn.title = goal.isCurrent ? 'Remove from current goals' : 'Mark as current goal';
      pinBtn.setAttribute('aria-label', pinBtn.title);
      pinBtn.textContent = goal.isCurrent ? '★' : '☆';
      pinBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await toggleGoalCurrent(goal.id);
        if (noteStack.length === 1 && noteStack[0].kind === 'goal' && noteStack[0].id === goal.id) {
          goalSettingActive.checked = !goal.isCurrent;
        }
        await render();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'sidebar-del-btn';
      delBtn.textContent = '×';
      delBtn.title = `Delete ${goal.name}`;
      delBtn.setAttribute('aria-label', `Delete ${goal.name}`);
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const confirmed = confirmAction
          ? await confirmAction(`Delete goal "${goal.name}"?`)
          : true;
        if (!confirmed) return;
        await deleteGoal(goal.id);
        if (noteStack.length > 0 && noteStack[0].kind === 'goal' && noteStack[0].id === goal.id) {
          closeNoteEditor();
        }
        await render();
        onGoalsChanged();
      });

      actionsWrap.append(pinBtn, delBtn);
      item.addEventListener('click', () => openGoalNote(goal.id));
      item.append(nameSpan, actionsWrap);
      return item;
    }

    for (const cat of categories) {
      const group = document.createElement('div');
      group.className = 'goal-category-group';

      const isExpanded = expandedCategoryIds.has(cat.id);

      const row = document.createElement('div');
      row.className = 'category-row';
      row.setAttribute('role', 'button');
      row.tabIndex = 0;
      row.setAttribute('aria-expanded', String(isExpanded));

      const leftGroup = document.createElement('div');
      leftGroup.className = 'category-left';

      const expandBtn = document.createElement('span');
      expandBtn.className = 'category-expand-btn';
      if (isExpanded) expandBtn.classList.add('is-expanded');
      expandBtn.textContent = '▾';
      expandBtn.setAttribute('aria-hidden', 'true');

      const title = document.createElement('span');
      title.className = 'category-name';
      title.textContent = cat.name;

      leftGroup.append(expandBtn, title);

      const plusBtn = document.createElement('button');
      plusBtn.type = 'button';
      plusBtn.className = 'category-add-btn';
      plusBtn.textContent = '+';
      plusBtn.title = `Add goal to ${cat.name}`;
      plusBtn.setAttribute('aria-label', `Add goal to ${cat.name}`);
      plusBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openGoalModal(cat.id);
      });

      function toggleCategory() {
        if (expandedCategoryIds.has(cat.id)) {
          expandedCategoryIds.delete(cat.id);
        } else {
          expandedCategoryIds.add(cat.id);
        }
        renderGoalsTree();
      }

      row.addEventListener('click', toggleCategory);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleCategory();
        }
      });

      row.append(leftGroup, plusBtn);
      group.appendChild(row);

      const catGoals = goals.filter((g) => Array.isArray(g.categoryIds) && g.categoryIds.includes(cat.id));
      if (isExpanded && catGoals.length > 0) {
        const list = document.createElement('div');
        list.className = 'category-goals';
        for (const g of catGoals) {
          list.appendChild(createGoalRow(g));
        }
        group.appendChild(list);
      }

      goalsTree.appendChild(group);
    }

    const uncategorized = goals.filter((g) => !Array.isArray(g.categoryIds) || g.categoryIds.length === 0);
    if (uncategorized.length > 0) {
      const group = document.createElement('div');
      group.className = 'goal-category-group';
      const row = document.createElement('div');
      row.className = 'category-row';
      const title = document.createElement('span');
      title.className = 'category-name';
      title.textContent = 'General';
      row.appendChild(title);
      group.appendChild(row);

      const list = document.createElement('div');
      list.className = 'category-goals';
      for (const g of uncategorized) {
        list.appendChild(createGoalRow(g));
      }
      group.appendChild(list);
      goalsTree.appendChild(group);
    }
  }

  async function renderStats() {
    const [goals, sessions] = await Promise.all([getAllGoals(), getAllSessions()]);
    const currentGoals = goals.filter((g) => g.isCurrent);
    statsList.innerHTML = '';

    if (currentGoals.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'stats-empty';
      empty.textContent = 'Star (☆) any goal in the sidebar to track it here.';
      statsList.appendChild(empty);
      return;
    }

    const cutoff = Date.now() - SEVEN_DAYS_MS;
    const recentSessions = sessions.filter((s) => s.endTime >= cutoff);

    for (const goal of currentGoals) {
      let totalMs = 0;
      const goalNameLower = goal.name.trim().toLowerCase();
      for (const s of recentSessions) {
        const matchesId = s.goalId && s.goalId === goal.id;
        const matchesName = !s.goalId && s.name.trim().toLowerCase() === goalNameLower;
        if (matchesId || matchesName) {
          totalMs += Math.max(0, s.endTime - s.startTime);
        }
      }

      const li = document.createElement('li');
      li.className = 'stats-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'stats-goal-name';
      nameEl.textContent = goal.name;

      const timeEl = document.createElement('span');
      timeEl.className = 'stats-goal-time';
      timeEl.textContent = totalMs > 0 ? formatDuration(totalMs) : '0m';

      li.append(nameEl, timeEl);
      statsList.appendChild(li);
    }
  }

  async function renderTodos() {
    const todos = await getAllTodos();
    todoList.innerHTML = '';

    if (todos.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'todo-empty';
      empty.textContent = 'No tasks yet.';
      todoList.appendChild(empty);
      return;
    }

    for (const todo of todos) {
      const li = document.createElement('li');
      li.className = 'todo-item';
      if (todo.done) li.classList.add('is-done');

      const label = document.createElement('label');
      label.className = 'todo-label';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Boolean(todo.done);
      cb.addEventListener('change', async () => {
        await saveTodo({ ...todo, done: cb.checked });
        await renderTodos();
      });

      const textSpan = document.createElement('span');
      textSpan.className = 'todo-text';
      textSpan.textContent = todo.text;

      label.append(cb, textSpan);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'todo-del-btn';
      delBtn.textContent = '×';
      delBtn.title = 'Delete task';
      delBtn.setAttribute('aria-label', 'Delete task');
      delBtn.addEventListener('click', async () => {
        await deleteTodo(todo.id);
        await renderTodos();
      });

      li.append(label, delBtn);
      todoList.appendChild(li);
    }
  }

  async function renderProjectsList() {
    const projects = await getAllProjects();
    projectsList.innerHTML = '';

    if (projects.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'sidebar-empty';
      empty.textContent = 'Add a project below.';
      projectsList.appendChild(empty);
      return;
    }

    const activeProjectId = noteStack.length > 0 && noteStack[0].kind === 'project' ? noteStack[0].id : null;

    for (const project of projects) {
      const item = document.createElement('div');
      item.className = 'project-item';
      if (project.id === activeProjectId) item.classList.add('is-open');

      const nameSpan = document.createElement('span');
      nameSpan.className = 'project-item-name';
      nameSpan.textContent = project.name;

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'sidebar-del-btn';
      delBtn.textContent = '×';
      delBtn.title = `Delete ${project.name}`;
      delBtn.setAttribute('aria-label', `Delete ${project.name}`);
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const confirmed = confirmAction
          ? await confirmAction(`Delete project "${project.name}"?`)
          : true;
        if (!confirmed) return;
        await deleteProject(project.id);
        if (noteStack.length > 0 && noteStack[0].kind === 'project' && noteStack[0].id === project.id) {
          closeNoteEditor();
        }
        await renderProjectsList();
        if (onProjectsChanged) onProjectsChanged();
      });

      item.addEventListener('click', () => openProjectNote(project.id));
      item.append(nameSpan, delBtn);
      projectsList.appendChild(item);
    }
  }

  async function render() {
    await Promise.all([renderGoalsTree(), renderProjectsList(), renderStats(), renderTodos()]);
  }

  return { render, renderStats, closeNoteEditor };
}

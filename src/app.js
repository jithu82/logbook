import { initCalendarPage } from './calendar.js?v=11';
import {
  clearCache,
  getCurrentUser,
  getThemePreference,
  loginAccount,
  logoutAccount,
  preloadAllData,
  registerAccount,
  saveThemePreference,
} from './db.js?v=11';
import { initDashboard } from './goals.js?v=11';
import { initHabitsPage } from './habits.js?v=11';
import { initSchedulePage } from './schedule.js?v=11';
import { initSessionsPage } from './sessions.js?v=11';
import { initClockPicker } from './timepicker.js?v=11';

const brandHomeBtn = document.getElementById('brand-home-btn');

const navButtons = document.querySelectorAll('.bottom-nav-btn');
const viewHome = document.getElementById('view-home');
const viewCalendar = document.getElementById('view-calendar');
const viewSchedule = document.getElementById('view-schedule');
const viewHabits = document.getElementById('view-habits');

const profileBtn = document.getElementById('profile-btn');
const profileMenu = document.getElementById('profile-menu');
const profileUsername = document.getElementById('profile-username');
const logoutBtn = document.getElementById('logout-btn');
const themeToggle = document.getElementById('theme-toggle');

const authView = document.getElementById('auth-view');
const appShell = document.getElementById('app-shell');
const authTabLogin = document.getElementById('auth-tab-login');
const authTabRegister = document.getElementById('auth-tab-register');
const authFeedback = document.getElementById('auth-feedback');
const loginForm = document.getElementById('login-form');
const loginUsernameInput = document.getElementById('login-username');
const loginPasswordInput = document.getElementById('login-password');
const loginSubmitBtn = document.getElementById('login-submit-btn');
const registerForm = document.getElementById('register-form');
const registerUsernameInput = document.getElementById('register-username');
const registerPasswordInput = document.getElementById('register-password');
const registerConfirmInput = document.getElementById('register-confirm-password');
const registerSubmitBtn = document.getElementById('register-submit-btn');
const goToRegisterBtn = document.getElementById('go-to-register-btn');
const goToLoginBtn = document.getElementById('go-to-login-btn');

const confirmDialog = document.getElementById('confirm-dialog');
const confirmMessage = document.getElementById('confirm-message');
const confirmOk = document.getElementById('confirm-ok');
const confirmCancel = document.getElementById('confirm-cancel');

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  themeToggle.setAttribute('aria-checked', String(isDark));
}

profileBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const nextOpen = profileMenu.hidden;
  profileMenu.hidden = !nextOpen;
  profileBtn.setAttribute('aria-expanded', String(nextOpen));
});

document.addEventListener('click', (e) => {
  if (!profileMenu.hidden && !profileMenu.contains(e.target) && !profileBtn.contains(e.target)) {
    profileMenu.hidden = true;
    profileBtn.setAttribute('aria-expanded', 'false');
  }
});

themeToggle.addEventListener('click', async () => {
  const isCurrentlyDark = document.documentElement.dataset.theme === 'dark';
  const nextTheme = isCurrentlyDark ? 'light' : 'dark';
  applyTheme(nextTheme);
  await saveThemePreference(nextTheme);
});

function confirmAction(message) {
  return new Promise((resolve) => {
    confirmMessage.textContent = message;

    function cleanup(result) {
      confirmOk.removeEventListener('click', onOk);
      confirmCancel.removeEventListener('click', onCancel);
      confirmDialog.removeEventListener('cancel', onCancel);
      if (confirmDialog.open) {
        confirmDialog.close();
      }
      resolve(result);
    }

    function onOk() {
      cleanup(true);
    }

    function onCancel(e) {
      if (e) e.preventDefault();
      cleanup(false);
    }

    confirmOk.addEventListener('click', onOk);
    confirmCancel.addEventListener('click', onCancel);
    confirmDialog.addEventListener('cancel', onCancel);

    confirmDialog.showModal();
  });
}

let dashboard = null;
let habitsPage = null;

const { pickTime } = initClockPicker();
const calendarPage = initCalendarPage({ confirmAction, pickTime });
const schedulePage = initSchedulePage({ confirmAction, pickTime });
const sessionsPage = initSessionsPage({
  confirmAction,
  onSessionsChanged: () => {
    if (dashboard) dashboard.renderStats();
    if (!viewCalendar.hidden) {
      calendarPage.render();
    }
  },
});

dashboard = initDashboard({
  confirmAction,
  onGoalsChanged: () => {
    sessionsPage.refreshGoals();
  },
  onProjectsChanged: () => {
    sessionsPage.refreshProjects();
  },
});

habitsPage = initHabitsPage({
  confirmAction,
  onHabitsChanged: () => {
    if (!viewHome.hidden) {
      habitsPage.renderDaysWithoutIncident();
    }
  },
});

function setActivePage(page) {
  navButtons.forEach((btn) => {
    const isTarget = btn.dataset.page === page;
    btn.classList.toggle('active', isTarget);
    if (isTarget) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  viewHome.hidden = page !== 'home';
  viewCalendar.hidden = page !== 'calendar';
  viewSchedule.hidden = page !== 'schedule';
  viewHabits.hidden = page !== 'habits';

  if (page === 'calendar') {
    calendarPage.render();
  } else if (page === 'schedule') {
    schedulePage.render();
  } else if (page === 'habits') {
    habitsPage.render();
  } else {
    dashboard.renderStats();
    habitsPage.renderDaysWithoutIncident();
  }
}

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.dataset.page === 'home' && dashboard) {
      dashboard.closeNoteEditor();
    }
    setActivePage(btn.dataset.page);
  });
});

brandHomeBtn.addEventListener('click', () => {
  if (dashboard) dashboard.closeNoteEditor();
  setActivePage('home');
});

async function bootAuthenticatedApp(user) {
  profileUsername.textContent = user.username;
  authView.hidden = true;
  appShell.hidden = false;

  await preloadAllData();
  const theme = await getThemePreference();
  applyTheme(theme);
  await Promise.all([sessionsPage.restore(), dashboard.render(), habitsPage.render()]);
}

function showAuthFeedback(message, type = 'error') {
  if (!message) {
    authFeedback.hidden = true;
    authFeedback.textContent = '';
    authFeedback.className = 'auth-feedback';
    return;
  }
  authFeedback.textContent = message;
  authFeedback.className = `auth-feedback ${type === 'success' ? 'is-success' : 'is-error'}`;
  authFeedback.hidden = false;
}

function setAuthMode(mode, { clearFeedback = true } = {}) {
  const isRegister = mode === 'register';
  authTabLogin.classList.toggle('active', !isRegister);
  authTabLogin.setAttribute('aria-selected', String(!isRegister));
  authTabRegister.classList.toggle('active', isRegister);
  authTabRegister.setAttribute('aria-selected', String(isRegister));
  loginForm.hidden = isRegister;
  registerForm.hidden = !isRegister;
  if (clearFeedback) {
    showAuthFeedback('');
  }
}

function showAuthGate(mode = 'login') {
  appShell.hidden = true;
  authView.hidden = false;
  profileMenu.hidden = true;
  profileBtn.setAttribute('aria-expanded', 'false');
  setAuthMode(mode);
}

authTabLogin.addEventListener('click', () => {
  setAuthMode('login');
  loginUsernameInput.focus();
});

authTabRegister.addEventListener('click', () => {
  setAuthMode('register');
  registerUsernameInput.focus();
});

goToRegisterBtn.addEventListener('click', () => {
  setAuthMode('register');
  registerUsernameInput.focus();
});

goToLoginBtn.addEventListener('click', () => {
  setAuthMode('login');
  loginUsernameInput.focus();
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showAuthFeedback('');

  const username = loginUsernameInput.value.trim();
  const password = loginPasswordInput.value;
  if (!username || !password) {
    showAuthFeedback('Please enter both username and password.');
    return;
  }

  loginSubmitBtn.disabled = true;
  loginSubmitBtn.textContent = 'Signing in...';
  try {
    const result = await loginAccount({ username, password });
    loginPasswordInput.value = '';
    await bootAuthenticatedApp(result.user);
  } catch (err) {
    showAuthFeedback(err.message || 'Sign in failed.');
  } finally {
    loginSubmitBtn.disabled = false;
    loginSubmitBtn.textContent = 'Sign in';
  }
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showAuthFeedback('');

  const username = registerUsernameInput.value.trim();
  const password = registerPasswordInput.value;
  const confirmPassword = registerConfirmInput.value;

  if (!username || !password || !confirmPassword) {
    showAuthFeedback('Please fill in all fields.');
    return;
  }
  if (password !== confirmPassword) {
    showAuthFeedback('Passwords do not match.');
    return;
  }

  registerSubmitBtn.disabled = true;
  registerSubmitBtn.textContent = 'Creating account...';
  try {
    await registerAccount({ username, password, confirmPassword });
    registerPasswordInput.value = '';
    registerConfirmInput.value = '';
    loginUsernameInput.value = username;
    setAuthMode('login', { clearFeedback: false });
    showAuthFeedback('Account created! Please sign in with your new credentials.', 'success');
    loginPasswordInput.focus();
  } catch (err) {
    showAuthFeedback(err.message || 'Account creation failed.');
  } finally {
    registerSubmitBtn.disabled = false;
    registerSubmitBtn.textContent = 'Create account';
  }
});

logoutBtn.addEventListener('click', async () => {
  logoutBtn.disabled = true;
  try {
    await logoutAccount();
  } finally {
    window.location.reload();
  }
});

window.addEventListener('logbook:unauthorized', () => {
  clearCache();
  showAuthGate('login');
  showAuthFeedback('Your session has ended. Please sign in again.');
});

async function init() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      showAuthGate('login');
      return;
    }
    await bootAuthenticatedApp(user);
  } catch (err) {
    console.error('Initialization error:', err);
    showAuthGate('login');
    showAuthFeedback('Unable to verify session. Please sign in.');
  }
}

init();

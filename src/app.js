import { initCalendarPage } from './calendar.js?v=10';
import { getThemePreference, saveThemePreference } from './db.js?v=10';
import { initDashboard } from './goals.js?v=10';
import { initHabitsPage } from './habits.js?v=10';
import { initSchedulePage } from './schedule.js?v=10';
import { initSessionsPage } from './sessions.js?v=10';
import { initClockPicker } from './timepicker.js?v=10';

const brandHomeBtn = document.getElementById('brand-home-btn');

const navButtons = document.querySelectorAll('.bottom-nav-btn');
const viewHome = document.getElementById('view-home');
const viewCalendar = document.getElementById('view-calendar');
const viewSchedule = document.getElementById('view-schedule');
const viewHabits = document.getElementById('view-habits');

const profileBtn = document.getElementById('profile-btn');
const profileMenu = document.getElementById('profile-menu');
const themeToggle = document.getElementById('theme-toggle');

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
  onGoalsChanged: () => {
    sessionsPage.refreshGoals();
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

async function init() {
  const theme = await getThemePreference();
  applyTheme(theme);
  await Promise.all([sessionsPage.restore(), dashboard.render(), habitsPage.render()]);
}

init();

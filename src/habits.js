import {
  deleteHabit,
  deleteHabitEvent,
  getAllHabitEvents,
  getAllHabits,
  saveHabit,
  saveHabitEvent,
} from './db.js';
import { addDays, dateToDayKey, formatDateHeading, formatTime, startOfLocalDay } from './time.js';

const MS_PER_DAY = 86400000;

function getDaysWithoutIncident(habit, habitEvents) {
  const latest = habitEvents[0]; // events are sorted newest-first
  const refTime = latest ? latest.timestamp : habit.createdAt;
  const todayStart = startOfLocalDay(new Date());
  const refStart = startOfLocalDay(new Date(refTime));
  return Math.max(0, Math.floor((todayStart - refStart) / MS_PER_DAY));
}

function formatDayCount(days) {
  return days === 1 ? '1 day' : `${days} days`;
}

function getTimeBucket(hour) {
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Afternoon';
  if (hour >= 17 && hour < 22) return 'Evening';
  return 'Night';
}

function computePatterns(habitEvents) {
  const now = Date.now();
  const cutoff7 = now - 7 * MS_PER_DAY;
  const cutoff30 = now - 30 * MS_PER_DAY;

  let last7 = 0;
  let last30 = 0;
  const bucketCounts = new Map();
  const weekdayCounts = new Map();
  const dayCounts = new Map();

  for (const ev of habitEvents) {
    if (ev.timestamp >= cutoff7) last7 += 1;
    if (ev.timestamp >= cutoff30) last30 += 1;

    const d = new Date(ev.timestamp);
    const bucket = getTimeBucket(d.getHours());
    bucketCounts.set(bucket, (bucketCounts.get(bucket) || 0) + 1);

    const wd = new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(d);
    weekdayCounts.set(wd, (weekdayCounts.get(wd) || 0) + 1);

    const dayKey = dateToDayKey(d);
    dayCounts.set(dayKey, (dayCounts.get(dayKey) || 0) + 1);
  }

  let peakTime = '—';
  let bestBucketCount = 0;
  for (const [k, v] of bucketCounts.entries()) {
    if (v > bestBucketCount) {
      bestBucketCount = v;
      peakTime = k;
    }
  }

  let peakDay = '—';
  let bestWdCount = 0;
  for (const [k, v] of weekdayCounts.entries()) {
    if (v > bestWdCount) {
      bestWdCount = v;
      peakDay = k;
    }
  }

  const today = startOfLocalDay(new Date());
  const strip30 = [];
  for (let i = 29; i >= 0; i--) {
    const dayDate = addDays(today, -i);
    const key = dateToDayKey(dayDate);
    strip30.push({
      date: dayDate,
      count: dayCounts.get(key) || 0,
    });
  }

  return {
    total: habitEvents.length,
    last7,
    last30,
    peakTime,
    peakDay,
    strip30,
  };
}

export function initHabitsPage({ confirmAction, onHabitsChanged }) {
  const openAddHabitBtn = document.getElementById('open-add-habit-btn');
  const habitModal = document.getElementById('habit-modal');
  const addForm = document.getElementById('habit-add-form');
  const nameInput = document.getElementById('habit-name-input');
  const nameError = document.getElementById('habit-name-error');
  const habitCloseBtn = document.getElementById('habit-close-btn');
  const habitCancelBtn = document.getElementById('habit-cancel-btn');

  const cardsContainer = document.getElementById('habits-cards');
  const historyList = document.getElementById('habits-history-list');
  const historyCount = document.getElementById('habits-history-count');
  const incidentList = document.getElementById('days-without-incident-list');

  function openHabitModal() {
    nameInput.value = '';
    nameError.hidden = true;
    habitModal.showModal();
    nameInput.focus();
  }

  function closeHabitModal() {
    if (habitModal.open) habitModal.close();
  }

  openAddHabitBtn.addEventListener('click', openHabitModal);
  habitCloseBtn.addEventListener('click', closeHabitModal);
  habitCancelBtn.addEventListener('click', closeHabitModal);
  habitModal.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeHabitModal();
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.habit-menu-wrap')) {
      cardsContainer.querySelectorAll('.habit-menu-dropdown:not([hidden])').forEach((menu) => {
        menu.hidden = true;
      });
    }
  });

  addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name) {
      nameError.hidden = false;
      nameInput.focus();
      return;
    }

    await saveHabit({
      id: crypto.randomUUID(),
      name,
      createdAt: Date.now(),
    });
    closeHabitModal();
    await renderAll();
    onHabitsChanged();
  });

  async function renderDaysWithoutIncident(habitsArg, eventsArg) {
    const habits = habitsArg || (await getAllHabits());
    const events = eventsArg || (await getAllHabitEvents());

    incidentList.innerHTML = '';

    if (habits.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'incident-empty';
      empty.textContent = 'Add habits in the Habits tab to track your streaks.';
      incidentList.appendChild(empty);
      return;
    }

    for (const habit of habits) {
      const habitEvents = events.filter((ev) => ev.habitId === habit.id);
      const days = getDaysWithoutIncident(habit, habitEvents);

      const li = document.createElement('li');
      li.className = 'incident-row';

      const countSpan = document.createElement('span');
      countSpan.className = 'incident-days';
      countSpan.textContent = formatDayCount(days);

      const textSpan = document.createElement('span');
      textSpan.className = 'incident-label';
      textSpan.textContent = `without ${habit.name}`;

      li.append(countSpan, textSpan);
      incidentList.appendChild(li);
    }
  }

  async function renderHabitsPage(habitsArg, eventsArg) {
    const habits = habitsArg || (await getAllHabits());
    const events = eventsArg || (await getAllHabitEvents());
    const habitMap = new Map(habits.map((h) => [h.id, h]));

    cardsContainer.innerHTML = '';

    if (habits.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'dash-card';
      empty.innerHTML = '<p class="dash-card-placeholder">No habits yet. Add a habit above (for example, "Junk food") to start tracking occurrences and patterns.</p>';
      cardsContainer.appendChild(empty);
    } else {
      for (const habit of habits) {
        const habitEvents = events.filter((ev) => ev.habitId === habit.id);
        const days = getDaysWithoutIncident(habit, habitEvents);
        const patterns = computePatterns(habitEvents);

        const card = document.createElement('article');
        card.className = 'dash-card habit-card';

        const top = document.createElement('div');
        top.className = 'habit-card-top';

        const titleWrap = document.createElement('div');
        const title = document.createElement('h2');
        title.className = 'habit-card-title';
        title.textContent = habit.name;

        const streak = document.createElement('div');
        streak.className = 'habit-streak';
        streak.textContent = `${formatDayCount(days)} without ${habit.name}`;

        titleWrap.append(title, streak);

        const actions = document.createElement('div');
        actions.className = 'habit-card-actions';

        const recordBtn = document.createElement('button');
        recordBtn.type = 'button';
        recordBtn.className = 'btn btn-danger btn-sm';
        recordBtn.textContent = 'Record occurrence';
        recordBtn.addEventListener('click', async () => {
          await saveHabitEvent({
            id: crypto.randomUUID(),
            habitId: habit.id,
            timestamp: Date.now(),
          });
          await renderAll();
          onHabitsChanged();
        });

        const menuWrap = document.createElement('div');
        menuWrap.className = 'habit-menu-wrap';

        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'btn btn-ghost btn-sm habit-more-btn';
        moreBtn.textContent = '⋯';
        moreBtn.title = 'Habit options';
        moreBtn.setAttribute('aria-label', `Options for ${habit.name}`);

        const dropdown = document.createElement('div');
        dropdown.className = 'habit-menu-dropdown';
        dropdown.hidden = true;

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'habit-menu-item is-danger';
        delBtn.textContent = 'Delete habit';
        delBtn.addEventListener('click', async () => {
          dropdown.hidden = true;
          const confirmed = await confirmAction(`Delete habit "${habit.name}" and all its history?`);
          if (!confirmed) return;
          await deleteHabit(habit.id);
          await renderAll();
          onHabitsChanged();
        });

        moreBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const nextOpen = dropdown.hidden;
          cardsContainer.querySelectorAll('.habit-menu-dropdown:not([hidden])').forEach((m) => {
            m.hidden = true;
          });
          dropdown.hidden = !nextOpen;
        });

        dropdown.appendChild(delBtn);
        menuWrap.append(moreBtn, dropdown);
        actions.append(recordBtn, menuWrap);
        top.append(titleWrap, actions);

        const statsGrid = document.createElement('div');
        statsGrid.className = 'habit-patterns-grid';

        const metrics = [
          { label: 'Last 7d', value: String(patterns.last7) },
          { label: 'Last 30d', value: String(patterns.last30) },
          { label: 'Total', value: String(patterns.total) },
          { label: 'Peak time', value: patterns.peakTime },
          { label: 'Peak day', value: patterns.peakDay },
        ];

        for (const m of metrics) {
          const cell = document.createElement('div');
          cell.className = 'habit-metric';
          const lbl = document.createElement('span');
          lbl.className = 'habit-metric-label';
          lbl.textContent = m.label;
          const val = document.createElement('span');
          val.className = 'habit-metric-value';
          val.textContent = m.value;
          cell.append(lbl, val);
          statsGrid.appendChild(cell);
        }

        const stripWrap = document.createElement('div');
        stripWrap.className = 'habit-strip-wrap';
        const stripLabel = document.createElement('div');
        stripLabel.className = 'habit-strip-label';
        stripLabel.textContent = 'Last 30 days pattern';

        const strip = document.createElement('div');
        strip.className = 'habit-strip';
        for (const day of patterns.strip30) {
          const dot = document.createElement('span');
          dot.className = 'habit-strip-cell';
          if (day.count === 1) dot.classList.add('has-one');
          if (day.count >= 2) dot.classList.add('has-many');
          dot.title = `${formatDateHeading(day.date)}: ${day.count} occurrence(s)`;
          strip.appendChild(dot);
        }

        stripWrap.append(stripLabel, strip);
        card.append(top, statsGrid, stripWrap);
        cardsContainer.appendChild(card);
      }
    }

    historyCount.textContent = `${events.length} total`;
    historyList.innerHTML = '';

    if (events.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'todo-empty';
      empty.textContent = 'No occurrences recorded yet.';
      historyList.appendChild(empty);
      return;
    }

    for (const ev of events) {
      const habit = habitMap.get(ev.habitId);
      const li = document.createElement('li');
      li.className = 'habit-history-item';

      const info = document.createElement('div');
      info.className = 'habit-history-info';

      const nameEl = document.createElement('span');
      nameEl.className = 'habit-history-name';
      nameEl.textContent = habit ? habit.name : 'Habit';

      const timeEl = document.createElement('span');
      timeEl.className = 'habit-history-time';
      const d = new Date(ev.timestamp);
      timeEl.textContent = `${formatDateHeading(d)} · ${formatTime(ev.timestamp)}`;

      info.append(nameEl, timeEl);

      const delEvBtn = document.createElement('button');
      delEvBtn.type = 'button';
      delEvBtn.className = 'todo-del-btn habit-ev-del';
      delEvBtn.textContent = '×';
      delEvBtn.title = 'Remove occurrence';
      delEvBtn.setAttribute('aria-label', 'Remove occurrence');
      delEvBtn.addEventListener('click', async () => {
        await deleteHabitEvent(ev.id);
        await renderAll();
        onHabitsChanged();
      });

      li.append(info, delEvBtn);
      historyList.appendChild(li);
    }
  }

  async function renderAll() {
    const [habits, events] = await Promise.all([getAllHabits(), getAllHabitEvents()]);
    await Promise.all([
      renderDaysWithoutIncident(habits, events),
      renderHabitsPage(habits, events),
    ]);
  }

  return {
    render: renderAll,
    renderDaysWithoutIncident: () => renderDaysWithoutIncident(),
  };
}

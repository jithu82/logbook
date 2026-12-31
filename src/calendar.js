import { deleteSession, getAllSessions, updateSession } from './db.js?v=11';
import {
  MIN_DATE,
  addDays,
  clampToMinDate,
  dateToDayKey,
  formatDateHeading,
  formatDuration,
  formatHourLabel,
  formatMonthYear,
  formatShortMonthDay,
  formatTime,
  formatWeekdayShort,
  getLocalDayKey,
  startOfLocalDay,
  toDayKey,
} from './time.js';

import { format12Hour } from './timepicker.js?v=9';

const HOUR_HEIGHT = 60;
const MS_PER_DAY = 86400000;

export function initCalendarPage({ confirmAction, pickTime }) {
  const rangeLabel = document.getElementById('calendar-range-label');
  const todayBtn = document.getElementById('today-btn');
  const prevBtn = document.getElementById('prev-btn');
  const nextBtn = document.getElementById('next-btn');
  const viewButtons = document.querySelectorAll('[data-cal-view]');
  const viewport = document.getElementById('calendar-viewport');

  // Session Modal elements
  const modal = document.getElementById('session-modal');
  const modalViewMode = document.getElementById('modal-view-mode');
  const modalTitle = document.getElementById('modal-session-title');
  const modalTime = document.getElementById('modal-session-time');
  const modalDesc = document.getElementById('modal-session-desc');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const modalEditBtn = document.getElementById('modal-edit-btn');
  const modalDeleteBtn = document.getElementById('modal-delete-btn');

  const modalEditForm = document.getElementById('modal-edit-form');
  const modalEditCloseBtn = document.getElementById('modal-edit-close-btn');
  const modalEditName = document.getElementById('modal-edit-name');
  const modalEditNameError = document.getElementById('modal-edit-name-error');
  const modalEditStartBtn = document.getElementById('modal-edit-start-btn');
  const modalEditEndBtn = document.getElementById('modal-edit-end-btn');
  const modalEditTimeError = document.getElementById('modal-edit-time-error');
  const modalEditDesc = document.getElementById('modal-edit-desc');
  const modalEditCancel = document.getElementById('modal-edit-cancel');

  let currentView = 'week'; // Default: Week view
  let anchorDate = clampToMinDate(new Date());
  let activeSession = null;
  let editStartTimeState = { hours24: 9, minutes: 0 };
  let editEndTimeState = { hours24: 10, minutes: 0 };

  function groupSessionsByDay(sessions) {
    const map = new Map();
    for (const s of sessions) {
      const key = getLocalDayKey(s.startTime);
      if (!map.has(key)) {
        map.set(key, { sessions: [], totalMs: 0 });
      }
      const entry = map.get(key);
      entry.sessions.push(s);
      entry.totalMs += Math.max(0, s.endTime - s.startTime);
    }
    return map;
  }

  function getMondayOfWeek(date) {
    const d = startOfLocalDay(date);
    const dayOfWeek = d.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
    const diffToMonday = (dayOfWeek + 6) % 7;
    return addDays(d, -diffToMonday);
  }

  function getWeekDays(date) {
    const monday = getMondayOfWeek(date);
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      if (d >= MIN_DATE) {
        days.push(d);
      }
    }
    return days;
  }

  function openSessionModal(session) {
    activeSession = session;
    modalViewMode.hidden = false;
    modalEditForm.hidden = true;
    modalEditNameError.hidden = true;

    modalTitle.textContent = session.name;
    const duration = formatDuration(session.endTime - session.startTime);
    const segments = Array.isArray(session.segments) ? session.segments : [];
    const breakMs = segments
      .filter((s) => s.type === 'break')
      .reduce((sum, s) => sum + Math.max(0, (s.endTime ?? session.endTime) - s.startTime), 0);
    const interMs = segments
      .filter((s) => s.type === 'interruption')
      .reduce((sum, s) => sum + Math.max(0, (s.endTime ?? session.endTime) - s.startTime), 0);

    const timeParts = [`${formatDateHeading(new Date(session.startTime))} • ${formatTime(session.startTime)} – ${formatTime(session.endTime)} (${duration})`];
    if (session.category) timeParts.push(`Category: ${session.category}`);
    if (Array.isArray(session.variables) && session.variables.length > 0) {
      timeParts.push(`Variables: ${session.variables.join(', ')}`);
    }
    if (breakMs > 0) timeParts.push(`Break: ${formatDuration(breakMs)}`);
    if (interMs > 0) timeParts.push(`Interruption: ${formatDuration(interMs)}`);
    modalTime.textContent = timeParts.join(' · ');
    modalDesc.textContent = session.description || 'No description';
    modalDesc.style.opacity = session.description ? '1' : '0.6';

    modal.showModal();
  }

  function closeSessionModal() {
    if (modal.open) modal.close();
    activeSession = null;
  }

  modalCloseBtn.addEventListener('click', closeSessionModal);
  modalEditCloseBtn.addEventListener('click', closeSessionModal);
  modal.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeSessionModal();
  });

  modalEditBtn.addEventListener('click', () => {
    if (!activeSession) return;
    modalViewMode.hidden = true;
    modalEditForm.hidden = false;
    modalEditNameError.hidden = true;
    modalEditTimeError.hidden = true;
    modalEditName.value = activeSession.name;
    modalEditDesc.value = activeSession.description || '';

    const sDate = new Date(activeSession.startTime);
    const eDate = new Date(activeSession.endTime);
    editStartTimeState = { hours24: sDate.getHours(), minutes: sDate.getMinutes() };
    editEndTimeState = { hours24: eDate.getHours(), minutes: eDate.getMinutes() };
    modalEditStartBtn.textContent = format12Hour(editStartTimeState.hours24, editStartTimeState.minutes);
    modalEditEndBtn.textContent = format12Hour(editEndTimeState.hours24, editEndTimeState.minutes);
    modalEditName.focus();
  });

  modalEditStartBtn.addEventListener('click', async () => {
    const picked = await pickTime(editStartTimeState.hours24, editStartTimeState.minutes);
    if (!picked) return;
    editStartTimeState = picked;
    modalEditStartBtn.textContent = format12Hour(picked.hours24, picked.minutes);
    modalEditTimeError.hidden = true;
  });

  modalEditEndBtn.addEventListener('click', async () => {
    const picked = await pickTime(editEndTimeState.hours24, editEndTimeState.minutes);
    if (!picked) return;
    editEndTimeState = picked;
    modalEditEndBtn.textContent = format12Hour(picked.hours24, picked.minutes);
    modalEditTimeError.hidden = true;
  });

  modalEditCancel.addEventListener('click', () => {
    modalEditForm.hidden = true;
    modalViewMode.hidden = false;
  });

  modalEditForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeSession) return;
    const updatedName = modalEditName.value.trim();
    if (!updatedName) {
      modalEditNameError.hidden = false;
      modalEditName.focus();
      return;
    }

    const dayBase = startOfLocalDay(new Date(activeSession.startTime));
    const newStart = new Date(
      dayBase.getFullYear(),
      dayBase.getMonth(),
      dayBase.getDate(),
      editStartTimeState.hours24,
      editStartTimeState.minutes,
      0,
      0
    ).getTime();
    const newEnd = new Date(
      dayBase.getFullYear(),
      dayBase.getMonth(),
      dayBase.getDate(),
      editEndTimeState.hours24,
      editEndTimeState.minutes,
      0,
      0
    ).getTime();

    if (newEnd <= newStart) {
      modalEditTimeError.textContent = 'End time must be after start time.';
      modalEditTimeError.hidden = false;
      return;
    }
    if (newEnd > Date.now()) {
      modalEditTimeError.textContent = 'Recorded sessions cannot end in the future.';
      modalEditTimeError.hidden = false;
      return;
    }

    await updateSession(activeSession.id, {
      name: updatedName,
      description: modalEditDesc.value.trim(),
      startTime: newStart,
      endTime: newEnd,
    });
    closeSessionModal();
    await render();
  });

  modalDeleteBtn.addEventListener('click', async () => {
    if (!activeSession) return;
    const target = activeSession;
    closeSessionModal();
    const confirmed = await confirmAction(`Delete "${target.name}"? This cannot be undone.`);
    if (!confirmed) return;
    await deleteSession(target.id);
    await render();
  });

  function assignOverlapLayout(sessions) {
    const items = sessions.map((s) => {
      const start = new Date(s.startTime);
      const startMin = start.getHours() * 60 + start.getMinutes() + start.getSeconds() / 60;
      const durMin = Math.max(0, (s.endTime - s.startTime) / 60000);
      const endMin = Math.min(1440, startMin + durMin);
      return { session: s, startMin, endMin, col: 0, totalCols: 1 };
    });

    items.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

    let cluster = [];
    let clusterEnd = -1;

    function finalizeCluster() {
      if (cluster.length === 0) return;
      const cols = [];
      for (const item of cluster) {
        let placed = false;
        for (let c = 0; c < cols.length; c++) {
          if (cols[c] <= item.startMin) {
            cols[c] = item.endMin;
            item.col = c;
            placed = true;
            break;
          }
        }
        if (!placed) {
          item.col = cols.length;
          cols.push(item.endMin);
        }
      }
      for (const item of cluster) {
        item.totalCols = cols.length;
      }
      cluster = [];
    }

    for (const item of items) {
      if (cluster.length === 0 || item.startMin < clusterEnd) {
        cluster.push(item);
        clusterEnd = Math.max(clusterEnd, item.endMin);
      } else {
        finalizeCluster();
        cluster.push(item);
        clusterEnd = item.endMin;
      }
    }
    finalizeCluster();

    return items;
  }

  function renderTimeGrid(days, grouped) {
    const todayKey = dateToDayKey(new Date());
    const colTemplate = `56px repeat(${days.length}, minmax(85px, 1fr))`;

    const wrap = document.createElement('div');
    wrap.className = 'timegrid-wrap';

    const header = document.createElement('div');
    header.className = 'timegrid-header';
    header.style.gridTemplateColumns = colTemplate;

    const gutterHead = document.createElement('div');
    gutterHead.className = 'timegrid-gutter-header';
    header.appendChild(gutterHead);

    for (const dayDate of days) {
      const key = dateToDayKey(dayDate);
      const entry = grouped.get(key);
      const dayHead = document.createElement('div');
      dayHead.className = 'timegrid-day-header';
      if (key === todayKey) dayHead.classList.add('is-today');

      const nameEl = document.createElement('div');
      nameEl.className = 'timegrid-day-name';
      nameEl.textContent = formatWeekdayShort(dayDate);

      const numEl = document.createElement('div');
      numEl.className = 'timegrid-day-num';
      numEl.textContent = String(dayDate.getDate());

      dayHead.append(nameEl, numEl);

      if (entry && entry.totalMs > 0) {
        const totalEl = document.createElement('div');
        totalEl.className = 'timegrid-day-total';
        totalEl.textContent = formatDuration(entry.totalMs);
        dayHead.appendChild(totalEl);
      }

      header.appendChild(dayHead);
    }

    const scroll = document.createElement('div');
    scroll.className = 'timegrid-scroll';

    const body = document.createElement('div');
    body.className = 'timegrid-body';
    body.style.gridTemplateColumns = colTemplate;

    const gutter = document.createElement('div');
    gutter.className = 'timegrid-gutter';
    for (let h = 1; h < 24; h++) {
      const label = document.createElement('div');
      label.className = 'timegrid-hour-label';
      label.style.top = `${h * HOUR_HEIGHT}px`;
      label.textContent = formatHourLabel(h);
      gutter.appendChild(label);
    }
    body.appendChild(gutter);

    let earliestStartMin = 8 * 60;
    let hasAnySession = false;

    for (const dayDate of days) {
      const key = dateToDayKey(dayDate);
      const col = document.createElement('div');
      col.className = 'timegrid-col';
      col.dataset.day = key;

      const entry = grouped.get(key);
      if (entry && entry.sessions.length > 0) {
        const layoutItems = assignOverlapLayout(entry.sessions);

        for (const item of layoutItems) {
          const { session, startMin, endMin, col: colIdx, totalCols } = item;
          if (!hasAnySession || startMin < earliestStartMin) {
            earliestStartMin = startMin;
            hasAnySession = true;
          }

          const topPx = (startMin / 60) * HOUR_HEIGHT;
          const heightPx = Math.max(2, ((endMin - startMin) / 60) * HOUR_HEIGHT);

          const ev = document.createElement('button');
          ev.type = 'button';
          ev.className = 'cal-event';
          if (heightPx < 16) {
            ev.classList.add('is-compact');
          }
          ev.style.top = `${topPx}px`;
          ev.style.height = `${heightPx}px`;
          ev.title = `${session.name} (${formatTime(session.startTime)} – ${formatTime(session.endTime)})`;

          const widthPct = 100 / totalCols;
          ev.style.left = `calc(${colIdx * widthPct}% + 2px)`;
          ev.style.width = `calc(${widthPct}% - 4px)`;
          ev.style.right = 'auto';

          const segments = Array.isArray(session.segments) ? session.segments : [];
          const totalSessionMs = Math.max(1, session.endTime - session.startTime);
          for (const seg of segments) {
            const segEnd = Math.min(seg.endTime ?? session.endTime, session.endTime);
            const segStart = Math.max(seg.startTime, session.startTime);
            if (segEnd < segStart) continue;
            const topPct = ((segStart - session.startTime) / totalSessionMs) * 100;
            const heightPct = ((segEnd - segStart) / totalSessionMs) * 100;

            const segEl = document.createElement('div');
            segEl.className = `cal-segment ${seg.type === 'break' ? 'is-break' : 'is-interruption'}`;
            segEl.style.top = `${topPct}%`;
            segEl.style.height = `${heightPct}%`;
            ev.appendChild(segEl);
          }

          if (heightPx >= 14) {
            const titleEl = document.createElement('div');
            titleEl.className = 'cal-event-title';
            titleEl.textContent = session.name;
            ev.appendChild(titleEl);
          }

          if (heightPx >= 32) {
            const timeEl = document.createElement('div');
            timeEl.className = 'cal-event-time';
            timeEl.textContent = `${formatTime(session.startTime)} (${formatDuration(session.endTime - session.startTime)})`;
            ev.appendChild(timeEl);
          }

          ev.addEventListener('click', () => openSessionModal(session));
          col.appendChild(ev);
        }
      }

      body.appendChild(col);
    }

    scroll.append(header, body);
    wrap.appendChild(scroll);
    viewport.appendChild(wrap);

    const scrollTargetHour = Math.max(0, Math.floor(earliestStartMin / 60) - 1);
    scroll.scrollTop = scrollTargetHour * HOUR_HEIGHT;
  }

  function renderMonthView(grouped) {
    const year = anchorDate.getFullYear();
    const month = anchorDate.getMonth();
    const todayKey = dateToDayKey(new Date());

    const weekdays = document.createElement('div');
    weekdays.className = 'month-weekdays';
    for (const name of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
      const d = document.createElement('div');
      d.textContent = name;
      weekdays.appendChild(d);
    }

    const grid = document.createElement('div');
    grid.className = 'month-grid';

    const firstDayNum = year === 2026 && month === 11 ? 25 : 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDate = new Date(year, month, firstDayNum);
    const leadingEmpty = (firstDate.getDay() + 6) % 7;
    const visibleDaysCount = daysInMonth - firstDayNum + 1;
    const totalCells = Math.ceil((leadingEmpty + visibleDaysCount) / 7) * 7;

    for (let i = 0; i < totalCells; i++) {
      const cell = document.createElement('div');
      cell.className = 'month-cell';

      const dayOffset = i - leadingEmpty;
      if (dayOffset < 0 || dayOffset >= visibleDaysCount) {
        cell.classList.add('is-empty');
        grid.appendChild(cell);
        continue;
      }

      const dayNum = firstDayNum + dayOffset;
      const key = toDayKey(year, month, dayNum);
      if (key === todayKey) cell.classList.add('is-today');

      const head = document.createElement('div');
      head.className = 'month-cell-head';

      const numSpan = document.createElement('span');
      numSpan.className = 'month-day-num';
      numSpan.textContent = String(dayNum);
      head.appendChild(numSpan);

      const entry = grouped.get(key);
      if (entry && entry.totalMs > 0) {
        const totalSpan = document.createElement('span');
        totalSpan.className = 'month-day-total';
        totalSpan.textContent = formatDuration(entry.totalMs);
        head.appendChild(totalSpan);
      }

      cell.appendChild(head);

      if (entry && entry.sessions.length > 0) {
        const list = document.createElement('div');
        list.className = 'month-events';
        for (const session of entry.sessions) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'month-event-chip';
          chip.textContent = `${formatTime(session.startTime)} ${session.name}`;
          chip.addEventListener('click', () => openSessionModal(session));
          list.appendChild(chip);
        }
        cell.appendChild(list);
      }

      grid.appendChild(cell);
    }

    viewport.append(weekdays, grid);
  }

  function renderYearView(grouped) {
    const year = anchorDate.getFullYear();
    const todayKey = dateToDayKey(new Date());
    const startMonth = year === 2026 ? 11 : 0;

    const yearGrid = document.createElement('div');
    yearGrid.className = 'year-grid';

    for (let m = startMonth; m < 12; m++) {
      const card = document.createElement('div');
      card.className = 'year-month-card';

      const title = document.createElement('h2');
      title.className = 'year-month-title';
      title.textContent = new Intl.DateTimeFormat(undefined, { month: 'long' }).format(new Date(year, m, 1));
      card.appendChild(title);

      const wk = document.createElement('div');
      wk.className = 'year-weekdays';
      for (const ch of ['M', 'T', 'W', 'T', 'F', 'S', 'S']) {
        const el = document.createElement('div');
        el.textContent = ch;
        wk.appendChild(el);
      }
      card.appendChild(wk);

      const daysWrap = document.createElement('div');
      daysWrap.className = 'year-days';

      const firstDayNum = year === 2026 && m === 11 ? 25 : 1;
      const daysInMonth = new Date(year, m + 1, 0).getDate();
      const leadingEmpty = (new Date(year, m, firstDayNum).getDay() + 6) % 7;

      for (let e = 0; e < leadingEmpty; e++) {
        daysWrap.appendChild(document.createElement('div'));
      }

      for (let d = firstDayNum; d <= daysInMonth; d++) {
        const key = toDayKey(year, m, d);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'year-day-btn';
        btn.textContent = String(d);

        const entry = grouped.get(key);
        if (entry && entry.sessions.length > 0) {
          btn.classList.add('has-sessions');
          btn.title = `${entry.sessions.length} session(s) • ${formatDuration(entry.totalMs)}`;
        }
        if (key === todayKey) {
          btn.classList.add('is-today');
        }

        btn.addEventListener('click', () => {
          anchorDate = new Date(year, m, d);
          setView('day');
        });

        daysWrap.appendChild(btn);
      }

      card.appendChild(daysWrap);
      yearGrid.appendChild(card);
    }

    viewport.appendChild(yearGrid);
  }

  function updateHeaderAndButtons() {
    viewButtons.forEach((btn) => {
      const isActive = btn.dataset.calView === currentView;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });

    if (currentView === 'day') {
      rangeLabel.textContent = formatDateHeading(anchorDate);
      prevBtn.disabled = startOfLocalDay(anchorDate) <= MIN_DATE;
    } else if (currentView === 'week') {
      const days = getWeekDays(anchorDate);
      const ws = days[0];
      const we = days[days.length - 1];
      if (ws.getFullYear() === we.getFullYear()) {
        rangeLabel.textContent = `${formatShortMonthDay(ws)} – ${formatShortMonthDay(we)}, ${ws.getFullYear()}`;
      } else {
        rangeLabel.textContent = `${formatShortMonthDay(ws)}, ${ws.getFullYear()} – ${formatShortMonthDay(we)}, ${we.getFullYear()}`;
      }
      prevBtn.disabled = getMondayOfWeek(anchorDate) <= getMondayOfWeek(MIN_DATE);
    } else if (currentView === 'month') {
      rangeLabel.textContent = formatMonthYear(anchorDate.getFullYear(), anchorDate.getMonth());
      prevBtn.disabled = anchorDate.getFullYear() === 2026 && anchorDate.getMonth() === 11;
    } else {
      rangeLabel.textContent = String(anchorDate.getFullYear());
      prevBtn.disabled = anchorDate.getFullYear() <= 2026;
    }
  }

  async function render() {
    anchorDate = clampToMinDate(anchorDate);
    updateHeaderAndButtons();

    const sessions = await getAllSessions();
    const grouped = groupSessionsByDay(sessions);
    viewport.innerHTML = '';

    if (currentView === 'day') {
      renderTimeGrid([startOfLocalDay(anchorDate)], grouped);
    } else if (currentView === 'week') {
      const days = getWeekDays(anchorDate);
      renderTimeGrid(days, grouped);
    } else if (currentView === 'month') {
      renderMonthView(grouped);
    } else {
      renderYearView(grouped);
    }
  }

  function setView(view) {
    currentView = view;
    render();
  }

  viewButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setView(btn.dataset.calView);
    });
  });

  prevBtn.addEventListener('click', () => {
    if (currentView === 'day') {
      anchorDate = clampToMinDate(addDays(anchorDate, -1));
    } else if (currentView === 'week') {
      anchorDate = clampToMinDate(addDays(getMondayOfWeek(anchorDate), -7));
    } else if (currentView === 'month') {
      anchorDate = clampToMinDate(new Date(anchorDate.getFullYear(), anchorDate.getMonth() - 1, 1));
    } else {
      anchorDate = clampToMinDate(new Date(anchorDate.getFullYear() - 1, 0, 1));
    }
    render();
  });

  nextBtn.addEventListener('click', () => {
    if (currentView === 'day') {
      anchorDate = addDays(anchorDate, 1);
    } else if (currentView === 'week') {
      anchorDate = addDays(getMondayOfWeek(anchorDate), 7);
    } else if (currentView === 'month') {
      anchorDate = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 1);
    } else {
      anchorDate = new Date(anchorDate.getFullYear() + 1, 0, 1);
    }
    render();
  });

  todayBtn.addEventListener('click', () => {
    anchorDate = clampToMinDate(new Date());
    render();
  });

  return { render };
}

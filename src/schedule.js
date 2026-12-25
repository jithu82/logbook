import { deleteScheduleItem, getAllGoals, getAllScheduleItems, saveScheduleItem } from './db.js';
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
  pad2,
  startOfLocalDay,
  toDayKey,
} from './time.js';

import { format12Hour } from './timepicker.js?v=9';

const HOUR_HEIGHT = 60; // 1px = 1 minute

function snap15(minutes) {
  return Math.round(minutes / 15) * 15;
}

function formatEdgeMin(minutes) {
  const clamped = Math.max(0, Math.min(1440, minutes));
  const h24 = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  return format12Hour(h24, m);
}

function buildTimestamp(dayDate, minutesFromMidnight) {
  const base = startOfLocalDay(dayDate);
  return base.getTime() + minutesFromMidnight * 60000;
}

export function initSchedulePage({ confirmAction, pickTime }) {
  const rangeLabel = document.getElementById('schedule-range-label');
  const todayBtn = document.getElementById('sched-today-btn');
  const prevBtn = document.getElementById('sched-prev-btn');
  const nextBtn = document.getElementById('sched-next-btn');
  const viewButtons = document.querySelectorAll('[data-sched-view]');
  const viewport = document.getElementById('schedule-viewport');

  // Schedule Edit Modal
  const modal = document.getElementById('schedule-modal');
  const editForm = document.getElementById('schedule-edit-form');
  const modalDate = document.getElementById('sched-modal-date');
  const nameInput = document.getElementById('sched-edit-name');
  const nameError = document.getElementById('sched-edit-name-error');
  const startBtn = document.getElementById('sched-edit-start-btn');
  const endBtn = document.getElementById('sched-edit-end-btn');
  const goalSelect = document.getElementById('sched-edit-goal');
  const descInput = document.getElementById('sched-edit-desc');
  const closeBtn = document.getElementById('sched-modal-close-btn');
  const cancelBtn = document.getElementById('sched-modal-cancel-btn');
  const deleteBtn = document.getElementById('sched-modal-delete-btn');

  let currentView = 'week';
  let anchorDate = clampToMinDate(new Date());
  let activeItem = null;
  let editStartState = { hours24: 9, minutes: 0 };
  let editEndState = { hours24: 10, minutes: 0 };

  function groupItemsByDay(items) {
    const map = new Map();
    for (const item of items) {
      const key = getLocalDayKey(item.startTime);
      if (!map.has(key)) {
        map.set(key, { items: [], totalMs: 0 });
      }
      const entry = map.get(key);
      entry.items.push(item);
      entry.totalMs += Math.max(0, item.endTime - item.startTime);
    }
    return map;
  }

  function getMondayOfWeek(date) {
    const d = startOfLocalDay(date);
    const diffToMonday = (d.getDay() + 6) % 7;
    return addDays(d, -diffToMonday);
  }

  function getWeekDays(date) {
    const monday = getMondayOfWeek(date);
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      if (d >= MIN_DATE) days.push(d);
    }
    return days;
  }

  async function openScheduleModal(item) {
    activeItem = item;
    nameError.hidden = true;
    modalDate.textContent = formatDateHeading(new Date(item.startTime));
    nameInput.value = item.name === 'New session' ? '' : (item.name || '');

    const sDate = new Date(item.startTime);
    const eDate = new Date(item.endTime);
    editStartState = { hours24: sDate.getHours(), minutes: sDate.getMinutes() };
    editEndState = { hours24: eDate.getHours(), minutes: eDate.getMinutes() };
    startBtn.textContent = format12Hour(editStartState.hours24, editStartState.minutes);
    endBtn.textContent = format12Hour(editEndState.hours24, editEndState.minutes);
    descInput.value = item.description || '';

    const goals = await getAllGoals();
    goalSelect.innerHTML = '<option value="">None</option>';
    for (const g of goals) {
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = g.name;
      if (g.id === item.goalId) opt.selected = true;
      goalSelect.appendChild(opt);
    }

    modal.showModal();
    nameInput.focus();
  }

  startBtn.addEventListener('click', async () => {
    const picked = await pickTime(editStartState.hours24, editStartState.minutes);
    if (!picked) return;
    editStartState = picked;
    startBtn.textContent = format12Hour(picked.hours24, picked.minutes);
  });

  endBtn.addEventListener('click', async () => {
    const picked = await pickTime(editEndState.hours24, editEndState.minutes);
    if (!picked) return;
    editEndState = picked;
    endBtn.textContent = format12Hour(picked.hours24, picked.minutes);
  });

  function closeScheduleModal() {
    if (modal.open) modal.close();
    activeItem = null;
  }

  closeBtn.addEventListener('click', closeScheduleModal);
  cancelBtn.addEventListener('click', closeScheduleModal);
  modal.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeScheduleModal();
  });

  editForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeItem) return;

    const name = nameInput.value.trim();
    if (!name) {
      nameError.hidden = false;
      nameInput.focus();
      return;
    }

    const dayBase = startOfLocalDay(new Date(activeItem.startTime));
    const startMin = editStartState.hours24 * 60 + editStartState.minutes;
    let endMin = editEndState.hours24 * 60 + editEndState.minutes;
    if (endMin <= startMin) {
      endMin = Math.min(1440, startMin + 15);
    }

    await saveScheduleItem({
      ...activeItem,
      name,
      goalId: goalSelect.value || '',
      description: descInput.value.trim(),
      startTime: buildTimestamp(dayBase, startMin),
      endTime: buildTimestamp(dayBase, endMin),
    });

    closeScheduleModal();
    await render();
  });

  deleteBtn.addEventListener('click', async () => {
    if (!activeItem) return;
    const target = activeItem;
    closeScheduleModal();
    const confirmed = await confirmAction(`Delete "${target.name}" from schedule?`);
    if (!confirmed) return;
    await deleteScheduleItem(target.id);
    await render();
  });

  function assignOverlapLayout(items) {
    const mapped = items.map((s) => {
      const start = new Date(s.startTime);
      const startMin = start.getHours() * 60 + start.getMinutes() + start.getSeconds() / 60;
      const durMin = Math.max(15, (s.endTime - s.startTime) / 60000);
      const endMin = Math.min(1440, startMin + durMin);
      return { item: s, startMin, endMin, col: 0, totalCols: 1 };
    });

    mapped.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

    let cluster = [];
    let clusterEnd = -1;

    function finalizeCluster() {
      if (cluster.length === 0) return;
      const cols = [];
      for (const entry of cluster) {
        let placed = false;
        for (let c = 0; c < cols.length; c++) {
          if (cols[c] <= entry.startMin) {
            cols[c] = entry.endMin;
            entry.col = c;
            placed = true;
            break;
          }
        }
        if (!placed) {
          entry.col = cols.length;
          cols.push(entry.endMin);
        }
      }
      for (const entry of cluster) {
        entry.totalCols = cols.length;
      }
      cluster = [];
    }

    for (const entry of mapped) {
      if (cluster.length === 0 || entry.startMin < clusterEnd) {
        cluster.push(entry);
        clusterEnd = Math.max(clusterEnd, entry.endMin);
      } else {
        finalizeCluster();
        cluster.push(entry);
        clusterEnd = entry.endMin;
      }
    }
    finalizeCluster();

    return mapped;
  }

  function attachCreateInteraction(colEl, dayDate) {
    colEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.sched-event')) return;

      const rect = colEl.getBoundingClientRect();
      const rawStartMin = Math.max(0, Math.min(1425, e.clientY - rect.top));
      const startMin = Math.floor(rawStartMin / 15) * 15;
      let endMin = Math.min(1440, startMin + 60);
      let dragged = false;

      const startClientY = e.clientY;
      const preview = document.createElement('div');
      preview.className = 'sched-draft-preview';
      preview.style.top = `${startMin}px`;
      preview.style.height = `${endMin - startMin}px`;

      const topBadge = document.createElement('span');
      topBadge.className = 'sched-edge-time sched-edge-top';
      topBadge.textContent = formatEdgeMin(startMin);

      const bottomBadge = document.createElement('span');
      bottomBadge.className = 'sched-edge-time sched-edge-bottom';
      bottomBadge.textContent = formatEdgeMin(endMin);

      preview.append(topBadge, bottomBadge);
      colEl.appendChild(preview);

      function onMove(moveEv) {
        const dy = moveEv.clientY - startClientY;
        if (Math.abs(dy) > 6) {
          dragged = true;
          const curMin = Math.max(startMin + 15, Math.min(1440, snap15(moveEv.clientY - rect.top)));
          endMin = curMin;
          preview.style.height = `${endMin - startMin}px`;
          bottomBadge.textContent = formatEdgeMin(endMin);
        }
      }

      async function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        preview.remove();

        if (!dragged) {
          endMin = Math.min(1440, startMin + 60);
        }

        const newItem = {
          id: crypto.randomUUID(),
          name: 'New session',
          description: '',
          goalId: '',
          startTime: buildTimestamp(dayDate, startMin),
          endTime: buildTimestamp(dayDate, endMin),
        };
        await saveScheduleItem(newItem);
        await render();
        await openScheduleModal(newItem);
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function attachEventInteractions(evEl, item, dayDate, startMin, endMin, colEls, days) {
    const topHandle = evEl.querySelector('.sched-resize-top');
    const bottomHandle = evEl.querySelector('.sched-resize-bottom');
    const timeEl = evEl.querySelector('.cal-event-time');

    function updateTimePreview(sMin, eMin, targetDay) {
      if (!timeEl) return;
      const sTs = buildTimestamp(targetDay, sMin);
      const eTs = buildTimestamp(targetDay, eMin);
      timeEl.textContent = `${formatTime(sTs)} – ${formatTime(eTs)}`;
    }

    function showEdgeBadges(sMin, eMin) {
      let topB = evEl.querySelector('.sched-edge-top');
      let botB = evEl.querySelector('.sched-edge-bottom');
      if (!topB) {
        topB = document.createElement('span');
        topB.className = 'sched-edge-time sched-edge-top';
        evEl.appendChild(topB);
      }
      if (!botB) {
        botB = document.createElement('span');
        botB.className = 'sched-edge-time sched-edge-bottom';
        evEl.appendChild(botB);
      }
      topB.textContent = formatEdgeMin(sMin);
      botB.textContent = formatEdgeMin(eMin);
    }

    function clearEdgeBadges() {
      evEl.querySelectorAll('.sched-edge-time').forEach((el) => el.remove());
    }

    // Resize top
    topHandle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.button !== 0) return;

      const startY = e.clientY;
      let curStartMin = startMin;
      evEl.classList.add('is-dragging');
      showEdgeBadges(curStartMin, endMin);

      function onMove(moveEv) {
        const dy = moveEv.clientY - startY;
        curStartMin = Math.max(0, Math.min(endMin - 15, snap15(startMin + dy)));
        evEl.style.top = `${curStartMin}px`;
        evEl.style.height = `${endMin - curStartMin}px`;
        updateTimePreview(curStartMin, endMin, dayDate);
        showEdgeBadges(curStartMin, endMin);
      }

      async function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        evEl.classList.remove('is-dragging');
        clearEdgeBadges();

        if (curStartMin !== startMin) {
          await saveScheduleItem({
            ...item,
            startTime: buildTimestamp(dayDate, curStartMin),
            endTime: buildTimestamp(dayDate, endMin),
          });
          await render();
        }
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    // Resize bottom
    bottomHandle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.button !== 0) return;

      const startY = e.clientY;
      let curEndMin = endMin;
      evEl.classList.add('is-dragging');
      showEdgeBadges(startMin, curEndMin);

      function onMove(moveEv) {
        const dy = moveEv.clientY - startY;
        curEndMin = Math.min(1440, Math.max(startMin + 15, snap15(endMin + dy)));
        evEl.style.height = `${curEndMin - startMin}px`;
        updateTimePreview(startMin, curEndMin, dayDate);
        showEdgeBadges(startMin, curEndMin);
      }

      async function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        evEl.classList.remove('is-dragging');
        clearEdgeBadges();

        if (curEndMin !== endMin) {
          await saveScheduleItem({
            ...item,
            startTime: buildTimestamp(dayDate, startMin),
            endTime: buildTimestamp(dayDate, curEndMin),
          });
          await render();
        }
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    // Drag to move (or click to open modal)
    evEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.sched-resize-handle')) return;
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const durMin = Math.max(15, endMin - startMin);
      let isDragging = false;
      let curStartMin = startMin;
      let targetColIdx = colEls.findIndex((c) => c === evEl.parentElement);
      if (targetColIdx < 0) targetColIdx = 0;

      function onMove(moveEv) {
        const dx = moveEv.clientX - startX;
        const dy = moveEv.clientY - startY;
        if (!isDragging && Math.hypot(dx, dy) > 4) {
          isDragging = true;
          evEl.classList.add('is-dragging');
        }
        if (!isDragging) return;

        curStartMin = Math.max(0, Math.min(1440 - durMin, snap15(startMin + dy)));
        evEl.style.top = `${curStartMin}px`;

        // Cross-day column detection in Week view
        for (let i = 0; i < colEls.length; i++) {
          const r = colEls[i].getBoundingClientRect();
          if (moveEv.clientX >= r.left && moveEv.clientX <= r.right) {
            if (i !== targetColIdx) {
              targetColIdx = i;
              colEls[i].appendChild(evEl);
            }
            break;
          }
        }
        updateTimePreview(curStartMin, curStartMin + durMin, days[targetColIdx]);
        showEdgeBadges(curStartMin, curStartMin + durMin);
      }

      async function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        evEl.classList.remove('is-dragging');
        clearEdgeBadges();

        if (!isDragging) {
          await openScheduleModal(item);
          return;
        }

        const targetDay = days[targetColIdx];
        await saveScheduleItem({
          ...item,
          startTime: buildTimestamp(targetDay, curStartMin),
          endTime: buildTimestamp(targetDay, curStartMin + durMin),
        });
        await render();
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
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

    const colEls = days.map((dayDate) => {
      const col = document.createElement('div');
      col.className = 'timegrid-col sched-col';
      col.dataset.day = dateToDayKey(dayDate);
      attachCreateInteraction(col, dayDate);
      body.appendChild(col);
      return col;
    });

    let earliestStartMin = 8 * 60;
    let hasAny = false;

    days.forEach((dayDate, idx) => {
      const key = dateToDayKey(dayDate);
      const col = colEls[idx];
      const entry = grouped.get(key);
      if (!entry || entry.items.length === 0) return;

      const layoutItems = assignOverlapLayout(entry.items);
      for (const entryItem of layoutItems) {
        const { item, startMin, endMin, col: colIdx, totalCols } = entryItem;
        if (!hasAny || startMin < earliestStartMin) {
          earliestStartMin = startMin;
          hasAny = true;
        }

        const topPx = (startMin / 60) * HOUR_HEIGHT;
        const heightPx = Math.max(15, ((endMin - startMin) / 60) * HOUR_HEIGHT);

        const ev = document.createElement('div');
        ev.className = 'cal-event sched-event';
        ev.setAttribute('role', 'button');
        ev.tabIndex = 0;
        ev.style.top = `${topPx}px`;
        ev.style.height = `${heightPx}px`;
        ev.title = `${item.name} (${formatTime(item.startTime)} – ${formatTime(item.endTime)})`;

        const widthPct = 100 / totalCols;
        ev.style.left = `calc(${colIdx * widthPct}% + 2px)`;
        ev.style.width = `calc(${widthPct}% - 4px)`;

        const topResize = document.createElement('div');
        topResize.className = 'sched-resize-handle sched-resize-top';

        const bottomResize = document.createElement('div');
        bottomResize.className = 'sched-resize-handle sched-resize-bottom';

        const titleEl = document.createElement('div');
        titleEl.className = 'cal-event-title';
        titleEl.textContent = item.name;

        const timeEl = document.createElement('div');
        timeEl.className = 'cal-event-time';
        timeEl.textContent = `${formatTime(item.startTime)} – ${formatTime(item.endTime)}`;

        ev.append(topResize, titleEl, timeEl, bottomResize);
        attachEventInteractions(ev, item, dayDate, startMin, endMin, colEls, days);
        col.appendChild(ev);
      }
    });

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

      if (entry && entry.items.length > 0) {
        const list = document.createElement('div');
        list.className = 'month-events';
        for (const item of entry.items) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'month-event-chip';
          chip.textContent = `${formatTime(item.startTime)} ${item.name}`;
          chip.addEventListener('click', () => openScheduleModal(item));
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
        if (entry && entry.items.length > 0) {
          btn.classList.add('has-sessions');
          btn.title = `${entry.items.length} planned • ${formatDuration(entry.totalMs)}`;
        }
        if (key === todayKey) btn.classList.add('is-today');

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
      const isActive = btn.dataset.schedView === currentView;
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

    const items = await getAllScheduleItems();
    const grouped = groupItemsByDay(items);
    viewport.innerHTML = '';

    if (currentView === 'day') {
      renderTimeGrid([startOfLocalDay(anchorDate)], grouped);
    } else if (currentView === 'week') {
      renderTimeGrid(getWeekDays(anchorDate), grouped);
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
    btn.addEventListener('click', () => setView(btn.dataset.schedView));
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

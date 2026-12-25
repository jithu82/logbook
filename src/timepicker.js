import { pad2 } from './time.js';

export function format12Hour(hours24, minutes) {
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const h12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${h12}:${pad2(minutes)} ${period}`;
}

export function initClockPicker() {
  const dialog = document.getElementById('clock-picker-dialog');
  const hourBtn = document.getElementById('clock-hour-display');
  const minBtn = document.getElementById('clock-min-display');
  const amBtn = document.getElementById('clock-am-btn');
  const pmBtn = document.getElementById('clock-pm-btn');
  const face = document.getElementById('clock-face');
  const hand = document.getElementById('clock-hand');
  const numbersLayer = document.getElementById('clock-numbers');
  const cancelBtn = document.getElementById('clock-cancel-btn');
  const okBtn = document.getElementById('clock-ok-btn');

  let mode = 'hour'; // 'hour' | 'minute'
  let hour12 = 9; // 1..12
  let minute = 0; // 0..59
  let isPM = false;
  let resolver = null;

  function renderClock() {
    hourBtn.textContent = pad2(hour12);
    minBtn.textContent = pad2(minute);
    hourBtn.classList.toggle('is-active', mode === 'hour');
    minBtn.classList.toggle('is-active', mode === 'minute');
    amBtn.classList.toggle('is-active', !isPM);
    pmBtn.classList.toggle('is-active', isPM);

    const angleDeg = mode === 'hour' ? (hour12 % 12) * 30 : minute * 6;
    hand.style.transform = `rotate(${angleDeg}deg)`;

    numbersLayer.innerHTML = '';
    const radius = 84;
    const center = 110;

    for (let i = 0; i < 12; i++) {
      const val = mode === 'hour' ? (i === 0 ? 12 : i) : i * 5;
      const deg = i * 30;
      const rad = ((deg - 90) * Math.PI) / 180;
      const x = center + radius * Math.cos(rad);
      const y = center + radius * Math.sin(rad);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'clock-num';
      btn.style.left = `${x}px`;
      btn.style.top = `${y}px`;
      btn.textContent = mode === 'hour' ? String(val) : pad2(val);

      const isSelected = mode === 'hour' ? val === hour12 : val === minute;
      if (isSelected) btn.classList.add('is-selected');

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (mode === 'hour') {
          hour12 = val;
          mode = 'minute';
          renderClock();
        } else {
          minute = val;
          renderClock();
        }
      });

      numbersLayer.appendChild(btn);
    }
  }

  function handleFacePointer(e) {
    const rect = face.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;

    if (mode === 'hour') {
      const idx = Math.round(deg / 30) % 12;
      hour12 = idx === 0 ? 12 : idx;
    } else {
      minute = Math.round(deg / 6) % 60;
    }
    renderClock();
  }

  face.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.clock-num')) return;
    handleFacePointer(e);

    function onMove(mv) {
      handleFacePointer(mv);
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (mode === 'hour') {
        mode = 'minute';
        renderClock();
      }
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  hourBtn.addEventListener('click', () => {
    mode = 'hour';
    renderClock();
  });

  minBtn.addEventListener('click', () => {
    mode = 'minute';
    renderClock();
  });

  amBtn.addEventListener('click', () => {
    isPM = false;
    renderClock();
  });

  pmBtn.addEventListener('click', () => {
    isPM = true;
    renderClock();
  });

  function closeWith(result) {
    if (dialog.open) dialog.close();
    if (resolver) {
      const r = resolver;
      resolver = null;
      r(result);
    }
  }

  cancelBtn.addEventListener('click', () => closeWith(null));
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeWith(null);
  });

  okBtn.addEventListener('click', () => {
    let h24 = hour12 % 12;
    if (isPM) h24 += 12;
    closeWith({ hours24: h24, minutes: minute });
  });

  function pickTime(initialHours24, initialMinutes) {
    return new Promise((resolve) => {
      resolver = resolve;
      isPM = initialHours24 >= 12;
      hour12 = initialHours24 % 12 === 0 ? 12 : initialHours24 % 12;
      minute = initialMinutes;
      mode = 'hour';
      renderClock();
      dialog.showModal();
    });
  }

  return { pickTime };
}

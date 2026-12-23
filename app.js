// Main Application UI Controller — Supervisor, School Coordinator, Instructor & Official Print Sheet
(function () {
  const Store = window.AppStore;
  const STATUS_META = Store.STATUS_META;
  const STATUS_KEYS = ['present', 'late', 'early', 'excused', 'sick', 'unexcused'];
  const SUPERVISOR_PIN = '48657112';
  const PIN_SESSION_KEY = 'ansung_supervisor_unlocked_v1';

  let state = Store.loadState();

  function isSupervisorUnlocked() {
    try { return sessionStorage.getItem(PIN_SESSION_KEY) === '1'; } catch { return false; }
  }
  function setSupervisorUnlocked(val) {
    try {
      if (val) sessionStorage.setItem(PIN_SESSION_KEY, '1');
      else sessionStorage.removeItem(PIN_SESSION_KEY);
    } catch {}
  }

  // Local ephemeral UI filters
  const viewState = {
    supervisorTab: 'courses', // 'courses' | 'calendar' | 'schools' | 'students' | 'logs'
    supervisorModeFilter: 'all', // 'all' | '오프라인' | '온라인'
    supervisorHubFilter: 'all',
    supervisorSearch: '',
    supStuCourseFilter: 'all',
    supStuSchoolFilter: 'all',
    supStuSearch: '',

    schoolTab: 'schedule', // 'schedule' (월간 달력) | 'excused' (일괄 공결) | 'students'
    schoolAlertsExpanded: false,
    schoolStudentSearch: '',
    schoolCourseFilter: 'all',

    // Calendar state (default 2027-04 so 3/30, 3/31, 4/1, 4/2, 4/3 moved classes + 4/27~4/30 exams show!)
    calYear: 2027,
    calMonth: 4, // 1..12
    calFilter: 'all', // 'all' | '오프라인' | '온라인' | 'changed'
    calShowAllSchoolEvents: true, // Show other schools' exam/trip schedules on diary too!
    calSelectedDate: '2027-04-27',

    printCourseId: null,
    printSigMode: 'digital', // 'digital' (전자서명 기본 우선) | 'blank' (수기 서명칸)
    printOrientation: 'landscape' // 'landscape' | 'portrait'
  };

  // DOM References
  const mainEl = document.getElementById('main-content');
  const modalRoot = document.getElementById('modal-root');
  const printOverlay = document.getElementById('print-overlay');
  const printDocEl = document.getElementById('print-document');
  const printTitleEl = document.getElementById('print-toolbar-title');
  const toastContainer = document.getElementById('toast-container');

  // ---------- Helpers ----------
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 2300);
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => showToast(successMsg || '클립보드에 복사되었습니다.'))
        .catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg || '클립보드에 복사되었습니다.');
    } catch {
      showToast('복사에 실패했습니다.');
    }
    ta.remove();
  }

  function persist() {
    Store.saveState(state);
  }

  function getCourse(courseId) {
    return state.courses.find((c) => c.id === courseId) || state.courses[0];
  }

  function getRateColor(rate) {
    if (rate >= 90) return 'var(--present)';
    if (rate >= 80) return 'var(--late)';
    return 'var(--unexcused)';
  }

  function updateNavIndicators() {
    document.querySelectorAll('[data-role]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.role === state.ui.role);
    });

    const brandSub = document.querySelector('.brand-sub');
    if (brandSub) {
      brandSub.textContent = `2027학년도 1학기 · ${state.courses.length}강좌 ${state.students.length}명`;
    }

    const modePill = document.getElementById('data-mode-pill');
    if (modePill) {
      const isDemo = state.dataMode === 'demo';
      modePill.classList.toggle('hidden', !isDemo);
    }

    const shortSchool = state.ui.selectedSchool.replace('고등학교', '고');
    const roleLabelEl = document.getElementById('school-role-label');
    if (roleLabelEl) {
      roleLabelEl.textContent = state.ui.role === 'school'
        ? `학교 담당자 · ${shortSchool}`
        : '학교 담당자';
    }

    // Show red dot on School tab if the currently selected school has unacknowledged schedule changes
    const schoolCourses = new Set(
      state.students.filter((s) => s.school === state.ui.selectedSchool).map((s) => s.courseId)
    );
    const hasUnread = state.scheduleChanges.some(
      (ch) => schoolCourses.has(ch.courseId) && !ch.acknowledgedSchools.includes(state.ui.selectedSchool)
    );
    document.getElementById('school-alert-dot')?.classList.toggle('hidden', !hasUnread);
    document.getElementById('mobile-school-alert-dot')?.classList.toggle('hidden', !hasUnread);

    renderSchoolNavDropdown();
  }

  function renderSchoolNavDropdown() {
    const menu = document.getElementById('school-nav-menu');
    if (!menu) return;
    const schools = Store.getSchoolsSummary(state);
    const ansung = schools.filter((s) => s.region === '안성');
    const yongin = schools.filter((s) => s.region === '용인');

    const renderGroup = (title, list) => `
      <div class="dropdown-group-label">${title}</div>
      ${list.map((sc) => {
        const isSel = state.ui.role === 'school' && state.ui.selectedSchool === sc.name;
        return `
          <button type="button" class="dropdown-item ${isSel ? 'selected' : ''}" data-dropdown-school="${esc(sc.name)}" role="menuitem">
            <span>${isSel ? '✓ ' : ''}${esc(sc.name)}</span>
            <span class="dropdown-item-right">
              ${sc.unreadChangeCount > 0 ? '<span class="badge badge-orange" style="padding:1px 5px;font-size:10px;">변동</span>' : ''}
              <span>${sc.totalStudents}명</span>
            </span>
          </button>
        `;
      }).join('')}
    `;

    menu.innerHTML = `
      ${renderGroup(`안성 지역 (${ansung.length}개교)`, ansung)}
      <div class="dropdown-divider"></div>
      ${renderGroup(`용인 권역 (${yongin.length}개교)`, yongin)}
    `;

    menu.querySelectorAll('[data-dropdown-school]').forEach((item) => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        state.ui.role = 'school';
        state.ui.selectedSchool = item.dataset.dropdownSchool;
        viewState.schoolCourseFilter = 'all';
        closeSchoolDropdown();
        persist();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  function toggleSchoolDropdown(forceOpen) {
    const wrap = document.getElementById('school-nav-dropdown-wrap');
    const menu = document.getElementById('school-nav-menu');
    const btn = document.getElementById('school-role-btn');
    if (!wrap || !menu || !btn) return;
    const willOpen = typeof forceOpen === 'boolean' ? forceOpen : menu.classList.contains('hidden');
    if (willOpen) renderSchoolNavDropdown();
    menu.classList.toggle('hidden', !willOpen);
    wrap.classList.toggle('open', willOpen);
    btn.setAttribute('aria-expanded', String(willOpen));
  }

  function closeSchoolDropdown() {
    toggleSchoolDropdown(false);
  }

  function openMobileSchoolPickerModal() {
    const schools = Store.getSchoolsSummary(state);
    const ansung = schools.filter((s) => s.region === '안성');
    const yongin = schools.filter((s) => s.region === '용인');

    const renderList = (title, list) => `
      <div class="dropdown-group-label" style="padding-left:2px;margin-top:6px;">${title}</div>
      <div style="display:flex;flex-direction:column;gap:4px;">
        ${list.map((sc) => {
          const isSel = state.ui.selectedSchool === sc.name;
          return `
            <button type="button" class="dropdown-item ${isSel ? 'selected' : ''}" data-mobile-pick-school="${esc(sc.name)}" style="border:1px solid ${isSel ? 'var(--primary-border)' : 'var(--border)'};padding:10px 12px;">
              <span>${isSel ? '✓ ' : ''}${esc(sc.name)}</span>
              <span class="dropdown-item-right">
                ${sc.unreadChangeCount > 0 ? '<span class="badge badge-orange">변동</span>' : ''}
                <span>${sc.totalStudents}명</span>
              </span>
            </button>
          `;
        }).join('')}
      </div>
    `;

    modalRoot.innerHTML = `
      <div class="modal-panel" style="max-width:420px;">
        <div class="modal-header">
          <h3 class="modal-title">학교 선택 (17개교)</h3>
          <button type="button" class="modal-close" id="modal-close-btn" aria-label="닫기">&times;</button>
        </div>
        ${renderList(`안성 지역 (${ansung.length}개교)`, ansung)}
        ${renderList(`용인 권역 (${yongin.length}개교)`, yongin)}
      </div>
    `;
    modalRoot.classList.remove('hidden');
    document.getElementById('modal-close-btn')?.addEventListener('click', () => modalRoot.classList.add('hidden'));
    modalRoot.querySelectorAll('[data-mobile-pick-school]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.role = 'school';
        state.ui.selectedSchool = btn.dataset.mobilePickSchool;
        viewState.schoolCourseFilter = 'all';
        modalRoot.classList.add('hidden');
        persist();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  // ---------- Main Render Dispatcher ----------
  function render() {
    updateNavIndicators();
    if (state.ui.role === 'supervisor') {
      renderSupervisorView();
    } else if (state.ui.role === 'school') {
      renderSchoolView();
    } else {
      renderInstructorView();
    }
  }

  // =========================================================================
  // REUSABLE MONTHLY CALENDAR COMPONENT (달별 한눈에 + 이동 표시 + 클릭 시 명단 모달)
  // =========================================================================
  function buildCalendarEvents(courses, schoolFilter) {
    const map = {};
    const pushEv = (dateIso, ev) => {
      if (!map[dateIso]) map[dateIso] = [];
      map[dateIso].push(ev);
    };

    courses.forEach((course) => {
      const enrolled = state.students.filter((st) =>
        st.courseId === course.id &&
        st.enrollmentStatus === 'active' &&
        (!schoolFilter || st.school === schoolFilter)
      );
      if (enrolled.length === 0) return;

      const sessions = state.sessionsByCourse[course.id] || [];
      sessions.forEach((sess) => {
        if (viewState.calFilter === '오프라인' && course.mode !== '오프라인') return;
        if (viewState.calFilter === '온라인' && course.mode !== '온라인') return;
        if (viewState.calFilter === 'changed' && !sess.changed) return;

        if (sess.changed && sess.originalDate !== sess.date) {
          pushEv(sess.originalDate, {
            kind: 'moved-from',
            course,
            sess,
            enrolledCount: enrolled.length,
            targetDate: sess.date
          });
          pushEv(sess.date, {
            kind: 'moved-to',
            course,
            sess,
            enrolledCount: enrolled.length,
            fromDate: sess.originalDate
          });
        } else if (sess.changed) {
          pushEv(sess.date, {
            kind: 'moved-to',
            course,
            sess,
            enrolledCount: enrolled.length,
            fromDate: sess.originalDate
          });
        } else {
          pushEv(sess.date, {
            kind: 'regular',
            course,
            sess,
            enrolledCount: enrolled.length
          });
        }
      });
    });

    const order = { 'moved-to': 0, regular: 1, 'moved-from': 2 };
    Object.values(map).forEach((list) => {
      list.sort((a, b) => {
        if (order[a.kind] !== order[b.kind]) return order[a.kind] - order[b.kind];
        if (a.course.mode !== b.course.mode) return a.course.mode === '오프라인' ? -1 : 1;
        return a.course.name.localeCompare(b.course.name, 'ko');
      });
    });
    return map;
  }

  function renderMonthlyCalendarHtml(courses, schoolFilter) {
    const year = viewState.calYear;
    const month = viewState.calMonth;
    const eventsByDate = buildCalendarEvents(courses, schoolFilter);

    const firstDay = new Date(year, month - 1, 1);
    const startWeekday = firstDay.getDay();
    const gridStart = new Date(year, month - 1, 1 - startWeekday);

    const daysInMonth = new Date(year, month, 0).getDate();
    const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

    const cellsHtml = [];
    for (let i = 0; i < totalCells; i++) {
      const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const inMonth = (d.getMonth() + 1) === month;
      const dow = d.getDay();
      const holidayName = Store.HOLIDAYS_2027[iso] || '';
      const evs = eventsByDate[iso] || [];
      const daySchoolEvs = (state.schoolEvents || []).filter((se) => {
        if (!(se.startDate <= iso && iso <= se.endDate)) return false;
        if (!schoolFilter) return true; // Supervisor sees all schools
        return viewState.calShowAllSchoolEvents ? true : (se.school === schoolFilter);
      }).sort((a, b) => {
        if (schoolFilter && a.school === schoolFilter && b.school !== schoolFilter) return -1;
        if (schoolFilter && b.school === schoolFilter && a.school !== schoolFilter) return 1;
        return a.school.localeCompare(b.school, 'ko');
      });

      const hasMoved = evs.some((e) => e.kind === 'moved-to' || e.kind === 'moved-from');
      const isSelected = viewState.calSelectedDate === iso;

      const schoolEvDesktopHtml = daySchoolEvs.map((se) => {
        const isMine = !schoolFilter || se.school === schoolFilter;
        const icon = se.category === '시험기간' ? '📝' : (se.category === '수학여행' ? '🚌' : '🎒');
        const shortSch = se.school.replace('고등학교', '고');
        const gradeTag = se.targetGrade && se.targetGrade !== 'all' ? `(${se.targetGrade.replace('학년', '')})` : '';
        return `
          <button type="button" class="cal-school-event ${isMine ? '' : 'is-other-school'}" data-cal-school-event="${se.id}" title="${esc(se.school)} ${esc(se.title)} (${se.startDate}~${se.endDate})">
            ${icon} ${esc(shortSch)} ${esc(se.title)}${gradeTag}
          </button>
        `;
      }).join('');

      const evDesktopHtml = evs.map((ev) => {
        const cls = ev.kind === 'moved-to'
          ? 'cal-ev-moved-to'
          : ev.kind === 'moved-from'
            ? 'cal-ev-moved-from'
            : (ev.course.mode === '오프라인' ? 'cal-ev-offline' : 'cal-ev-online');

        let subText = `${ev.sess.num}회 · ${ev.sess.time.split('~')[0]}`;
        if (ev.kind === 'moved-from') {
          subText = `→ ${Store.formatShortDate(ev.targetDate)} 이동`;
        } else if (ev.kind === 'moved-to') {
          subText = ev.fromDate !== ev.sess.date
            ? `★ ${Store.formatShortDate(ev.fromDate)}에서 이동`
            : `★ 시간·장소 변경 (${ev.sess.time.split('~')[0]})`;
        }

        return `
          <button type="button" class="cal-event ${cls}" data-cal-course="${ev.course.id}" data-cal-session="${ev.sess.num}">
            <span class="cal-ev-title">
              <span class="cal-ev-name">${esc(ev.course.name)}</span>
              <span class="cal-ev-count">${ev.enrolledCount}명</span>
            </span>
            <span class="cal-ev-sub">${esc(subText)}</span>
          </button>
        `;
      }).join('');

      const dotsHtml = [
        ...daySchoolEvs.slice(0, 2).map(() => '<span class="cal-m-dot school-event"></span>'),
        ...evs.slice(0, 5).map((ev) => {
          const dCls = ev.kind === 'moved-to'
            ? 'moved-to'
            : ev.kind === 'moved-from'
              ? 'moved-from'
              : (ev.course.mode === '오프라인' ? 'offline' : 'online');
          return `<span class="cal-m-dot ${dCls}"></span>`;
        })
      ].join('');

      cellsHtml.push(`
        <div class="cal-cell ${inMonth ? '' : 'other-month'} ${holidayName ? 'is-holiday' : ''} ${hasMoved ? 'has-moved' : ''} ${isSelected ? 'selected-day' : ''}" data-cal-date="${iso}">
          <div class="cal-cell-head">
            <span class="cal-date-num ${holidayName ? 'hol' : (dow === 0 ? 'sun' : dow === 6 ? 'sat' : '')}">
              ${inMonth ? d.getDate() : `${d.getMonth() + 1}/${d.getDate()}`}
            </span>
            ${holidayName ? `<span class="cal-holiday-label">${esc(holidayName)}</span>` : ((evs.length + daySchoolEvs.length) > 0 ? `<span class="mobile-only" style="font-size:9.5px;font-weight:700;color:var(--text-muted);">${evs.length + daySchoolEvs.length}</span>` : '')}
          </div>
          <div class="cal-events-desktop">${schoolEvDesktopHtml}${evDesktopHtml}</div>
          <div class="cal-dots-mobile">${dotsHtml}</div>
        </div>
      `);
    }

    const selIso = viewState.calSelectedDate;
    const selEvs = eventsByDate[selIso] || [];
    const selSchoolEvs = (state.schoolEvents || []).filter((se) => {
      if (!(se.startDate <= selIso && selIso <= se.endDate)) return false;
      if (!schoolFilter) return true;
      return viewState.calShowAllSchoolEvents ? true : (se.school === schoolFilter);
    });
    const selHoliday = Store.HOLIDAYS_2027[selIso] || '';
    const mobileAgendaHtml = `
      <div class="cal-mobile-agenda">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <strong style="font-size:14.5px;">${selIso} (${Store.getDayName(selIso)}요일)${selHoliday ? ` · ${selHoliday}` : ''}</strong>
          <span class="badge badge-gray">일정 ${selSchoolEvs.length + selEvs.length}건</span>
        </div>
        ${selSchoolEvs.length > 0 ? `
          <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px;">
            ${selSchoolEvs.map((se) => {
              const icon = se.category === '시험기간' ? '📝' : (se.category === '수학여행' ? '🚌' : '🎒');
              return `
                <button type="button" class="cal-school-event" style="padding:9px 11px;font-size:12.5px;white-space:normal;" data-cal-school-event="${se.id}">
                  ${icon} <strong>${esc(se.school.replace('고등학교', '고'))} ${esc(se.title)}</strong> (${se.targetGrade === 'all' ? '전학년' : esc(se.targetGrade)} · ${Store.formatShortDate(se.startDate)}~${Store.formatShortDate(se.endDate)} 일괄 공결)
                </button>
              `;
            }).join('')}
          </div>
        ` : ''}
        ${selEvs.length === 0 && selSchoolEvs.length === 0
          ? `<div style="font-size:13px;color:var(--text-muted);padding:10px 0;">${selHoliday ? '공휴일 휴강입니다.' : '이 날짜에 예정된 수업이 없습니다. 다른 날짜를 터치해 보세요.'}</div>`
          : `<div style="display:flex;flex-direction:column;gap:8px;">
              ${selEvs.map((ev) => {
                const cls = ev.kind === 'moved-to' ? 'cal-ev-moved-to' : ev.kind === 'moved-from' ? 'cal-ev-moved-from' : (ev.course.mode === '오프라인' ? 'cal-ev-offline' : 'cal-ev-online');
                const note = ev.kind === 'moved-from'
                  ? `원래 일정 → ${Store.formatShortDate(ev.targetDate)} ${ev.sess.time}로 이동됨`
                  : ev.kind === 'moved-to'
                    ? `★ 변경됨 (원래 ${Store.formatShortDate(ev.fromDate)} → ${Store.formatShortDate(ev.sess.date)} ${ev.sess.time})`
                    : `${ev.sess.num}회차 · ${ev.sess.time} · ${ev.sess.location}`;
                return `
                  <button type="button" class="cal-event ${cls}" style="padding:10px 12px;font-size:13px;" data-cal-course="${ev.course.id}" data-cal-session="${ev.sess.num}">
                    <span class="cal-ev-title">
                      <span class="cal-ev-name">[${esc(ev.course.mode)}] ${esc(ev.course.name)}</span>
                      <span class="cal-ev-count">${ev.enrolledCount}명 · 명단보기 →</span>
                    </span>
                    <span class="cal-ev-sub" style="font-size:11.5px;margin-top:2px;">${esc(note)}</span>
                  </button>
                `;
              }).join('')}
            </div>`}
      </div>
    `;

    const months = [3, 4, 5, 6, 7];
    return `
      <div class="cal-shell">
        <div class="cal-toolbar">
          <div class="cal-toolbar-top">
            <div class="cal-month-nav">
              <button type="button" class="btn btn-outline btn-sm" id="cal-prev-month" aria-label="이전 달">‹</button>
              <span class="cal-month-title">${year}년 ${month}월</span>
              <button type="button" class="btn btn-outline btn-sm" id="cal-next-month" aria-label="다음 달">›</button>
            </div>
            <div class="chip-row">
              ${months.map((m) => `
                <button type="button" class="chip ${month === m ? 'active' : ''}" data-cal-month="${m}">${m}월</button>
              `).join('')}
            </div>
          </div>

          <div class="chip-row">
            <button type="button" class="chip ${viewState.calFilter === 'all' ? 'active' : ''}" data-cal-filter="all">전체 과목</button>
            <button type="button" class="chip ${viewState.calFilter === '오프라인' ? 'active' : ''}" data-cal-filter="오프라인">오프라인 (외출)</button>
            <button type="button" class="chip ${viewState.calFilter === '온라인' ? 'active' : ''}" data-cal-filter="온라인">온라인</button>
            <button type="button" class="chip ${viewState.calFilter === 'changed' ? 'active' : ''}" data-cal-filter="changed">★ 변경된 수업만</button>
            ${schoolFilter ? `
              <button type="button" class="chip ${viewState.calShowAllSchoolEvents ? 'active' : ''}" id="cal-toggle-other-schools">
                📝 타교 시험·행사 함께 보기
              </button>
            ` : ''}
          </div>
        </div>

        <div class="cal-legend">
          <span class="cal-legend-item"><span class="cal-dot" style="background:#7c3aed;"></span>학교 시험·수학여행(일괄공결)</span>
          <span class="cal-legend-item"><span class="cal-dot" style="background:#10b981;"></span>오프라인(외출)</span>
          <span class="cal-legend-item"><span class="cal-dot" style="background:#2563eb;"></span>온라인</span>
          <span class="cal-legend-item"><span class="cal-dot" style="background:#f97316;"></span>일정 변경</span>
          <span class="cal-legend-item" style="color:#dc2626;">● 공휴일 휴강</span>
          <span style="margin-left:auto;font-weight:700;color:var(--primary);">※ 과목/일정 클릭 시 상세 확인</span>
        </div>

        <div class="cal-weekdays">
          <div class="cal-weekday sun">일</div>
          <div class="cal-weekday">월</div>
          <div class="cal-weekday">화</div>
          <div class="cal-weekday">수</div>
          <div class="cal-weekday">목</div>
          <div class="cal-weekday">금</div>
          <div class="cal-weekday sat">토</div>
        </div>

        <div class="cal-grid">
          ${cellsHtml.join('')}
        </div>

        ${mobileAgendaHtml}
      </div>
    `;
  }

  function bindCalendarEvents(schoolFilter) {
    document.getElementById('cal-prev-month')?.addEventListener('click', () => {
      if (viewState.calMonth > 1) {
        viewState.calMonth--;
      } else {
        viewState.calYear--;
        viewState.calMonth = 12;
      }
      viewState.calSelectedDate = `${viewState.calYear}-${String(viewState.calMonth).padStart(2, '0')}-01`;
      render();
    });

    document.getElementById('cal-next-month')?.addEventListener('click', () => {
      if (viewState.calMonth < 12) {
        viewState.calMonth++;
      } else {
        viewState.calYear++;
        viewState.calMonth = 1;
      }
      viewState.calSelectedDate = `${viewState.calYear}-${String(viewState.calMonth).padStart(2, '0')}-01`;
      render();
    });

    mainEl.querySelectorAll('[data-cal-month]').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewState.calYear = 2027;
        viewState.calMonth = Number(btn.dataset.calMonth);
        viewState.calSelectedDate = `${viewState.calYear}-${String(viewState.calMonth).padStart(2, '0')}-01`;
        render();
      });
    });

    mainEl.querySelectorAll('[data-cal-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewState.calFilter = btn.dataset.calFilter;
        render();
      });
    });

    document.getElementById('cal-toggle-other-schools')?.addEventListener('click', () => {
      viewState.calShowAllSchoolEvents = !viewState.calShowAllSchoolEvents;
      render();
    });

    mainEl.querySelectorAll('.cal-cell[data-cal-date]').forEach((cell) => {
      cell.addEventListener('click', (e) => {
        if (e.target.closest('[data-cal-course]') || e.target.closest('[data-cal-school-event]')) return;
        viewState.calSelectedDate = cell.dataset.calDate;
        render();
      });
    });

    mainEl.querySelectorAll('[data-cal-school-event]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openSchoolEventDetailModal(btn.dataset.calSchoolEvent, schoolFilter);
      });
    });

    mainEl.querySelectorAll('[data-cal-course]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openSessionDetailModal(btn.dataset.calCourse, Number(btn.dataset.calSession), schoolFilter);
      });
    });
  }

  // =========================================================================
  // MODAL 3: 달력 과목 클릭 시 — 참여 학생 명단 & 일정 이동 모달
  // =========================================================================
  function openSessionDetailModal(courseId, sessionNum, schoolFilter) {
    const course = getCourse(courseId);
    const sess = (state.sessionsByCourse[courseId] || []).find((s) => s.num === sessionNum);
    if (!sess) return;

    const students = state.students.filter((st) =>
      st.courseId === courseId &&
      st.enrollmentStatus === 'active' &&
      (!schoolFilter || st.school === schoolFilter)
    );
    const sAtt = state.attendance[courseId]?.[sessionNum] || {};
    const actor = schoolFilter ? `${schoolFilter} 담당교사` : course.instructor;

    modalRoot.innerHTML = `
      <div class="modal-panel" style="max-width:560px;">
        <div class="modal-header">
          <div>
            <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:4px;">
              <span class="badge ${course.mode === '오프라인' ? 'badge-orange' : 'badge-blue'}">${esc(course.mode)}</span>
              <span class="badge badge-gray">${esc(course.hubSchool)} 거점</span>
              <span class="badge badge-gray">${course.credits}단위 · ${course.totalHours}차시 (${(state.sessionsByCourse[course.id] || []).length}회)</span>
              ${sess.changed ? '<span class="badge badge-red">일정 변경됨</span>' : ''}
            </div>
            <h3 class="modal-title">${esc(course.name)} · ${sess.num}회차</h3>
          </div>
          <button type="button" class="modal-close" id="modal-close-btn" aria-label="닫기">&times;</button>
        </div>

        ${sess.changed ? `
          <div class="alert-card" style="margin-bottom:14px;">
            <div class="alert-diff" style="padding:8px 10px;">
              <span class="diff-old">${Store.formatShortDate(sess.originalDate)} ${esc(sess.originalTime)}</span>
              <span>→</span>
              <span class="diff-new">${Store.formatShortDate(sess.date)} ${esc(sess.time)}</span>
            </div>
            <div style="font-size:12.5px;color:var(--text-secondary);">
              <strong>변경 사유:</strong> ${esc(sess.changeReason)}<br/>
              <strong>장소·강사:</strong> ${esc(sess.location)} · ${esc(course.instructor)} (${esc(course.instructorOrg)}${course.instructorPhone ? ` · <a href="tel:${esc(course.instructorPhone)}" style="color:var(--primary);text-decoration:none;font-weight:700;">${esc(course.instructorPhone)}</a>` : ''})
            </div>
          </div>
        ` : `
          <div style="padding:10px 12px;background:var(--surface-subtle);border-radius:10px;font-size:13.5px;margin-bottom:14px;">
            <strong>운영 일시:</strong> ${sess.date} (${Store.getDayName(sess.date)}요일) ${esc(sess.time)} (${sess.hours}차시)<br/>
            <strong>수업 장소:</strong> ${esc(sess.location)} · 담당강사: <strong>${esc(course.instructor)}</strong> (${esc(course.instructorOrg)}${course.instructorPhone ? ` · <a href="tel:${esc(course.instructorPhone)}" style="color:var(--primary);text-decoration:none;font-weight:700;">${esc(course.instructorPhone)}</a>` : ''})
            ${course.courseNote ? `<br/><span style="font-size:12px;color:var(--text-secondary);">비고: ${esc(course.courseNote)}</span>` : ''}
          </div>
        `}

        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="font-size:14px;">
            ${schoolFilter ? `${esc(schoolFilter)} 이동·참여 명단` : '전체 수강 학생 명단'} (${students.length}명)
          </strong>
          <span style="font-size:12px;color:var(--text-muted);">학생별 결시 바로 등록</span>
        </div>

        <div style="display:flex;flex-direction:column;gap:6px;max-height:260px;overflow-y:auto;padding-right:2px;">
          ${students.map((st, idx) => {
            const rec = sAtt[st.id];
            const meta = rec?.status ? STATUS_META[rec.status] : null;
            return `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid var(--border);border-radius:9px;background:var(--surface);">
                <div style="min-width:0;">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span style="font-size:11.5px;color:var(--text-muted);width:18px;">${idx + 1}</span>
                    <strong style="font-size:14px;">${esc(st.name)}</strong>
                    <span style="font-size:12px;color:var(--text-secondary);">
                      ${schoolFilter ? '' : `${esc(st.school.replace('고등학교', '고'))} · `}${esc(st.grade)} ${esc(st.classNum)} ${esc(st.number)}
                    </span>
                    ${meta ? `<span class="badge ${meta.badgeClass}">${esc(meta.short)}</span>` : ''}
                  </div>
                  ${rec?.note ? `<div style="font-size:11.5px;color:var(--text-secondary);margin-top:2px;padding-left:24px;">사유: ${esc(rec.note)}</div>` : ''}
                </div>
                <button type="button" class="btn btn-outline btn-sm" data-modal-abs="${st.id}">결시 등록</button>
              </div>
            `;
          }).join('')}
        </div>

        <div class="modal-footer" style="flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="modal-detail-copy">안내문 복사</button>
          <button type="button" class="btn btn-outline btn-sm" id="modal-detail-print">출석부 출력</button>
          <button type="button" class="btn btn-warning btn-sm" id="modal-detail-move">날짜 이동 (일정 변경)</button>
          <button type="button" class="btn btn-primary btn-sm" id="modal-detail-att">출석 체크 열기</button>
        </div>
      </div>
    `;

    modalRoot.classList.remove('hidden');
    const closeModal = () => modalRoot.classList.add('hidden');
    document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);

    modalRoot.querySelectorAll('[data-modal-abs]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openAbsenceModal(btn.dataset.modalAbs, sessionNum);
      });
    });

    document.getElementById('modal-detail-move')?.addEventListener('click', () => {
      openScheduleChangeModal(courseId, sessionNum, actor);
    });

    document.getElementById('modal-detail-print')?.addEventListener('click', () => {
      closeModal();
      openPrintPreview(courseId);
    });

    document.getElementById('modal-detail-att')?.addEventListener('click', () => {
      closeModal();
      state.ui.role = 'instructor';
      state.ui.selectedCourseId = courseId;
      state.ui.selectedSessionNum = sessionNum;
      persist();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.getElementById('modal-detail-copy')?.addEventListener('click', () => {
      const titleTag = schoolFilter ? ` - ${schoolFilter}` : '';
      const changeLine = sess.changed
        ? `■ 일정 변경: ${Store.formatShortDate(sess.originalDate)} ${sess.originalTime} → ${Store.formatShortDate(sess.date)} ${sess.time}\n■ 변경 사유: ${sess.changeReason}\n`
        : `■ 운영 일시: ${Store.formatShortDate(sess.date)} ${sess.time}\n`;
      const msg =
`[안성 공동교육과정 수업 안내${titleTag}]
■ 과목명: ${course.name} (${sess.num}회차 / ${course.mode})
${changeLine}■ 수업 장소: ${sess.location}
■ 참여 학생(${students.length}명): ${students.map((s) => s.name).join(', ')}`;
      copyText(msg, '수업 및 참여 명단 안내문이 복사되었습니다!');
    });
  }

  // =========================================================================
  // MODAL 3B: 학교 일괄 공결 등록 (시험기간 · 수학여행 · 체험학습) & 상세 모달
  // =========================================================================
  function openBulkExcusedModal(schoolName) {
    const allSchools = Array.from(new Set(state.students.map((s) => s.school))).sort((a, b) => a.localeCompare(b, 'ko'));
    const canPickSchool = !schoolName && isSupervisorUnlocked();
    const initialSchool = schoolName || state.ui.selectedSchool || allSchools[0];

    const presets = [
      { category: '시험기간', title: '1차 지필고사', days: 4, grade: 'all' },
      { category: '시험기간', title: '2차 지필고사', days: 4, grade: 'all' },
      { category: '수학여행', title: '수학여행', days: 3, grade: '2학년' },
      { category: '체험학습', title: '현장체험학습', days: 1, grade: 'all' },
      { category: '학교행사', title: '학교 공식행사', days: 1, grade: 'all' }
    ];

    modalRoot.innerHTML = `
      <div class="modal-panel" style="max-width:520px;">
        <div class="modal-header">
          <div>
            <h3 class="modal-title">학교 일괄 공결 등록</h3>
            <div style="font-size:12.5px;color:var(--text-secondary);margin-top:2px;">
              시험기간·수학여행·체험학습 기간을 올리면 달력에 표시되고 출석부에 자동 공결 처리됩니다.
            </div>
          </div>
          <button type="button" class="modal-close" id="modal-close-btn" aria-label="닫기">&times;</button>
        </div>

        <form id="bulk-excused-form">
          <div class="form-group">
            <label class="form-label">소속 학교</label>
            ${canPickSchool ? `
              <select id="bulk-school" class="select-control">
                ${allSchools.map((sc) => `<option value="${esc(sc)}" ${sc === initialSchool ? 'selected' : ''}>${esc(sc)}</option>`).join('')}
              </select>
            ` : `
              <input id="bulk-school" class="input-control" type="text" value="${esc(initialSchool)}" readonly style="background:var(--surface-subtle);font-weight:700;" />
            `}
          </div>

          <div class="form-group">
            <label class="form-label">공결 사유 빠른 선택</label>
            <div class="preset-chip-grid" id="bulk-preset-grid">
              ${presets.map((p, i) => `
                <button type="button" class="preset-chip ${i === 0 ? 'active' : ''}" data-preset-idx="${i}">
                  ${p.category === '시험기간' ? '📝' : p.category === '수학여행' ? '🚌' : '🎒'} ${esc(p.title)}
                </button>
              `).join('')}
            </div>
          </div>

          <div class="form-row-2">
            <div class="form-group">
              <label class="form-label" for="bulk-category">구분</label>
              <select id="bulk-category" class="select-control">
                <option value="시험기간" selected>시험기간 (지필고사)</option>
                <option value="수학여행">수학여행</option>
                <option value="체험학습">체험학습</option>
                <option value="학교행사">기타 학교 공식행사</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="bulk-title">일정 명칭 (달력 표기)</label>
              <input id="bulk-title" class="input-control" type="text" value="1차 지필고사" placeholder="예: 1차 지필고사, 2학년 수학여행" required />
            </div>
          </div>

          <div class="form-row-2">
            <div class="form-group">
              <label class="form-label" for="bulk-start">시작일</label>
              <input id="bulk-start" class="input-control" type="date" value="2027-04-27" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="bulk-end">종료일</label>
              <input id="bulk-end" class="input-control" type="date" value="2027-04-30" required />
            </div>
          </div>

          <div style="display:flex;align-items:center;gap:6px;margin:-6px 0 12px;flex-wrap:wrap;">
            <span style="font-size:11.5px;color:var(--text-muted);font-weight:600;">기간 빠른 설정:</span>
            <button type="button" class="btn btn-outline btn-sm" style="min-height:28px;font-size:11.5px;" data-bulk-days="1">1일</button>
            <button type="button" class="btn btn-outline btn-sm" style="min-height:28px;font-size:11.5px;" data-bulk-days="3">3일간</button>
            <button type="button" class="btn btn-outline btn-sm" style="min-height:28px;font-size:11.5px;" data-bulk-days="4">4일간</button>
            <button type="button" class="btn btn-outline btn-sm" style="min-height:28px;font-size:11.5px;" data-bulk-days="5">5일간</button>
          </div>

          <div class="form-row-2">
            <div class="form-group">
              <label class="form-label" for="bulk-grade">적용 대상 학년</label>
              <select id="bulk-grade" class="select-control">
                <option value="all" selected>전학년 전체</option>
                <option value="1학년">1학년만</option>
                <option value="2학년">2학년만</option>
                <option value="3학년">3학년만</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="bulk-doc">공문 번호 (선택)</label>
              <input id="bulk-doc" class="input-control" type="text" placeholder="예: 가온고-2027-4012" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="bulk-note">비고 (선택)</label>
            <input id="bulk-note" class="input-control" type="text" placeholder="예: 중간고사 기간 전학년 일괄 공결" />
          </div>

          <div id="bulk-impact-box" class="impact-preview-box"></div>

          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="modal-cancel-btn">취소</button>
            <button type="submit" class="btn btn-primary">달력 등록 & 일괄 공결 적용</button>
          </div>
        </form>
      </div>
    `;

    modalRoot.classList.remove('hidden');
    const closeModal = () => modalRoot.classList.add('hidden');
    document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
    document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);

    const schoolEl = document.getElementById('bulk-school');
    const catEl = document.getElementById('bulk-category');
    const titleEl = document.getElementById('bulk-title');
    const startEl = document.getElementById('bulk-start');
    const endEl = document.getElementById('bulk-end');
    const gradeEl = document.getElementById('bulk-grade');
    const impactBox = document.getElementById('bulk-impact-box');

    function setDurationDays(days) {
      if (!startEl.value) return;
      const [y, m, d] = startEl.value.split('-').map(Number);
      const endDate = new Date(y, m - 1, d + (days - 1));
      const iso = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;
      endEl.value = iso;
      updateImpact();
    }

    function updateImpact() {
      const sDate = startEl.value;
      const eDate = endEl.value;
      if (!sDate || !eDate || eDate < sDate) {
        impactBox.innerHTML = '종료일은 시작일과 같거나 이후 날짜로 선택해 주세요.';
        return;
      }
      const imp = Store.previewSchoolEventImpact(state, {
        school: schoolEl.value,
        startDate: sDate,
        endDate: eDate,
        targetGrade: gradeEl.value
      });
      const daySpan = Math.round((new Date(eDate) - new Date(sDate)) / 86400000) + 1;
      impactBox.innerHTML = `
        <strong>자동 반영 미리보기 (${daySpan}일간 · ${esc(schoolEl.value.replace('고등학교', '고'))} ${gradeEl.value === 'all' ? '전학년' : esc(gradeEl.value)}):</strong><br/>
        해당 기간에 열리는 공동교육과정 <strong>${imp.affectedCourses}개 강좌 (${imp.matchedSessions}회차)</strong>에 수강 중인
        학생 총 <strong>${imp.affectedEntries}건(연인원)</strong>이 출석부에 자동으로 <strong>'인정결(학교일정)'</strong> 처리되며, 월간 달력(다이어리)에 모든 학교가 볼 수 있게 표시됩니다.
      `;
    }

    modalRoot.querySelectorAll('[data-preset-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[Number(btn.dataset.presetIdx)];
        modalRoot.querySelectorAll('[data-preset-idx]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        catEl.value = p.category;
        titleEl.value = p.title;
        gradeEl.value = p.grade;
        setDurationDays(p.days);
      });
    });

    modalRoot.querySelectorAll('[data-bulk-days]').forEach((btn) => {
      btn.addEventListener('click', () => setDurationDays(Number(btn.dataset.bulkDays)));
    });

    [schoolEl, startEl, endEl, gradeEl].forEach((el) => el?.addEventListener('change', updateImpact));
    updateImpact();

    document.getElementById('bulk-excused-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (endEl.value < startEl.value) {
        showToast('종료일이 시작일보다 빠를 수 없습니다.');
        return;
      }
      const ev = {
        id: 'EVT-' + Date.now().toString().slice(-6),
        school: schoolEl.value,
        category: catEl.value,
        title: titleEl.value.trim() || catEl.value,
        startDate: startEl.value,
        endDate: endEl.value,
        targetGrade: gradeEl.value,
        docNo: document.getElementById('bulk-doc').value.trim(),
        note: document.getElementById('bulk-note').value.trim(),
        createdAt: new Date().toLocaleString('ko-KR')
      };
      if (!Array.isArray(state.schoolEvents)) state.schoolEvents = [];
      state.schoolEvents.unshift(ev);
      const count = Store.applySchoolEventToAttendance(state, ev);
      // Jump calendar to that month so user immediately sees it on the diary!
      const [sy, sm] = ev.startDate.split('-').map(Number);
      viewState.calYear = sy;
      viewState.calMonth = sm;
      viewState.calSelectedDate = ev.startDate;
      persist();
      closeModal();
      showToast(`[${ev.school.replace('고등학교', '고')}] ${ev.title} 등록 완료 — 출석부 ${count}건 자동 인정결 반영!`);
      render();
    });
  }

  function openSchoolEventDetailModal(eventId, viewerSchool) {
    const ev = (state.schoolEvents || []).find((e) => e.id === eventId);
    if (!ev) return;
    const imp = Store.previewSchoolEventImpact(state, ev);
    const daySpan = Math.round((new Date(ev.endDate) - new Date(ev.startDate)) / 86400000) + 1;
    const canDelete = isSupervisorUnlocked() || (viewerSchool && viewerSchool === ev.school);
    const icon = ev.category === '시험기간' ? '📝' : (ev.category === '수학여행' ? '🚌' : '🎒');

    modalRoot.innerHTML = `
      <div class="modal-panel" style="max-width:460px;">
        <div class="modal-header">
          <div>
            <div style="display:flex;gap:6px;margin-bottom:4px;">
              <span class="badge badge-purple">${icon} ${esc(ev.category)} (일괄 공결)</span>
              <span class="badge badge-gray">${ev.targetGrade === 'all' ? '전학년' : esc(ev.targetGrade)}</span>
            </div>
            <h3 class="modal-title">${esc(ev.school)} · ${esc(ev.title)}</h3>
          </div>
          <button type="button" class="modal-close" id="modal-close-btn" aria-label="닫기">&times;</button>
        </div>

        <div style="padding:12px 14px;background:var(--surface-subtle);border-radius:10px;font-size:13.5px;line-height:1.65;margin-bottom:14px;">
          <div><strong>기간:</strong> ${ev.startDate} (${Store.getDayName(ev.startDate)}) ~ ${ev.endDate} (${Store.getDayName(ev.endDate)}) · <strong>${daySpan}일간</strong></div>
          <div><strong>출석부 자동 반영:</strong> ${imp.affectedCourses}개 강좌 (${imp.matchedSessions}회차) · 총 ${imp.affectedEntries}건 인정결 처리</div>
          ${ev.docNo ? `<div><strong>공문 번호:</strong> ${esc(ev.docNo)}</div>` : ''}
          ${ev.note ? `<div><strong>비고:</strong> ${esc(ev.note)}</div>` : ''}
        </div>

        <div class="modal-footer">
          ${canDelete ? `<button type="button" class="btn btn-danger-outline btn-sm" id="btn-del-school-event">일정 삭제 (공결 해제)</button>` : ''}
          <button type="button" class="btn btn-primary btn-sm" id="modal-ok-btn">확인</button>
        </div>
      </div>
    `;
    modalRoot.classList.remove('hidden');
    const closeModal = () => modalRoot.classList.add('hidden');
    document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
    document.getElementById('modal-ok-btn')?.addEventListener('click', closeModal);
    document.getElementById('btn-del-school-event')?.addEventListener('click', () => {
      if (!confirm(`[${ev.school}] ${ev.title} 일괄 공결을 삭제할까요?\n자동 반영된 인정결 표시도 함께 해제됩니다.`)) return;
      Store.removeSchoolEvent(state, ev.id);
      persist();
      closeModal();
      showToast('일괄 공결 일정이 삭제되고 자동 공결 처리가 해제되었습니다.');
      render();
    });
  }

  // =========================================================================
  // ROLE 1: 장학사 / 교육지원청 (Supervisor Dashboard — PIN 보호 + 학생 등록/제외)
  // =========================================================================
  function renderSupervisorPinGate() {
    mainEl.innerHTML = `
      <div class="pin-gate-card">
        <div class="pin-lock-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
        </div>
        <h2 style="margin:0 0 6px;font-size:20px;font-weight:800;">장학사 권한 인증</h2>
        <p style="margin:0 0 18px;font-size:13.5px;color:var(--text-secondary);">
          전체 출석률 대시보드 및 학생 등록·제외 관리는<br/>장학사 비밀번호 입력 후 이용할 수 있습니다.
        </p>
        <form id="supervisor-pin-form">
          <input id="supervisor-pin-input" class="input-control" type="password" inputmode="numeric" autocomplete="off" placeholder="장학사 비밀번호 입력" style="text-align:center;font-size:18px;letter-spacing:0.2em;" required />
          <div id="supervisor-pin-error" class="pin-error"></div>
          <button type="submit" class="btn btn-primary btn-lg" style="width:100%;margin-top:8px;">인증 후 열기</button>
        </form>
      </div>
    `;
    const pinInput = document.getElementById('supervisor-pin-input');
    const pinErr = document.getElementById('supervisor-pin-error');
    setTimeout(() => pinInput?.focus(), 40);

    document.getElementById('supervisor-pin-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (pinInput.value.trim() === SUPERVISOR_PIN) {
        setSupervisorUnlocked(true);
        showToast('장학사 권한이 인증되었습니다.');
        render();
      } else {
        pinErr.textContent = '비밀번호가 일치하지 않습니다. 다시 확인해 주세요.';
        pinInput.value = '';
        pinInput.focus();
      }
    });
  }

  function renderSupervisorView() {
    if (!isSupervisorUnlocked()) {
      renderSupervisorPinGate();
      return;
    }

    const stats = Store.getOverallStats(state);
    const hubs = ['all', ...Array.from(new Set(state.courses.map((c) => c.hubSchool)))];

    let tabContentHtml = '';

    if (viewState.supervisorTab === 'courses') {
      const filteredCourses = state.courses.filter((c) => {
        if (viewState.supervisorModeFilter !== 'all' && c.mode !== viewState.supervisorModeFilter) return false;
        if (viewState.supervisorHubFilter !== 'all' && c.hubSchool !== viewState.supervisorHubFilter) return false;
        if (viewState.supervisorSearch) {
          const q = viewState.supervisorSearch.toLowerCase();
          if (!c.name.toLowerCase().includes(q) && !c.hubSchool.toLowerCase().includes(q)) return false;
        }
        return true;
      });

      const cardsHtml = filteredCourses.map((c) => {
        const cs = Store.getCourseStats(state, c.id);
        const modeBadge = c.mode === '오프라인'
          ? '<span class="badge badge-orange">오프라인</span>'
          : '<span class="badge badge-blue">온라인</span>';
        const changeBadge = cs.changedSessions > 0
          ? `<span class="badge badge-amber">일정변동 ${cs.changedSessions}건</span>`
          : '';
        const riskBadge = cs.atRiskCount > 0
          ? `<span class="badge badge-red">출결주의 ${cs.atRiskCount}명</span>`
          : '';

        return `
          <article class="course-card">
            <div class="course-card-top">
              <div>
                <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;">
                  ${modeBadge}
                  <span class="badge badge-gray">${esc(c.programType)}</span>
                  <span class="badge badge-gray">${esc(c.hubSchool)}</span>
                  ${changeBadge}
                  ${riskBadge}
                </div>
                <h3 class="course-name">${esc(c.name)}</h3>
              </div>
              <div style="text-align:right;flex-shrink:0;">
                <div style="font-size:20px;font-weight:800;color:${getRateColor(cs.rate)};">${cs.rate}%</div>
                <div style="font-size:11px;color:var(--text-muted);">${cs.completedSessions}/${cs.totalSessions}회차</div>
              </div>
            </div>

            <div class="course-meta">
              <span>${esc(c.scheduleRoster)}</span>
              <span>·</span>
              <span>${esc(c.location)}</span>
              <span>·</span>
              <span>강사: <strong>${esc(c.instructor)}</strong> (${esc(c.instructorOrg)})</span>
              <span>·</span>
              <span>${cs.activeStudents}명${cs.withdrawnCount ? ` (철회 ${cs.withdrawnCount})` : ''}</span>
            </div>

            <div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${cs.rate}%;background:${getRateColor(cs.rate)};"></div>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-muted);margin-top:5px;">
                <span>인정결 ${cs.excusedRecords}건 · 미인정(병결포함) ${cs.unexcusedRecords}건</span>
                <span>서명완료 ${cs.signedSessions}회</span>
              </div>
            </div>

            <div class="course-card-actions">
              <button type="button" class="btn btn-outline btn-sm" data-action="open-print" data-course="${c.id}">출석부·시간표 출력</button>
              <button type="button" class="btn btn-soft btn-sm" data-action="jump-instructor" data-course="${c.id}">출석 체크 열기</button>
            </div>
          </article>
        `;
      }).join('');

      tabContentHtml = `
        <div class="card card-pad" style="margin-bottom:14px;">
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:10px;">
            <div class="chip-row">
              <button type="button" class="chip ${viewState.supervisorModeFilter === 'all' ? 'active' : ''}" data-sup-mode="all">전체 (${state.courses.length})</button>
              <button type="button" class="chip ${viewState.supervisorModeFilter === '오프라인' ? 'active' : ''}" data-sup-mode="오프라인">오프라인 (${stats.offlineCourses})</button>
              <button type="button" class="chip ${viewState.supervisorModeFilter === '온라인' ? 'active' : ''}" data-sup-mode="온라인">온라인 (${stats.onlineCourses})</button>
            </div>
            <div style="min-width:200px;flex:0 1 240px;">
              <input id="sup-search" class="input-control" style="min-height:36px;padding:6px 11px;" type="search" placeholder="강좌명 또는 거점교 검색..." value="${esc(viewState.supervisorSearch)}" />
            </div>
          </div>
          <div class="chip-row">
            ${hubs.map((h) => `
              <button type="button" class="chip ${viewState.supervisorHubFilter === h ? 'active' : ''}" data-sup-hub="${esc(h)}">
                ${h === 'all' ? '거점교 전체' : esc(h)}
              </button>
            `).join('')}
          </div>
        </div>
        <div class="course-grid">${cardsHtml || '<div class="empty-state">검색 조건에 맞는 강좌가 없습니다.</div>'}</div>
      `;
    } else if (viewState.supervisorTab === 'calendar') {
      tabContentHtml = renderMonthlyCalendarHtml(state.courses, null);
    } else if (viewState.supervisorTab === 'schools') {
      const schools = Store.getSchoolsSummary(state);
      tabContentHtml = `
        <div class="rule-box info">
          학교 카드를 터치하면 해당 <strong>학교 담당자 화면</strong>으로 바로 이동해 시간표 변동 알림과 소속 학생 출결을 확인할 수 있습니다.
        </div>
        <div class="school-list">
          ${schools.map((sc) => `
            <button type="button" class="school-card" data-action="jump-school" data-school="${esc(sc.name)}">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;width:100%;">
                <div>
                  <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;">
                    <span class="badge ${sc.region === '안성' ? 'badge-blue' : 'badge-gray'}">${esc(sc.region)}</span>
                    ${sc.unreadChangeCount > 0 ? `<span class="badge badge-orange">일정변동 ${sc.unreadChangeCount}</span>` : ''}
                  </div>
                  <div style="font-size:15.5px;font-weight:800;">${esc(sc.name)}</div>
                </div>
                <div style="text-align:right;">
                  <div style="font-size:19px;font-weight:800;color:${getRateColor(sc.avgRate)};">${sc.avgRate}%</div>
                  <div style="font-size:11px;color:var(--text-muted);">${sc.activeStudents}명 / ${sc.courseCount}강좌</div>
                </div>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${sc.avgRate}%;background:${getRateColor(sc.avgRate)};"></div>
              </div>
              <div style="display:flex;justify-content:space-between;width:100%;font-size:12px;color:var(--text-secondary);">
                <span>인정결 ${sc.excusedCount} · 미인정(병결포함) ${sc.unexcusedCount}</span>
                <span style="color:var(--primary);font-weight:700;">담당자 보기 →</span>
              </div>
            </button>
          `).join('')}
        </div>
      `;
    } else if (viewState.supervisorTab === 'students') {
      const allSchools = Array.from(new Set(state.students.map((s) => s.school))).sort((a, b) => a.localeCompare(b, 'ko'));
      const filteredStus = state.students.filter((st) => {
        if (viewState.supStuCourseFilter !== 'all' && st.courseId !== viewState.supStuCourseFilter) return false;
        if (viewState.supStuSchoolFilter !== 'all' && st.school !== viewState.supStuSchoolFilter) return false;
        if (viewState.supStuSearch) {
          const q = viewState.supStuSearch.toLowerCase();
          if (!st.name.toLowerCase().includes(q) && !st.school.toLowerCase().includes(q) && !st.courseName.toLowerCase().includes(q)) return false;
        }
        return true;
      });

      tabContentHtml = `
        <div class="card card-pad" style="margin-bottom:12px;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
            <div style="display:flex;flex-wrap:wrap;gap:8px;flex:1;min-width:240px;">
              <input id="sup-stu-search" class="input-control" style="flex:1;min-width:160px;min-height:38px;" type="search" placeholder="학생 이름, 학교, 과목 검색..." value="${esc(viewState.supStuSearch)}" />
              <select id="sup-stu-course" class="select-control" style="width:auto;min-width:165px;min-height:38px;">
                <option value="all">과목 전체 (${state.courses.length})</option>
                ${state.courses.map((c) => `<option value="${c.id}" ${viewState.supStuCourseFilter === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
              <select id="sup-stu-school" class="select-control" style="width:auto;min-width:155px;min-height:38px;">
                <option value="all">학교 전체 (${allSchools.length})</option>
                ${allSchools.map((sc) => `<option value="${esc(sc)}" ${viewState.supStuSchoolFilter === sc ? 'selected' : ''}>${esc(sc)}</option>`).join('')}
              </select>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="btn-sup-add-student" style="min-height:38px;">+ 학생 신규 등록</button>
          </div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:8px;">
            검색 결과 <strong>${filteredStus.length}명</strong> (전체 ${state.students.length}명 · 수강중 ${stats.activeStudents}명 · 철회 ${stats.withdrawnStudents}명) — 등록·제외 내역은 학교 담당자·강사 출석부·달력에 즉시 반영됩니다.
          </div>
        </div>

        <div class="att-list">
          ${filteredStus.map((st, idx) => {
            const c = getCourse(st.courseId);
            const isW = st.enrollmentStatus === 'withdrawn';
            const stStats = Store.getStudentStats(state, st);
            return `
              <div class="att-card" style="${isW ? 'opacity:0.65;background:#fafafa;' : ''}">
                <div class="att-row-left">
                  <div class="att-row-main">
                    <span class="att-student-name">
                      <span class="att-seq">${idx + 1}</span>
                      <span>${esc(st.name)}</span>
                    </span>
                    <span class="badge ${c.mode === '오프라인' ? 'badge-orange' : 'badge-blue'}">${esc(c.name)}</span>
                    <span class="badge ${st.region === '안성' ? 'badge-gray' : 'badge-purple'}">${esc(st.region)}</span>
                    ${isW ? '<span class="badge badge-red">수강철회</span>' : ''}
                    <span class="att-student-meta">
                      ${esc(st.school)} · ${esc(st.grade)} ${esc(st.classNum)} ${esc(st.number)} · 출석률 <strong style="color:${getRateColor(stStats.rate)};">${stStats.rate}%</strong>
                    </span>
                  </div>
                  ${isW && st.statusNote ? `<div style="font-size:11.5px;color:var(--text-muted);">사유: ${esc(st.statusNote)}</div>` : ''}
                </div>
                <div class="att-row-right" style="flex-direction:row;gap:6px;">
                  <button type="button" class="btn btn-outline btn-sm" data-sup-toggle-withdraw="${st.id}">
                    ${isW ? '수강 복귀' : '수강 철회'}
                  </button>
                  <button type="button" class="btn btn-danger-outline btn-sm" data-sup-delete-student="${st.id}">명단 제외</button>
                </div>
              </div>
            `;
          }).join('') || '<div class="empty-state">조건에 맞는 학생이 없습니다.</div>'}
        </div>
      `;
    } else {
      // Unified timeline of schedule changes + pre-registered absences + withdrawn students
      const changesHtml = state.scheduleChanges.map((ch) => {
        const course = getCourse(ch.courseId);
        return `
          <div class="alert-card">
            <div class="alert-card-head">
              <div class="alert-title">
                <span class="badge badge-orange">시간표 변경</span>
                <span>${esc(course.name)} (${ch.sessionNum}회차)</span>
                <span class="badge badge-gray">${esc(course.hubSchool)}</span>
              </div>
              <span style="font-size:11.5px;color:var(--text-muted);">${esc(ch.createdAt)}</span>
            </div>
            <div class="alert-diff">
              <span class="diff-old">${Store.formatShortDate(ch.oldDate)} ${esc(ch.oldTime)}</span>
              <span>→</span>
              <span class="diff-new">${Store.formatShortDate(ch.newDate)} ${esc(ch.newTime)} · ${esc(ch.newLocation)}</span>
            </div>
            <div style="font-size:13px;color:var(--text-secondary);">사유: ${esc(ch.reason)} (${esc(ch.changedBy)})</div>
          </div>
        `;
      }).join('');

      const preRegsHtml = state.preRegistrations.map((pr) => {
        const stu = state.students.find((s) => s.id === pr.studentId);
        const course = getCourse(pr.courseId);
        const meta = STATUS_META[pr.status];
        return `
          <div class="student-manage-card">
            <div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                <span class="badge ${meta.badgeClass}">${esc(meta.short)}</span>
                <strong>${esc(stu?.name)}</strong>
                <span style="font-size:13px;color:var(--text-secondary);">${esc(pr.school)} · ${esc(course.name)} (${pr.sessionNum}회차)</span>
              </div>
              <div style="font-size:12.5px;color:var(--text-secondary);">
                사유: ${esc(pr.reason)}${pr.docNo ? ` · 공문번호: ${esc(pr.docNo)}` : ''}
              </div>
            </div>
            <button type="button" class="btn btn-outline btn-sm" data-action="jump-instructor" data-course="${pr.courseId}" data-session="${pr.sessionNum}">강사 출석부 확인</button>
          </div>
        `;
      }).join('');

      const schoolEvLogsHtml = (state.schoolEvents || []).map((ev) => {
        const imp = Store.previewSchoolEventImpact(state, ev);
        const icon = ev.category === '시험기간' ? '📝' : (ev.category === '수학여행' ? '🚌' : '🎒');
        return `
          <div class="student-manage-card">
            <div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                <span class="badge badge-purple">${icon} ${esc(ev.category)}</span>
                <strong>${esc(ev.school)} · ${esc(ev.title)}</strong>
                <span class="badge badge-gray">${ev.targetGrade === 'all' ? '전학년' : esc(ev.targetGrade)}</span>
              </div>
              <div style="font-size:12.5px;color:var(--text-secondary);">
                기간: <strong>${Store.formatShortDate(ev.startDate)} ~ ${Store.formatShortDate(ev.endDate)}</strong> · 자동 인정결 ${imp.affectedEntries}건 (${imp.affectedCourses}강좌)${ev.docNo ? ` · 공문: ${esc(ev.docNo)}` : ''}
              </div>
            </div>
            <button type="button" class="btn btn-danger-outline btn-sm" data-del-bulk-event="${ev.id}">삭제</button>
          </div>
        `;
      }).join('');

      tabContentHtml = `
        <div class="section-header">
          <h3 class="section-title">학교별 일괄 공결 (시험·수학여행·체험학습) (${(state.schoolEvents || []).length}건)</h3>
          <button type="button" class="btn btn-primary btn-sm" id="btn-sup-add-bulk-event">+ 학교 일괄 공결 등록</button>
        </div>
        <div class="student-manage-list" style="margin-bottom:20px;">${schoolEvLogsHtml || '<div class="empty-state">등록된 학교 일괄 공결 일정이 없습니다.</div>'}</div>
        <div class="section-header"><h3 class="section-title">시간표 변동 내역 (${state.scheduleChanges.length}건)</h3></div>
        <div class="alert-stack">${changesHtml || '<div class="empty-state">등록된 시간표 변동이 없습니다.</div>'}</div>
        <div class="section-header" style="margin-top:20px;"><h3 class="section-title">개별 사전등록 결시 내역 (${state.preRegistrations.length}건)</h3></div>
        <div class="student-manage-list">${preRegsHtml || '<div class="empty-state">사전 등록된 개별 결시 내역이 없습니다.</div>'}</div>
      `;
    }

    const isDemoMode = state.dataMode === 'demo';
    mainEl.innerHTML = `
      <div class="page-head">
        <div>
          <h2 class="page-title" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span>교육지원청 통합 대시보드</span>
            <span class="badge badge-green">장학사 인증됨</span>
          </h2>
          <p class="page-desc">2027학년도 1학기 안성 공동교육과정 전체 출석률·일정 변동·학생 관리·데이터 모드 설정</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
          <div class="segmented-control">
            <button type="button" class="seg-btn ${viewState.supervisorTab === 'courses' ? 'active' : ''}" data-sup-tab="courses">강좌별 (${stats.totalCourses})</button>
            <button type="button" class="seg-btn ${viewState.supervisorTab === 'calendar' ? 'active' : ''}" data-sup-tab="calendar">월간 달력</button>
            <button type="button" class="seg-btn ${viewState.supervisorTab === 'schools' ? 'active' : ''}" data-sup-tab="schools">학교별</button>
            <button type="button" class="seg-btn ${viewState.supervisorTab === 'students' ? 'active' : ''}" data-sup-tab="students">학생 관리 (${stats.totalStudents})</button>
            <button type="button" class="seg-btn ${viewState.supervisorTab === 'logs' ? 'active' : ''}" data-sup-tab="logs">공결·변동</button>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="btn-sup-lock" title="장학사 권한 잠금">🔒 잠금</button>
        </div>
      </div>

      <!-- Supervisor-Only Data Mode Control Bar (실사용 초기화 / 예시 데이터 불러오기) -->
      <div class="sup-data-bar">
        <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;font-size:13px;">
          <span class="badge ${isDemoMode ? 'badge-amber' : 'badge-green'}">
            ${isDemoMode ? '예시 데이터 체험 모드' : '실사용 운영 모드 (깨끗한 출석부)'}
          </span>
          <span style="color:var(--text-secondary);">
            ${isDemoMode
              ? '시연용 예시 출결·일정변동·시험기간 공결이 로드되어 있습니다.'
              : '예시 기록이 비워진 실제 학기 운영 상태입니다. (16강좌 262명 명단 유지)'}
          </span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-sup-load-demo">예시 데이터 불러오기</button>
          <button type="button" class="btn btn-danger-outline btn-sm" id="btn-sup-clean-live">실사용 초기화 (출결·변동 비우기)</button>
        </div>
      </div>

      <section class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">전체 평균 출석률</div>
          <div class="kpi-value" style="color:${getRateColor(stats.avgRate)};">${stats.avgRate}%</div>
          <div class="kpi-sub">인정결 출석인정 · 병결 무단처리 기준</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">총 수강 현황</div>
          <div class="kpi-value">${stats.activeStudents}<span style="font-size:15px;font-weight:600;color:var(--text-muted);"> / ${stats.totalStudents}명</span></div>
          <div class="kpi-sub">16강좌 (오프 6 · 온라인 10)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">시간표 변동</div>
          <div class="kpi-value" style="color:#ea580c;">${stats.scheduleChangeCount}건</div>
          <div class="kpi-sub">사전 결시등록 ${stats.preRegCount}건 연동</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">출결 주의 학생</div>
          <div class="kpi-value" style="color:${stats.atRiskCount > 0 ? 'var(--unexcused)' : 'var(--present)'};">${stats.atRiskCount}명</div>
          <div class="kpi-sub">미인정(병결포함) 2회 이상 또는 80% 미만</div>
        </div>
      </section>

      ${tabContentHtml}
    `;

    // Wire supervisor events
    mainEl.querySelectorAll('[data-sup-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewState.supervisorTab = btn.dataset.supTab;
        render();
      });
    });
    mainEl.querySelectorAll('[data-sup-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewState.supervisorModeFilter = btn.dataset.supMode;
        render();
      });
    });
    mainEl.querySelectorAll('[data-sup-hub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewState.supervisorHubFilter = btn.dataset.supHub;
        render();
      });
    });
    const searchInput = document.getElementById('sup-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        viewState.supervisorSearch = e.target.value;
        render();
        const el = document.getElementById('sup-search');
        if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      });
    }
    document.getElementById('btn-sup-lock')?.addEventListener('click', () => {
      setSupervisorUnlocked(false);
      showToast('장학사 권한이 잠겼습니다.');
      render();
    });

    document.getElementById('btn-sup-load-demo')?.addEventListener('click', () => {
      if (!confirm('시연용 예시 데이터(1~3회차 출결, 일정 변동 3건, 시험·수학여행 일괄 공결 3건)를 불러올까요?\n현재 저장된 출결·변동 내역은 예시 데이터로 덮어씌워집니다.')) return;
      state = Store.loadDemoData(state.ui);
      viewState.calYear = 2027;
      viewState.calMonth = 4;
      showToast('시연용 예시 데이터를 불러왔습니다.');
      render();
    });

    document.getElementById('btn-sup-clean-live')?.addEventListener('click', () => {
      if (!confirm('실제 2027-1학기 운영을 위해 모든 예시 출결·일정변동·공결 기록을 깨끗하게 비울까요?\n(16개 강좌와 262명 학생 명단, 공휴일 제외 정규 시간표는 그대로 유지됩니다.)')) return;
      state = Store.resetToCleanLive(state.ui);
      showToast('실사용 운영 모드로 초기화되었습니다. (출결·변동 0건)');
      render();
    });

    document.getElementById('btn-sup-add-bulk-event')?.addEventListener('click', () => {
      openBulkExcusedModal(null);
    });

    mainEl.querySelectorAll('[data-del-bulk-event]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ev = (state.schoolEvents || []).find((e) => e.id === btn.dataset.delBulkEvent);
        if (!ev) return;
        if (!confirm(`[${ev.school}] ${ev.title} 일괄 공결을 삭제할까요?`)) return;
        Store.removeSchoolEvent(state, ev.id);
        persist();
        showToast('학교 일괄 공결 일정이 삭제되었습니다.');
        render();
      });
    });

    if (viewState.supervisorTab === 'students') {
      const sSearch = document.getElementById('sup-stu-search');
      if (sSearch) {
        sSearch.addEventListener('input', (e) => {
          viewState.supStuSearch = e.target.value;
          render();
          const el = document.getElementById('sup-stu-search');
          if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
        });
      }
      document.getElementById('sup-stu-course')?.addEventListener('change', (e) => {
        viewState.supStuCourseFilter = e.target.value;
        render();
      });
      document.getElementById('sup-stu-school')?.addEventListener('change', (e) => {
        viewState.supStuSchoolFilter = e.target.value;
        render();
      });
      document.getElementById('btn-sup-add-student')?.addEventListener('click', openAddStudentModal);

      mainEl.querySelectorAll('[data-sup-toggle-withdraw]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = state.students.find((s) => s.id === btn.dataset.supToggleWithdraw);
          if (!st) return;
          if (st.enrollmentStatus === 'withdrawn') {
            st.enrollmentStatus = 'active';
            st.statusNote = '';
            showToast(`${st.name} 학생을 정상 수강 상태로 복귀했습니다.`);
          } else {
            st.enrollmentStatus = 'withdrawn';
            st.statusNote = `${new Date().toLocaleDateString('ko-KR')} 장학사 수강 철회 처리`;
            showToast(`${st.name} 학생을 수강 철회 처리했습니다.`);
          }
          persist();
          render();
        });
      });

      mainEl.querySelectorAll('[data-sup-delete-student]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = state.students.find((s) => s.id === btn.dataset.supDeleteStudent);
          if (!st) return;
          if (!confirm(`[${st.courseName}] ${st.school} ${st.name} 학생을 명단에서 완전히 제외(삭제)할까요?\n(기록을 남기려면 '수강 철회'를 사용해 주세요.)`)) return;
          state.students = state.students.filter((s) => s.id !== st.id);
          // Clean attendance & preRegistrations
          const cAtt = state.attendance[st.courseId];
          if (cAtt) {
            Object.values(cAtt).forEach((sMap) => { delete sMap[st.id]; });
          }
          state.preRegistrations = state.preRegistrations.filter((p) => p.studentId !== st.id);
          persist();
          showToast(`${st.name} 학생이 명단에서 제외되었습니다.`);
          render();
        });
      });
    }

    if (viewState.supervisorTab === 'calendar') {
      bindCalendarEvents(null);
    }
    bindCommonJumpActions();
  }

  // =========================================================================
  // MODAL 4: 장학사 전용 학생 신규 등록 모달
  // =========================================================================
  function openAddStudentModal() {
    if (!isSupervisorUnlocked()) {
      showToast('장학사 인증이 필요합니다.');
      return;
    }
    const existingSchools = Array.from(new Set(state.students.map((s) => s.school))).sort((a, b) => a.localeCompare(b, 'ko'));
    const defaultCourseId = viewState.supStuCourseFilter !== 'all' ? viewState.supStuCourseFilter : state.courses[0].id;

    modalRoot.innerHTML = `
      <div class="modal-panel">
        <div class="modal-header">
          <h3 class="modal-title">학생 신규 등록 (장학사 권한)</h3>
          <button type="button" class="modal-close" id="modal-close-btn" aria-label="닫기">&times;</button>
        </div>

        <form id="add-student-form">
          <div class="form-group">
            <label class="form-label" for="add-stu-course">수강 과목</label>
            <select id="add-stu-course" class="select-control" required>
              ${state.courses.map((c) => `
                <option value="${c.id}" ${c.id === defaultCourseId ? 'selected' : ''}>
                  [${c.mode}] ${esc(c.name)} (${esc(c.hubSchool)} · ${esc(c.scheduleRoster)})
                </option>
              `).join('')}
            </select>
          </div>

          <div class="form-row-2">
            <div class="form-group">
              <label class="form-label" for="add-stu-region">지역</label>
              <select id="add-stu-region" class="select-control">
                <option value="안성">안성</option>
                <option value="용인">용인</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="add-stu-school">학교명</label>
              <input id="add-stu-school" class="input-control" list="school-datalist" placeholder="예: 가온고등학교" value="가온고등학교" required />
              <datalist id="school-datalist">
                ${existingSchools.map((sc) => `<option value="${esc(sc)}"></option>`).join('')}
              </datalist>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="add-stu-name">학생 성명</label>
            <input id="add-stu-name" class="input-control" type="text" placeholder="예: 홍길동" required />
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
            <div class="form-group">
              <label class="form-label" for="add-stu-grade">학년</label>
              <select id="add-stu-grade" class="select-control">
                <option value="1학년">1학년</option>
                <option value="2학년" selected>2학년</option>
                <option value="3학년">3학년</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="add-stu-class">반</label>
              <input id="add-stu-class" class="input-control" type="number" min="1" max="20" value="1" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="add-stu-num">번호</label>
              <input id="add-stu-num" class="input-control" type="number" min="1" max="50" value="1" required />
            </div>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="modal-cancel-btn">취소</button>
            <button type="submit" class="btn btn-primary">명단에 등록</button>
          </div>
        </form>
      </div>
    `;

    modalRoot.classList.remove('hidden');
    const closeModal = () => modalRoot.classList.add('hidden');
    document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
    document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);

    document.getElementById('add-student-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const courseId = document.getElementById('add-stu-course').value;
      const course = getCourse(courseId);
      const region = document.getElementById('add-stu-region').value;
      const school = document.getElementById('add-stu-school').value.trim();
      const name = document.getElementById('add-stu-name').value.trim();
      const grade = document.getElementById('add-stu-grade').value;
      const classVal = document.getElementById('add-stu-class').value.trim();
      const numVal = document.getElementById('add-stu-num').value.trim();

      if (!school || !name) return;

      const courseCount = state.students.filter((s) => s.courseId === courseId).length;
      const newStu = {
        id: 'S' + Date.now().toString().slice(-6),
        seq: state.students.length + 1,
        courseSeq: courseCount + 1,
        mode: course.mode,
        school,
        rawCourseName: course.name,
        courseName: course.name,
        courseId: course.id,
        name,
        grade,
        classNum: `${classVal}반`,
        number: `${numVal}번`,
        scheduleText: course.scheduleRoster,
        totalHoursText: `${course.totalHours}차시`,
        region,
        enrollmentStatus: 'active',
        statusNote: ''
      };

      state.students.push(newStu);
      persist();
      closeModal();
      showToast(`[${course.name}] ${school} ${name} 학생이 등록되었습니다.`);
      render();
    });
  }

  // =========================================================================
  // ROLE 2: 학교 담당자 (School Coordinator — 기숙사 일정 체크 & 사전 결시 등록)
  // =========================================================================
  function renderSchoolView() {
    const schools = Store.getSchoolsSummary(state);
    const selectedSchool = state.ui.selectedSchool;
    const majorSchools = schools.filter((s) => s.region === '안성' && s.totalStudents >= 10);

    const schoolStudents = state.students.filter((s) => s.school === selectedSchool);
    const schoolCourseIds = new Set(schoolStudents.map((s) => s.courseId));
    const schoolCourses = state.courses.filter((c) => schoolCourseIds.has(c.id));

    // Relevant schedule changes for this school
    const relevantChanges = state.scheduleChanges.filter((ch) => schoolCourseIds.has(ch.courseId));

    const alertsHtml = relevantChanges.map((ch) => {
      const course = getCourse(ch.courseId);
      const affected = schoolStudents.filter((s) => s.courseId === ch.courseId && s.enrollmentStatus === 'active');
      const isAck = ch.acknowledgedSchools.includes(selectedSchool);
      return `
        <div class="alert-card ${isAck ? 'acknowledged' : ''}">
          <div class="alert-card-head">
            <div class="alert-title">
              <span class="badge ${isAck ? 'badge-gray' : 'badge-orange'}">${isAck ? '확인완료' : '시간표 변동 알림'}</span>
              <span>${esc(course.name)} (${ch.sessionNum}회차)</span>
              <span class="badge ${course.mode === '오프라인' ? 'badge-red' : 'badge-blue'}">${course.mode === '오프라인' ? '오프라인 외출확인' : '온라인'}</span>
            </div>
          </div>
          <div class="alert-diff">
            <span class="diff-old">${Store.formatShortDate(ch.oldDate)} ${esc(ch.oldTime)}</span>
            <span>→</span>
            <span class="diff-new">${Store.formatShortDate(ch.newDate)} ${esc(ch.newTime)} (${esc(ch.newLocation)})</span>
          </div>
          <div style="font-size:13px;color:var(--text-secondary);">
            <strong>변경 사유:</strong> ${esc(ch.reason)}
          </div>
          <div class="student-pill-list">
            <span style="font-size:12px;font-weight:700;color:var(--text-secondary);align-self:center;">우리 학교 대상(${affected.length}명):</span>
            ${affected.map((s) => `<span class="student-pill">${esc(s.name)} (${esc(s.grade.replace('학년',''))}-${esc(s.classNum.replace('반',''))})</span>`).join('')}
          </div>
          <div class="alert-actions">
            <button type="button" class="btn btn-sm btn-warning" data-copy-change="${ch.id}">기숙사·학부모 안내문 복사</button>
            <button type="button" class="btn btn-sm ${isAck ? 'btn-outline' : 'btn-primary'}" data-ack-change="${ch.id}">
              ${isAck ? '확인 해제' : '✓ 기숙사/담당자 확인 완료'}
            </button>
          </div>
        </div>
      `;
    }).join('');

    let tabBody = '';
    const mySchoolEvents = (state.schoolEvents || []).filter((e) => e.school === selectedSchool);
    const otherSchoolEvents = (state.schoolEvents || []).filter((e) => e.school !== selectedSchool);

    if (viewState.schoolTab === 'schedule') {
      tabBody = renderMonthlyCalendarHtml(schoolCourses, selectedSchool);
    } else if (viewState.schoolTab === 'excused') {
      const renderEventCard = (ev, allowDel) => {
        const imp = Store.previewSchoolEventImpact(state, ev);
        const daySpan = Math.round((new Date(ev.endDate) - new Date(ev.startDate)) / 86400000) + 1;
        const icon = ev.category === '시험기간' ? '📝' : (ev.category === '수학여행' ? '🚌' : '🎒');
        return `
          <div class="student-manage-card">
            <div style="flex:1;min-width:200px;">
              <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:4px;">
                <span class="badge badge-purple">${icon} ${esc(ev.category)}</span>
                <strong style="font-size:15px;">${esc(ev.school.replace('고등학교', '고'))} · ${esc(ev.title)}</strong>
                <span class="badge badge-gray">${ev.targetGrade === 'all' ? '전학년' : esc(ev.targetGrade)}</span>
              </div>
              <div style="font-size:13px;color:var(--text-secondary);">
                기간: <strong>${ev.startDate} (${Store.getDayName(ev.startDate)}) ~ ${ev.endDate} (${Store.getDayName(ev.endDate)})</strong> (${daySpan}일간)
              </div>
              <div style="font-size:12px;color:var(--text-muted);margin-top:3px;">
                출석부 자동 인정결 <strong>${imp.affectedEntries}건</strong> (${imp.affectedCourses}개 강좌)${ev.docNo ? ` · 공문번호: ${esc(ev.docNo)}` : ''}${ev.note ? ` · ${esc(ev.note)}` : ''}
              </div>
            </div>
            ${allowDel ? `<button type="button" class="btn btn-danger-outline btn-sm" data-school-del-event="${ev.id}">삭제(해제)</button>` : '<span class="badge badge-gray">타교 일정 참고</span>'}
          </div>
        `;
      };

      tabBody = `
        <div class="rule-box info" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
          <div>
            <strong>시험기간 · 수학여행 · 체험학습 일괄 공결:</strong>
            기간만 등록하면 해당 기간에 열리는 모든 공동교육과정 출석부에 우리 학교 학생이 자동으로 <strong>인정결</strong> 처리되고, 달력(다이어리)에도 공유됩니다.
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-tab-add-bulk-excused">+ 새 일괄 공결 등록</button>
        </div>

        <div class="section-header"><h3 class="section-title">${esc(selectedSchool)} 등록 공결 일정 (${mySchoolEvents.length}건)</h3></div>
        <div class="student-manage-list" style="margin-bottom:20px;">
          ${mySchoolEvents.map((ev) => renderEventCard(ev, true)).join('') || '<div class="empty-state">아직 등록된 시험기간·수학여행·체험학습 일괄 공결이 없습니다.<br/>상단 [+ 새 일괄 공결 등록] 버튼을 눌러 등록해 보세요.</div>'}
        </div>

        <div class="section-header"><h3 class="section-title">타교 등록 시험·행사 일정 참고 (${otherSchoolEvents.length}건)</h3></div>
        <div class="student-manage-list">
          ${otherSchoolEvents.map((ev) => renderEventCard(ev, false)).join('') || '<div class="empty-state">등록된 타교 일정이 없습니다.</div>'}
        </div>
      `;
    } else {
      // Students tab: search + course filter + pre-register absence / withdrawal
      const filteredStudents = schoolStudents.filter((st) => {
        if (viewState.schoolCourseFilter !== 'all' && st.courseId !== viewState.schoolCourseFilter) return false;
        if (viewState.schoolStudentSearch) {
          const q = viewState.schoolStudentSearch.toLowerCase();
          if (!st.name.toLowerCase().includes(q) && !st.courseName.toLowerCase().includes(q)) return false;
        }
        return true;
      });

      tabBody = `
        <div class="rule-box">
          <strong>결시 등록 지침 안내:</strong>
          <strong>인정결</strong>은 공문 처리 전이라도 미리 등록하면 강사 출석부에 즉시 연동됩니다.
          <strong>병결</strong>은 기록으로 남기되 교육청 지침상 <strong>무단결(미인정)</strong>로 합산 처리됩니다.
        </div>

        <div class="card card-pad" style="margin-bottom:12px;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <input id="school-stu-search" class="input-control" style="flex:1;min-width:180px;min-height:38px;" type="search" placeholder="학생 이름 또는 과목 검색..." value="${esc(viewState.schoolStudentSearch)}" />
            <select id="school-course-filter" class="select-control" style="width:auto;min-width:170px;min-height:38px;">
              <option value="all">수강 과목 전체 (${schoolCourses.length})</option>
              ${schoolCourses.map((c) => `<option value="${c.id}" ${viewState.schoolCourseFilter === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="student-manage-list">
          ${filteredStudents.map((st) => {
            const stats = Store.getStudentStats(state, st);
            const course = getCourse(st.courseId);
            const s4Rec = state.attendance[st.courseId]?.[4]?.[st.id];
            const isWithdrawn = st.enrollmentStatus === 'withdrawn';
            return `
              <div class="student-manage-card ${isWithdrawn ? 'withdrawn' : ''}">
                <div style="min-width:210px;flex:1;">
                  <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
                    <strong style="font-size:15.5px;">${esc(st.name)}</strong>
                    <span style="font-size:12.5px;color:var(--text-secondary);">${esc(st.grade)} ${esc(st.classNum)} ${esc(st.number)}</span>
                    <span class="badge ${course.mode === '오프라인' ? 'badge-orange' : 'badge-blue'}">${esc(course.name)}</span>
                    ${isWithdrawn ? '<span class="badge badge-gray">수강철회·전출</span>' : ''}
                    ${stats.atRisk ? '<span class="badge badge-red">출결 주의</span>' : ''}
                  </div>
                  <div style="font-size:12.5px;color:var(--text-secondary);margin-top:4px;">
                    출석률 <strong style="color:${getRateColor(stats.rate)};">${stats.rate}%</strong>
                    · 출석 ${stats.present} · 지각/조퇴 ${stats.late + stats.early} · 인정결 ${stats.excused} · 미인정(병결포함) ${stats.unexcusedTotal}
                  </div>
                  ${s4Rec ? `<div style="margin-top:5px;"><span class="badge badge-wrap ${STATUS_META[s4Rec.status].badgeClass}">4회차 등록: ${STATUS_META[s4Rec.status].short} (${esc(s4Rec.note || '사유등록')})</span></div>` : ''}
                  ${isWithdrawn && st.statusNote ? `<div style="font-size:12px;color:var(--text-muted);margin-top:3px;">변동사유: ${esc(st.statusNote)}</div>` : ''}
                </div>
                <div style="display:flex;gap:6px;flex-shrink:0;">
                  <button type="button" class="btn btn-primary btn-sm" data-open-absence-modal="${st.id}">결시·변동 등록</button>
                </div>
              </div>
            `;
          }).join('') || '<div class="empty-state">조건에 맞는 학생이 없습니다.</div>'}
        </div>
      `;
    }

    mainEl.innerHTML = `
      <div class="page-head">
        <div>
          <h2 class="page-title">학교 담당자 · 기숙사 관리</h2>
          <p class="page-desc">우리 학교 학생의 시간표 변동 확인, 시험·수학여행 일괄 공결, 사전 결시 등록</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-school-bulk-excused" style="min-height:38px;">
          📝 + 시험·수학여행 일괄 공결
        </button>
      </div>

      <div class="selector-bar">
        <div class="selector-top">
          <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:220px;">
            <label for="school-select" style="font-size:13px;font-weight:700;color:var(--text-secondary);white-space:nowrap;">소속 학교</label>
            <select id="school-select" class="select-control" style="max-width:260px;">
              ${schools.map((sc) => `
                <option value="${esc(sc.name)}" ${sc.name === selectedSchool ? 'selected' : ''}>
                  [${sc.region}] ${esc(sc.name)} (${sc.totalStudents}명)${sc.unreadChangeCount ? ' ●변동' : ''}
                </option>
              `).join('')}
            </select>
          </div>
          <div class="segmented-control">
            <button type="button" class="seg-btn ${viewState.schoolTab === 'schedule' ? 'active' : ''}" data-school-tab="schedule">월간 달력</button>
            <button type="button" class="seg-btn ${viewState.schoolTab === 'excused' ? 'active' : ''}" data-school-tab="excused">일괄 공결 (${mySchoolEvents.length})</button>
            <button type="button" class="seg-btn ${viewState.schoolTab === 'students' ? 'active' : ''}" data-school-tab="students">학생 출결 (${schoolStudents.length})</button>
          </div>
        </div>
        <div class="chip-row">
          ${majorSchools.map((sc) => `
            <button type="button" class="chip ${sc.name === selectedSchool ? 'active' : ''}" data-pick-school="${esc(sc.name)}">
              ${esc(sc.name.replace('고등학교', '고'))}
              <span style="opacity:0.75;font-size:11.5px;">${sc.totalStudents}</span>
              ${sc.unreadChangeCount > 0 ? '<span class="nav-dot"></span>' : ''}
            </button>
          `).join('')}
        </div>
      </div>

      ${relevantChanges.length > 0 ? `
        <div class="alert-summary-bar">
          <div class="alert-summary-text">
            <span class="badge badge-orange">일정 변동 ${relevantChanges.length}건</span>
            <span>${relevantChanges.map((ch) => {
              const c = getCourse(ch.courseId);
              return `${esc(c.name)}(${Store.formatShortDate(ch.oldDate)}→${Store.formatShortDate(ch.newDate)})`;
            }).join(' · ')}</span>
          </div>
          <button type="button" class="btn btn-sm btn-outline" id="btn-toggle-school-alerts" style="background:#fff;">
            ${viewState.schoolAlertsExpanded ? '알림 접기 ▲' : '상세·안내문 복사 ▼'}
          </button>
        </div>
        ${viewState.schoolAlertsExpanded ? `<div class="alert-stack">${alertsHtml}</div>` : ''}
      ` : ''}

      ${tabBody}
    `;

    // Wire school coordinator events
    document.getElementById('school-select')?.addEventListener('change', (e) => {
      state.ui.selectedSchool = e.target.value;
      viewState.schoolCourseFilter = 'all';
      persist();
      render();
    });
    mainEl.querySelectorAll('[data-pick-school]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.selectedSchool = btn.dataset.pickSchool;
        viewState.schoolCourseFilter = 'all';
        persist();
        render();
      });
    });
    document.getElementById('btn-school-bulk-excused')?.addEventListener('click', () => {
      openBulkExcusedModal(selectedSchool);
    });
    document.getElementById('btn-tab-add-bulk-excused')?.addEventListener('click', () => {
      openBulkExcusedModal(selectedSchool);
    });
    mainEl.querySelectorAll('[data-school-del-event]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ev = (state.schoolEvents || []).find((e) => e.id === btn.dataset.schoolDelEvent);
        if (!ev) return;
        if (!confirm(`[${ev.school}] ${ev.title} 일괄 공결을 삭제하고 출석부 자동 공결을 해제할까요?`)) return;
        Store.removeSchoolEvent(state, ev.id);
        persist();
        showToast('일괄 공결이 삭제되었습니다.');
        render();
      });
    });

    mainEl.querySelectorAll('[data-school-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewState.schoolTab = btn.dataset.schoolTab;
        render();
      });
    });
    document.getElementById('btn-toggle-school-alerts')?.addEventListener('click', () => {
      viewState.schoolAlertsExpanded = !viewState.schoolAlertsExpanded;
      render();
    });
    mainEl.querySelectorAll('[data-ack-change]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ch = state.scheduleChanges.find((c) => c.id === btn.dataset.ackChange);
        if (!ch) return;
        const idx = ch.acknowledgedSchools.indexOf(selectedSchool);
        if (idx >= 0) {
          ch.acknowledgedSchools.splice(idx, 1);
          showToast('확인 상태를 해제했습니다.');
        } else {
          ch.acknowledgedSchools.push(selectedSchool);
          showToast(`${selectedSchool} 확인 완료로 처리되었습니다.`);
        }
        persist();
        render();
      });
    });
    mainEl.querySelectorAll('[data-copy-change]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ch = state.scheduleChanges.find((c) => c.id === btn.dataset.copyChange);
        if (!ch) return;
        const course = getCourse(ch.courseId);
        const affected = schoolStudents.filter((s) => s.courseId === ch.courseId && s.enrollmentStatus === 'active');
        const msg =
`[안성 공동교육과정 일정 변경 안내 - ${selectedSchool}]
■ 과목명: ${course.name} (${ch.sessionNum}회차 / ${course.mode})
■ 변경 전: ${Store.formatShortDate(ch.oldDate)} ${ch.oldTime} (${ch.oldLocation})
■ 변경 후: ${Store.formatShortDate(ch.newDate)} ${ch.newTime} (${ch.newLocation})
■ 변경 사유: ${ch.reason}
■ 대상 학생(${affected.length}명): ${affected.map((s) => s.name).join(', ')}
※ 기숙사 외출 및 귀가 일정 확인 부탁드립니다.`;
        copyText(msg, '기숙사·학부모 공유용 안내문이 복사되었습니다!');
      });
    });
    mainEl.querySelectorAll('[data-open-schedule-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openScheduleChangeModal(btn.dataset.openScheduleModal, Number(btn.dataset.session), `${selectedSchool} 담당교사`);
      });
    });
    mainEl.querySelectorAll('[data-open-absence-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openAbsenceModal(btn.dataset.openAbsenceModal);
      });
    });

    const stuSearch = document.getElementById('school-stu-search');
    if (stuSearch) {
      stuSearch.addEventListener('input', (e) => {
        viewState.schoolStudentSearch = e.target.value;
        render();
        const el = document.getElementById('school-stu-search');
        if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      });
    }
    document.getElementById('school-course-filter')?.addEventListener('change', (e) => {
      viewState.schoolCourseFilter = e.target.value;
      render();
    });

    if (viewState.schoolTab === 'schedule') {
      bindCalendarEvents(selectedSchool);
    }
    bindCommonJumpActions();
  }

  // =========================================================================
  // ROLE 3: 담당 강사 (Touch Attendance + Schedule Move + Signature Pad + Print)
  // =========================================================================
  function renderInstructorView() {
    const course = getCourse(state.ui.selectedCourseId);
    const sessions = state.sessionsByCourse[course.id] || [];
    let sessionNum = state.ui.selectedSessionNum || 4;
    if (!sessions.find((s) => s.num === sessionNum)) {
      sessionNum = sessions[0]?.num || 1;
      state.ui.selectedSessionNum = sessionNum;
    }
    const activeSession = sessions.find((s) => s.num === sessionNum);
    const courseStudents = state.students.filter((s) => s.courseId === course.id);
    const activeStudents = courseStudents.filter((s) => s.enrollmentStatus === 'active');

    if (!state.attendance[course.id]) state.attendance[course.id] = {};
    if (!state.attendance[course.id][sessionNum]) state.attendance[course.id][sessionNum] = {};
    const sessionAtt = state.attendance[course.id][sessionNum];

    // Live counts for current session
    const counts = { present: 0, late: 0, early: 0, excused: 0, sick: 0, unexcused: 0 };
    activeStudents.forEach((stu) => {
      const st = sessionAtt[stu.id]?.status;
      if (st && counts[st] !== undefined) counts[st]++;
    });
    const checkedTotal = Object.values(counts).reduce((a, b) => a + b, 0);

    mainEl.innerHTML = `
      <div class="page-head">
        <div>
          <h2 class="page-title">강사 출석체크 · 수기서명</h2>
          <p class="page-desc">터치 한 번으로 출결 체크 후 서명하고, 공식 출석부·시간표를 바로 출력하세요.</p>
        </div>
        <button type="button" class="btn btn-primary" data-action="open-print" data-course="${course.id}">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
          공식 출석부·시간표 출력
        </button>
      </div>

      <!-- Course Picker Bar -->
      <div class="selector-bar">
        <div class="selector-top">
          <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:220px;">
            <label for="inst-course-select" style="font-size:13px;font-weight:700;color:var(--text-secondary);white-space:nowrap;">담당 강좌</label>
            <select id="inst-course-select" class="select-control" style="max-width:340px;">
              ${state.courses.map((c) => `
                <option value="${c.id}" ${c.id === course.id ? 'selected' : ''}>
                  [${c.mode}] ${esc(c.name)} (${esc(c.hubSchool)})
                </option>
              `).join('')}
            </select>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <label for="inst-name-input" style="font-size:12.5px;font-weight:700;color:var(--text-secondary);white-space:nowrap;">강사명</label>
            <input id="inst-name-input" class="input-control" style="width:130px;min-height:36px;padding:5px 10px;" type="text" value="${esc(course.instructor)}" />
          </div>
        </div>
        <div class="course-meta" style="padding-top:2px;">
          <span class="badge ${course.mode === '오프라인' ? 'badge-orange' : 'badge-blue'}">${esc(course.mode)}</span>
          <span class="badge badge-gray">${esc(course.programType)}</span>
          <span>거점교: <strong>${esc(course.hubSchool)}</strong></span>
          <span>·</span>
          <span>${esc(course.scheduleRoster)} (${course.totalHours}차시 / ${course.credits}학점)</span>
          <span>·</span>
          <span>장소: ${esc(course.location)}</span>
          <span>·</span>
          <span>소속: ${esc(course.instructorOrg)}${course.instructorPhone ? ` (${esc(course.instructorPhone)})` : ''}</span>
          ${course.courseNote ? `<span>· <strong>${esc(course.courseNote)}</strong></span>` : ''}
        </div>
      </div>

      <!-- Full-Row Session Picker (16회 한눈에) -->
      <div class="session-strip" id="session-strip" style="--sess-count:${sessions.length};">
        ${sessions.map((s) => `
          <button type="button" class="session-pill ${s.num === sessionNum ? 'active' : ''} ${s.changed ? 'changed' : ''} ${s.signature ? 'signed' : ''}" data-pick-session="${s.num}" title="${s.num}회차 (${s.date} ${s.time})${s.changed ? ' · 일정변경' : ''}">
            <span class="sp-num">${s.num}회</span>
            <span class="sp-date">${Number(s.date.split('-')[1])}/${Number(s.date.split('-')[2])}</span>
            ${s.signature ? '<span class="sp-check">✓</span>' : ''}
          </button>
        `).join('')}
      </div>

      <!-- Current Session Banner -->
      <div class="session-banner">
        <div class="session-banner-info">
          <h3>
            <span>${activeSession.num}회차 수업</span>
            <span class="badge badge-blue">${Store.formatShortDate(activeSession.date)} ${esc(activeSession.time)}</span>
            ${activeSession.changed ? '<span class="badge badge-orange">일정 변경됨</span>' : ''}
            ${activeSession.signature ? '<span class="badge badge-green">✓ 강사 서명 완료</span>' : ''}
          </h3>
          <div class="session-banner-meta">
            장소: <strong>${esc(activeSession.location)}</strong> · ${activeSession.hours}차시 · 체크 완료 ${checkedTotal}/${activeStudents.length}명
            ${activeSession.changed ? `<br/><span style="color:#c2410c;">변경 사유: ${esc(activeSession.changeReason)} (원래 ${Store.formatShortDate(activeSession.originalDate)})</span>` : ''}
          </div>
        </div>
        <div class="session-quick-actions">
          <button type="button" class="btn btn-outline btn-sm" id="btn-inst-move-schedule">일정 변경</button>
          <button type="button" class="btn btn-success btn-sm" id="btn-mark-all-present">✓ 전원 출석</button>
        </div>
      </div>

      <!-- Live 6-Status Summary Strip -->
      <div class="att-summary-bar">
        <div class="att-stat-chip"><span class="num" style="color:var(--present);">${counts.present}</span><span class="lbl">출석</span></div>
        <div class="att-stat-chip"><span class="num" style="color:var(--late);">${counts.late}</span><span class="lbl">지각</span></div>
        <div class="att-stat-chip"><span class="num" style="color:var(--early);">${counts.early}</span><span class="lbl">조퇴</span></div>
        <div class="att-stat-chip"><span class="num" style="color:var(--excused);">${counts.excused}</span><span class="lbl">인정결</span></div>
        <div class="att-stat-chip"><span class="num" style="color:var(--sick);">${counts.sick}</span><span class="lbl">병결(무단)</span></div>
        <div class="att-stat-chip"><span class="num" style="color:var(--unexcused);">${counts.unexcused}</span><span class="lbl">무단결</span></div>
      </div>

      <!-- Touch Attendance Cards -->
      <div class="att-list">
        ${courseStudents.map((stu, idx) => {
          const isWithdrawn = stu.enrollmentStatus === 'withdrawn';
          const rec = sessionAtt[stu.id];
          const curStatus = rec?.status || '';
          const stuStats = Store.getStudentStats(state, stu);

          if (isWithdrawn) {
            return `
              <div class="att-card" style="opacity:0.55;background:#fafafa;">
                <div class="att-row-left">
                  <div class="att-row-main">
                    <span class="att-student-name">
                      <span class="att-seq">${idx + 1}</span>
                      <span>${esc(stu.name)}</span>
                    </span>
                    <span class="badge badge-gray">수강철회·전출</span>
                    <span class="att-student-meta">${esc(stu.school.replace('고등학교', '고'))} ${esc(stu.grade.replace('학년',''))}-${esc(stu.classNum.replace('반',''))}-${esc(stu.number.replace('번',''))} · ${esc(stu.statusNote)}</span>
                  </div>
                </div>
              </div>
            `;
          }

          const isSchoolPreReg = rec && (rec.source === 'school' || rec.source === 'school-event');
          const preLabel = rec?.source === 'school-event' ? '학교 일괄공결' : '학교 사전등록';
          const preNotice = isSchoolPreReg
            ? `<div class="prereg-notice ${rec.status === 'sick' ? 'is-sick' : rec.status === 'unexcused' ? 'is-unexcused' : ''}">
                 <span><strong>${preLabel} (${STATUS_META[rec.status].short}):</strong> ${esc(rec.note || '사유 등록됨')}${rec.docNo ? ` [${esc(rec.docNo)}]` : ''}</span>
               </div>`
            : (rec && rec.note
                ? `<div style="font-size:11.5px;color:var(--text-secondary);">메모: ${esc(rec.note)}</div>`
                : '');

          return `
            <div class="att-card ${curStatus ? 'status-' + curStatus : ''}" data-stu-card="${stu.id}">
              <div class="att-row-left">
                <div class="att-row-main">
                  <span class="att-student-name">
                    <span class="att-seq">${idx + 1}</span>
                    <span>${esc(stu.name)}</span>
                  </span>
                  ${stuStats.atRisk ? '<span class="badge badge-red">주의</span>' : ''}
                  <span class="att-student-meta">
                    ${esc(stu.school.replace('고등학교', '고'))} ${esc(stu.grade.replace('학년',''))}-${esc(stu.classNum.replace('반',''))}-${esc(stu.number.replace('번',''))} · <strong style="color:${getRateColor(stuStats.rate)};">${stuStats.rate}%</strong>
                  </span>
                </div>
                ${preNotice}
              </div>
              <div class="att-row-right">
                <div class="att-btn-grid">
                  <button type="button" class="att-btn ${curStatus === 'present' ? 'active' : ''}" data-att-stu="${stu.id}" data-status="present">출석</button>
                  <button type="button" class="att-btn ${curStatus === 'late' ? 'active' : ''}" data-att-stu="${stu.id}" data-status="late">지각</button>
                  <button type="button" class="att-btn ${curStatus === 'early' ? 'active' : ''}" data-att-stu="${stu.id}" data-status="early">조퇴</button>
                  <button type="button" class="att-btn ${curStatus === 'excused' ? 'active' : ''}" data-att-stu="${stu.id}" data-status="excused">인정결<small>공문</small></button>
                  <button type="button" class="att-btn ${curStatus === 'sick' ? 'active' : ''}" data-att-stu="${stu.id}" data-status="sick">병결<small>무단</small></button>
                  <button type="button" class="att-btn ${curStatus === 'unexcused' ? 'active' : ''}" data-att-stu="${stu.id}" data-status="unexcused">무단결</button>
                </div>
                <button type="button" class="btn btn-ghost btn-sm att-memo-btn" data-open-absence-modal="${stu.id}" data-session="${sessionNum}" title="사유 메모 / 변동">사유</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <!-- Instructor Electronic Signature & Stamp Pad (Balanced 2.2:1 + Upload + Stamp Maker + Expand) -->
      <section class="signature-card">
        <div class="sig-info-col">
          <div class="section-header" style="margin-bottom:0;">
            <h3 class="section-title">
              <span>${activeSession.num}회차 강사 전자 서명 · 도장</span>
              ${activeSession.signature ? '<span class="badge badge-green">저장됨</span>' : '<span class="badge badge-gray">미서명</span>'}
            </h3>
          </div>
          <p style="margin:0;font-size:12.5px;color:var(--text-secondary);line-height:1.5;">
            직접 서명하거나 <strong>도장·서명 PNG 파일</strong>을 올리세요. 이름이 들어간 <strong>임시 도장</strong>을 바로 만들어 PNG로 내려받을 수도 있습니다.
          </p>
          <div class="sig-actions">
            <button type="button" class="btn btn-primary btn-sm" id="btn-sig-save">✓ ${activeSession.num}회차 서명 저장</button>
            <button type="button" class="btn btn-soft btn-sm" id="btn-sig-expand">🔍 크게 서명</button>
            <button type="button" class="btn btn-outline btn-sm" id="btn-sig-upload">🖼️ 도장·서명 PNG</button>
            <button type="button" class="btn btn-outline btn-sm" id="btn-stamp-maker">🔴 임시 도장 만들기</button>
            ${course.savedStamp ? `<button type="button" class="btn btn-outline btn-sm" id="btn-apply-saved-stamp" style="border-color:#fca5a5;color:#b91c1c;">📌 내 도장 찍기</button>` : ''}
            <button type="button" class="btn btn-ghost btn-sm" id="btn-sig-clear">지우기</button>
          </div>
          <input id="sig-file-input" type="file" accept="image/png,image/jpeg,image/webp" class="hidden" />
        </div>

        <div class="sig-pad-col">
          <div class="sig-canvas-wrap">
            <button type="button" class="sig-expand-badge" id="btn-sig-expand-corner" title="큰 화면으로 서명하기">🔍 확대</button>
            <canvas id="sig-canvas" class="sig-canvas"></canvas>
            <div id="sig-placeholder" class="sig-placeholder ${activeSession.signature ? 'hidden' : ''}">여기에 서명하거나 도장을 올리세요</div>
          </div>
        </div>
      </section>
    `;

    // Wire Instructor events
    document.getElementById('inst-course-select')?.addEventListener('change', (e) => {
      state.ui.selectedCourseId = e.target.value;
      persist();
      render();
    });

    document.getElementById('inst-name-input')?.addEventListener('change', (e) => {
      course.instructor = e.target.value.trim() || '담당 강사';
      persist();
      showToast('담당 강사명이 저장되었습니다.');
    });

    mainEl.querySelectorAll('[data-pick-session]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.selectedSessionNum = Number(btn.dataset.pickSession);
        persist();
        render();
      });
    });

    document.getElementById('btn-inst-move-schedule')?.addEventListener('click', () => {
      openScheduleChangeModal(course.id, sessionNum, course.instructor);
    });

    document.getElementById('btn-mark-all-present')?.addEventListener('click', () => {
      let updated = 0;
      activeStudents.forEach((stu) => {
        const existing = sessionAtt[stu.id];
        // Respect school pre-registered excused/sick/unexcused unless untouched!
        if (!existing || !existing.status) {
          sessionAtt[stu.id] = {
            status: 'present',
            note: '',
            source: 'instructor',
            docNo: '',
            updatedAt: new Date().toLocaleString('ko-KR')
          };
          updated++;
        }
      });
      if (updated === 0) {
        // If all were already marked, confirm setting all non-school-prereg to present
        activeStudents.forEach((stu) => {
          const src = sessionAtt[stu.id]?.source;
          if (src !== 'school' && src !== 'school-event') {
            sessionAtt[stu.id] = { status: 'present', note: '', source: 'instructor', docNo: '', updatedAt: new Date().toLocaleString('ko-KR') };
          }
        });
        showToast('사전등록 결시 학생을 제외하고 전원 출석 처리했습니다.');
      } else {
        showToast(`미체크 학생 ${updated}명을 일괄 출석 처리했습니다. (사전등록 유지)`);
      }
      persist();
      render();
    });

    // Touch attendance buttons
    mainEl.querySelectorAll('[data-att-stu]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stuId = btn.dataset.attStu;
        const newStatus = btn.dataset.status;
        const prev = sessionAtt[stuId] || {};
        sessionAtt[stuId] = {
          status: newStatus,
          note: prev.note || '',
          source: prev.source === 'school' && prev.status === newStatus ? 'school' : 'instructor',
          docNo: prev.docNo || '',
          updatedAt: new Date().toLocaleString('ko-KR')
        };
        persist();
        if (newStatus === 'sick') {
          showToast('병결로 체크되었습니다. (지침상 무단결로 집계)');
        }
        render();
      });
    });

    mainEl.querySelectorAll('[data-open-absence-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openAbsenceModal(btn.dataset.openAbsenceModal, Number(btn.dataset.session || sessionNum));
      });
    });

    bindCommonJumpActions();
    initSignaturePad(course, activeSession);
  }

  // Helper: Draw any signature or square/oval stamp centered with preserved aspect ratio
  function drawImageContain(ctx, img, boxW, boxH, pad) {
    const p = pad || 8;
    const availW = Math.max(10, boxW - p * 2);
    const availH = Math.max(10, boxH - p * 2);
    const scale = Math.min(availW / img.width, availH / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    const dx = (boxW - dw) / 2;
    const dy = (boxH - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  // ---------- HTML5 Touch & Mouse Signature Pad + PNG Upload + Stamp Maker + Enlarge ----------
  function initSignaturePad(course, session) {
    const canvas = document.getElementById('sig-canvas');
    const placeholder = document.getElementById('sig-placeholder');
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(240, rect.width || 340);
    const cssH = Math.max(110, rect.height || Math.round(cssW / 2.2));
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#111827';

    let drawing = false;
    let hasInk = Boolean(session.signature);
    let dirtyDrawn = false;

    if (session.signature) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, cssW, cssH);
        drawImageContain(ctx, img, cssW, cssH, 6);
      };
      img.src = session.signature;
    }

    function getPos(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      drawing = true;
      hasInk = true;
      dirtyDrawn = true;
      placeholder?.classList.add('hidden');
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      e.preventDefault();
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });

    const endDraw = () => {
      if (!drawing) return;
      drawing = false;
      ctx.closePath();
    };
    canvas.addEventListener('pointerup', endDraw);
    canvas.addEventListener('pointercancel', endDraw);

    document.getElementById('btn-sig-clear')?.addEventListener('click', () => {
      ctx.clearRect(0, 0, cssW, cssH);
      hasInk = false;
      dirtyDrawn = false;
      session.signature = null;
      placeholder?.classList.remove('hidden');
      persist();
      showToast('서명을 지웠습니다.');
      render();
    });

    document.getElementById('btn-sig-save')?.addEventListener('click', () => {
      if (!hasInk) {
        showToast('먼저 서명란에 서명하거나 도장 PNG를 올려 주세요.');
        return;
      }
      if (dirtyDrawn || !session.signature) {
        session.signature = canvas.toDataURL('image/png');
      }
      persist();
      showToast(`${session.num}회차 강사 서명이 저장되었습니다.`);
      render();
    });

    // Enlarged Signature Pad Modal (for Smartphone & Tablet!)
    const openExpand = () => openLargeSignatureModal(course, session);
    document.getElementById('btn-sig-expand')?.addEventListener('click', openExpand);
    document.getElementById('btn-sig-expand-corner')?.addEventListener('click', openExpand);

    // PNG Stamp / Signature File Upload
    const fileInput = document.getElementById('sig-file-input');
    document.getElementById('btn-sig-upload')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 3 * 1024 * 1024) {
        showToast('이미지 파일은 3MB 이하로 올려 주세요.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          // Downscale very large images cleanly to max 420px while keeping transparency & aspect ratio
          const maxDim = 420;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const outW = Math.max(1, Math.round(img.width * scale));
          const outH = Math.max(1, Math.round(img.height * scale));
          const off = document.createElement('canvas');
          off.width = outW;
          off.height = outH;
          const octx = off.getContext('2d');
          octx.drawImage(img, 0, 0, outW, outH);
          const dataUrl = off.toDataURL('image/png');

          session.signature = dataUrl;
          course.savedStamp = dataUrl;
          persist();
          showToast(`${session.num}회차 도장·서명 PNG가 적용되고 기본 도장으로 저장되었습니다.`);
          render();
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    // One-tap re-stamp with saved stamp
    document.getElementById('btn-apply-saved-stamp')?.addEventListener('click', () => {
      if (!course.savedStamp) return;
      session.signature = course.savedStamp;
      persist();
      showToast(`${session.num}회차에 저장된 내 도장/서명을 찍었습니다.`);
      render();
    });

    // Korean Temporary Stamp Generator Modal
    document.getElementById('btn-stamp-maker')?.addEventListener('click', () => {
      openStampGeneratorModal(course, session);
    });
  }

  // =========================================================================
  // MODAL 5: 태블릿·스마트폰용 확대 전자 서명 패드
  // =========================================================================
  function openLargeSignatureModal(course, session) {
    modalRoot.innerHTML = `
      <div class="modal-panel sig-modal-panel">
        <div class="modal-header">
          <div>
            <h3 class="modal-title">${esc(course.name)} · ${session.num}회차 크게 서명하기</h3>
            <div style="font-size:12.5px;color:var(--text-secondary);margin-top:2px;">
              태블릿 펜·손가락·마우스로 넉넉한 화면에서 편하게 서명하세요.
            </div>
          </div>
          <button type="button" class="modal-close" id="modal-close-btn" aria-label="닫기">&times;</button>
        </div>

        <div class="sig-large-wrap">
          <canvas id="sig-large-canvas" class="sig-canvas"></canvas>
          <div id="sig-large-placeholder" class="sig-placeholder ${session.signature ? 'hidden' : ''}">여기에 크게 서명하세요</div>
        </div>

        <div class="modal-footer" style="justify-content:space-between;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline" id="btn-large-sig-clear">지우기</button>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-ghost" id="modal-cancel-btn">취소</button>
            <button type="button" class="btn btn-primary" id="btn-large-sig-save">✓ 서명 완료 및 저장</button>
          </div>
        </div>
      </div>
    `;

    modalRoot.classList.remove('hidden');
    const closeModal = () => modalRoot.classList.add('hidden');
    document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
    document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);

    const canvas = document.getElementById('sig-large-canvas');
    const ph = document.getElementById('sig-large-placeholder');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(300, rect.width || 640);
    const cssH = Math.max(180, rect.height || 320);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.6;
    ctx.strokeStyle = '#111827';

    let drawing = false;
    let hasInk = Boolean(session.signature);

    if (session.signature) {
      const img = new Image();
      img.onload = () => drawImageContain(ctx, img, cssW, cssH, 14);
      img.src = session.signature;
    }

    const getPos = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      drawing = true;
      hasInk = true;
      ph?.classList.add('hidden');
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      e.preventDefault();
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });
    const endDraw = () => {
      if (!drawing) return;
      drawing = false;
      ctx.closePath();
    };
    canvas.addEventListener('pointerup', endDraw);
    canvas.addEventListener('pointercancel', endDraw);

    document.getElementById('btn-large-sig-clear')?.addEventListener('click', () => {
      ctx.clearRect(0, 0, cssW, cssH);
      hasInk = false;
      ph?.classList.remove('hidden');
    });

    document.getElementById('btn-large-sig-save')?.addEventListener('click', () => {
      if (!hasInk) {
        showToast('먼저 서명을 입력해 주세요.');
        return;
      }
      session.signature = canvas.toDataURL('image/png');
      course.savedStamp = session.signature;
      persist();
      closeModal();
      showToast(`${session.num}회차 확대 서명이 저장되었습니다.`);
      render();
    });
  }

  // =========================================================================
  // MODAL 6: 강사 임시 도장 생성기 (진짜 인주 질감·노이즈·기울기 + 투명 PNG)
  // =========================================================================
  function generateKoreanStampDataUrl(rawName, shape, seed, roughness) {
    const clean = (rawName || '강사').replace(/\s+/g, '').slice(0, 4);
    const chars = Array.from(clean);
    const fontFamily = '"Gungsuh", "GungsuhChe", "Batang", "HCR Batang", "AppleMyungjo", "Nanum Myeongjo", serif';
    const inkLevel = typeof roughness === 'number' ? roughness : 1; // 0.6 (진하게) | 1.0 (자연스럽게) | 1.45 (거칠게)

    // Deterministic PRNG so same seed = stable preview, "다시 찍기" = new organic press!
    let s = (seed || 1337) >>> 0;
    const rand = () => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };

    const isOval = shape === 'oval';
    const w = isOval ? 216 : 292;
    const h = 292;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // Subtle organic hand-pressed tilt (-3.2deg ~ +3.2deg)
    const tiltDeg = (rand() - 0.5) * 6.4;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate((tiltDeg * Math.PI) / 180);
    ctx.translate(-w / 2, -h / 2);

    // Rich vermilion 인주 gradient (slight uneven hand pressure across stamp face)
    const gx0 = w * (0.1 + rand() * 0.25);
    const gy0 = h * (0.1 + rand() * 0.25);
    const gx1 = w * (0.7 + rand() * 0.25);
    const gy1 = h * (0.7 + rand() * 0.25);
    const inkGrad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
    inkGrad.addColorStop(0, '#c81d18');
    inkGrad.addColorStop(0.5, '#d9261e');
    inkGrad.addColorStop(1, '#b41915');

    ctx.strokeStyle = inkGrad;
    ctx.fillStyle = inkGrad;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Slight ink bleed halo on paper
    ctx.shadowColor = 'rgba(198, 28, 22, 0.35)';
    ctx.shadowBlur = 1.4;

    // Helper for slightly hand-carved organic jittered strokes
    function drawOrganicText(ch, x, y, fontSize, scaleX, scaleY) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scaleX || 1, scaleY || 1);
      ctx.font = `900 ${fontSize}px ${fontFamily}`;
      // Double micro-pass simulates carved wood/rubber ink spread
      ctx.fillText(ch, 0, 0);
      ctx.lineWidth = Math.max(1.2, fontSize * 0.022);
      ctx.strokeText(ch, (rand() - 0.5) * 0.8, (rand() - 0.5) * 0.8);
      ctx.restore();
    }

    if (shape === 'oval') {
      // Classic Korean vertical oval stamp (막도장) with subtly hand-carved wobble
      const rx = w / 2 - 16;
      const ry = h / 2 - 16;
      ctx.lineWidth = 10.5;
      ctx.beginPath();
      const steps = 72;
      for (let i = 0; i <= steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const wob = (Math.sin(ang * 5 + s) * 0.9 + (rand() - 0.5) * 1.1);
        const px = w / 2 + (rx + wob) * Math.cos(ang);
        const py = h / 2 + (ry + wob) * Math.sin(ang);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      const count = chars.length;
      const fontSize = count <= 2 ? 78 : count === 3 ? 64 : 50;
      const span = count <= 2 ? 124 : count === 3 ? 168 : 190;
      const startY = h / 2 - span / 2 + (span / (count * 2));
      const stepY = span / count;
      chars.forEach((ch, i) => {
        drawOrganicText(ch, w / 2 + (rand() - 0.5) * 1.2, startY + i * stepY, fontSize, 0.92, 1.06);
      });
    } else if (shape === 'circle') {
      // Classic round red seal with subtle carved wobble + inner ring
      const r = w / 2 - 16;
      ctx.lineWidth = 11;
      ctx.beginPath();
      const steps = 80;
      for (let i = 0; i <= steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const wob = Math.sin(ang * 7 + s) * 0.8 + (rand() - 0.5) * 1.1;
        const px = w / 2 + (r + wob) * Math.cos(ang);
        const py = h / 2 + (r + wob) * Math.sin(ang);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, r - 9.5, 0, Math.PI * 2);
      ctx.stroke();

      const gridChars = chars.length === 3 ? [chars[0], chars[1], chars[2], '인']
        : chars.length === 2 ? [chars[0], chars[1]]
        : chars.length === 1 ? [chars[0], '인']
        : chars.slice(0, 4);

      if (gridChars.length === 2) {
        drawOrganicText(gridChars[0], w / 2, h / 2 - 48, 84, 0.94, 1.04);
        drawOrganicText(gridChars[1], w / 2, h / 2 + 48, 84, 0.94, 1.04);
      } else {
        const off = 46;
        drawOrganicText(gridChars[0], w / 2 - off, h / 2 - off + 2, 72, 0.92, 1.04);
        drawOrganicText(gridChars[1], w / 2 + off, h / 2 - off + 2, 72, 0.92, 1.04);
        drawOrganicText(gridChars[2], w / 2 - off, h / 2 + off + 2, 72, 0.92, 1.04);
        drawOrganicText(gridChars[3], w / 2 + off, h / 2 + off + 2, 72, 0.92, 1.04);
      }
    } else {
      // Traditional rounded square red seal (사각 직인)
      const pad = 20;
      const size = w - pad * 2;
      const rad = 18;
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(pad + rad, pad);
      ctx.lineTo(pad + size - rad, pad);
      ctx.quadraticCurveTo(pad + size, pad, pad + size, pad + rad);
      ctx.lineTo(pad + size, pad + size - rad);
      ctx.quadraticCurveTo(pad + size, pad + size, pad + size - rad, pad + size);
      ctx.lineTo(pad + rad, pad + size);
      ctx.quadraticCurveTo(pad, pad + size, pad, pad + size - rad);
      ctx.lineTo(pad, pad + rad);
      ctx.quadraticCurveTo(pad, pad, pad + rad, pad);
      ctx.closePath();
      ctx.stroke();

      const gridChars = chars.length === 3 ? [chars[0], chars[1], chars[2], '인']
        : chars.length === 2 ? [chars[0], chars[1], '', '']
        : chars.length === 1 ? [chars[0], '인']
        : chars.slice(0, 4);

      if (chars.length <= 2) {
        drawOrganicText(gridChars[0], w / 2, h / 2 - 48, 88, 0.94, 1.04);
        if (gridChars[1]) drawOrganicText(gridChars[1], w / 2, h / 2 + 48, 88, 0.94, 1.04);
      } else {
        const off = 50;
        drawOrganicText(gridChars[0], w / 2 - off, h / 2 - off + 2, 78, 0.92, 1.04);
        drawOrganicText(gridChars[1], w / 2 + off, h / 2 - off + 2, 78, 0.92, 1.04);
        drawOrganicText(gridChars[2], w / 2 - off, h / 2 + off + 2, 78, 0.92, 1.04);
        drawOrganicText(gridChars[3], w / 2 + off, h / 2 + off + 2, 78, 0.92, 1.04);
      }
    }

    ctx.restore();

    // --- Realistic 인주 (Red Ink) Paper-Grain & Distress Texture Pass ---
    // 1) Stamp-off micro dry-ink scratches & paper fiber pinholes via destination-out
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';

    // Subtle dry-ink pressure blotches (larger soft irregular gaps like uneven stamp pad ink)
    const blotchCount = Math.round(28 * inkLevel);
    for (let i = 0; i < blotchCount; i++) {
      const bx = rand() * w;
      const by = rand() * h;
      const br = 2.5 + rand() * 9.5;
      ctx.fillStyle = `rgba(0,0,0,${(0.14 + rand() * 0.34) * Math.min(1.25, inkLevel)})`;
      ctx.beginPath();
      ctx.ellipse(bx, by, br, br * (0.45 + rand() * 0.8), rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine paper-grain dry speckles (crisp 1~2.5px ink dropouts)
    const speckCount = Math.round(520 * inkLevel);
    for (let i = 0; i < speckCount; i++) {
      const sx = rand() * w;
      const sy = rand() * h;
      const sr = 0.6 + rand() * 1.9;
      ctx.fillStyle = `rgba(0,0,0,${0.22 + rand() * 0.65})`;
      ctx.fillRect(sx, sy, sr, sr * (0.6 + rand() * 0.9));
    }

    // Tiny micro-scratches across border/strokes (like realistic carved rubber wear)
    const scratchCount = Math.round(14 * inkLevel);
    for (let i = 0; i < scratchCount; i++) {
      const x1 = rand() * w;
      const y1 = rand() * h;
      const len = 6 + rand() * 16;
      const ang = rand() * Math.PI * 2;
      ctx.strokeStyle = `rgba(0,0,0,${0.25 + rand() * 0.45})`;
      ctx.lineWidth = 0.8 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
      ctx.stroke();
    }
    ctx.restore();

    // 2) Per-pixel subtle ink-density & paper-grain modulation on remaining ink pixels
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    // Precompute coarse 16x16 value noise grid for organic pressure clouding
    const gridN = 18;
    const noiseGrid = new Float32Array(gridN * gridN);
    for (let i = 0; i < noiseGrid.length; i++) noiseGrid[i] = rand();

    const sampleCoarse = (nx, ny) => {
      const gx = nx * (gridN - 2);
      const gy = ny * (gridN - 2);
      const ix = gx | 0;
      const iy = gy | 0;
      const fx = gx - ix;
      const fy = gy - iy;
      const a = noiseGrid[iy * gridN + ix];
      const b = noiseGrid[iy * gridN + ix + 1];
      const c1 = noiseGrid[(iy + 1) * gridN + ix];
      const d1 = noiseGrid[(iy + 1) * gridN + ix + 1];
      return (a * (1 - fx) + b * fx) * (1 - fy) + (c1 * (1 - fx) + d1 * fx) * fy;
    };

    for (let y = 0; y < h; y++) {
      const ny = y / h;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const alpha = data[idx + 3];
        if (alpha === 0) continue;

        const coarse = sampleCoarse(x / w, ny);
        const fine = rand();
        // Combine uneven ink press + paper grain texture
        const keepFactor = 1 - (0.36 * inkLevel * (1 - coarse)) - (0.24 * inkLevel * fine);
        const newAlpha = Math.max(0, Math.min(255, Math.round(alpha * keepFactor)));
        data[idx + 3] = newAlpha;

        // Slight vermilion pigment shift where ink pools thicker vs thinner
        if (coarse > 0.62) {
          data[idx] = Math.max(155, data[idx] - 14);
          data[idx + 1] = Math.max(15, data[idx + 1] - 6);
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);

    return c.toDataURL('image/png');
  }

  function openStampGeneratorModal(course, session) {
    let curShape = 'oval';
    let curRoughness = 1.0; // 0.6 (진하게) | 1.0 (자연스럽게) | 1.45 (빈티지/거칠게)
    let curSeed = Math.floor(Math.random() * 900000) + 100000;
    const defaultName = (course.instructor || '').replace(/\s*(강사|교사|선생님).*$/, '').trim() || '홍길동';
    let curDataUrl = generateKoreanStampDataUrl(defaultName, curShape, curSeed, curRoughness);

    modalRoot.innerHTML = `
      <div class="modal-panel" style="max-width:450px;">
        <div class="modal-header">
          <div>
            <h3 class="modal-title">임시 도장 만들기 (인주 질감 PNG)</h3>
            <div style="font-size:12.5px;color:var(--text-secondary);margin-top:2px;">
              실제 인주로 찍은 듯한 자연스러운 번짐·노이즈·기울기를 적용해 생성합니다.
            </div>
          </div>
          <button type="button" class="modal-close" id="modal-close-btn" aria-label="닫기">&times;</button>
        </div>

        <div class="stamp-preview-stage" style="position:relative;">
          <img id="stamp-preview-img" src="${curDataUrl}" alt="생성된 도장 미리보기" />
          <button type="button" class="sig-expand-badge" id="btn-restamp-noise" title="눌러서 인주 질감·각도 새로 찍기">🎲 다시 찍기</button>
        </div>

        <div class="form-group">
          <label class="form-label" for="stamp-name-input">도장에 넣을 이름 (2~4자)</label>
          <input id="stamp-name-input" class="input-control" type="text" maxlength="4" value="${esc(defaultName)}" placeholder="예: 홍길동" />
        </div>

        <div class="form-group">
          <label class="form-label">도장 모양</label>
          <div class="preset-chip-grid" id="stamp-shape-chips">
            <button type="button" class="preset-chip active" data-stamp-shape="oval">타원형 (막도장)</button>
            <button type="button" class="preset-chip" data-stamp-shape="circle">원형 (2×2 인)</button>
            <button type="button" class="preset-chip" data-stamp-shape="square">사각형 (직인)</button>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">인주 질감 (노이즈 강도)</label>
          <div class="preset-chip-grid" id="stamp-rough-chips">
            <button type="button" class="preset-chip" data-stamp-rough="0.55">인주 진하게</button>
            <button type="button" class="preset-chip active" data-stamp-rough="1.0">자연스럽게 (권장)</button>
            <button type="button" class="preset-chip" data-stamp-rough="1.45">거칠게 (빈티지)</button>
          </div>
        </div>

        <div class="modal-footer" style="justify-content:space-between;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-download-stamp">⬇ PNG 다운로드</button>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-ghost btn-sm" id="modal-cancel-btn">닫기</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-apply-stamp">✓ 서명칸에 바로 적용</button>
          </div>
        </div>
      </div>
    `;

    modalRoot.classList.remove('hidden');
    const closeModal = () => modalRoot.classList.add('hidden');
    document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
    document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);

    const nameInput = document.getElementById('stamp-name-input');
    const previewImg = document.getElementById('stamp-preview-img');

    function refreshStamp() {
      const nameVal = nameInput.value.trim() || '도장';
      curDataUrl = generateKoreanStampDataUrl(nameVal, curShape, curSeed, curRoughness);
      previewImg.src = curDataUrl;
    }

    nameInput?.addEventListener('input', refreshStamp);
    modalRoot.querySelectorAll('[data-stamp-shape]').forEach((btn) => {
      btn.addEventListener('click', () => {
        curShape = btn.dataset.stampShape;
        modalRoot.querySelectorAll('[data-stamp-shape]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        refreshStamp();
      });
    });

    modalRoot.querySelectorAll('[data-stamp-rough]').forEach((btn) => {
      btn.addEventListener('click', () => {
        curRoughness = Number(btn.dataset.stampRough);
        modalRoot.querySelectorAll('[data-stamp-rough]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        refreshStamp();
      });
    });

    document.getElementById('btn-restamp-noise')?.addEventListener('click', () => {
      curSeed = Math.floor(Math.random() * 900000) + 100000;
      refreshStamp();
    });

    document.getElementById('btn-download-stamp')?.addEventListener('click', () => {
      const cleanName = (nameInput.value.trim() || '강사').replace(/[^\w가-힣]/g, '');
      const a = document.createElement('a');
      a.href = curDataUrl;
      a.download = `${cleanName}_도장.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(`${cleanName}_도장.png 파일이 다운로드되었습니다.`);
    });

    document.getElementById('btn-apply-stamp')?.addEventListener('click', () => {
      session.signature = curDataUrl;
      course.savedStamp = curDataUrl;
      persist();
      closeModal();
      showToast(`${session.num}회차에 임시 도장이 적용되었으며, 다른 회차에서도 '내 도장 찍기'로 바로 사용할 수 있습니다.`);
      render();
    });
  }

  // ---------- Common Jump Actions ----------
  function bindCommonJumpActions() {
    mainEl.querySelectorAll('[data-action="open-print"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openPrintPreview(btn.dataset.course);
      });
    });

    mainEl.querySelectorAll('[data-action="jump-instructor"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.role = 'instructor';
        state.ui.selectedCourseId = btn.dataset.course;
        if (btn.dataset.session) state.ui.selectedSessionNum = Number(btn.dataset.session);
        persist();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    mainEl.querySelectorAll('[data-action="jump-school"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.role = 'school';
        state.ui.selectedSchool = btn.dataset.school;
        viewState.schoolCourseFilter = 'all';
        persist();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  // =========================================================================
  // MODAL 1: 수업 일정 변경 (Schedule Change Modal)
  // =========================================================================
  function openScheduleChangeModal(courseId, sessionNum, actorName) {
    const course = getCourse(courseId);
    const sess = (state.sessionsByCourse[courseId] || []).find((s) => s.num === sessionNum);
    if (!sess) return;

    const affectedSchools = Array.from(new Set(
      state.students.filter((s) => s.courseId === courseId && s.enrollmentStatus === 'active').map((s) => s.school)
    ));

    modalRoot.innerHTML = `
      <div class="modal-panel">
        <div class="modal-header">
          <h3 class="modal-title">수업 일정 변경 및 통지</h3>
          <button type="button" class="modal-close" id="modal-close-btn" aria-label="닫기">&times;</button>
        </div>

        <div class="rule-box info">
          <strong>${esc(course.name)} (${sess.num}회차)</strong> 일정을 변경하면 참여 학생 소속 <strong>${affectedSchools.length}개 학교 담당자 화면</strong>에 즉시 변동 알림이 표시됩니다.
        </div>

        <form id="schedule-change-form">
          <div class="form-row-2">
            <div class="form-group">
              <label class="form-label" for="chg-date">변경 날짜</label>
              <input id="chg-date" class="input-control" type="date" value="${esc(sess.date)}" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="chg-time">변경 시간</label>
              <input id="chg-time" class="input-control" type="text" value="${esc(sess.time)}" placeholder="예: 18:30~21:30" required />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="chg-loc">수업 장소</label>
            <input id="chg-loc" class="input-control" type="text" value="${esc(sess.location)}" required />
          </div>

          <div class="form-group">
            <label class="form-label" for="chg-reason">변경 사유 (기숙사·학교 담당자 전달용)</label>
            <textarea id="chg-reason" class="textarea-control" placeholder="예: 강사 학회 일정 / 거점교 학사일정으로 날짜 이동" required>${esc(sess.changeReason)}</textarea>
          </div>

          <div style="font-size:12px;color:var(--text-muted);margin-bottom:4px;">
            통지 대상 학교: ${affectedSchools.map((s) => esc(s.replace('고등학교', '고'))).join(', ')}
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="modal-cancel-btn">취소</button>
            <button type="submit" class="btn btn-warning">일정 변경 & 알림 전송</button>
          </div>
        </form>
      </div>
    `;

    modalRoot.classList.remove('hidden');
    const closeModal = () => modalRoot.classList.add('hidden');
    document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
    document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);

    document.getElementById('schedule-change-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const newDate = document.getElementById('chg-date').value;
      const newTime = document.getElementById('chg-time').value.trim();
      const newLoc = document.getElementById('chg-loc').value.trim();
      const reason = document.getElementById('chg-reason').value.trim();

      const oldDate = sess.date;
      const oldTime = sess.time;
      const oldLoc = sess.location;

      sess.date = newDate;
      sess.time = newTime;
      sess.location = newLoc;
      sess.changed = true;
      sess.changeReason = reason;
      sess.changedBy = actorName || course.instructor;
      sess.changedAt = new Date().toLocaleString('ko-KR');

      // Upsert change log entry
      const existingIdx = state.scheduleChanges.findIndex((c) => c.courseId === courseId && c.sessionNum === sessionNum);
      const entry = {
        id: `CHG-${courseId}-${sessionNum}`,
        courseId,
        sessionNum,
        oldDate: existingIdx >= 0 ? state.scheduleChanges[existingIdx].oldDate : oldDate,
        oldTime: existingIdx >= 0 ? state.scheduleChanges[existingIdx].oldTime : oldTime,
        oldLocation: existingIdx >= 0 ? state.scheduleChanges[existingIdx].oldLocation : oldLoc,
        newDate,
        newTime,
        newLocation: newLoc,
        reason,
        changedBy: sess.changedBy,
        createdAt: new Date().toLocaleString('ko-KR'),
        acknowledgedSchools: []
      };
      if (existingIdx >= 0) state.scheduleChanges.splice(existingIdx, 1);
      state.scheduleChanges.unshift(entry);

      persist();
      closeModal();
      showToast(`일정이 변경되어 ${affectedSchools.length}개 소속 학교에 알림이 반영되었습니다.`);
      render();
    });
  }

  // =========================================================================
  // MODAL 2: 사전 결시 · 학생 변동 등록 (Absence & Student Change Modal)
  // =========================================================================
  function openAbsenceModal(studentId, defaultSessionNum) {
    const stu = state.students.find((s) => s.id === studentId);
    if (!stu) return;
    const course = getCourse(stu.courseId);
    const sessions = state.sessionsByCourse[stu.courseId] || [];
    const targetSession = defaultSessionNum || 4;
    const existingRec = state.attendance[stu.courseId]?.[targetSession]?.[stu.id];
    const initialType = stu.enrollmentStatus === 'withdrawn'
      ? 'withdrawn'
      : (existingRec?.status || 'excused');

    modalRoot.innerHTML = `
      <div class="modal-panel">
        <div class="modal-header">
          <h3 class="modal-title">결시 사유 · 학생 변동 등록</h3>
          <button type="button" class="modal-close" id="modal-close-btn" aria-label="닫기">&times;</button>
        </div>

        <div style="margin-bottom:14px;padding:10px 12px;background:var(--surface-subtle);border-radius:10px;font-size:13.5px;">
          <strong>${esc(stu.name)}</strong> (${esc(stu.school)} ${esc(stu.grade)} ${esc(stu.classNum)} ${esc(stu.number)})<br/>
          <span style="color:var(--text-secondary);">수강 과목: ${esc(course.name)} (${esc(course.mode)})</span>
        </div>

        <form id="absence-form">
          <div class="form-group">
            <label class="form-label" for="abs-type">구분 선택</label>
            <select id="abs-type" class="select-control">
              <option value="excused" ${initialType === 'excused' ? 'selected' : ''}>인정결 (공문 처리 · 출석 인정)</option>
              <option value="sick" ${initialType === 'sick' ? 'selected' : ''}>병결 (※ 지침상 무단결 처리)</option>
              <option value="unexcused" ${initialType === 'unexcused' ? 'selected' : ''}>무단결 (미인정 결석)</option>
              <option value="late" ${initialType === 'late' ? 'selected' : ''}>지각</option>
              <option value="early" ${initialType === 'early' ? 'selected' : ''}>조퇴</option>
              <option value="present" ${initialType === 'present' ? 'selected' : ''}>출석 (정상 복원)</option>
              <option value="withdrawn" ${initialType === 'withdrawn' ? 'selected' : ''}>수강철회 · 전출 (학생 변동)</option>
              ${stu.enrollmentStatus === 'withdrawn' ? '<option value="reactivate">수강 복귀 (재등록)</option>' : ''}
            </select>
          </div>

          <div id="abs-sick-warning" class="rule-box ${initialType === 'sick' ? '' : 'hidden'}">
            <strong>병결 처리 지침 안내:</strong> 공동교육과정 지침상 병결은 사유를 기록으로 남기되, 출석부 집계 및 이수 기준에서는 <strong>무단결(미인정 결석)</strong>로 동일하게 합산 처리됩니다.
          </div>

          <div id="abs-session-wrap" class="form-group ${initialType === 'withdrawn' ? 'hidden' : ''}">
            <label class="form-label" for="abs-session">적용 회차</label>
            <select id="abs-session" class="select-control">
              ${sessions.map((s) => `
                <option value="${s.num}" ${s.num === targetSession ? 'selected' : ''}>
                  ${s.num}회차 — ${Store.formatShortDate(s.date)} ${esc(s.time)}${s.changed ? ' (변경됨)' : ''}
                </option>
              `).join('')}
            </select>
          </div>

          <div id="abs-doc-wrap" class="form-group ${initialType === 'excused' ? '' : 'hidden'}">
            <label class="form-label" for="abs-doc">공문 번호 (선택 — 추후 입력 가능)</label>
            <input id="abs-doc" class="input-control" type="text" placeholder="예: 가온고-2027-3120 (발송 예정 시 비워두세요)" value="${esc(existingRec?.docNo || '')}" />
          </div>

          <div class="form-group">
            <label class="form-label" for="abs-reason">상세 사유 / 메모</label>
            <div class="preset-chip-grid" style="margin-bottom:6px;">
              <button type="button" class="preset-chip" data-abs-preset="시험기간 (지필고사)">시험기간</button>
              <button type="button" class="preset-chip" data-abs-preset="수학여행">수학여행</button>
              <button type="button" class="preset-chip" data-abs-preset="현장체험학습">체험학습</button>
              <button type="button" class="preset-chip" data-abs-preset="공식 대회·학교행사 출전">공식행사</button>
            </div>
            <textarea id="abs-reason" class="textarea-control" placeholder="예: 1차 지필고사 / 수학여행 / 현장체험학습 / 고열로 병원 진료">${esc(initialType === 'withdrawn' ? stu.statusNote : (existingRec?.note || ''))}</textarea>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="modal-cancel-btn">취소</button>
            <button type="submit" class="btn btn-primary">저장 & 출석부 연동</button>
          </div>
        </form>
      </div>
    `;

    modalRoot.classList.remove('hidden');
    const closeModal = () => modalRoot.classList.add('hidden');
    document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
    document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);

    const typeSel = document.getElementById('abs-type');
    modalRoot.querySelectorAll('[data-abs-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('abs-reason').value = btn.dataset.absPreset;
        typeSel.value = 'excused';
        typeSel.dispatchEvent(new Event('change'));
      });
    });
    typeSel.addEventListener('change', () => {
      const v = typeSel.value;
      document.getElementById('abs-sick-warning').classList.toggle('hidden', v !== 'sick');
      document.getElementById('abs-doc-wrap').classList.toggle('hidden', v !== 'excused');
      document.getElementById('abs-session-wrap').classList.toggle('hidden', v === 'withdrawn' || v === 'reactivate');
    });

    document.getElementById('absence-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const type = typeSel.value;
      const reason = document.getElementById('abs-reason').value.trim();
      const docNo = document.getElementById('abs-doc').value.trim();

      if (type === 'withdrawn') {
        stu.enrollmentStatus = 'withdrawn';
        stu.statusNote = reason || '수강 철회 / 전출';
        persist();
        closeModal();
        showToast(`${stu.name} 학생이 수강철회(학생변동) 처리되었습니다.`);
        render();
        return;
      }

      if (type === 'reactivate') {
        stu.enrollmentStatus = 'active';
        stu.statusNote = '';
        persist();
        closeModal();
        showToast(`${stu.name} 학생이 정상 수강 상태로 복귀되었습니다.`);
        render();
        return;
      }

      const sn = Number(document.getElementById('abs-session').value);
      if (!state.attendance[stu.courseId]) state.attendance[stu.courseId] = {};
      if (!state.attendance[stu.courseId][sn]) state.attendance[stu.courseId][sn] = {};

      const isSchoolSource = state.ui.role === 'school' || type === 'excused' || type === 'sick';
      state.attendance[stu.courseId][sn][stu.id] = {
        status: type,
        note: reason,
        source: isSchoolSource ? 'school' : 'instructor',
        docNo: type === 'excused' ? docNo : '',
        updatedAt: new Date().toLocaleString('ko-KR')
      };

      // Update preRegistrations log for excused / sick / unexcused
      const preIdx = state.preRegistrations.findIndex((p) => p.studentId === stu.id && p.sessionNum === sn);
      if (preIdx >= 0) state.preRegistrations.splice(preIdx, 1);
      if (type === 'excused' || type === 'sick' || type === 'unexcused') {
        state.preRegistrations.unshift({
          id: `PRE-${stu.id}-${sn}`,
          studentId: stu.id,
          courseId: stu.courseId,
          school: stu.school,
          sessionNum: sn,
          status: type,
          reason: reason || STATUS_META[type].label,
          docNo: type === 'excused' ? docNo : '',
          createdAt: new Date().toLocaleString('ko-KR')
        });
      }

      persist();
      closeModal();
      showToast(`${stu.name} (${sn}회차) ${STATUS_META[type].short} 등록 완료 — 강사 출석부에 즉시 반영됩니다.`);
      render();
    });
  }

  // =========================================================================
  // OFFICIAL A4-EXACT PRINTABLE ATTENDANCE SHEET & SCHEDULE + EXCEL(CSV) EXPORT
  // =========================================================================
  function syncDynamicPageRule(orientation) {
    let styleEl = document.getElementById('dynamic-a4-page-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'dynamic-a4-page-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { size: A4 ${orientation}; margin: 8mm; } }`;
  }

  function openPrintPreview(courseId) {
    viewState.printCourseId = courseId;
    renderPrintDocument();
    printOverlay.classList.remove('hidden');
  }

  function renderPrintDocument() {
    const course = getCourse(viewState.printCourseId);
    const sessions = state.sessionsByCourse[course.id] || [];
    const courseStudents = state.students.filter((s) => s.courseId === course.id);
    const courseAtt = state.attendance[course.id] || {};
    const useDigitalSig = viewState.printSigMode === 'digital';
    const isPortrait = viewState.printOrientation === 'portrait';

    syncDynamicPageRule(viewState.printOrientation);
    printOverlay.classList.toggle('is-portrait', isPortrait);
    printTitleEl.textContent = `${course.name} — A4 공식 출석부 및 시간표`;

    document.querySelectorAll('#print-sig-toggle .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.sigMode === viewState.printSigMode);
    });
    document.querySelectorAll('#print-orient-toggle .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.orient === viewState.printOrientation);
    });

    // Split sessions into 2 balanced columns for Page 1
    const half = Math.ceil(sessions.length / 2);
    const leftSess = sessions.slice(0, half);
    const rightSess = sessions.slice(half);

    // Latest saved electronic signature for instructor approval box (when digital mode active)
    const latestSig = [...sessions].reverse().find((s) => s.signature)?.signature || null;

    function renderSigCell(sess) {
      if (!sess) return '<td></td>';
      if (useDigitalSig && sess.signature) {
        return `<td class="sig-cell"><img src="${sess.signature}" alt="강사 서명" /></td>`;
      }
      return `<td class="sig-cell" style="color:#d1d5db;font-size:8.5px;">${useDigitalSig ? '(미서명)' : '(서명)'}</td>`;
    }

    const scheduleRowsHtml = leftSess.map((ls, i) => {
      const rs = rightSess[i];
      const lNote = ls.changed
        ? `<strong style="color:#c2410c;">변경</strong>(${Number(ls.originalDate.split('-')[1])}/${Number(ls.originalDate.split('-')[2])}→${Number(ls.date.split('-')[1])}/${Number(ls.date.split('-')[2])})`
        : '정규';
      const rNote = rs
        ? (rs.changed
            ? `<strong style="color:#c2410c;">변경</strong>(${Number(rs.originalDate.split('-')[1])}/${Number(rs.originalDate.split('-')[2])}→${Number(rs.date.split('-')[1])}/${Number(rs.date.split('-')[2])})`
            : '정규')
        : '';

      return `
        <tr>
          <td class="nowrap"><strong>${ls.num}</strong></td>
          <td class="nowrap">${ls.date.slice(2)}(${Store.getDayName(ls.date)})</td>
          <td class="nowrap">${esc(ls.time)}</td>
          <td class="nowrap">${ls.hours}h</td>
          <td class="left" style="font-size:9px;">${lNote}</td>
          ${renderSigCell(ls)}
          ${rs ? `
            <td class="nowrap"><strong>${rs.num}</strong></td>
            <td class="nowrap">${rs.date.slice(2)}(${Store.getDayName(rs.date)})</td>
            <td class="nowrap">${esc(rs.time)}</td>
            <td class="nowrap">${rs.hours}h</td>
            <td class="left" style="font-size:9px;">${rNote}</td>
            ${renderSigCell(rs)}
          ` : '<td colspan="6" style="background:#fafafa;"></td>'}
        </tr>
      `;
    }).join('');

    // Auto-paginate student attendance matrix so EVERY A4 sheet fits 100% cleanly!
    const rowsPerPage = isPortrait ? 24 : 16;
    const studentChunks = [];
    for (let i = 0; i < courseStudents.length; i += rowsPerPage) {
      studentChunks.push({
        startIndex: i,
        items: courseStudents.slice(i, i + rowsPerPage)
      });
    }
    if (studentChunks.length === 0) studentChunks.push({ startIndex: 0, items: [] });

    const totalPages = 1 + studentChunks.length;
    const sessColPct = +(48 / Math.max(1, sessions.length)).toFixed(2);
    const colgroupHtml = `
      <colgroup>
        <col style="width:2.8%;" />
        <col style="width:8.0%;" />
        <col style="width:5.6%;" />
        <col style="width:5.8%;" />
        ${sessions.map(() => `<col style="width:${sessColPct}%;" />`).join('')}
        <col style="width:3.6%;" />
        <col style="width:3.6%;" />
        <col style="width:4.6%;" />
        <col style="width:4.8%;" />
        <col style="width:4.8%;" />
        <col style="width:8.4%;" />
      </colgroup>
    `;

    const matrixPagesHtml = studentChunks.map((chunk, chunkIdx) => {
      const pageNum = chunkIdx + 2;
      const isLastChunk = chunkIdx === studentChunks.length - 1;

      const rowsHtml = chunk.items.map((stu, localIdx) => {
        const globalIdx = chunk.startIndex + localIdx;
        const isWithdrawn = stu.enrollmentStatus === 'withdrawn';
        const st = Store.getStudentStats(state, stu);

        const cells = sessions.map((sess) => {
          if (isWithdrawn) return '<td class="sym-withdrawn">-</td>';
          const rec = courseAtt[sess.num]?.[stu.id];
          if (!rec || !rec.status) return '<td></td>';
          const meta = STATUS_META[rec.status];
          return `<td class="${meta.symClass}">${meta.symbol}</td>`;
        }).join('');

        const notes = [];
        if (isWithdrawn) {
          notes.push(stu.statusNote || '수강철회');
        } else {
          sessions.forEach((sess) => {
            const rec = courseAtt[sess.num]?.[stu.id];
            if (rec && (rec.status === 'excused' || rec.status === 'sick') && rec.note) {
              notes.push(`${sess.num}회 ${STATUS_META[rec.status].label}`);
            }
          });
        }

        const completionText = isWithdrawn
          ? '철회'
          : (st.checked === 0 ? '-' : (st.rate >= 66.7 ? '이수예정' : '주의'));

        return `
          <tr>
            <td>${globalIdx + 1}</td>
            <td class="left">${esc(stu.school.replace('고등학교', '고'))}</td>
            <td>${esc(stu.grade.replace('학년',''))}-${esc(stu.classNum.replace('반',''))}-${esc(stu.number.replace('번',''))}</td>
            <td><strong>${esc(stu.name)}</strong></td>
            ${cells}
            <td>${isWithdrawn ? '-' : st.present + st.late + st.early}</td>
            <td>${isWithdrawn ? '-' : st.excused}</td>
            <td style="${st.unexcusedTotal > 0 ? 'color:#dc2626;font-weight:700;' : ''}">${isWithdrawn ? '-' : st.unexcusedTotal}</td>
            <td><strong>${isWithdrawn ? '-' : st.rate + '%'}</strong></td>
            <td>${completionText}</td>
            <td class="left wrap-note">${esc(notes.slice(0, 2).join(', '))}</td>
          </tr>
        `;
      }).join('');

      return `
        <div class="print-page">
          <div class="print-page-body">
            <div class="doc-header" style="margin-bottom:8px;padding-bottom:6px;">
              <div class="doc-title-block">
                <h2 style="font-size:15px;">2. 과목별 학생 출석부 — ${esc(course.name)} (${esc(course.hubSchool)} · ${esc(course.mode)})${studentChunks.length > 1 ? ` [${chunkIdx + 1}/${studentChunks.length}]` : ''}</h2>
                <p style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span>총 ${courseStudents.length}명 (${chunk.startIndex + 1}~${chunk.startIndex + chunk.items.length}번) · ${sessions.length}회차 (${course.totalHours}차시) · 담당강사: ${esc(course.instructor)} (${esc(course.instructorOrg)})</span>
                  ${useDigitalSig && latestSig
                    ? `<span style="display:inline-flex;align-items:center;gap:4px;">서명: <img src="${latestSig}" alt="강사 서명" style="height:20px;width:auto;object-fit:contain;vertical-align:middle;border-bottom:1px solid #9ca3af;" /></span>`
                    : `<span>&nbsp; 서명: _______________</span>`}
                </p>
              </div>
            </div>

            <table class="doc-grid-table doc-matrix-table">
              ${colgroupHtml}
              <thead>
                <tr>
                  <th rowspan="2">연번</th>
                  <th rowspan="2">학교명</th>
                  <th rowspan="2">학반번</th>
                  <th rowspan="2">성명</th>
                  <th colspan="${sessions.length}">회차별 출결 현황 (날짜 기준)</th>
                  <th rowspan="2">출석</th>
                  <th rowspan="2">인정</th>
                  <th rowspan="2">미인정<br/>(병결)</th>
                  <th rowspan="2">출석률</th>
                  <th rowspan="2">이수</th>
                  <th rowspan="2">비고</th>
                </tr>
                <tr>
                  ${sessions.map((s) => `<th style="font-size:8.5px;padding:2px 1px;">${s.num}<br/><span style="font-weight:500;color:#4b5563;">${Number(s.date.split('-')[1])}/${Number(s.date.split('-')[2])}</span></th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>

            ${isLastChunk ? `
              <div class="doc-legend">
                <strong>[출결 기호]</strong>
                <span class="sym-present">○</span> 출석 ·
                <span class="sym-late">△</span> 지각 ·
                <span class="sym-early">▽</span> 조퇴 ·
                <span class="sym-excused">◎</span> 인정결(공문증빙) ·
                <span class="sym-sick">×(병)</span> 병결(지침상 무단결 처리) ·
                <span class="sym-unexcused">×</span> 무단결 ·
                <span class="sym-withdrawn">-</span> 수강철회 &nbsp;|&nbsp;
                <strong>[이수 기준]</strong> 총 수업시간의 2/3 이상 출석 (지각·조퇴 3회 = 결석 1회 환산 참고)
              </div>
            ` : ''}
          </div>
          <div class="print-page-footer">
            <span>2027학년도 1학기 안성 공동교육과정 · ${esc(course.name)}</span>
            <span>A4 ${isPortrait ? '세로' : '가로'} 규격 · ${pageNum} / ${totalPages} 페이지</span>
          </div>
        </div>
      `;
    }).join('');

    printDocEl.innerHTML = `
      <!-- PAGE 1: Course Info + Approval Box + Session Schedule -->
      <div class="print-page">
        <div class="print-page-body">
          <div class="doc-header">
            <div class="doc-title-block">
              <h2>2027학년도 1학기 안성 공동교육과정 출석부 및 운영 시간표</h2>
              <p>경기도안성교육지원청 · ${esc(course.hubSchool)} 거점 운영 · 출력일: ${new Date().toLocaleDateString('ko-KR')}</p>
            </div>
            <table class="approval-box">
              <tr>
                <th rowspan="2" style="width:22px;">결<br/>재</th>
                <th>담당강사</th>
                <th>거점담당</th>
                <th>교 감</th>
                <th>교 장</th>
              </tr>
              <tr>
                <td>${useDigitalSig && latestSig ? `<img src="${latestSig}" alt="강사 서명" style="max-height:30px;max-width:50px;object-fit:contain;display:block;margin:0 auto;" />` : '(서명)'}</td>
                <td>(서명)</td>
                <td>(서명)</td>
                <td>(서명)</td>
              </tr>
            </table>
          </div>

          <table class="doc-info-table">
            <colgroup>
              <col style="width:10%;" /><col style="width:19%;" />
              <col style="width:10%;" /><col style="width:12%;" />
              <col style="width:10%;" /><col style="width:14%;" />
              <col style="width:10%;" /><col style="width:15%;" />
            </colgroup>
            <tr>
              <th>과목명</th>
              <td><strong>${esc(course.name)}</strong></td>
              <th>거점학교</th>
              <td>${esc(course.hubSchool)}</td>
              <th>운영유형</th>
              <td>${esc(course.programType)} / ${esc(course.mode)}</td>
              <th>담당강사</th>
              <td>${esc(course.instructor)} (${esc(course.instructorOrg)})</td>
            </tr>
            <tr>
              <th>교과군</th>
              <td>${esc(course.subjectGroup)}</td>
              <th>대상/성취도</th>
              <td>${esc(course.targetGrade)} / ${esc(course.grading)}</td>
              <th>학점/총차시</th>
              <td>${course.credits}학점 (${course.totalHours}차시/${sessions.length}회)</td>
              <th>수강인원</th>
              <td>${courseStudents.length}명</td>
            </tr>
            <tr>
              <th>정규 운영시간</th>
              <td colspan="3">${esc(course.scheduleRoster)}</td>
              <th>장소 / 연락처</th>
              <td colspan="3">${esc(course.location)}${course.instructorPhone ? ` / ${esc(course.instructorPhone)}` : ''}${course.courseNote ? ` (${esc(course.courseNote)})` : ''}</td>
            </tr>
          </table>

          <h3 class="doc-section-title">1. 차시별 운영 시간표 및 강사 확인 (${useDigitalSig ? '전자서명 포함' : '수기 서명·날인용'})</h3>
          <table class="doc-grid-table">
            <colgroup>
              <col style="width:4%;" /><col style="width:12%;" /><col style="width:11%;" /><col style="width:4%;" /><col style="width:11%;" /><col style="width:8%;" />
              <col style="width:4%;" /><col style="width:12%;" /><col style="width:11%;" /><col style="width:4%;" /><col style="width:11%;" /><col style="width:8%;" />
            </colgroup>
            <thead>
              <tr>
                <th>회차</th><th>운영일자</th><th>시간</th><th>차시</th><th>일정구분</th><th>강사서명</th>
                <th>회차</th><th>운영일자</th><th>시간</th><th>차시</th><th>일정구분</th><th>강사서명</th>
              </tr>
            </thead>
            <tbody>
              ${scheduleRowsHtml}
            </tbody>
          </table>

          <div class="doc-legend">
            <strong>※ 인쇄 팁 (A4 100% 맞춤):</strong>
            인쇄 창에서 용지 크기 <strong>A4</strong>, 방향 <strong>${isPortrait ? '세로' : '가로'}</strong>, 배율 <strong>기본값(100%)</strong>, 여백 <strong>기본값</strong>으로 선택하면 용지에 딱 맞게 출력됩니다.
            교육청 수기 출석부 지침에 따라 출력 후 [강사서명] 및 상단 [결재] 란에 자필 서명·날인하여 보관·제출하십시오.
          </div>
        </div>
        <div class="print-page-footer">
          <span>2027학년도 1학기 안성 공동교육과정 · ${esc(course.name)}</span>
          <span>A4 ${isPortrait ? '세로' : '가로'} 규격 · 1 / ${totalPages} 페이지</span>
        </div>
      </div>

      ${matrixPagesHtml}
    `;
  }

  function exportCourseCsv(courseId) {
    const course = getCourse(courseId);
    const sessions = state.sessionsByCourse[course.id] || [];
    const courseStudents = state.students.filter((s) => s.courseId === course.id);
    const courseAtt = state.attendance[course.id] || {};

    const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [];
    rows.push([`2027학년도 1학기 안성 공동교육과정 출석부 - ${course.name}`]);
    rows.push(['거점교', course.hubSchool, '유형', `${course.programType}/${course.mode}`, '운영시간', course.scheduleRoster, '담당강사', `${course.instructor} (${course.instructorOrg})`, '연락처', course.instructorPhone || '-']);
    rows.push([]);

    const header = [
      '연번', '학교명', '학년', '반', '번호', '성명', '지역',
      ...sessions.map((s) => `${s.num}회(${s.date.slice(5)})`),
      '출석', '인정결', '미인정(병결포함)', '출석률(%)', '상태'
    ];
    rows.push(header);

    courseStudents.forEach((stu, idx) => {
      const isW = stu.enrollmentStatus === 'withdrawn';
      const st = Store.getStudentStats(state, stu);
      const sessCols = sessions.map((s) => {
        if (isW) return '-';
        const rec = courseAtt[s.num]?.[stu.id];
        return rec?.status ? STATUS_META[rec.status].symbol : '';
      });
      rows.push([
        idx + 1, stu.school, stu.grade, stu.classNum, stu.number, stu.name, stu.region,
        ...sessCols,
        isW ? '-' : (st.present + st.late + st.early),
        isW ? '-' : st.excused,
        isW ? '-' : st.unexcusedTotal,
        isW ? '-' : `${st.rate}%`,
        isW ? '수강철회' : '수강중'
      ]);
    });

    const csvText = '\uFEFF' + rows.map((r) => r.map(csvEsc).join(',')).join('\r\n');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `2027-1_안성공동교육과정_${course.name}_출석부.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`${course.name} 출석부 엑셀(CSV) 파일이 저장되었습니다.`);
  }

  // ---------- Global Shell Listeners ----------
  document.querySelectorAll('[data-role]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const targetRole = btn.dataset.role;

      // Desktop "학교 담당자 ▾" button opens the school dropdown menu directly!
      if (btn.id === 'school-role-btn') {
        e.stopPropagation();
        toggleSchoolDropdown();
        return;
      }

      // Mobile "학교 담당자 ▾" button: switch to school view or open school picker if already there
      if (btn.id === 'mobile-school-role-btn') {
        if (state.ui.role === 'school') {
          openMobileSchoolPickerModal();
          return;
        }
      }

      closeSchoolDropdown();
      state.ui.role = targetRole;
      persist();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#school-nav-dropdown-wrap')) {
      closeSchoolDropdown();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSchoolDropdown();
      modalRoot.classList.add('hidden');
    }
  });

  modalRoot.addEventListener('click', (e) => {
    if (e.target === modalRoot) modalRoot.classList.add('hidden');
  });

  document.getElementById('btn-close-print')?.addEventListener('click', () => {
    printOverlay.classList.add('hidden');
  });

  document.querySelectorAll('#print-sig-toggle .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewState.printSigMode = btn.dataset.sigMode;
      renderPrintDocument();
    });
  });

  document.querySelectorAll('#print-orient-toggle .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewState.printOrientation = btn.dataset.orient;
      renderPrintDocument();
    });
  });

  document.getElementById('btn-export-csv')?.addEventListener('click', () => {
    if (viewState.printCourseId) exportCourseCsv(viewState.printCourseId);
  });

  document.getElementById('btn-do-print')?.addEventListener('click', () => {
    window.print();
  });

  // Initial Render
  render();
})();

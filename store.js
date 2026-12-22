// State management, 2027-1 semester schedule generator, attendance metrics & localStorage persistence
(function () {
  const STORAGE_KEY = 'ansung_joint_curriculum_2027_v6';

  const STATUS_META = {
    present:   { code: 'present',   label: '출석',   short: '출석',     symbol: '○',    countsAsAttended: true,  countsAsUnexcused: false, badgeClass: 'badge-green',  symClass: 'sym-present' },
    late:      { code: 'late',      label: '지각',   short: '지각',     symbol: '△',    countsAsAttended: true,  countsAsUnexcused: false, badgeClass: 'badge-amber',  symClass: 'sym-late' },
    early:     { code: 'early',     label: '조퇴',   short: '조퇴',     symbol: '▽',    countsAsAttended: true,  countsAsUnexcused: false, badgeClass: 'badge-purple', symClass: 'sym-early' },
    excused:   { code: 'excused',   label: '인정결', short: '인정결',   symbol: '◎',    countsAsAttended: true,  countsAsUnexcused: false, badgeClass: 'badge-sky',    symClass: 'sym-excused' },
    sick:      { code: 'sick',      label: '병결',   short: '병결(무단)', symbol: '×(병)', countsAsAttended: false, countsAsUnexcused: true,  badgeClass: 'badge-orange', symClass: 'sym-sick' },
    unexcused: { code: 'unexcused', label: '무단결', short: '무단결',   symbol: '×',    countsAsAttended: false, countsAsUnexcused: true,  badgeClass: 'badge-red',    symClass: 'sym-unexcused' }
  };

  const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

  // 2027-1 Korean public holidays (excluded from 16-week / 8-week schedule)
  const HOLIDAYS_2027 = {
    '2027-03-01': '삼일절',
    '2027-05-05': '어린이날',
    '2027-05-13': '부처님오신날',
    '2027-06-06': '현충일',
    '2027-06-07': '대체공휴일'
  };

  // Official 2027-1 master table metadata (공개 샘플용 성명·연락처 마스킹 처리)
  const OFFICIAL_COURSE_INFO = {
    C01: { instructor: '장*수', org: '폴리텍대학교', phone: '010-****-7151', fee: '3,360', schedule: '매주 화 18:30~21:30', location: '가온고', note: '' },
    C02: { instructor: '장*수', org: '폴리텍대학교', phone: '010-****-7151', fee: '3,360', schedule: '매주 목 18:30~21:30', location: '가온고', note: '' },
    C03: { instructor: '한*택', org: '안성여고', phone: '010-****-2311', fee: '3,360', schedule: '매주 목 18:30~21:30', location: '안성여고', note: '' },
    C04: { instructor: '연계 강사', org: '안성미디어센터', phone: '', fee: '', schedule: '매주 토 09:00~13:00', location: '안성미디어센터', note: '안성시청, 안성미디어센터 연계' },
    C05: { instructor: '연계 강사', org: '안성문화원', phone: '', fee: '', schedule: '매주 토 09:00~13:00', location: '안성문화원 및 안성 지역 일대', note: '안성시청, 안성문화원 연계' },
    C06: { instructor: '박*현', org: '안성여고', phone: '010-****-3411', fee: '3,360', schedule: '매주 목 18:30~21:30', location: '경기창조고', note: '' },
    C07: { instructor: '고*수', org: '가온고', phone: '010-****-0109', fee: '2,400', schedule: '매주 화 18:30~21:30', location: '온라인', note: '' },
    C08: { instructor: '김*성', org: '가온고', phone: '010-****-6846', fee: '2,400', schedule: '매주 화 18:30~21:30', location: '온라인', note: '' },
    C09: { instructor: '안*우', org: '가온고', phone: '', fee: '2,400', schedule: '매주 화 18:30~21:30', location: '온라인', note: '' },
    C10: { instructor: '최*균', org: '안법고', phone: '010-****-5260', fee: '2,400', schedule: '매주 화 18:30~21:30', location: '온라인', note: '' },
    C11: { instructor: '지*원', org: '안법고', phone: '010-****-2627', fee: '2,400', schedule: '매주 화 18:30~21:30', location: '온라인', note: '' },
    C12: { instructor: '전*미', org: '안성고', phone: '010-****-6886', fee: '2,400', schedule: '매주 화 18:30~21:30', location: '온라인', note: '' },
    C13: { instructor: '한*엽', org: '가온고', phone: '', fee: '2,400', schedule: '매주 화 18:30~21:30', location: '온라인', note: '' },
    C14: { instructor: '임*민', org: '경기창조고', phone: '010-****-3779', fee: '1,600', schedule: '매주 화 18:30~20:30', location: '온라인', note: '2학점 32차시 (16회×2h)' },
    C15: { instructor: '김*호', org: '경기창조고', phone: '010-****-1193', fee: '2,400', schedule: '매주 화 18:30~21:30', location: '온라인', note: '' },
    C16: { instructor: '이*제', org: '경기창조고', phone: '', fee: '2,400', schedule: '매주 화 18:30~21:30', location: '온라인', note: '' }
  };

  function formatDateISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getDayName(isoDate) {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-').map(Number);
    return DAY_NAMES[new Date(y, m - 1, d).getDay()] || '';
  }

  function formatShortDate(isoDate) {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    return `${Number(parts[1])}.${Number(parts[2])}(${getDayName(isoDate)})`;
  }

  function parseCourseSchedule(course) {
    const text = course.scheduleRoster || course.scheduleSheet || '';
    let targetDay = 2; // Tue default
    if (text.includes('목')) targetDay = 4;
    else if (text.includes('토')) targetDay = 6;
    else if (text.includes('화')) targetDay = 2;

    const timeMatch = text.match(/(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})/);
    const timeStr = timeMatch ? `${timeMatch[1]}~${timeMatch[2]}` : '18:30~21:30';

    let hoursPerSession = 3;
    if (timeMatch) {
      const [sh, sm] = timeMatch[1].split(':').map(Number);
      const [eh, em] = timeMatch[2].split(':').map(Number);
      hoursPerSession = Math.max(1, Math.round(((eh * 60 + em) - (sh * 60 + sm)) / 60));
    }

    const totalHours = course.totalHours || (course.credits * 16);
    const sessionCount = Math.max(1, Math.round(totalHours / hoursPerSession));
    return { targetDay, timeStr, hoursPerSession, sessionCount };
  }

  function generateSessionsForCourse(course) {
    const { targetDay, timeStr, hoursPerSession, sessionCount } = parseCourseSchedule(course);
    // Start 2027-1 semester on week of March 8, 2027 (Mon)
    const startBase = new Date(2027, 2, 8);
    const diff = (targetDay - startBase.getDay() + 7) % 7;
    const cursor = new Date(startBase.getFullYear(), startBase.getMonth(), startBase.getDate() + diff);

    const sessions = [];
    let num = 1;
    while (sessions.length < sessionCount) {
      const iso = formatDateISO(cursor);
      if (!HOLIDAYS_2027[iso]) {
        sessions.push({
          num,
          originalDate: iso,
          date: iso,
          originalTime: timeStr,
          time: timeStr,
          originalLocation: course.location,
          location: course.location,
          hours: hoursPerSession,
          changed: false,
          changeReason: '',
          changedBy: '',
          changedAt: '',
          signature: null // base64 PNG dataURL
        });
        num++;
      }
      cursor.setDate(cursor.getDate() + 7);
    }
    return sessions;
  }

  // Deterministic pseudo-random helper for clean realistic initial demo data
  function seededHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h) % 1000;
  }

  function buildBaseState() {
    const raw = window.ROSTER_DATA;
    const courses = raw.courses.map((c) => {
      const info = OFFICIAL_COURSE_INFO[c.id] || {};
      return {
        ...c,
        scheduleRoster: info.schedule || c.scheduleRoster,
        location: info.location || c.location,
        instructor: info.instructor || '담당 강사',
        instructorOrg: info.org || c.hubSchool,
        instructorPhone: info.phone || '',
        instructorFee: info.fee || '',
        courseNote: info.note || ''
      };
    });

    const students = raw.students.map((s) => ({
      ...s,
      enrollmentStatus: 'active',
      statusNote: ''
    }));

    const sessionsByCourse = {};
    const attendance = {};
    courses.forEach((c) => {
      sessionsByCourse[c.id] = generateSessionsForCourse(c);
      attendance[c.id] = {};
    });

    return {
      version: 1,
      dataMode: 'live', // 'live' (실사용 빈 상태) | 'demo' (예시 데이터)
      meta: raw.meta,
      courses,
      students,
      sessionsByCourse,
      attendance,
      scheduleChanges: [],
      preRegistrations: [],
      schoolEvents: [], // [{ id, school, category, title, startDate, endDate, targetGrade, docNo, note, createdAt }]
      ui: {
        role: 'school',
        selectedSchool: '가온고등학교',
        selectedCourseId: 'C01',
        selectedSessionNum: 1
      }
    };
  }

  // Preview how many sessions/students a bulk school excused event will affect
  function previewSchoolEventImpact(state, ev) {
    const schoolStudents = state.students.filter((st) =>
      st.school === ev.school &&
      st.enrollmentStatus === 'active' &&
      (!ev.targetGrade || ev.targetGrade === 'all' || st.grade === ev.targetGrade)
    );
    const affectedCourses = new Set();
    let matchedSessions = 0;
    let affectedEntries = 0;

    const byCourse = {};
    schoolStudents.forEach((st) => {
      if (!byCourse[st.courseId]) byCourse[st.courseId] = [];
      byCourse[st.courseId].push(st);
    });

    Object.entries(byCourse).forEach(([courseId, stus]) => {
      const sessions = state.sessionsByCourse[courseId] || [];
      sessions.forEach((sess) => {
        if (sess.date >= ev.startDate && sess.date <= ev.endDate) {
          affectedCourses.add(courseId);
          matchedSessions++;
          affectedEntries += stus.length;
        }
      });
    });

    return {
      eligibleStudents: schoolStudents.length,
      affectedCourses: affectedCourses.size,
      matchedSessions,
      affectedEntries
    };
  }

  // Apply a bulk school excused event (시험기간 / 수학여행 / 체험학습) directly to all matching attendance cells
  function applySchoolEventToAttendance(state, ev) {
    const shortSchool = ev.school.replace('고등학교', '고');
    const periodStr = ev.startDate === ev.endDate
      ? formatShortDate(ev.startDate)
      : `${Number(ev.startDate.split('-')[1])}.${Number(ev.startDate.split('-')[2])}~${Number(ev.endDate.split('-')[1])}.${Number(ev.endDate.split('-')[2])}`;
    const gradeTag = ev.targetGrade && ev.targetGrade !== 'all' ? ` ${ev.targetGrade}` : '';
    const noteText = `[${shortSchool}${gradeTag}] ${ev.title} (${periodStr})${ev.note ? ' · ' + ev.note : ''}`;

    const schoolStudents = state.students.filter((st) =>
      st.school === ev.school &&
      st.enrollmentStatus === 'active' &&
      (!ev.targetGrade || ev.targetGrade === 'all' || st.grade === ev.targetGrade)
    );

    let appliedCount = 0;
    const byCourse = {};
    schoolStudents.forEach((st) => {
      if (!byCourse[st.courseId]) byCourse[st.courseId] = [];
      byCourse[st.courseId].push(st);
    });

    Object.entries(byCourse).forEach(([courseId, stus]) => {
      const sessions = state.sessionsByCourse[courseId] || [];
      if (!state.attendance[courseId]) state.attendance[courseId] = {};
      sessions.forEach((sess) => {
        if (sess.date >= ev.startDate && sess.date <= ev.endDate) {
          if (!state.attendance[courseId][sess.num]) state.attendance[courseId][sess.num] = {};
          stus.forEach((stu) => {
            state.attendance[courseId][sess.num][stu.id] = {
              status: 'excused',
              note: noteText,
              source: 'school-event',
              eventId: ev.id,
              docNo: ev.docNo || '',
              updatedAt: ev.createdAt || new Date().toLocaleString('ko-KR')
            };
            appliedCount++;
          });
        }
      });
    });

    return appliedCount;
  }

  function removeSchoolEvent(state, eventId) {
    state.schoolEvents = (state.schoolEvents || []).filter((e) => e.id !== eventId);
    Object.values(state.attendance || {}).forEach((courseAtt) => {
      Object.values(courseAtt || {}).forEach((sessAtt) => {
        Object.keys(sessAtt || {}).forEach((stuId) => {
          if (sessAtt[stuId]?.source === 'school-event' && sessAtt[stuId]?.eventId === eventId) {
            delete sessAtt[stuId];
          }
        });
      });
    });
  }

  function buildInitialState() {
    const base = buildBaseState();
    base.dataMode = 'demo';
    base.ui.selectedSessionNum = 4;
    const { courses, students, sessionsByCourse, attendance, scheduleChanges, preRegistrations, schoolEvents } = base;

    // Seed Sessions 1~3 realistic attendance for demo preview; Session 4 is active!
    courses.forEach((c) => {
      const courseStudents = students.filter((s) => s.courseId === c.id);
      const completedCount = 3;

      for (let sn = 1; sn <= completedCount; sn++) {
        attendance[c.id][sn] = {};
        courseStudents.forEach((stu) => {
          const r = seededHash(`${c.id}-${sn}-${stu.id}`);
          let status = 'present';
          let note = '';
          let source = 'instructor';
          if (r < 18) {
            status = 'excused';
            note = '학교 공식 행사 참여 (공문 처리 완료)';
            source = 'school';
          } else if (r < 34) {
            status = 'late';
            note = '이동 지연(10분 지각)';
          } else if (r < 46) {
            status = 'sick';
            note = '독감/병원 진료 (지침상 무단결 처리)';
            source = 'school';
          } else if (r < 56) {
            status = 'unexcused';
            note = '미연락 결석';
          } else if (r < 64) {
            status = 'early';
            note = '학부모 확인 조퇴';
          }
          attendance[c.id][sn][stu.id] = {
            status,
            note,
            source,
            docNo: status === 'excused' ? '안성-공결-2027-014' : '',
            updatedAt: '2027-03-25 21:35'
          };
        });
      }
      attendance[c.id][4] = {};
    });

    // Pre-register realistic Schedule Changes
    function seedScheduleChange(courseId, sessionNum, newDate, newTime, newLocation, reason, changedBy) {
      const sess = sessionsByCourse[courseId]?.find((s) => s.num === sessionNum);
      if (!sess) return;
      const oldDate = sess.originalDate;
      const oldTime = sess.originalTime;
      const oldLocation = sess.originalLocation;
      sess.date = newDate;
      sess.time = newTime;
      sess.location = newLocation;
      sess.changed = true;
      sess.changeReason = reason;
      sess.changedBy = changedBy;
      sess.changedAt = '2027-03-28 14:20';

      scheduleChanges.push({
        id: `CHG-${courseId}-${sessionNum}`,
        courseId,
        sessionNum,
        oldDate,
        oldTime,
        oldLocation,
        newDate,
        newTime,
        newLocation,
        reason,
        changedBy,
        createdAt: '2027-03-28 14:20',
        acknowledgedSchools: []
      });
    }

    seedScheduleChange(
      'C01', 4, '2027-04-03', '09:30~12:30', '가온고 반도체실습실',
      '강사(장*수) 대학 일정으로 화요일 야간 수업을 토요일 오전으로 이동 (기숙사 외출 확인 요망)',
      '장*수 (폴리텍대학교)'
    );
    seedScheduleChange(
      'C03', 4, '2027-04-02', '18:30~21:30', '안성여고 물리실험실',
      '거점교 학사일정(학부모 총회)으로 목요일 → 금요일로 1일 순연',
      '한*택 (안성여고)'
    );
    seedScheduleChange(
      'C07', 4, '2027-03-31', '18:30~21:30', '온라인(실시간 쌍방향)',
      '강사 학교 평가 일정으로 화요일 수업을 수요일로 1일 이동',
      '고*수 (가온고)'
    );

    // Pre-register individual absences for Session 4
    function seedPreReg(courseId, studentIndex, sessionNum, status, reason, docNo) {
      const courseStudents = students.filter((s) => s.courseId === courseId);
      const stu = courseStudents[studentIndex];
      if (!stu) return;
      attendance[courseId][sessionNum][stu.id] = {
        status,
        note: reason,
        source: 'school',
        docNo: docNo || '',
        updatedAt: '2027-03-29 10:15'
      };
      preRegistrations.push({
        id: `PRE-${stu.id}-${sessionNum}`,
        studentId: stu.id,
        courseId,
        school: stu.school,
        sessionNum,
        status,
        reason,
        docNo: docNo || '',
        createdAt: '2027-03-29 10:15'
      });
    }

    seedPreReg('C01', 0, 4, 'excused', '전국과학전람회 경기도 예선 출전 (공문 발송 예정)', '가온고-2027-3102');
    seedPreReg('C01', 2, 4, 'sick', '고열로 인한 병원 진료 (지침상 무단결 처리 안내 완료)', '');
    seedPreReg('C02', 1, 4, 'excused', '조부상 경조사 인정결 (증빙서류 확인)', '안법고-2027-1184');
    seedPreReg('C07', 0, 4, 'excused', '학교 대표 수학경시대회 참가', '가온고-2027-3108');

    // Seed 2 realistic Bulk School Excused Events (시험기간 / 수학여행) & apply to attendance!
    const demoEvents = [
      {
        id: 'EVT-DEMO-1',
        school: '가온고등학교',
        category: '시험기간',
        title: '1차 지필고사',
        startDate: '2027-04-27',
        endDate: '2027-04-30',
        targetGrade: 'all',
        docNo: '가온고-2027-4012',
        note: '전학년 중간고사 기간 일괄 공결',
        createdAt: '2027-03-29 09:00'
      },
      {
        id: 'EVT-DEMO-2',
        school: '안법고등학교',
        category: '수학여행',
        title: '2학년 수학여행',
        startDate: '2027-04-14',
        endDate: '2027-04-16',
        targetGrade: '2학년',
        docNo: '안법고-2027-2105',
        note: '제주도 현장체험·수학여행',
        createdAt: '2027-03-29 09:30'
      },
      {
        id: 'EVT-DEMO-3',
        school: '안성고등학교',
        category: '시험기간',
        title: '1차 지필고사',
        startDate: '2027-04-28',
        endDate: '2027-05-01',
        targetGrade: 'all',
        docNo: '안성고-2027-1820',
        note: '중간고사 기간 일괄 공결',
        createdAt: '2027-03-29 10:00'
      }
    ];
    demoEvents.forEach((ev) => {
      schoolEvents.push(ev);
      applySchoolEventToAttendance(base, ev);
    });

    // Seed 1 withdrawn student
    const withdrawTarget = students.find((s) => s.courseId === 'C02' && s.courseSeq === 5);
    if (withdrawTarget) {
      withdrawTarget.enrollmentStatus = 'withdrawn';
      withdrawTarget.statusNote = '2027-03-24 타 지역 전출로 인한 수강 철회';
    }

    return base;
  }

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.version === 1 && Array.isArray(parsed.courses) && parsed.courses.length === 16) {
          if (!Array.isArray(parsed.schoolEvents)) parsed.schoolEvents = [];
          if (!parsed.dataMode) parsed.dataMode = 'demo';
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Failed to parse saved state, rebuilding initial data:', err);
    }
    const init = buildInitialState();
    saveState(init);
    return init;
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Failed to save to localStorage:', err);
    }
  }

  // Compute attendance metrics for a single student across checked sessions
  function getStudentStats(state, student) {
    const courseAtt = state.attendance[student.courseId] || {};
    const sessions = state.sessionsByCourse[student.courseId] || [];
    let checked = 0;
    let present = 0;
    let late = 0;
    let early = 0;
    let excused = 0;
    let sick = 0;
    let unexcused = 0;
    let attendedCount = 0;
    let unexcusedTotal = 0; // sick + unexcused!

    sessions.forEach((sess) => {
      const rec = courseAtt[sess.num]?.[student.id];
      if (!rec || !rec.status) return;
      checked++;
      const st = rec.status;
      if (st === 'present') present++;
      else if (st === 'late') late++;
      else if (st === 'early') early++;
      else if (st === 'excused') excused++;
      else if (st === 'sick') sick++;
      else if (st === 'unexcused') unexcused++;

      const meta = STATUS_META[st];
      if (meta?.countsAsAttended) attendedCount++;
      if (meta?.countsAsUnexcused) unexcusedTotal++;
    });

    // Late + Early 3 times = 1 absence conversion note
    const convertedAbsences = Math.floor((late + early) / 3);
    const effectiveAttended = Math.max(0, attendedCount - convertedAbsences);
    const rate = checked > 0 ? Math.round((effectiveAttended / checked) * 1000) / 10 : 100;

    // Total semester completion check (2/3 of total sessions required; warn if unexcusedTotal >= 2 or rate < 80)
    const maxAllowedAbsences = Math.floor(sessions.length / 3);
    const atRisk = student.enrollmentStatus === 'active' && (unexcusedTotal >= 2 || (checked >= 3 && rate < 80));

    return {
      checked,
      present,
      late,
      early,
      excused,
      sick,
      unexcused,
      unexcusedTotal,
      convertedAbsences,
      attendedCount,
      rate,
      maxAllowedAbsences,
      atRisk
    };
  }

  function getCourseStats(state, courseId) {
    const courseStudents = state.students.filter((s) => s.courseId === courseId);
    const activeStudents = courseStudents.filter((s) => s.enrollmentStatus === 'active');
    const withdrawnCount = courseStudents.length - activeStudents.length;
    const sessions = state.sessionsByCourse[courseId] || [];
    const courseAtt = state.attendance[courseId] || {};

    let totalRecords = 0;
    let attendedRecords = 0;
    let excusedRecords = 0;
    let unexcusedRecords = 0; // includes sick
    let completedSessions = 0;
    let signedSessions = 0;
    let changedSessions = 0;

    sessions.forEach((sess) => {
      if (sess.signature) signedSessions++;
      if (sess.changed) changedSessions++;
      const sMap = courseAtt[sess.num] || {};
      let sessionChecked = 0;
      activeStudents.forEach((stu) => {
        const rec = sMap[stu.id];
        if (rec && rec.status) {
          sessionChecked++;
          totalRecords++;
          const meta = STATUS_META[rec.status];
          if (meta?.countsAsAttended) attendedRecords++;
          if (rec.status === 'excused') excusedRecords++;
          if (meta?.countsAsUnexcused) unexcusedRecords++;
        }
      });
      if (sessionChecked >= Math.ceil(activeStudents.length * 0.5) && activeStudents.length > 0) {
        completedSessions++;
      }
    });

    const atRiskCount = activeStudents.filter((stu) => getStudentStats(state, stu).atRisk).length;
    const rate = totalRecords > 0 ? Math.round((attendedRecords / totalRecords) * 1000) / 10 : 100;

    return {
      totalStudents: courseStudents.length,
      activeStudents: activeStudents.length,
      withdrawnCount,
      totalSessions: sessions.length,
      completedSessions,
      signedSessions,
      changedSessions,
      excusedRecords,
      unexcusedRecords,
      atRiskCount,
      rate
    };
  }

  function getSchoolsSummary(state) {
    const bySchool = {};
    state.students.forEach((stu) => {
      if (!bySchool[stu.school]) {
        bySchool[stu.school] = {
          name: stu.school,
          region: stu.region,
          students: [],
          courseIds: new Set()
        };
      }
      bySchool[stu.school].students.push(stu);
      bySchool[stu.school].courseIds.add(stu.courseId);
    });

    return Object.values(bySchool).map((g) => {
      const active = g.students.filter((s) => s.enrollmentStatus === 'active');
      let sumRate = 0;
      let exc = 0;
      let unexc = 0;
      let atRisk = 0;
      active.forEach((stu) => {
        const st = getStudentStats(state, stu);
        sumRate += st.rate;
        exc += st.excused;
        unexc += st.unexcusedTotal;
        if (st.atRisk) atRisk++;
      });
      const avgRate = active.length > 0 ? Math.round((sumRate / active.length) * 10) / 10 : 100;
      const relatedChanges = state.scheduleChanges.filter((ch) => g.courseIds.has(ch.courseId));
      const unreadChanges = relatedChanges.filter((ch) => !ch.acknowledgedSchools.includes(g.name));

      return {
        name: g.name,
        region: g.region,
        totalStudents: g.students.length,
        activeStudents: active.length,
        withdrawnCount: g.students.length - active.length,
        courseCount: g.courseIds.size,
        avgRate,
        excusedCount: exc,
        unexcusedCount: unexc,
        atRiskCount: atRisk,
        changeCount: relatedChanges.length,
        unreadChangeCount: unreadChanges.length
      };
    }).sort((a, b) => {
      if (a.region !== b.region) return a.region === '안성' ? -1 : 1;
      return b.totalStudents - a.totalStudents;
    });
  }

  function getOverallStats(state) {
    let totalAttended = 0;
    let totalChecked = 0;
    let totalAtRisk = 0;
    let totalWithdrawn = 0;

    state.students.forEach((stu) => {
      if (stu.enrollmentStatus === 'withdrawn') {
        totalWithdrawn++;
        return;
      }
      const st = getStudentStats(state, stu);
      totalChecked += st.checked;
      totalAttended += st.attendedCount;
      if (st.atRisk) totalAtRisk++;
    });

    const avgRate = totalChecked > 0 ? Math.round((totalAttended / totalChecked) * 1000) / 10 : 100;
    return {
      totalCourses: state.courses.length,
      onlineCourses: state.courses.filter((c) => c.mode === '온라인').length,
      offlineCourses: state.courses.filter((c) => c.mode === '오프라인').length,
      totalStudents: state.students.length,
      activeStudents: state.students.length - totalWithdrawn,
      withdrawnStudents: totalWithdrawn,
      avgRate,
      scheduleChangeCount: state.scheduleChanges.length,
      preRegCount: state.preRegistrations.length,
      atRiskCount: totalAtRisk
    };
  }

  window.AppStore = {
    STATUS_META,
    HOLIDAYS_2027,
    loadState,
    saveState,
    resetToCleanLive(prevUi) {
      const clean = buildBaseState();
      if (prevUi) clean.ui = { ...clean.ui, ...prevUi, selectedSessionNum: 1 };
      saveState(clean);
      return clean;
    },
    loadDemoData(prevUi) {
      const demo = buildInitialState();
      if (prevUi) demo.ui = { ...demo.ui, ...prevUi, selectedSessionNum: 4 };
      saveState(demo);
      return demo;
    },
    previewSchoolEventImpact,
    applySchoolEventToAttendance,
    removeSchoolEvent,
    formatShortDate,
    getDayName,
    getStudentStats,
    getCourseStats,
    getSchoolsSummary,
    getOverallStats
  };
})();

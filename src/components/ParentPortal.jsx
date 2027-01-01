import React, { useState, useMemo, useEffect } from 'react';
import { 
  User, 
  Calendar, 
  CheckCircle2, 
  Clock, 
  Phone, 
  MessageSquare, 
  BookOpen, 
  Award, 
  Sparkles,
  Megaphone,
  LogOut,
  Target,
  TrendingUp,
  Brain,
  CheckSquare,
  AlertCircle,
  IndianRupee,
  FileText,
  Printer,
  X,
  Send,
  Layers,
  BarChart3,
  CalendarDays,
  Download,
  ChevronLeft,
  ChevronRight,
  Check,
  Lock,
  Unlock
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { calculateStudentGoalProgress, getLocalDateStr, findStudentFeedback, buildCenterHolidaysMap } from '../lib/storage';
import { computeFinancialSummary } from '../lib/feeCycle';
import HayagrivaLogo from './HayagrivaLogo';
import InstitutionalCardHeader from './InstitutionalCardHeader';

export default function ParentPortal({ currentUser, data = {}, onLogout, isAdminPreview = false }) {
  const safeData = data || {};
  const students = Array.isArray(safeData.students) ? safeData.students : [];
  const classes = Array.isArray(safeData.classes) ? safeData.classes : [];
  const batches = Array.isArray(safeData.batches) ? safeData.batches : [];
  const attendance = Array.isArray(safeData.attendance) ? safeData.attendance : [];
  const exams = Array.isArray(safeData.exams) ? safeData.exams : [];
  const marks = Array.isArray(safeData.marks) ? safeData.marks : [];
  const announcements = Array.isArray(safeData.announcements) ? safeData.announcements : [];
  const tutorFeedback = Array.isArray(safeData.tutorFeedback) ? safeData.tutorFeedback : [];
  const homework = Array.isArray(safeData.homework) ? safeData.homework : [];
  const fees = Array.isArray(safeData.fees) ? safeData.fees : [];
  const receipts = Array.isArray(safeData.receipts) ? safeData.receipts : [];

  // Find all children belonging to this parent phone or studentId
  const parentPhone = currentUser?.parentPhone;
  const myChildren = students.filter(s => {
    if (currentUser?.studentId && s.id === currentUser.studentId) return true;
    if (parentPhone && s.parentPhone && s.parentPhone.replace(/\D/g, '') === parentPhone.replace(/\D/g, '')) return true;
    return false;
  });

  const [selectedStudentId, setSelectedStudentId] = useState(
    myChildren[0]?.id || currentUser?.studentId || null
  );

  const [activePortalSection, setActivePortalSection] = useState('overview'); // overview, attendance, exams, homework, feedback, progress
  const [calDate, setCalDate] = useState(() => new Date());
  const [attendanceDisplayMode, setAttendanceDisplayMode] = useState('calendar'); // 'calendar' | 'list'
  const [feeModalOpen, setFeeModalOpen] = useState(false);
  const [noticesModalOpen, setNoticesModalOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [activeScorecard, setActiveScorecard] = useState(null);
  const [downloadingScorecard, setDownloadingScorecard] = useState(false);
  const [selectedExamMonth, setSelectedExamMonth] = useState('ALL');
  const [adminBypassLock, setAdminBypassLock] = useState(false);
  const effectiveAdminBypass = Boolean(isAdminPreview && adminBypassLock);

  const navigateToSection = (sectionId) => {
    setActivePortalSection(sectionId);
    setTimeout(() => {
      if (sectionId === 'overview') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        const el = document.getElementById(`parent-section-${sectionId}`);
        if (el) {
          const yOffset = -70; // offset for sticky top navbar
          const y = el.getBoundingClientRect().top + window.pageYOffset + yOffset;
          window.scrollTo({ top: y, behavior: 'smooth' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    }, 80);
  };

  // Sync section switches and modal events triggered by the mobile sidebar drawer
  useEffect(() => {
    const handleSwitch = (e) => {
      if (e.detail) {
        navigateToSection(e.detail);
      }
    };
    const handleContactTutor = () => setContactModalOpen(true);
    const handleNotices = () => setNoticesModalOpen(true);
    const handleFees = () => setFeeModalOpen(true);

    window.addEventListener('switch-parent-section', handleSwitch);
    window.addEventListener('open-parent-contact', handleContactTutor);
    window.addEventListener('open-parent-notices', handleNotices);
    window.addEventListener('open-parent-fees', handleFees);

    return () => {
      window.removeEventListener('switch-parent-section', handleSwitch);
      window.removeEventListener('open-parent-contact', handleContactTutor);
      window.removeEventListener('open-parent-notices', handleNotices);
      window.removeEventListener('open-parent-fees', handleFees);
    };
  }, []);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('parent-section-changed', { detail: activePortalSection }));
  }, [activePortalSection]);

  const handleDownloadParentScorecard = async () => {
    const cardEl = document.getElementById('parent-scorecard-card');
    if (!cardEl) return;
    setDownloadingScorecard(true);
    try {
      const canvas = await html2canvas(cardEl, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
        onclone: (clonedDoc) => {
          const el = clonedDoc.getElementById('parent-scorecard-card');
          if (el) {
            el.style.boxShadow = 'none';
            el.style.borderRadius = '12px';
            el.style.width = '560px';
            el.style.margin = '0 auto';
          }
        }
      });
      if (canvas) {
        const studentName = (activeScorecard?.student?.name || 'Student').replace(/[^a-zA-Z0-9]/g, '_');
        const examTitle = (activeScorecard?.test?.examTitle || 'Exam').replace(/[^a-zA-Z0-9]/g, '_');
        const link = document.createElement('a');
        link.download = `Scorecard_${studentName}_${examTitle}.png`;
        link.href = canvas.toDataURL('image/png');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } catch (e) {
      console.error('Error downloading scorecard in parent portal:', e);
    } finally {
      setDownloadingScorecard(false);
    }
  };

  const currentStudent = myChildren.find(s => s.id === Number(selectedStudentId)) || myChildren[0] || (currentUser?.studentId ? students.find(s => s.id === currentUser.studentId) : null);
  const studentClass = classes.find(c => c.code === currentStudent?.classCode);
  const studentBatch = batches.find(b => b.id === currentStudent?.batchId);

  const todayStr = getLocalDateStr();
  const admissionDateStr = (currentStudent?.admissionDate || currentStudent?.joiningDate || '').split('T')[0];

  // Calendar calculations for selected month
  const calYear = calDate.getFullYear();
  const calMonth = calDate.getMonth(); // 0 to 11
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const calMonthLabel = `${monthNames[calMonth]} ${calYear}`;
  const daysInCalMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const startDayOfWeek = new Date(calYear, calMonth, 1).getDay(); // 0 = Sunday

  // Fast map for student attendance records
  const studentAttendanceMap = useMemo(() => {
    const map = new Map();
    (attendance || []).forEach(a => {
      if (String(a.studentId) === String(currentStudent?.id) && a.date) {
        map.set(a.date, a);
      }
    });
    return map;
  }, [attendance, currentStudent?.id]);

  // Map of all declared tuition holidays across the center (attendance + center-wide holiday announcements)
  const centerHolidayMap = useMemo(() => {
    return buildCenterHolidaysMap(attendance, announcements);
  }, [attendance, announcements]);

  // Selected Month Attendance Calculations
  // In Hayagriva Tutorials, classes run Mon–Sat and students are PRESENT by default unless marked ABSENT
  const {
    monthPresentCount,
    monthAbsentCount,
    monthTotalCount,
    monthPercentage,
    monthAbsenceList
  } = useMemo(() => {
    let classDays = 0;
    let absCount = 0;
    const absList = [];

    for (let day = 1; day <= daysInCalMonth; day++) {
      const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayOfWeek = new Date(calYear, calMonth, day).getDay();
      const isSunday = dayOfWeek === 0;
      const isFuture = dateStr > todayStr;
      const isBeforeAdmission = Boolean(admissionDateStr && dateStr < admissionDateStr);
      const rec = studentAttendanceMap.get(dateStr);
      const centerHol = centerHolidayMap.get(dateStr);
      const isHoliday = Boolean(centerHol) || (rec && (rec.status === 'HOLIDAY' || rec.status === 'NO_CLASS'));
      const hasSundayClass = isSunday && rec && (rec.status === 'PRESENT' || rec.status === 'ABSENT' || rec.status === 'LATE');

      if (!isFuture && !isBeforeAdmission && !isHoliday) {
        if (!isSunday || hasSundayClass) {
          classDays++;
          if (rec && rec.status === 'ABSENT') {
            absCount++;
            absList.push(rec);
          }
        }
      }
    }

    const presCount = Math.max(0, classDays - absCount);
    const pct = classDays > 0 ? Math.round((presCount / classDays) * 100) : null;
    absList.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    return {
      monthPresentCount: presCount,
      monthAbsentCount: absCount,
      monthTotalCount: classDays,
      monthPercentage: pct,
      monthAbsenceList: absList
    };
  }, [calYear, calMonth, daysInCalMonth, todayStr, admissionDateStr, studentAttendanceMap, centerHolidayMap]);

  // All-time attendance & recent attendance roll call history
  const { presentDays, absentDays, totalMarkedDays, attendanceRate, recentAttendance } = useMemo(() => {
    const termStartDate = '2026-09-01';
    const effectiveStartDate = admissionDateStr && admissionDateStr > termStartDate ? admissionDateStr : termStartDate;

    let totalWorkDays = 0;
    let totalAbs = 0;

    const curr = new Date(effectiveStartDate + 'T00:00:00');
    const end = new Date(todayStr + 'T00:00:00');

    while (curr <= end) {
      const dayOfWeek = curr.getDay();
      const isSun = dayOfWeek === 0;
      const dStr = getLocalDateStr(curr);
      const rec = studentAttendanceMap.get(dStr);
      const centerHol = centerHolidayMap.get(dStr);
      const isHol = Boolean(centerHol) || (rec && (rec.status === 'HOLIDAY' || rec.status === 'NO_CLASS'));
      const hasSunClass = isSun && rec && (rec.status === 'PRESENT' || rec.status === 'ABSENT' || rec.status === 'LATE');

      if (!isHol) {
        if (!isSun || hasSunClass) {
          totalWorkDays++;
          if (rec && rec.status === 'ABSENT') {
            totalAbs++;
          }
        }
      }
      curr.setDate(curr.getDate() + 1);
    }

    const totalPres = Math.max(0, totalWorkDays - totalAbs);
    const rate = totalWorkDays > 0 ? Math.round((totalPres / totalWorkDays) * 100) : null;

    // Build recent attendance list (last 12 working / extra class days from today backwards)
    const recent = [];
    const checkDate = new Date(todayStr + 'T00:00:00');
    let daysChecked = 0;
    while (daysChecked < 30 && recent.length < 12) {
      const dayOfWeek = checkDate.getDay();
      const dStr = getLocalDateStr(checkDate);
      const rec = studentAttendanceMap.get(dStr);
      const centerHol = centerHolidayMap.get(dStr);
      const isHol = Boolean(centerHol) || (rec && (rec.status === 'HOLIDAY' || rec.status === 'NO_CLASS'));
      const isSun = dayOfWeek === 0;
      const hasSunClass = isSun && rec && (rec.status === 'PRESENT' || rec.status === 'ABSENT' || rec.status === 'LATE');
      const isBeforeAdm = admissionDateStr && dStr < admissionDateStr;

      if (!isBeforeAdm && !isHol && (!isSun || hasSunClass)) {
        recent.push({
          date: dStr,
          status: rec?.status === 'ABSENT' ? 'ABSENT' : 'PRESENT',
          remarks: rec?.remarks || (hasSunClass ? 'Sunday Extra Class' : ''),
          isSundayClass: hasSunClass
        });
      }
      checkDate.setDate(checkDate.getDate() - 1);
      daysChecked++;
    }

    return {
      presentDays: totalPres,
      absentDays: totalAbs,
      totalMarkedDays: totalWorkDays,
      attendanceRate: rate,
      recentAttendance: recent
    };
  }, [admissionDateStr, todayStr, studentAttendanceMap]);

  // Comprehensive & Month-Wise Student Exam Records
  const studentExamsList = useMemo(() => {
    if (!currentStudent) return [];
    const studentClassCode = currentStudent.classCode;
    const studentIdStr = String(currentStudent.id);

    // Fast map of marks recorded for this student by examId
    const studentMarksMap = new Map();
    marks.forEach(m => {
      if (String(m.studentId) === studentIdStr) {
        studentMarksMap.set(String(m.examId), m);
      }
    });

    // Match all exams for the student's standard OR exams with marks recorded for this student
    const matchedExams = exams.filter(e => {
      const isClassExam = e.classCode && e.classCode === studentClassCode;
      const hasMark = studentMarksMap.has(String(e.id));
      return isClassExam || hasMark;
    });

    const combined = matchedExams.map(exam => {
      const mark = studentMarksMap.get(String(exam.id));
      const isAbsent = Boolean(mark?.isAbsent || mark?.marksObtained === 'AB');
      const rawMarks = mark ? mark.marksObtained : '';
      const hasValidScore = Boolean(!isAbsent && rawMarks !== '' && rawMarks !== null && !isNaN(Number(rawMarks)));
      const marksObtained = hasValidScore ? Number(rawMarks) : (isAbsent ? 'AB' : '');
      const totalMarks = Number(exam.totalMarks) || 50;
      const passingMarks = Number(exam.passingMarks) || 18;
      const percentage = hasValidScore && totalMarks > 0 ? Math.round((marksObtained / totalMarks) * 100) : null;
      const isPassed = hasValidScore && marksObtained >= passingMarks;
      const subject = mark?.subject || exam.subject || 'Mathematics';
      const dateStr = exam.date || (mark?.date || '');

      let status = 'AWAITED';
      if (isAbsent) status = 'ABSENT';
      else if (hasValidScore) status = isPassed ? 'PASSED' : 'FAILED';
      else if (rawMarks !== '' && rawMarks !== null) status = 'GRADED';

      return {
        id: exam.id,
        examId: exam.id,
        examTitle: exam.title || 'Class Slip Test',
        subject,
        date: dateStr,
        totalMarks,
        passingMarks,
        marksObtained,
        isAbsent,
        hasValidScore,
        percentage,
        isPassed,
        status,
        remarks: mark?.remarks || (isAbsent ? 'Student was absent for this test.' : (hasValidScore ? (isPassed ? 'Good effort and consistent practice.' : 'Needs improvement & focused revision.') : 'Marks entry in progress')),
        rawMark: mark,
        exam
      };
    });

    // Also include any mark records for this student where the exam object might not be in exams array
    marks.forEach(m => {
      if (String(m.studentId) === studentIdStr && !matchedExams.some(e => String(e.id) === String(m.examId))) {
        const isAbsent = Boolean(m.isAbsent || m.marksObtained === 'AB');
        const rawMarks = m.marksObtained;
        const hasValidScore = Boolean(!isAbsent && rawMarks !== '' && rawMarks !== null && !isNaN(Number(rawMarks)));
        const marksObtained = hasValidScore ? Number(rawMarks) : (isAbsent ? 'AB' : '');
        const totalMarks = 50;
        const passingMarks = 18;
        const percentage = hasValidScore ? Math.round((marksObtained / totalMarks) * 100) : null;
        const isPassed = hasValidScore && marksObtained >= passingMarks;

        combined.push({
          id: m.id || m.examId,
          examId: m.examId,
          examTitle: m.examTitle || 'Class Slip Test',
          subject: m.subject || 'Mathematics',
          date: m.date || todayStr,
          totalMarks,
          passingMarks,
          marksObtained,
          isAbsent,
          hasValidScore,
          percentage,
          isPassed,
          status: isAbsent ? 'ABSENT' : (hasValidScore ? (isPassed ? 'PASSED' : 'FAILED') : 'GRADED'),
          remarks: m.remarks || '',
          rawMark: m,
          exam: null
        });
      }
    });

    // Sort descending by date (newest first)
    combined.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return combined;
  }, [currentStudent, exams, marks, todayStr]);

  const studentMarks = studentExamsList; // Maintain backward compatibility

  // Student Fees & Cycle Status (Unified Financial Single Source of Truth)
  const studentFinancialSummary = currentStudent 
    ? computeFinancialSummary([currentStudent], fees, receipts)
    : null;
  const currentStudentCycle = studentFinancialSummary?.studentFeeCycles?.[0] || null;
  const totalDue = currentStudentCycle?.balance ?? 0;
  const isCycleUpcoming = Boolean(currentStudentCycle && !currentStudentCycle.isInactive && currentStudentCycle.cycleStatus === 'UPCOMING');
  const dueNowAmount = isCycleUpcoming ? 0 : totalDue;
  const studentFees = fees.filter(f => Number(f.studentId || f.student_id) === Number(currentStudent?.id));
  const studentReceipts = receipts.filter(r => Number(r.studentId || r.student_id) === Number(currentStudent?.id));

  const nowRefDate = new Date();
  const currentYearMonth = `${nowRefDate.getFullYear()}-${String(nowRefDate.getMonth() + 1).padStart(2, '0')}`;
  const currentMonthLabel = nowRefDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const parseYearMonthFromDateOrLabel = (dateStr = '', monthYearLabel = '') => {
    const cleanDate = String(dateStr || '').replace(/\//g, '-').trim();
    if (cleanDate.length >= 7 && /^\d{4}-\d{2}/.test(cleanDate)) {
      const ym = cleanDate.slice(0, 7);
      const [yr, mo] = ym.split('-').map(Number);
      if (!isNaN(yr) && !isNaN(mo) && mo >= 1 && mo <= 12) {
        const label = new Date(yr, mo - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        return { yearMonth: ym, monthLabel: label };
      }
    }
    if (monthYearLabel) {
      const parsed = new Date(`1 ${monthYearLabel}`);
      if (!isNaN(parsed.getTime())) {
        const ym = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
        return { yearMonth: ym, monthLabel: monthYearLabel };
      }
    }
    return { yearMonth: 'OTHER', monthLabel: monthYearLabel || 'Other Tests' };
  };

  // Determine if tuition fees for a given month ('YYYY-MM' / 'Month YYYY') are cleared or not yet due
  const isFeePaidForMonth = (yearMonth, monthLabel = '') => {
    if (!currentStudent) return true;
    const sId = Number(currentStudent.id);
    const monthlyFee = Number(currentStudent.monthlyFee || currentStudent.monthly_fee || 0);
    const normalizedLabel = (monthLabel || '').trim().toLowerCase();

    if (
      dueNowAmount > 0 &&
      currentStudentCycle &&
      normalizedLabel &&
      normalizedLabel === String(currentStudentCycle.monthYearLabel || '').trim().toLowerCase()
    ) {
      return false;
    }

    if (
      yearMonth === currentYearMonth ||
      (normalizedLabel && normalizedLabel === currentMonthLabel.toLowerCase()) ||
      yearMonth === 'OTHER'
    ) {
      if (currentStudentCycle) {
        if (currentStudentCycle.cycleStatus === 'PAID' || currentStudentCycle.cycleStatus === 'UPCOMING') {
          return true;
        }
        return Number(currentStudentCycle.balance || 0) <= 0;
      }
    }

    const feeRecord = (fees || []).find(f => {
      if (Number(f.studentId || f.student_id) !== sId) return false;
      const fMonth = (f.monthYear || f.month_year || '').trim().toLowerCase();
      return normalizedLabel && fMonth === normalizedLabel;
    });

    const monthReceipts = (receipts || []).filter(r => {
      if (Number(r.studentId || r.student_id) !== sId) return false;
      const rMonth = (r.monthYear || r.month_year || '').trim().toLowerCase();
      if (rMonth) {
        return Boolean(normalizedLabel && rMonth === normalizedLabel);
      }
      const rDate = String(r.date || r.payment_date || '').replace(/\//g, '-').trim();
      return yearMonth && yearMonth !== 'OTHER' && rDate.startsWith(yearMonth);
    });
    const receiptsPaid = monthReceipts.reduce((sum, r) => sum + (Number(r.amount) || Number(r.amount_paid) || 0), 0);

    if (feeRecord) {
      const due = Number(feeRecord.amountDue || feeRecord.amount_due || monthlyFee || 0);
      const paid = Math.max(Number(feeRecord.amountPaid || feeRecord.amount_paid || 0), receiptsPaid);
      const balance = (feeRecord.balance !== undefined && receiptsPaid === 0)
        ? Number(feeRecord.balance)
        : Math.max(due - paid, 0);
      return balance <= 0 && (paid > 0 || due <= 0 || String(feeRecord.status || '').toUpperCase() === 'PAID');
    }

    if (monthReceipts.length > 0) {
      return receiptsPaid >= monthlyFee || (monthlyFee <= 0 && receiptsPaid > 0);
    }

    // No receipt or fee record for this historical month: only lock if current dues are actually due/overdue now
    if (monthlyFee > 0 && dueNowAmount > 0) {
      return false;
    }
    return true;
  };

  // Group student exams month-wise with monthly fee clearance status
  const examsByMonth = useMemo(() => {
    const groups = {};
    studentExamsList.forEach(test => {
      const { yearMonth: ym, monthLabel: label } = parseYearMonthFromDateOrLabel(test.date);
      if (!groups[ym]) {
        groups[ym] = {
          yearMonth: ym,
          monthLabel: label,
          tests: []
        };
      }
      groups[ym].tests.push({ ...test, yearMonth: ym, monthLabel: label });
    });

    // Sort month keys descending (newest month first)
    const sortedKeys = Object.keys(groups).sort((a, b) => {
      if (a === 'OTHER') return 1;
      if (b === 'OTHER') return -1;
      return b.localeCompare(a);
    });

    return sortedKeys.map(k => {
      const g = groups[k];
      const graded = g.tests.filter(t => t.hasValidScore);
      const passed = graded.filter(t => t.isPassed).length;
      const totalScoreSum = graded.reduce((sum, t) => sum + (t.percentage || 0), 0);
      const avgScore = graded.length > 0 ? Math.round(totalScoreSum / graded.length) : null;
      const isFeePaid = dueNowAmount <= 0 && isFeePaidForMonth(k, g.monthLabel);
      return {
        ...g,
        totalCount: g.tests.length,
        gradedCount: graded.length,
        passedCount: passed,
        avgScore,
        isFeePaid
      };
    });
  }, [studentExamsList, currentStudent, fees, receipts, currentStudentCycle, totalDue, dueNowAmount]);

  const availableExamMonths = useMemo(() => {
    return examsByMonth.map(g => ({
      yearMonth: g.yearMonth,
      label: g.monthLabel,
      count: g.totalCount
    }));
  }, [examsByMonth]);

  const displayedMonthGroups = useMemo(() => {
    if (selectedExamMonth === 'ALL') {
      return examsByMonth;
    }
    return examsByMonth.filter(g => g.yearMonth === selectedExamMonth);
  }, [examsByMonth, selectedExamMonth]);

  const unlockedExamTests = useMemo(() => {
    return studentExamsList.filter(test => {
      if (effectiveAdminBypass) return true;
      if (dueNowAmount > 0) return false;
      const { yearMonth, monthLabel } = parseYearMonthFromDateOrLabel(test.date);
      return isFeePaidForMonth(yearMonth, monthLabel);
    });
  }, [studentExamsList, effectiveAdminBypass, currentStudent, fees, receipts, currentStudentCycle, totalDue, dueNowAmount]);

  const hasLockedExams = !effectiveAdminBypass && (dueNowAmount > 0 || examsByMonth.some(g => !g.isFeePaid));

  const evaluatedMarks = unlockedExamTests.filter(m => m.hasValidScore);
  const testsCount = evaluatedMarks.length;
  const passedTests = evaluatedMarks.filter(m => m.isPassed).length;
  const avgPercentage = testsCount > 0 
    ? Math.round(evaluatedMarks.reduce((sum, m) => sum + (m.percentage || 0), 0) / testsCount)
    : null;

  const latestTest = studentExamsList.length > 0 ? studentExamsList[0] : null;
  const latestTestMonthInfo = latestTest ? parseYearMonthFromDateOrLabel(latestTest.date) : null;
  const isLatestTestLocked = Boolean(
    latestTest &&
    !effectiveAdminBypass &&
    (dueNowAmount > 0 || !isFeePaidForMonth(latestTestMonthInfo.yearMonth, latestTestMonthInfo.monthLabel))
  );
  const latestPct = (!isLatestTestLocked && latestTest?.hasValidScore) ? latestTest.percentage : null;
  const prevTest = studentExamsList.length >= 2 ? studentExamsList[1] : null;
  const prevTestMonthInfo = prevTest ? parseYearMonthFromDateOrLabel(prevTest.date) : null;
  const isPrevTestLocked = Boolean(
    prevTest &&
    !effectiveAdminBypass &&
    (dueNowAmount > 0 || !isFeePaidForMonth(prevTestMonthInfo.yearMonth, prevTestMonthInfo.monthLabel))
  );
  const prevPct = (!isPrevTestLocked && prevTest?.hasValidScore) ? prevTest.percentage : null;
  const scoreDiff = (latestPct !== null && prevPct !== null) ? (latestPct - prevPct) : null;

  // Tutor Feedback & Child Improvement Plan
  const studentFeedback = findStudentFeedback(tutorFeedback, currentStudent?.id, currentMonthLabel);
  const feedbackMonthInfo = parseYearMonthFromDateOrLabel(
    studentFeedback?.date || '',
    studentFeedback?.monthYear || currentMonthLabel
  );
  const feedbackMonthLabel = studentFeedback?.monthYear || (dueNowAmount > 0 ? currentStudentCycle?.monthYearLabel : null) || feedbackMonthInfo.monthLabel || currentMonthLabel;
  const isFeedbackLocked = Boolean(
    !effectiveAdminBypass &&
    (
      dueNowAmount > 0 ||
      (studentFeedback && !isFeePaidForMonth(feedbackMonthInfo.yearMonth, feedbackMonthLabel))
    )
  );

  // Goal comparison status
  const evaluatedGoal = (!isFeedbackLocked && studentFeedback?.goal)
    ? calculateStudentGoalProgress(studentFeedback.goal, marks.filter(m => String(m.studentId) === String(currentStudent?.id)), exams)
    : null;

  // Homework & Topic Records
  const studentHomework = homework.filter(h => h.batchId === currentStudent?.batchId || h.classCode === currentStudent?.classCode);
  const currentHomework = studentHomework[0] || null;

  // Weekly Homework Status Helper
  const getHomeworkBadge = (status = '') => {
    if (!status) return { label: '⚪ No Status', class: 'badge-secondary' };
    const s = status.toLowerCase();
    if (s.includes('regular') || s.includes('complete')) {
      return { label: '🟢 Regularly Completed', class: 'badge-hw-green' };
    }
    if (s.includes('mostly')) {
      return { label: '🟡 Mostly Completed', class: 'badge-hw-yellow' };
    }
    if (s.includes('sometimes') || s.includes('pending')) {
      return { label: '🟠 Sometimes Pending', class: 'badge-hw-orange' };
    }
    return { label: '🔴 Needs Improvement', class: 'badge-hw-red' };
  };

  const homeworkBadge = currentHomework 
    ? getHomeworkBadge(isFeedbackLocked ? currentHomework.weeklyStatus : (studentFeedback?.homeworkStatus || currentHomework.weeklyStatus))
    : { label: '⚪ No Active Homework', class: 'badge-secondary' };

  // Announcements
  const relevantAnnouncements = announcements.filter(a => {
    if (!a.targetType || a.targetType === 'ALL') return true;
    if (a.targetType === 'BATCH' && String(a.targetId) === String(currentStudent?.batchId)) return true;
    if (a.targetType === 'CLASS' && String(a.targetId) === String(currentStudent?.classCode)) return true;
    if (a.targetType === 'STUDENTS' && Array.isArray(a.targetId) && a.targetId.map(Number).includes(Number(currentStudent?.id))) return true;
    return false;
  });

  const facultyWhatsAppUrl = `https://wa.me/919848266892?text=${encodeURIComponent(
    `Hello Hayagriva Tutorials, I am ${currentUser?.name || currentStudent?.parentName || 'Parent'}, parent of ${currentStudent?.name || 'Student'} (${studentClass?.name || 'Class'}). I would like an update regarding my child's studies.`
  )}`;

  const feeClearanceWhatsAppUrl = `https://wa.me/919848266892?text=${encodeURIComponent(
    `Hello Hayagriva Tutorials, I am ${currentUser?.name || currentStudent?.parentName || 'Parent'}, parent of ${currentStudent?.name || 'Student'} (${studentClass?.name || 'Class'}). Please assist me with clearing the pending monthly tuition fee (${totalDue > 0 ? `₹${totalDue}` : 'due'}).`
  )}`;

  const renderFeeLockNotice = ({ title, targetMonthLabel, description }) => (
    <div className="fee-lock-notice-card">
      <div className="fee-lock-icon-wrap">
        <Lock size={24} className="text-amber" />
      </div>
      <div className="fee-lock-body">
        <div className="fee-lock-title-row">
          <h4 className="fee-lock-title">{title}</h4>
          <span className="badge badge-warning text-3xs font-mono">
            {totalDue > 0 ? `₹${totalDue.toLocaleString('en-IN')} Due` : `${targetMonthLabel} Fee Pending`}
          </span>
        </div>
        <p className="fee-lock-desc">{description}</p>
        <div className="fee-lock-actions">
          <button
            type="button"
            className="btn btn-primary btn-xs"
            onClick={() => setFeeModalOpen(true)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <IndianRupee size={13} />
            <span>View Fee Due &amp; Receipts</span>
          </button>
          <a
            href={feeClearanceWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary btn-xs"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Phone size={13} className="text-emerald" />
            <span>Contact / Share Payment Proof</span>
          </a>
          {isAdminPreview && (
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => setAdminBypassLock(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', borderColor: 'rgba(245, 158, 11, 0.45)', color: '#FDE68A' }}
            >
              <Unlock size={13} />
              <span>Preview Unlocked (Admin)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  if (!currentStudent) {
    return (
      <div className="parent-portal-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', padding: '24px' }}>
        <div className="glass-card" style={{ maxWidth: '440px', width: '100%', textAlign: 'center', padding: '32px' }}>
          <HayagrivaLogo size={48} showGlow={false} />
          <h2 style={{ fontSize: '18px', fontWeight: 'bold', marginTop: '16px' }}>Student Profile Not Found</h2>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '14px', marginTop: '8px', lineHeight: '1.5' }}>
            We could not find active student records linked to mobile number <strong>{parentPhone || 'entered'}</strong>. Please contact academy administration to verify your registered number.
          </p>
          <button type="button" className="btn btn-secondary" style={{ marginTop: '20px', display: 'inline-flex', alignItems: 'center', gap: '8px' }} onClick={onLogout}>
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="parent-portal-container">
      {/* Top Banner with Child Selector */}
      <div className="portal-header-card glass-card">
        <div className="portal-header-content">
          <div>
            <div className="parent-greeting" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span className="brand-plaque" style={{ padding: '2px 8px', fontSize: '0.82rem' }}>
                <span className="brand-name-hayagriva">HAYAGRIVA</span>
                <span className="brand-name-tutorials">TUTORIALS</span>
              </span>
              <span>• Parent Portal</span>
            </div>
            <h1 className="parent-title">Welcome, {currentUser?.name || currentStudent?.parentName || 'Parent / Guardian'}</h1>
            <p className="parent-sub">Monitoring academic progress, homework, test scorecards & faculty improvement plans</p>
          </div>
        </div>

        {/* If parent has multiple children enrolled */}
        {myChildren.length > 1 && (
          <div className="children-switcher">
            <span className="switcher-label">Select Child:</span>
            <div className="switcher-pills">
              {myChildren.map(c => (
                <button
                  key={c.id}
                  onClick={() => setSelectedStudentId(c.id)}
                  className={`child-pill ${c.id === currentStudent?.id ? 'active' : ''}`}
                >
                  <User size={13} />
                  <span>{c.name} ({classes.find(cls => cls.code === c.classCode)?.name || c.classCode})</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ⚡ Quick Actions Top Banner (Notifications, Fees & Contact Tutor) */}
      <div className="portal-top-banner glass-card">
        <div className="top-banner-inner">
          <button 
            type="button" 
            className="top-banner-btn"
            onClick={() => setNoticesModalOpen(true)}
          >
            <Megaphone size={16} className="text-amber" />
            <span>Notifications ({relevantAnnouncements.length})</span>
          </button>

          <button 
            type="button" 
            className="top-banner-btn"
            onClick={() => setFeeModalOpen(true)}
          >
            <IndianRupee size={16} className={dueNowAmount > 0 ? 'text-rose' : 'text-emerald'} />
            <span>
              Fees {dueNowAmount > 0
                ? `(₹${dueNowAmount} Due)`
                : isCycleUpcoming
                ? `(Next: ${currentStudentCycle.formattedDueDate})`
                : '(Cleared)'}
            </span>
          </button>

          <button 
            type="button" 
            className="top-banner-btn"
            onClick={() => setContactModalOpen(true)}
          >
            <Phone size={16} className="text-sky" />
            <span>Contact Tutor</span>
          </button>
        </div>
      </div>

      {/* Top Holiday Alert Banner if Today is a Declared Tuition Holiday */}
      {(() => {
        const todayRec = studentAttendanceMap.get(todayStr);
        const todayHolidayTitle = centerHolidayMap.get(todayStr) || ((todayRec && (todayRec.status === 'HOLIDAY' || todayRec.status === 'NO_CLASS')) ? (todayRec.remarks || 'Tuition Holiday') : null);
        if (!todayHolidayTitle) return null;
        return (
          <div
            className="glass-card mb-3"
            style={{
              padding: '12px 16px',
              background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.14) 0%, rgba(217, 119, 6, 0.08) 100%)',
              border: '1px solid rgba(245, 158, 11, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap'
            }}
          >
            <div className="flex items-center gap-2.5">
              <span style={{ fontSize: '1.25rem', lineHeight: 1 }}>🌴</span>
              <div>
                <div className="text-sm font-bold" style={{ color: '#FDE68A' }}>
                  Today is a Tuition Holiday — {todayHolidayTitle}
                </div>
                <div className="text-xs text-slate-300">
                  No regular tuition classes are scheduled today ({todayStr}).
                </div>
              </div>
            </div>
            <span className="badge badge-warning font-mono text-xs">No Class Today</span>
          </div>
        );
      })()}

      {/* Student Profile Identity Card */}
      <div className="student-hero-card glass-card">
        <div className="student-profile-main">
          <div className="student-avatar-box">
            {currentStudent?.name?.charAt(0) || 'S'}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="student-name-lg">{currentStudent?.name}</h2>
              <span className="badge badge-class">{studentClass?.name || 'Class 10'}</span>
            </div>
            <div className="student-meta-row">
              <span><strong>Admission No:</strong> {currentStudent?.admissionNo || 'N/A'}</span>
              <span>•</span>
              <span><strong>School:</strong> {currentStudent?.school || 'N/A'}</span>
              <span>•</span>
              <span><strong>Agreed Fee:</strong> ₹{currentStudent?.monthlyFee || 0}/mo</span>
            </div>
          </div>
        </div>

        <div className="tuition-batch-info-box">
          <div className="text-3xs text-muted uppercase tracking-wider mb-1 font-bold">Assigned Batch & Faculty</div>
          <div className="batch-name-val">{studentBatch?.name || 'Classroom Batch'}</div>
          <div className="batch-timing-val">
            <Clock size={13} />
            <span>{studentBatch?.timing || 'Tuition Hours'}</span>
          </div>
          <div className="batch-tutor-val">
            <User size={13} />
            <span>Faculty: {studentBatch?.tutor || 'Hayagriva Faculty'}</span>
          </div>
        </div>
      </div>

      {/* ⭐ Quick Overview KPI Highlights (User Specification) */}
      <div className="quick-overview-bar glass-card">
        <div className="overview-title-row">
          <span className="overview-label">⚡ Quick Overview</span>
          {studentFeedback?.monthYear && (
            <span className="overview-sub text-muted text-3xs font-mono">{studentFeedback.monthYear}</span>
          )}
        </div>

        <div className="overview-kpis-grid">
          {/* KPI 1: Attendance */}
          <div className="overview-kpi-item" onClick={() => navigateToSection('attendance')}>
            <div className="kpi-icon-mini bg-emerald-subtle text-emerald">
              <Calendar size={18} />
            </div>
            <div>
              <div className="overview-kpi-lbl">Attendance</div>
              <div className="overview-kpi-val text-emerald">
                {attendanceRate !== null ? `${attendanceRate}%` : 'N/A'}
              </div>
              <div className="overview-kpi-note">
                {totalMarkedDays > 0 ? `${presentDays} Present • ${absentDays} Absent` : 'No attendance recorded yet'}
              </div>
            </div>
          </div>

          {/* KPI 2: Latest Test */}
          <div className="overview-kpi-item" onClick={() => navigateToSection('exams')}>
            <div className="kpi-icon-mini bg-primary-subtle text-primary">
              {isLatestTestLocked ? <Lock size={18} className="text-amber" /> : <Award size={18} />}
            </div>
            <div>
              <div className="overview-kpi-lbl">Latest Test</div>
              {isLatestTestLocked ? (
                <>
                  <div className="overview-kpi-val text-amber text-xs mt-1 font-bold">
                    🔒 Fee Pending
                  </div>
                  <div className="overview-kpi-note text-3xs mt-1">
                    Clear {(dueNowAmount > 0 && currentStudentCycle?.monthYearLabel) ? currentStudentCycle.monthYearLabel : (latestTestMonthInfo?.monthLabel || 'monthly')} fee to view
                  </div>
                </>
              ) : (
                <>
                  <div className="overview-kpi-val text-primary">
                    {latestPct !== null ? `${latestPct}%` : 'N/A'}
                  </div>
                  <div className="overview-kpi-note">
                    {latestTest ? (
                      scoreDiff !== null ? (
                        <span className={scoreDiff >= 0 ? 'text-emerald' : 'text-rose'}>
                          {scoreDiff >= 0 ? `+${scoreDiff}% vs previous` : `${scoreDiff}% vs previous`}
                        </span>
                      ) : (
                        <span>{latestTest?.subject || 'Unit Test'}</span>
                      )
                    ) : (
                      <span>No tests recorded yet</span>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* KPI 3: Homework */}
          <div className="overview-kpi-item" onClick={() => navigateToSection('homework')}>
            <div className="kpi-icon-mini bg-amber-subtle text-amber">
              <CheckSquare size={18} />
            </div>
            <div>
              <div className="overview-kpi-lbl">Homework</div>
              <div className="overview-kpi-val text-white text-xs mt-1">
                <span className={`badge ${homeworkBadge.class}`}>{homeworkBadge.label}</span>
              </div>
              <div className="overview-kpi-note text-3xs mt-1">
                {currentHomework ? 'Consistency Tracked' : 'No active homework'}
              </div>
            </div>
          </div>

          {/* KPI 4: Tutor Feedback */}
          <div className="overview-kpi-item" onClick={() => navigateToSection('feedback')}>
            <div className="kpi-icon-mini bg-sky-subtle text-sky">
              {isFeedbackLocked ? <Lock size={18} className="text-amber" /> : <Sparkles size={18} />}
            </div>
            <div>
              <div className="overview-kpi-lbl">Tutor Feedback</div>
              {isFeedbackLocked ? (
                <>
                  <div className="overview-kpi-val text-amber text-xs mt-1 font-bold">
                    🔒 Fee Pending
                  </div>
                  <div className="overview-kpi-note text-3xs mt-1">
                    Clear {feedbackMonthLabel} fee to view
                  </div>
                </>
              ) : studentFeedback ? (
                <>
                  <div className="overview-kpi-val text-white text-xs mt-1 font-bold">
                    🌟 {studentFeedback.monthlyProgress || 'Good Progress'}
                  </div>
                  <div className="overview-kpi-note text-3xs mt-1">Focus: {studentFeedback.focusArea || studentFeedback.improvementArea}</div>
                </>
              ) : (
                <>
                  <div className="overview-kpi-val text-muted text-xs mt-1">
                    Pending
                  </div>
                  <div className="overview-kpi-note text-3xs mt-1">Awaiting evaluation</div>
                </>
              )}
            </div>
          </div>

          {/* KPI 5: Monthly Progress */}
          <div className="overview-kpi-item" onClick={() => navigateToSection('progress')}>
            <div className="kpi-icon-mini bg-purple-subtle text-purple">
              <TrendingUp size={18} />
            </div>
            <div>
              <div className="overview-kpi-lbl">Monthly Progress</div>
              {isFeedbackLocked || isLatestTestLocked ? (
                <>
                  <div className="overview-kpi-val text-amber text-xs mt-1 font-bold">
                    🔒 Restricted
                  </div>
                  <div className="overview-kpi-note text-3xs mt-1">Clear pending fees to unlock</div>
                </>
              ) : studentFeedback ? (
                <>
                  <div className="overview-kpi-val text-emerald text-xs mt-1 font-bold">
                    🚀 {studentFeedback.monthlyProgress || 'Improving'}
                  </div>
                  <div className="overview-kpi-note text-3xs mt-1">Steady Academic Growth</div>
                </>
              ) : (
                <>
                  <div className="overview-kpi-val text-muted text-xs mt-1">
                    Ongoing
                  </div>
                  <div className="overview-kpi-note text-3xs mt-1">Monthly cycle active</div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Return to All Sections button when a specific section is filtered from sidebar or KPI */}
      {activePortalSection !== 'overview' && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '4px 0 14px 0', padding: '8px 14px', background: 'rgba(99, 102, 241, 0.1)', border: '1px solid rgba(99, 102, 241, 0.25)', borderRadius: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 'bold', color: '#A5B4FC', textTransform: 'capitalize' }}>
              Showing: {activePortalSection === 'feedback' ? 'Tutor Feedback' : activePortalSection}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            onClick={() => navigateToSection('overview')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', padding: '4px 12px', borderRadius: '9999px', background: 'rgba(255, 255, 255, 0.08)' }}
          >
            <ChevronLeft size={13} />
            <span>← View All Sections</span>
          </button>
        </div>
      )}

      {/* ============================================================== */}
      {/* 4. TUTOR FEEDBACK & CHILD IMPROVEMENT PLAN (Highlighted Top) */}
      {/* ============================================================== */}
      {(activePortalSection === 'overview' || activePortalSection === 'feedback') && (
        <div id="parent-section-feedback" className="portal-section-card glass-card feedback-highlight-card">
          <div className="section-title-row">
            <div className="section-title-group">
              <div className="title-icon-badge bg-amber-soft">
                <Sparkles size={18} className="text-amber" />
              </div>
              <h3 className="section-title">Tutor Feedback &amp; Child Improvement System</h3>
            </div>
            {isFeedbackLocked ? (
              <span className="badge badge-warning font-mono text-xs">🔒 Fee Clearance Required</span>
            ) : studentFeedback?.monthYear ? (
              <span className="badge badge-primary font-mono text-xs">{studentFeedback.monthYear} Evaluation</span>
            ) : null}
          </div>

          {isFeedbackLocked ? (
            renderFeeLockNotice({
              title: 'Tutor Feedback & Improvement Plan Locked',
              targetMonthLabel: feedbackMonthLabel,
              description: `Monthly tutor feedback, personalized parent advice, and the academic goal tracker for ${feedbackMonthLabel} are temporarily restricted because tuition fees for this month have not been paid yet. Please clear your pending dues to view full feedback.`
            })
          ) : !studentFeedback ? (
            <div className="empty-state-box" style={{ padding: '36px 20px', textAlign: 'center' }}>
              <Sparkles size={36} className="text-amber" style={{ opacity: 0.6, margin: '0 auto 12px' }} />
              <h4 style={{ color: 'white', fontSize: '1rem', fontWeight: 700, marginBottom: '6px' }}>No Tutor Feedback Filed Yet</h4>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.825rem', maxWidth: '460px', margin: '0 auto', lineHeight: '1.6' }}>
                Your child's faculty evaluation and individualized improvement plan will be published here once the tutor records the monthly assessment.
              </p>
            </div>
          ) : (
            <>
              {/* 3 Pillars Summary */}
              <div className="three-pillars-grid mb-4">
                <div className="pillar-box pillar-strength">
                  <div className="pillar-top-row">
                    <span className="pillar-step-badge step-emerald">1</span>
                    <span className="pillar-tag">STRENGTH (DOING WELL)</span>
                  </div>
                  <div className="pillar-val">
                    <span className="pillar-emoji">🌟</span>
                    <span>{studentFeedback.strength}</span>
                  </div>
                  <div className="pillar-sub">Active competence recognized by tutor</div>
                </div>

                <div className="pillar-box pillar-improvement">
                  <div className="pillar-top-row">
                    <span className="pillar-step-badge step-amber">2</span>
                    <span className="pillar-tag">IMPROVEMENT AREA (FOCUS)</span>
                  </div>
                  <div className="pillar-val">
                    <span className="pillar-emoji">🎯</span>
                    <span>{studentFeedback.improvementArea}</span>
                  </div>
                  <div className="pillar-sub">Targeted skill growth for upcoming month</div>
                </div>

                <div className="pillar-box pillar-action">
                  <div className="pillar-top-row">
                    <span className="pillar-step-badge step-sky">3</span>
                    <span className="pillar-tag">RECOMMENDED ACTION (NEXT STEP)</span>
                  </div>
                  <div className="pillar-val">
                    <span className="pillar-emoji">📖</span>
                    <span>{studentFeedback.nextStep}</span>
                  </div>
                  <div className="pillar-sub">Daily home routine for measurable boost</div>
                </div>
              </div>

              {/* 🤖 Auto-Generated Parent Message Box */}
              <div className="auto-parent-msg-box mb-4">
                <div className="advice-header-row">
                  <div className="advice-icon-wrap">
                    <MessageSquare size={16} className="text-primary" />
                  </div>
                  <div>
                    <span className="advice-title">Personalized Tutor Advice for Parents</span>
                    <span className="advice-sub">Auto-synthesized guidance for home reinforcement</span>
                  </div>
                </div>

                <div className="parent-advice-content">
                  <p className="parent-advice-text">
                    {studentFeedback.autoMessage}
                  </p>
                </div>

                {studentFeedback.tutorRemark && (
                  <div className="faculty-remark-card">
                    <span className="remark-badge">Faculty Remark:</span>
                    <span className="remark-quote">"{studentFeedback.tutorRemark}"</span>
                  </div>
                )}
              </div>

              {/* ⭐ "This Month's Goal" Tracker */}
              {studentFeedback.goal && (
                <div className="monthly-goal-box">
                  <div className="goal-header-row">
                    <div className="goal-title-group">
                      <div className="goal-icon-wrap">
                        <Target size={16} className="text-amber" />
                      </div>
                      <div>
                        <span className="goal-heading-text">This Month's Academic Goal</span>
                        <span className="goal-heading-sub">Targeted milestone tracked by upcoming tests</span>
                      </div>
                    </div>
                    {evaluatedGoal?.achieved ? (
                      <span className="badge badge-success text-xs font-bold">
                        🎉 Goal Achieved ({evaluatedGoal.currentProgress}%)
                      </span>
                    ) : (
                      <span className="badge badge-warning text-xs font-mono">
                        Target in Progress
                      </span>
                    )}
                  </div>

                  <div className="goal-content-grid">
                    <div className="goal-desc-col">
                      <div className="goal-target-phrase">
                        {studentFeedback.goal.description || `Improve ${studentFeedback.goal.subject} from ${studentFeedback.goal.currentScore}% → ${studentFeedback.goal.targetScore}%`}
                      </div>
                      <div className="goal-note-text">
                        System tracks next test marks automatically to measure completion.
                      </div>
                    </div>

                    <div className="goal-metric-col">
                      <div className="goal-metric-badges">
                        <div className="metric-pill pill-current">
                          <span className="metric-label">Current:</span>
                          <span className="metric-value">{evaluatedGoal?.currentProgress || studentFeedback.goal.currentScore}%</span>
                        </div>
                        <div className="metric-pill pill-target">
                          <span className="metric-label">Target:</span>
                          <span className="metric-value">{studentFeedback.goal.targetScore}%</span>
                        </div>
                      </div>
                      <div className="goal-progress-bar-bg">
                        <div 
                          className={`goal-progress-bar-fill ${evaluatedGoal?.achieved ? 'fill-achieved' : ''}`}
                          style={{ width: `${Math.min(100, Math.round(((evaluatedGoal?.currentProgress || studentFeedback.goal.currentScore) / studentFeedback.goal.targetScore) * 100))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. EXAM RESULTS & SCORECARDS SECTION (MONTH-WISE) */}
      {/* ============================================================== */}
      {(activePortalSection === 'overview' || activePortalSection === 'exams') && (
        <div id="parent-section-exams" className="portal-section-card glass-card">
          <div className="section-title-row">
            <div className="section-title-group">
              <div className="title-icon-badge bg-primary-soft">
                <Award size={18} className="text-primary" />
              </div>
              <div>
                <h3 className="section-title">Exam Results &amp; Monthly Assessments</h3>
                <p className="text-3xs text-secondary mt-0.5">
                  Month-wise test reports, slip test scores, and performance scorecards
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge badge-class font-mono text-xs">
                {studentExamsList.length} Tests Recorded • {examsByMonth.length} Month{examsByMonth.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          {/* Month Filter Selector Bar */}
          {examsByMonth.length > 0 && (
            <div className="exam-month-filter-bar mb-3">
              <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                <div className="flex items-center gap-1.5 text-xs text-secondary font-semibold">
                  <Calendar size={13} className="text-primary" />
                  <span>Filter by Month:</span>
                </div>
                {/* Mobile / Compact Dropdown */}
                <select
                  className="form-select form-select-xs d-md-none"
                  style={{ width: 'auto', fontSize: '0.75rem', padding: '3px 8px' }}
                  value={selectedExamMonth}
                  onChange={(e) => setSelectedExamMonth(e.target.value)}
                >
                  <option value="ALL">All Months ({studentExamsList.length} Tests)</option>
                  {availableExamMonths.map(m => (
                    <option key={m.yearMonth} value={m.yearMonth}>
                      {m.label} ({m.count} {m.count === 1 ? 'Test' : 'Tests'})
                    </option>
                  ))}
                </select>
              </div>

              {/* 1-Click Month Pills */}
              <div className="exam-month-pills-row">
                <button
                  type="button"
                  className={`exam-month-pill ${selectedExamMonth === 'ALL' ? 'active' : ''}`}
                  onClick={() => setSelectedExamMonth('ALL')}
                >
                  <span>All Months</span>
                  <span className="month-pill-count">{studentExamsList.length}</span>
                </button>
                {availableExamMonths.map(m => (
                  <button
                    key={m.yearMonth}
                    type="button"
                    className={`exam-month-pill ${selectedExamMonth === m.yearMonth ? 'active' : ''}`}
                    onClick={() => setSelectedExamMonth(m.yearMonth)}
                  >
                    <span>{m.label}</span>
                    <span className="month-pill-count">{m.count}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Month-wise Test Lists */}
          <div className="month-groups-container">
            {studentExamsList.length === 0 ? (
              <div className="empty-state-box">
                <BookOpen size={32} className="text-muted mb-2" />
                <p>No tests recorded for {studentClass?.name || 'this class'} yet.</p>
                <span className="text-3xs text-muted mt-1">Tests scheduled by faculty will appear here month by month.</span>
              </div>
            ) : displayedMonthGroups.length === 0 ? (
              <div className="empty-state-box">
                <BookOpen size={32} className="text-muted mb-2" />
                <p>No tests found for the selected month.</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs mt-2"
                  onClick={() => setSelectedExamMonth('ALL')}
                >
                  View All Months
                </button>
              </div>
            ) : (
              displayedMonthGroups.map(group => {
                const isGroupLocked = !effectiveAdminBypass && !group.isFeePaid;
                return (
                <div key={group.yearMonth} className="exam-month-group-card mb-3">
                  {/* Month Header Banner */}
                  <div className="exam-month-group-header">
                    <div className="flex items-center gap-2">
                      <div className="month-header-icon">
                        {isGroupLocked ? <Lock size={15} className="text-amber" /> : <Calendar size={15} />}
                      </div>
                      <div>
                        <h4 className="month-header-title">{group.monthLabel}</h4>
                        <span className="text-3xs text-muted">
                          {group.totalCount} {group.totalCount === 1 ? 'Test Scheduled' : 'Tests Scheduled'}
                        </span>
                      </div>
                    </div>

                    {/* Month Performance Badges */}
                    <div className="flex items-center gap-2 flex-wrap">
                      {isGroupLocked ? (
                        <span className="badge badge-warning text-3xs font-mono">
                          🔒 Fee Pending — Results Locked
                        </span>
                      ) : (
                        <>
                          {group.avgScore !== null && (
                            <div className="exam-month-stat-chip">
                              <span className="text-muted">Avg:</span>
                              <span className="font-bold text-white">{group.avgScore}%</span>
                            </div>
                          )}
                          {group.gradedCount > 0 && (
                            <div className="exam-month-stat-chip">
                              <span className="text-muted">Passed:</span>
                              <span className="font-bold text-emerald">{group.passedCount}/{group.gradedCount}</span>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Test Items for this Month (or Fee Lock Notice) */}
                  {isGroupLocked ? (
                    <div style={{ padding: '12px' }}>
                      {(() => {
                        const dueMonthDisplay = (dueNowAmount > 0 && currentStudentCycle?.monthYearLabel)
                          ? currentStudentCycle.monthYearLabel
                          : group.monthLabel;
                        return renderFeeLockNotice({
                          title: `Exam Results Locked for ${group.monthLabel}`,
                          targetMonthLabel: dueMonthDisplay,
                          description: `Test marks, percentages, faculty remarks, and downloadable scorecards for ${group.monthLabel} (${group.totalCount} ${group.totalCount === 1 ? 'test' : 'tests'}) will be unlocked automatically once pending tuition fees for ${dueMonthDisplay} are paid.`
                        });
                      })()}
                    </div>
                  ) : (
                  <div className="tests-list">
                    {group.tests.map((test, idx) => {
                      const isAbsent = test.isAbsent;
                      const hasValidScore = test.hasValidScore;
                      const isPassed = test.isPassed;
                      const isAwaited = test.status === 'AWAITED';

                      return (
                        <div key={test.id || idx} className="parent-test-item">
                          <div className="test-info-col">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="test-name-bold">{test.examTitle}</span>
                              <span className="badge badge-secondary text-3xs font-mono" style={{ padding: '1px 6px' }}>
                                {test.subject}
                              </span>
                            </div>
                            <div className="test-meta-text">
                              <span>📅 Date: <strong>{test.date}</strong></span>
                              <span className="mx-1">•</span>
                              <span>Total: <strong>{test.totalMarks} Marks</strong> (Pass: {test.passingMarks})</span>
                            </div>
                            {test.remarks && (
                              <div className="test-remark-pill">
                                💬 Remark: {test.remarks}
                              </div>
                            )}
                          </div>

                          <div className="test-score-col">
                            <div className="flex items-center gap-2">
                              {isAbsent ? (
                                <div className="score-badge" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#FBBF24', borderColor: 'rgba(245, 158, 11, 0.4)' }}>
                                  ABSENT
                                </div>
                              ) : isAwaited ? (
                                <div className="score-badge" style={{ background: 'rgba(56, 189, 248, 0.12)', color: '#38BDF8', borderColor: 'rgba(56, 189, 248, 0.35)', fontSize: '0.75rem' }}>
                                  RESULT AWAITED
                                </div>
                              ) : (
                                <div className={`score-badge ${isPassed ? 'score-pass' : 'score-fail'}`}>
                                  {test.marksObtained} / {test.totalMarks}
                                </div>
                              )}

                              {test.percentage !== null ? (
                                <span className={`text-xs font-bold ${isPassed ? 'text-emerald' : 'text-rose'}`}>
                                  {test.percentage}%
                                </span>
                              ) : isAbsent ? (
                                <span className="text-xs text-amber-400 font-medium">Leave</span>
                              ) : null}
                            </div>

                            <div className="flex items-center gap-2 mt-1">
                              {!isAwaited && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-xs"
                                  onClick={() => setActiveScorecard({ test, student: currentStudent })}
                                  style={{ fontSize: '0.7rem', padding: '3px 9px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                >
                                  <FileText size={11} className="text-primary" />
                                  <span>View Scorecard</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  )}
                </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 3. HOMEWORK & LEARNING TRACKER SECTION */}
      {/* ============================================================== */}
      {(activePortalSection === 'overview' || activePortalSection === 'homework') && (
        <div id="parent-section-homework" className="portal-section-card glass-card">
          <div className="section-title-row">
            <div className="section-title-group">
              <div className="title-icon-badge bg-emerald-soft">
                <CheckSquare size={18} className="text-emerald" />
              </div>
              <h3 className="section-title">Homework &amp; Daily Learning</h3>
            </div>
            <span className={`badge ${homeworkBadge.class}`}>{homeworkBadge.label}</span>
          </div>

          {!currentHomework ? (
            <div className="empty-state-box" style={{ padding: '36px 20px', textAlign: 'center' }}>
              <CheckSquare size={36} className="text-emerald" style={{ opacity: 0.6, margin: '0 auto 12px' }} />
              <h4 style={{ color: 'white', fontSize: '1rem', fontWeight: 700, marginBottom: '6px' }}>No Active Homework Assigned</h4>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.825rem', maxWidth: '460px', margin: '0 auto', lineHeight: '1.6' }}>
                There are no active homework assignments for this batch at this time. Classroom lesson tasks and updates will appear here when posted by faculty.
              </p>
            </div>
          ) : (
            <div className="homework-layout-grid">
              {/* Today's Ongoing Lesson & Task */}
              <div className="homework-item-card p-3 rounded-lg" style={{ background: 'rgba(15, 23, 42, 0.5)', border: '1px solid var(--border-subtle)' }}>
                <div className="text-3xs text-muted uppercase tracking-wider mb-1 font-bold">Classroom Topic Taught</div>
                <div className="text-sm font-bold text-white mb-2">{currentHomework.subject}: {currentHomework.topic}</div>

                <div className="text-3xs text-muted uppercase tracking-wider mb-1 font-bold">Homework Given</div>
                <p className="text-xs text-secondary leading-relaxed mb-3">
                  {currentHomework.homeworkTask}
                </p>

                <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-800">
                  <span className="text-muted">Due Date: <strong>{currentHomework.dueDate || 'Next Class'}</strong></span>
                  <span className="badge badge-success text-3xs font-semibold">Active Homework</span>
                </div>
              </div>

              {/* Weekly Consistency & Standards Note */}
              <div className="homework-consistency-box p-3 rounded-lg" style={{ background: 'rgba(15, 23, 42, 0.5)', border: '1px solid var(--border-subtle)' }}>
                <div className="text-3xs text-muted uppercase tracking-wider mb-1 font-bold">Weekly Homework Status</div>
                <div className="hw-status-prominent mb-2">
                  <span className={`badge ${homeworkBadge.class}`} style={{ fontSize: '0.8rem', padding: '6px 12px' }}>
                    {homeworkBadge.label}
                  </span>
                </div>
                <div className="hw-guidance-quote text-xs text-amber-200 bg-amber-950/20 p-2.5 rounded border border-amber-900/30 mb-2">
                  💬 <em>"Homework completion needs regular consistency to retain class lessons."</em>
                </div>
                <div className="text-3xs text-muted">
                  Tip: Completing homework on the same evening takes only 25 minutes and avoids backlog!
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* 1. ATTENDANCE SECTION (Interactive Calendar with Absence Highlights) */}
      {/* ============================================================== */}
      {(activePortalSection === 'overview' || activePortalSection === 'attendance') && (
        <div id="parent-section-attendance" className="portal-section-card glass-card">
          <div className="section-title-row">
            <div className="section-title-group">
              <div className="title-icon-badge bg-emerald-soft">
                <Calendar size={18} className="text-emerald" />
              </div>
              <div>
                <h3 className="section-title">Attendance &amp; Regularity Calendar</h3>
                <p className="text-3xs text-secondary mt-0.5">Monthly calendar view with highlighted absence days and tutor remarks</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="attendance-view-toggle">
                <button
                  type="button"
                  className={`btn-toggle-view ${attendanceDisplayMode === 'calendar' ? 'active' : ''}`}
                  onClick={() => setAttendanceDisplayMode('calendar')}
                >
                  <Calendar size={12} />
                  <span>Calendar</span>
                </button>
                <button
                  type="button"
                  className={`btn-toggle-view ${attendanceDisplayMode === 'list' ? 'active' : ''}`}
                  onClick={() => setAttendanceDisplayMode('list')}
                >
                  <FileText size={12} />
                  <span>List</span>
                </button>
              </div>
              <span className={`badge ${monthAbsentCount > 0 ? 'badge-warning' : 'badge-success'} font-mono text-xs`}>
                {monthTotalCount > 0 ? `${monthPercentage}% ${monthNames[calMonth]}` : (attendanceRate !== null ? `${attendanceRate}% Overall` : 'No Records')}
              </span>
            </div>
          </div>

          {/* 🚨 Prominent High-Visibility Absence Alert */}
          {monthAbsentCount > 0 ? (
            <div className="absence-banner-card mb-4">
              <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <div className="absence-pulsing-dot" />
                  <span className="font-bold text-rose text-sm">
                    {monthAbsentCount} {monthAbsentCount === 1 ? 'Day' : 'Days'} Absent Highlighted in {calMonthLabel}
                  </span>
                </div>
                <span className="badge badge-danger text-xs font-mono font-bold">
                  {monthAbsentCount} {monthAbsentCount === 1 ? 'Missed Class' : 'Missed Classes'}
                </span>
              </div>
              <div className="absence-chip-list">
                {monthAbsenceList.map((rec, i) => (
                  <div key={i} className="absence-day-chip">
                    <span className="chip-cross-icon">✕</span>
                    <span className="chip-date-text">
                      {new Date(rec.date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                    </span>
                    {rec.remarks ? (
                      <span className="chip-reason-tag">Note: {rec.remarks}</span>
                    ) : (
                      <span className="chip-reason-tag muted">Uninformed leave</span>
                    )}
                  </div>
                ))}
              </div>
              <div className="absence-action-hint text-3xs text-secondary mt-2">
                📌 <strong>Parent Tip:</strong> Regular attendance directly correlates with exam scores. Check the <em>Homework &amp; Daily Learning</em> tab to catch up on lessons taught on these dates.
              </div>
            </div>
          ) : monthTotalCount > 0 ? (
            <div className="perfect-attendance-banner mb-4">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-emerald" />
                <span className="text-xs font-semibold text-emerald">
                  🌟 100% Perfect Attendance in {calMonthLabel}! {currentStudent?.name} has attended all scheduled sessions.
                </span>
              </div>
            </div>
          ) : null}

          {/* Quick Metrics Bar for Selected Month */}
          <div className="cal-metrics-bar mb-3">
            <div className="cal-metric-box">
              <span className="cal-metric-lbl">Total Recorded</span>
              <span className="cal-metric-num text-white">{monthTotalCount}</span>
            </div>
            <div className="cal-metric-box metric-present">
              <span className="cal-metric-lbl">Present Days</span>
              <span className="cal-metric-num text-emerald">{monthPresentCount}</span>
            </div>
            <div className={`cal-metric-box metric-absent ${monthAbsentCount > 0 ? 'highlight-box' : ''}`}>
              <span className="cal-metric-lbl">Absent Days</span>
              <span className="cal-metric-num text-rose font-bold">{monthAbsentCount}</span>
            </div>
            <div className="cal-metric-box">
              <span className="cal-metric-lbl">Monthly Ratio</span>
              <span className="cal-metric-num text-sky">{monthTotalCount > 0 ? `${monthPercentage}%` : '—'}</span>
            </div>
          </div>

          {attendanceDisplayMode === 'calendar' ? (
            <div className="parent-calendar-container">
              {/* Calendar Controls */}
              <div className="cal-controls-row mb-3">
                <div className="cal-month-nav-group">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm cal-nav-btn"
                    onClick={() => setCalDate(new Date(calYear, calMonth - 1, 1))}
                    title="Previous Month"
                    aria-label="Previous Month"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="cal-current-month-heading">
                    {calMonthLabel}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm cal-nav-btn"
                    onClick={() => setCalDate(new Date(calYear, calMonth + 1, 1))}
                    title="Next Month"
                    aria-label="Next Month"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-secondary btn-xs cal-today-btn"
                  onClick={() => setCalDate(new Date())}
                >
                  Current Month
                </button>
              </div>

              {/* Day of week headers */}
              <div className="cal-week-grid">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, idx) => (
                  <div key={idx} className={`cal-week-head ${idx === 0 ? 'text-rose-head' : ''}`}>
                    {d}
                  </div>
                ))}
              </div>

              {/* Calendar Grid */}
              <div className="cal-days-grid">
                {/* Empty cells for leading offset */}
                {Array.from({ length: startDayOfWeek }).map((_, idx) => (
                  <div key={`empty-${idx}`} className="cal-cell cal-cell-empty" />
                ))}

                {/* Day cells */}
                {Array.from({ length: daysInCalMonth }).map((_, i) => {
                  const dayNum = i + 1;
                  const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                  const dayOfWeek = new Date(calYear, calMonth, dayNum).getDay();
                  const isSunday = dayOfWeek === 0;
                  const isToday = dateStr === todayStr;
                  const isFuture = dateStr > todayStr;
                  const isBeforeAdmission = Boolean(admissionDateStr && dateStr < admissionDateStr);
                  const record = studentAttendanceMap.get(dateStr);
                  const isAbsent = record && record.status === 'ABSENT';
                  const centerHolidayTitle = centerHolidayMap.get(dateStr);
                  const isHoliday = Boolean(centerHolidayTitle) || (record && (record.status === 'HOLIDAY' || record.status === 'NO_CLASS'));
                  const holidayTitle = centerHolidayTitle || (record && record.remarks) || 'Tuition Holiday';
                  const hasSundayClass = isSunday && record && (record.status === 'PRESENT' || record.status === 'LATE' || record.status === 'ABSENT');
                  
                  // In Hayagriva Tutorials, students are PRESENT by default on all scheduled class days (Mon-Sat)
                  // On Sunday, they are marked PRESENT only if a Sunday Extra Class was conducted and attended
                  const isPresent = !isAbsent && !isHoliday && (
                    (record && (record.status === 'PRESENT' || record.status === 'LATE')) ||
                    (!isSunday && !isFuture && !isBeforeAdmission)
                  );

                  let cellClass = 'cal-cell';
                  if (isHoliday) cellClass += ' cell-holiday';
                  else if (isAbsent) cellClass += ' cell-absent';
                  else if (hasSundayClass && isPresent) cellClass += ' cell-present cell-extra-class';
                  else if (isPresent) cellClass += ' cell-present';
                  else if (isSunday) cellClass += ' cell-weekend';
                  else if (isFuture) cellClass += ' cell-future';
                  else cellClass += ' cell-future';

                  if (isToday) cellClass += ' cell-today';

                  return (
                    <div key={dayNum} className={cellClass}>
                      <div className="cell-top-bar">
                        <span className={`cell-day-number ${isToday ? 'today-pill' : ''}`}>
                          {dayNum}
                        </span>
                        {isToday && <span className="today-badge">Today</span>}
                      </div>

                      <div className="cell-status-content">
                        {isHoliday ? (
                          <div className="holiday-marker-box" title={`Tuition Holiday: ${holidayTitle}`}>
                            <span className="status-pill-holiday">
                              <span className="status-icon">🌴</span>
                              <span className="status-text">{holidayTitle}</span>
                            </span>
                          </div>
                        ) : isAbsent ? (
                          <div className="absent-marker-box">
                            <span className="status-pill-absent" title={record?.remarks || (hasSundayClass ? 'Absent for Sunday Extra Class' : 'Absent')}>
                              <span className="status-icon">✕</span>
                              <span className="status-text">{hasSundayClass ? 'Absent (Extra)' : 'Absent'}</span>
                            </span>
                            {record?.remarks && (
                              <span className="cell-remark-text" title={record.remarks}>
                                {record.remarks}
                              </span>
                            )}
                          </div>
                        ) : isPresent ? (
                          <div className="present-marker-box">
                            <span 
                              className={`status-pill-present ${hasSundayClass ? 'pill-extra-class' : ''}`} 
                              title={hasSundayClass ? 'Attended Sunday Extra Class' : 'Present (Class Attended)'}
                            >
                              <span className="status-icon">{hasSundayClass ? '⚡' : '✓'}</span>
                              <span className="status-text">{hasSundayClass ? 'Extra Class' : 'Present'}</span>
                            </span>
                          </div>
                        ) : isSunday ? (
                          <span className="cell-dim-label">Sun / Off</span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Calendar Legend */}
              <div className="cal-legend-bar mt-3">
                <div className="legend-item">
                  <span className="legend-dot dot-present" />
                  <span>Present (Class Attended)</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot dot-holiday" />
                  <span style={{ color: '#FBBF24', fontWeight: 600 }}>🌴 Tuition Holiday (No Class)</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot dot-extra-class" />
                  <span style={{ color: '#FBBF24', fontWeight: 600 }}>Sunday Extra Class (Attended)</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot dot-absent" />
                  <span className="font-bold text-rose">Absent (Missed Class)</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot dot-weekend" />
                  <span>Sunday / Off</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot dot-today" />
                  <span>Today</span>
                </div>
              </div>
            </div>
          ) : (
            /* Traditional List View Fallback */
            <div className="attendance-grid-layout">
              <div>
                <div className="text-xs font-semibold text-secondary mb-2">Roll Call History:</div>
                {recentAttendance.length === 0 ? (
                  <div className="text-xs text-muted">No attendance marked for this student yet.</div>
                ) : (
                  <div className="attendance-log-pills">
                    {recentAttendance.map((rec, i) => (
                      <div 
                        key={i} 
                        className={`attendance-log-item ${rec.status === 'ABSENT' ? 'log-absent' : rec.isSundayClass ? 'log-extra-class' : 'log-present'}`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="log-date font-mono">{rec.date}</span>
                          {rec.remarks && <span className="text-3xs text-secondary italic">({rec.remarks})</span>}
                        </div>
                        <span className={`badge badge-sm ${rec.status === 'ABSENT' ? 'badge-danger' : rec.isSundayClass ? 'badge-extra-class' : 'badge-success'}`}>
                          {rec.status === 'ABSENT' ? '✕ Absent' : rec.isSundayClass ? '⚡ Extra Class' : '✓ Present'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="attendance-stats-summary p-3 rounded-lg" style={{ background: 'rgba(15, 23, 42, 0.4)', border: '1px solid var(--border-subtle)' }}>
                <div className="text-xs font-bold text-white mb-2">All-Time Attendance Ratio</div>
                <div className="flex items-center gap-4 mb-3">
                  <div>
                    <div className="text-2xl font-extrabold text-emerald">{presentDays}</div>
                    <div className="text-3xs text-muted">Total Present</div>
                  </div>
                  <div className="border-l border-slate-700 pl-4">
                    <div className="text-2xl font-extrabold text-rose">{absentDays}</div>
                    <div className="text-3xs text-muted">Total Absent</div>
                  </div>
                </div>
                <div className="text-xs text-secondary">
                  Regular attendance is the key pillar for board and class syllabus mastery.
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* 5. MONTHLY PROGRESS SUMMARY SECTION */}
      {/* ============================================================== */}
      {(activePortalSection === 'overview' || activePortalSection === 'progress') && (
        <div id="parent-section-progress" className="portal-section-card glass-card">
          <div className="section-title-row">
            <div className="section-title-group">
              <div className="title-icon-badge bg-purple-soft">
                <TrendingUp size={18} className="text-purple" />
              </div>
              <h3 className="section-title">Monthly Progress Summary Report</h3>
            </div>
            <span className="badge badge-success font-mono text-xs">Overall: Steady Growth</span>
          </div>

          <div className="progress-summary-table-box">
            <div className="progress-summary-row">
              <div className="summary-col-label">📅 Attendance</div>
              <div className="summary-col-status">
                {attendanceRate !== null ? (
                  <>
                    <span className="font-bold text-emerald">{attendanceRate}%</span> ({presentDays} Present)
                  </>
                ) : (
                  <span className="text-muted text-xs">No records yet</span>
                )}
              </div>
              <div className="summary-col-verdict text-muted text-xs">
                {attendanceRate !== null ? (attendanceRate >= 85 ? 'Very regular attendance' : 'Needs improved consistency') : 'Pending roll call'}
              </div>
            </div>

            <div className="progress-summary-row">
              <div className="summary-col-label">📊 Exam Performance</div>
              <div className="summary-col-status">
                {hasLockedExams && avgPercentage === null ? (
                  <span className="text-amber text-xs font-semibold">🔒 Locked until monthly fee clearance</span>
                ) : avgPercentage !== null ? (
                  <>
                    <span className="font-bold text-primary">{avgPercentage}%</span> Average ({passedTests}/{testsCount} Passed)
                    {hasLockedExams && <span className="text-3xs text-amber ml-1">(unpaid months hidden)</span>}
                  </>
                ) : (
                  <span className="text-muted text-xs">No tests recorded yet</span>
                )}
              </div>
              <div className="summary-col-verdict text-muted text-xs">
                {hasLockedExams && avgPercentage === null
                  ? 'Clear pending dues to view'
                  : (avgPercentage !== null ? 'Consistent test marks' : 'Pending exams')}
              </div>
            </div>

            <div className="progress-summary-row">
              <div className="summary-col-label">📝 Homework</div>
              <div className="summary-col-status">
                <span className={`badge ${homeworkBadge.class}`}>{homeworkBadge.label}</span>
              </div>
              <div className="summary-col-verdict text-muted text-xs">
                {currentHomework ? 'Daily tasks submitted' : 'No active homework'}
              </div>
            </div>

            <div className="progress-summary-row">
              <div className="summary-col-label">👩‍🏫 Tutor Feedback</div>
              <div className="summary-col-status font-semibold text-white">
                {isFeedbackLocked ? (
                  <span className="text-amber text-xs font-semibold">🔒 Locked until {feedbackMonthLabel} fee clearance</span>
                ) : studentFeedback ? (
                  `🌟 ${studentFeedback.strength} & Focus on ${studentFeedback.improvementArea}`
                ) : (
                  <span className="text-muted text-xs font-normal">Awaiting monthly evaluation</span>
                )}
              </div>
              <div className="summary-col-verdict text-muted text-xs">
                {isFeedbackLocked ? 'Clear pending dues to unlock' : (studentFeedback ? 'Actionable plan active' : 'Evaluation pending')}
              </div>
            </div>

            <div className="progress-summary-row overall-verdict-row">
              <div className="summary-col-label font-bold text-white">🚀 Overall Verdict</div>
              <div className="summary-col-status">
                {isFeedbackLocked || isLatestTestLocked ? (
                  <span className="badge badge-warning text-xs font-bold">🔒 Fee Clearance Pending</span>
                ) : (
                  <span className="badge badge-success text-xs font-bold">Good Academic Progress</span>
                )}
              </div>
              <div className="summary-col-verdict text-xs text-indigo-200">
                {isFeedbackLocked || isLatestTestLocked
                  ? 'Clear monthly tuition dues to unlock full academic evaluation and test scorecards.'
                  : 'Continue the 15-minute daily revision for top exam results.'}
              </div>
            </div>
          </div>
        </div>
      )}



      {/* ============================================================== */}
      {/* MODALS */}
      {/* ============================================================== */}

      {/* 1. Scorecard Modal */}
      {activeScorecard && (
        <div className="modal-overlay">
          <div className="modal-content report-card-modal">
            <div className="modal-header">
              <span className="badge badge-class">Academic Test Scorecard</span>
              <button className="close-btn" onClick={() => setActiveScorecard(null)}>
                <X size={20} />
              </button>
            </div>

            <div id="parent-scorecard-card" className="scorecard-paper">
              <InstitutionalCardHeader documentTitle="Academic Performance Scorecard" />

              <div className="scorecard-details">
                <div><strong>Student Name:</strong> {activeScorecard.student.name}</div>
                <div><strong>Admission No:</strong> {activeScorecard.student.admissionNo}</div>
                <div><strong>Standard:</strong> {studentClass?.name || 'Class 10'}</div>
                <div><strong>School:</strong> {activeScorecard.student.school || 'Unspecified'}</div>
              </div>

              <div className="scorecard-marks-highlight">
                <div
                  className="score-circle"
                  style={
                    activeScorecard.test.isAbsent || activeScorecard.test.marksObtained === 'AB'
                      ? { background: '#D97706' }
                      : Number(activeScorecard.test.marksObtained) >= activeScorecard.test.passingMarks
                      ? { background: 'linear-gradient(135deg, #052B76 0%, #379330 100%)' }
                      : { background: '#052B76' }
                  }
                >
                  <div className="score-num">{activeScorecard.test.isAbsent || activeScorecard.test.marksObtained === 'AB' ? 'AB' : activeScorecard.test.marksObtained}</div>
                  <div className="score-denom">/ {activeScorecard.test.totalMarks}</div>
                </div>
                <div className="score-summary">
                  <div className="font-bold text-lg" style={{ color: '#052B76' }}>{activeScorecard.test.examTitle}</div>
                  <div className="text-xs text-muted" style={{ color: '#475569' }}>
                    Subject: <strong style={{ color: '#052B76' }}>{activeScorecard.test.subject}</strong> • Date: {activeScorecard.test.date}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    {activeScorecard.test.isAbsent || activeScorecard.test.marksObtained === 'AB' ? (
                      <span className="badge badge-warning" style={{ background: '#F59E0B25', color: '#D97706', borderColor: '#F59E0B50' }}>
                        Status: ABSENT (Leave Recorded)
                      </span>
                    ) : (
                      <>
                        <span
                          className="badge"
                          style={{
                            background: 'rgba(5, 43, 118, 0.1)',
                            color: '#052B76',
                            borderColor: 'rgba(5, 43, 118, 0.25)',
                            fontWeight: 700
                          }}
                        >
                          Score: {Math.round((Number(activeScorecard.test.marksObtained) / activeScorecard.test.totalMarks) * 100)}%
                        </span>
                        <span
                          className="text-xs font-bold"
                          style={{
                            color: Number(activeScorecard.test.marksObtained) >= activeScorecard.test.passingMarks ? '#379330' : '#B45309'
                          }}
                        >
                          {Number(activeScorecard.test.marksObtained) >= activeScorecard.test.passingMarks ? 'Status: PASSED' : 'Status: Needs Revision'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="scorecard-teacher-remarks">
                <strong style={{ color: '#052B76' }}>Faculty Remarks:</strong> {activeScorecard.test.remarks || 'Consistent effort shown in tests. Regular revision recommended.'}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '10px', paddingTop: '8px', borderTop: '1px solid #e2e8f0', fontSize: '0.675rem', color: '#64748b' }}>
                <span>Hayagriva Tutorials • Official Assessment Card</span>
                <span>Parent Helpdesk: 📞 9848266892</span>
              </div>
            </div>

            <div className="modal-actions-flex mt-4" style={{ justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button 
                  type="button"
                  className="btn btn-primary"
                  disabled={downloadingScorecard}
                  onClick={handleDownloadParentScorecard}
                >
                  <Download size={14} />
                  <span>{downloadingScorecard ? 'Generating Image...' : 'Save Card (.PNG)'}</span>
                </button>
                <button 
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => window.print()}
                >
                  <Printer size={14} />
                  <span>Print</span>
                </button>
              </div>
              <button 
                type="button" 
                className="btn btn-secondary" 
                onClick={() => setActiveScorecard(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Fees Modal */}
      {feeModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <IndianRupee size={18} className="text-emerald" />
                <span>Tuition Fee Status & Receipts</span>
              </h3>
              <button className="close-btn" onClick={() => setFeeModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <div className="p-3">
              <div className="flex items-center justify-between p-3 rounded-lg mb-3" style={{ background: dueNowAmount > 0 ? 'rgba(244, 63, 94, 0.12)' : 'rgba(16, 185, 129, 0.12)', border: '1px solid var(--border-subtle)' }}>
                <div>
                  <div className="text-3xs text-muted uppercase font-bold">Current Balance Due</div>
                  <div className={`text-xl font-extrabold ${dueNowAmount > 0 ? 'text-rose' : 'text-emerald'}`}>
                    ₹{dueNowAmount.toLocaleString('en-IN')}
                  </div>
                  {currentStudentCycle && (
                    <div className="text-3xs text-muted mt-0.5">
                      {dueNowAmount > 0 
                        ? `Tuition fee due on ${currentStudentCycle.formattedDueDate}` 
                        : isCycleUpcoming
                        ? `Active cycle cleared • Next ₹${totalDue.toLocaleString('en-IN')} due on ${currentStudentCycle.formattedDueDate}`
                        : `Tuition fee cleared for ${currentStudentCycle.monthYearLabel}`}
                    </div>
                  )}
                </div>
                <span className={`badge ${dueNowAmount > 0 ? (currentStudentCycle?.cycleStatus === 'OVERDUE' ? 'badge-danger' : 'badge-warning') : 'badge-success'}`}>
                  {dueNowAmount > 0 ? (currentStudentCycle?.cycleStatus === 'OVERDUE' ? 'Overdue' : 'Due for Payment') : isCycleUpcoming ? 'Active Cycle Paid ✓' : 'Full Paid ✓'}
                </span>
              </div>

              <div className="text-xs font-bold text-white mb-2">Tuition Fee Ledger &amp; Payments:</div>
              <div className="mini-ledger-list">
                {currentStudentCycle && (
                  <div className="flex items-center justify-between p-2.5 rounded bg-slate-900/60 border border-slate-800 mb-1.5 text-xs">
                    <div>
                      <span className="font-semibold text-white">{currentStudentCycle.monthYearLabel}</span>
                      <div className="text-3xs text-muted">
                        Cycle: {currentStudentCycle.cycleDay}th of month • Status: {currentStudentCycle.cycleStatus}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-emerald">Paid: ₹{currentStudentCycle.amountPaid}</div>
                      {currentStudentCycle.balance > 0 && (
                        <div className="text-3xs text-rose font-bold">Due: ₹{currentStudentCycle.balance}</div>
                      )}
                    </div>
                  </div>
                )}

                {studentReceipts.length > 0 && (
                  <div className="mt-3">
                    <div className="text-3xs uppercase font-bold text-muted mb-1.5">Official Payment Receipts:</div>
                    {studentReceipts.map((rec, idx) => (
                      <div key={idx} className="flex items-center justify-between p-2 rounded bg-slate-900/40 border border-slate-800/80 mb-1 text-xs">
                        <div>
                          <span className="font-medium text-slate-300">Receipt #{rec.receiptNo}</span>
                          <div className="text-3xs text-muted font-mono">{rec.date} ({rec.mode || 'UPI'})</div>
                        </div>
                        <div className="text-right font-bold text-emerald font-mono">
                          ₹{rec.amount}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="modal-actions-flex">
              <button type="button" className="btn btn-secondary" onClick={() => setFeeModalOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Notifications Modal */}
      {noticesModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '580px' }}>
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <Megaphone size={18} className="text-amber" />
                <span>Tuition Notices & Class Updates</span>
              </h3>
              <button className="close-btn" onClick={() => setNoticesModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <div className="p-3">
              {relevantAnnouncements.length === 0 ? (
                <div className="text-xs text-muted text-center p-4">No new notices posted at this time.</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {relevantAnnouncements.map(ann => (
                    <div key={ann.id} className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-sm text-white">{ann.title}</span>
                        <span className="text-3xs text-muted font-mono">{ann.date}</span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed mb-0">
                        {ann.message}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="modal-actions-flex">
              <button type="button" className="btn btn-secondary" onClick={() => setNoticesModalOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Contact Tutor Modal */}
      {contactModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <Phone size={18} className="text-sky" />
                <span>Contact Faculty / Academy</span>
              </h3>
              <button className="close-btn" onClick={() => setContactModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <div className="p-4">
              <div className="text-xs text-secondary mb-3">
                Have questions regarding {currentStudent?.name || 'your child'}'s studies or attendance? Connect directly with faculty:
              </div>

              <div className="flex flex-col gap-2.5">
                <a 
                  href={facultyWhatsAppUrl} 
                  target="_blank" 
                  rel="noreferrer" 
                  className="btn btn-success"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', background: '#10B981', color: 'white' }}
                >
                  <MessageSquare size={16} />
                  <span>WhatsApp Hayagriva Tutorials</span>
                </a>

                <a 
                  href="tel:9848266892" 
                  className="btn btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                >
                  <Phone size={16} />
                  <span>Call Academy Helpline (9848266892)</span>
                </a>
              </div>
            </div>

            <div className="modal-actions-flex">
              <button type="button" className="btn btn-secondary" onClick={() => setContactModalOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .parent-portal-container {
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .portal-header-card { padding: 22px; }
        .parent-greeting {
          font-size: 0.75rem;
          font-weight: 700;
          letter-spacing: 0.1em;
          color: #A5B4FC;
          text-transform: uppercase;
          margin-bottom: 4px;
        }
        .parent-title { font-size: 1.45rem; font-weight: 800; color: white; margin-bottom: 4px; }
        .parent-sub { font-size: 0.825rem; color: var(--text-secondary); }
        .header-btn-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .portal-header-content {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          flex-wrap: wrap;
          gap: 1rem;
        }
        .children-switcher { margin-top: 14px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .switcher-label { font-size: 0.775rem; font-weight: 600; color: var(--text-muted); }
        .child-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 12px;
          border-radius: var(--radius-full);
          background: var(--bg-surface);
          border: 1px solid var(--border-subtle);
          color: var(--text-secondary);
          font-size: 0.775rem;
          font-weight: 600;
          cursor: pointer;
        }
        .child-pill.active { background: var(--primary-600); color: white; border-color: var(--primary-500); }

        .student-hero-card {
          padding: 20px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 18px;
        }
        .student-profile-main { display: flex; align-items: center; gap: 16px; }
        .student-avatar-box {
          width: 56px;
          height: 56px;
          border-radius: var(--radius-full);
          background: linear-gradient(135deg, var(--primary-500), var(--primary-700));
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1.5rem;
          font-weight: 800;
          color: white;
          box-shadow: 0 4px 14px rgba(79, 70, 229, 0.3);
        }
        .student-name-lg { font-size: 1.3rem; font-weight: 800; color: white; }
        .student-meta-row {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.8rem;
          color: var(--text-muted);
          margin-top: 4px;
          flex-wrap: wrap;
        }
        .tuition-batch-info-box {
          background: rgba(15, 23, 42, 0.6);
          border: 1px solid var(--border-subtle);
          padding: 12px 16px;
          border-radius: var(--radius-md);
          min-width: 240px;
        }
        .batch-name-val { font-size: 0.925rem; font-weight: 700; color: white; }
        .batch-timing-val, .batch-tutor-val {
          display: flex; align-items: center; gap: 6px; font-size: 0.775rem; color: var(--text-secondary); margin-top: 3px;
        }

        /* Quick Overview Bar */
        .quick-overview-bar { padding: 18px; }
        .overview-title-row {
          display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;
        }
        .overview-label {
          font-size: 0.85rem; font-weight: 700; color: white; text-transform: uppercase; letter-spacing: 0.05em;
        }
        .overview-kpis-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 12px;
        }
        .overview-kpi-item {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          padding: 12px 14px;
          border-radius: var(--radius-md);
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid var(--border-subtle);
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .overview-kpi-item:hover {
          background: rgba(99, 102, 241, 0.08);
          border-color: rgba(99, 102, 241, 0.3);
          transform: translateY(-2px);
        }
        .kpi-icon-mini {
          width: 36px;
          height: 36px;
          border-radius: var(--radius-md);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .overview-kpi-lbl { font-size: 0.725rem; color: var(--text-muted); font-weight: 600; text-transform: uppercase; }
        .overview-kpi-val { font-size: 1.15rem; font-weight: 800; line-height: 1.2; margin: 2px 0; }
        .overview-kpi-note { font-size: 0.725rem; color: var(--text-secondary); }

        .bg-emerald-subtle { background: rgba(16, 185, 129, 0.12); }
        .bg-primary-subtle { background: rgba(99, 102, 241, 0.12); }
        .bg-amber-subtle { background: rgba(245, 158, 11, 0.12); }
        .bg-sky-subtle { background: rgba(14, 165, 233, 0.12); }
        .bg-purple-subtle { background: rgba(168, 85, 247, 0.12); }

        /* Section navigation pills */
        .section-pills-bar {
          display: flex;
          align-items: center;
          gap: 8px;
          overflow-x: auto;
          padding-bottom: 4px;
        }
        .section-nav-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 14px;
          border-radius: var(--radius-full);
          background: rgba(15, 23, 42, 0.6);
          border: 1px solid var(--border-subtle);
          color: var(--text-secondary);
          font-size: 0.8rem;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
          transition: all 0.15s ease;
        }
        .section-nav-pill:hover { color: white; background: rgba(255, 255, 255, 0.05); }
        .section-nav-pill.active {
          background: var(--primary-600);
          color: white;
          border-color: var(--primary-400);
        }

        /* Section Cards */
        .portal-section-card { 
          padding: 24px; 
          margin-bottom: 24px;
        }
        .section-title-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-bottom: 1px solid var(--border-subtle);
          padding-bottom: 16px;
          margin-bottom: 20px;
          gap: 12px;
          flex-wrap: wrap;
        }
        .section-title-group {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .title-icon-badge {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 36px;
          height: 36px;
          border-radius: var(--radius-md);
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid var(--border-subtle);
          flex-shrink: 0;
        }
        .bg-amber-soft {
          background: rgba(245, 158, 11, 0.12);
          border-color: rgba(245, 158, 11, 0.25);
        }
        .bg-primary-soft {
          background: rgba(99, 102, 241, 0.12);
          border-color: rgba(99, 102, 241, 0.25);
        }
        .bg-emerald-soft {
          background: rgba(16, 185, 129, 0.12);
          border-color: rgba(16, 185, 129, 0.25);
        }
        .bg-purple-soft {
          background: rgba(168, 85, 247, 0.12);
          border-color: rgba(168, 85, 247, 0.25);
        }
        .section-title { 
          font-size: 1.1rem; 
          font-weight: 700; 
          color: white; 
          margin: 0;
          line-height: 1.3;
        }

        /* Three Pillars Grid */
        .three-pillars-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 14px;
        }
        @media (max-width: 860px) {
          .three-pillars-grid {
            grid-template-columns: 1fr;
          }
        }
        .pillar-box {
          padding: 16px;
          border-radius: var(--radius-md);
          background: rgba(15, 23, 42, 0.6);
          border: 1px solid var(--border-subtle);
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          transition: transform 0.2s ease, border-color 0.2s ease;
        }
        .pillar-box:hover {
          transform: translateY(-2px);
          border-color: rgba(255, 255, 255, 0.18);
        }
        .pillar-strength { 
          border-top: 3px solid #10B981; 
          background: linear-gradient(180deg, rgba(16, 185, 129, 0.06) 0%, rgba(15, 23, 42, 0.6) 100%);
        }
        .pillar-improvement { 
          border-top: 3px solid #F59E0B; 
          background: linear-gradient(180deg, rgba(245, 158, 11, 0.06) 0%, rgba(15, 23, 42, 0.6) 100%);
        }
        .pillar-action { 
          border-top: 3px solid #0EA5E9; 
          background: linear-gradient(180deg, rgba(14, 165, 233, 0.06) 0%, rgba(15, 23, 42, 0.6) 100%);
        }
        .pillar-top-row {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 10px;
        }
        .pillar-step-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 20px;
          height: 20px;
          border-radius: 50%;
          font-size: 0.7rem;
          font-weight: 800;
          color: white;
          flex-shrink: 0;
        }
        .step-emerald { background: #10B981; }
        .step-amber { background: #F59E0B; }
        .step-sky { background: #0EA5E9; }

        .pillar-tag {
          font-size: 0.7rem;
          font-weight: 700;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: var(--text-secondary);
        }
        .pillar-val {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 1.15rem;
          font-weight: 800;
          color: white;
          margin-bottom: 6px;
        }
        .pillar-emoji {
          font-size: 1.25rem;
          line-height: 1;
        }
        .pillar-sub {
          font-size: 0.75rem;
          color: var(--text-muted);
          line-height: 1.4;
        }

        /* Auto-Generated Parent Message Box */
        .auto-parent-msg-box {
          background: linear-gradient(135deg, rgba(99, 102, 241, 0.12) 0%, rgba(15, 23, 42, 0.75) 100%);
          border: 1px solid rgba(99, 102, 241, 0.3);
          border-radius: var(--radius-md);
          padding: 18px;
        }
        .advice-header-row {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 12px;
          padding-bottom: 10px;
          border-bottom: 1px solid rgba(99, 102, 241, 0.15);
        }
        .advice-icon-wrap {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 32px;
          height: 32px;
          border-radius: var(--radius-sm);
          background: rgba(99, 102, 241, 0.2);
          border: 1px solid rgba(99, 102, 241, 0.35);
          flex-shrink: 0;
        }
        .advice-title {
          font-size: 0.85rem;
          font-weight: 700;
          color: white;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          display: block;
        }
        .advice-sub {
          font-size: 0.725rem;
          color: var(--text-muted);
          display: block;
        }
        .parent-advice-content {
          margin-bottom: 10px;
        }
        .parent-advice-text {
          font-size: 0.9rem;
          line-height: 1.65;
          color: #E0E7FF;
          font-weight: 450;
        }
        .faculty-remark-card {
          margin-top: 10px;
          padding: 10px 14px;
          border-radius: var(--radius-sm);
          background: rgba(15, 23, 42, 0.6);
          border-left: 3px solid #6366F1;
          display: flex;
          align-items: baseline;
          gap: 10px;
          flex-wrap: wrap;
        }
        .remark-badge {
          font-size: 0.7rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #818CF8;
          white-space: nowrap;
        }
        .remark-quote {
          font-size: 0.825rem;
          color: #CBD5E1;
          font-style: italic;
        }

        /* Monthly Goal Box */
        .monthly-goal-box {
          background: linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(15, 23, 42, 0.7) 100%);
          border: 1px solid rgba(245, 158, 11, 0.3);
          border-radius: var(--radius-md);
          padding: 18px;
        }
        .goal-header-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          margin-bottom: 14px;
          padding-bottom: 10px;
          border-bottom: 1px solid rgba(245, 158, 11, 0.15);
        }
        .goal-title-group {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .goal-icon-wrap {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 32px;
          height: 32px;
          border-radius: var(--radius-sm);
          background: rgba(245, 158, 11, 0.15);
          border: 1px solid rgba(245, 158, 11, 0.35);
          flex-shrink: 0;
        }
        .goal-heading-text {
          font-size: 0.85rem;
          font-weight: 700;
          color: white;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          display: block;
        }
        .goal-heading-sub {
          font-size: 0.725rem;
          color: var(--text-muted);
          display: block;
        }

        .goal-content-grid {
          display: grid;
          grid-template-columns: 1.2fr 1fr;
          gap: 20px;
          align-items: center;
        }
        @media (max-width: 768px) {
          .goal-content-grid {
            grid-template-columns: 1fr;
            gap: 14px;
          }
        }
        .goal-desc-col {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .goal-target-phrase {
          font-size: 1.05rem;
          font-weight: 800;
          color: #FBBF24;
          line-height: 1.4;
        }
        .goal-note-text {
          font-size: 0.75rem;
          color: var(--text-muted);
          line-height: 1.4;
        }

        .goal-metric-col {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .goal-metric-badges {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .metric-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          border-radius: var(--radius-sm);
          font-size: 0.775rem;
        }
        .pill-current {
          background: rgba(255, 255, 255, 0.06);
          border: 1px solid rgba(255, 255, 255, 0.12);
        }
        .pill-target {
          background: rgba(16, 185, 129, 0.15);
          border: 1px solid rgba(16, 185, 129, 0.35);
        }
        .metric-label {
          color: var(--text-muted);
          font-size: 0.725rem;
        }
        .metric-value {
          font-weight: 800;
          color: white;
        }
        .pill-target .metric-value {
          color: #34D399;
        }

        .goal-progress-bar-bg {
          height: 12px;
          background: rgba(0, 0, 0, 0.45);
          border-radius: var(--radius-full);
          overflow: hidden;
          border: 1px solid rgba(255, 255, 255, 0.08);
        }
        .goal-progress-bar-fill {
          height: 100%;
          background: linear-gradient(90deg, #F59E0B, #10B981);
          border-radius: var(--radius-full);
          transition: width 0.5s ease;
          box-shadow: 0 0 10px rgba(16, 185, 129, 0.4);
        }
        .fill-achieved { background: #10B981 !important; }

        /* Month Filter Pills for Exams */
        .exam-month-filter-bar {
          background: rgba(15, 23, 42, 0.45);
          border: 1px solid var(--border-subtle);
          border-radius: var(--radius-md);
          padding: 10px 14px;
        }
        .exam-month-pills-row {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .exam-month-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 5px 12px;
          border-radius: var(--radius-full);
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          color: var(--text-secondary);
          font-size: 0.775rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .exam-month-pill:hover {
          background: rgba(99, 102, 241, 0.15);
          border-color: rgba(99, 102, 241, 0.35);
          color: white;
        }
        .exam-month-pill.active {
          background: linear-gradient(135deg, rgba(99, 102, 241, 0.3) 0%, rgba(79, 70, 229, 0.25) 100%);
          border-color: #6366F1;
          color: #EEF2FF;
          box-shadow: 0 0 10px rgba(99, 102, 241, 0.25);
        }
        .month-pill-count {
          font-size: 0.7rem;
          padding: 1px 6px;
          border-radius: var(--radius-full);
          background: rgba(255, 255, 255, 0.1);
          color: white;
          font-weight: 700;
        }

        /* Month Group Cards */
        .exam-month-group-card {
          background: rgba(15, 23, 42, 0.35);
          border: 1px solid var(--border-subtle);
          border-radius: var(--radius-md);
          padding: 14px;
          transition: all 0.2s ease;
        }
        .exam-month-group-card:hover {
          border-color: rgba(255, 255, 255, 0.12);
        }
        .exam-month-group-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-bottom: 10px;
          margin-bottom: 12px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.06);
          flex-wrap: wrap;
          gap: 8px;
        }
        .month-header-icon {
          width: 32px;
          height: 32px;
          border-radius: var(--radius-sm);
          background: rgba(99, 102, 241, 0.15);
          border: 1px solid rgba(99, 102, 241, 0.3);
          color: #818CF8;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .month-header-title {
          font-size: 0.95rem;
          font-weight: 700;
          color: white;
          margin: 0;
          line-height: 1.2;
        }
        .exam-month-stat-chip {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 0.725rem;
          padding: 3px 8px;
          border-radius: var(--radius-sm);
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.08);
        }

        /* Tests List */
        .tests-list { display: flex; flex-direction: column; gap: 10px; }
        .parent-test-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 14px;
          border-radius: var(--radius-md);
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid var(--border-subtle);
        }
        .test-name-bold { font-weight: 700; font-size: 0.875rem; color: white; }
        .test-meta-text { font-size: 0.75rem; color: var(--text-muted); margin-top: 2px; }
        .test-remark-pill {
          display: inline-block;
          font-size: 0.725rem;
          color: #C7D2FE;
          background: rgba(99, 102, 241, 0.15);
          padding: 2px 8px;
          border-radius: var(--radius-sm);
          margin-top: 4px;
        }
        .test-score-col { text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
        .score-badge { font-size: 0.85rem; font-weight: 800; padding: 3px 8px; border-radius: var(--radius-sm); }
        .score-pass { background: rgba(16, 185, 129, 0.15); color: #34D399; border: 1px solid rgba(16, 185, 129, 0.3); }
        .score-fail { background: rgba(244, 63, 94, 0.15); color: #FB7185; border: 1px solid rgba(244, 63, 94, 0.3); }

        /* Homework Badges */
        .badge-hw-green { background: rgba(16, 185, 129, 0.2); color: #34D399; border: 1px solid #10B981; }
        .badge-hw-yellow { background: rgba(245, 158, 11, 0.2); color: #FBBF24; border: 1px solid #F59E0B; }
        .badge-hw-orange { background: rgba(249, 115, 22, 0.2); color: #FB923C; border: 1px solid #F97316; }
        .badge-hw-red { background: rgba(244, 63, 94, 0.2); color: #FB7185; border: 1px solid #F43F5E; }

        .homework-layout-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
        }
        @media (max-width: 800px) {
          .homework-layout-grid { grid-template-columns: 1fr; }
        }

        /* Attendance Section & Calendar */
        .attendance-view-toggle {
          display: inline-flex;
          background: rgba(15, 23, 42, 0.6);
          border: 1px solid var(--border-subtle);
          border-radius: var(--radius-sm);
          padding: 2px;
          gap: 2px;
        }
        .btn-toggle-view {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          background: transparent;
          border: none;
          color: var(--text-muted);
          font-size: 0.75rem;
          font-weight: 600;
          padding: 4px 10px;
          border-radius: 6px;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .btn-toggle-view:hover { color: #FFF; }
        .btn-toggle-view.active {
          background: var(--primary-600);
          color: #FFF;
          box-shadow: 0 1px 4px rgba(79, 70, 229, 0.4);
        }

        /* Absence Highlight Banner */
        .absence-banner-card {
          background: linear-gradient(135deg, rgba(244, 63, 94, 0.16) 0%, rgba(30, 27, 46, 0.7) 100%);
          border: 1.5px solid rgba(244, 63, 94, 0.45);
          border-radius: var(--radius-md);
          padding: 14px 16px;
          box-shadow: 0 0 20px rgba(244, 63, 94, 0.15);
        }
        .absence-pulsing-dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: #F43F5E;
          box-shadow: 0 0 10px #F43F5E;
          animation: pulseDot 1.5s infinite;
        }
        @keyframes pulseDot {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.3); opacity: 0.7; }
        }
        .absence-chip-list {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 6px;
        }
        .absence-day-chip {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: rgba(244, 63, 94, 0.22);
          border: 1px solid rgba(244, 63, 94, 0.55);
          padding: 5px 10px;
          border-radius: 8px;
          font-size: 0.78rem;
          color: #FFF;
        }
        .chip-cross-icon {
          color: #FDA4AF;
          font-weight: 800;
        }
        .chip-date-text {
          font-weight: 700;
          letter-spacing: -0.01em;
        }
        .chip-reason-tag {
          font-size: 0.7rem;
          background: rgba(0, 0, 0, 0.35);
          padding: 2px 6px;
          border-radius: 4px;
          color: #FECDD3;
        }
        .chip-reason-tag.muted {
          color: #94A3B8;
        }

        .perfect-attendance-banner {
          background: linear-gradient(135deg, rgba(16, 185, 129, 0.12) 0%, rgba(15, 23, 42, 0.6) 100%);
          border: 1px solid rgba(16, 185, 129, 0.3);
          border-radius: var(--radius-md);
          padding: 10px 14px;
        }

        /* Quick Metrics Bar */
        .cal-metrics-bar {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 10px;
        }
        @media (max-width: 600px) {
          .cal-metrics-bar { grid-template-columns: repeat(2, 1fr); }
        }
        .cal-metric-box {
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid var(--border-subtle);
          border-radius: var(--radius-sm);
          padding: 8px 12px;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .cal-metric-box.highlight-box {
          background: rgba(244, 63, 94, 0.12);
          border-color: rgba(244, 63, 94, 0.4);
        }
        .cal-metric-lbl {
          font-size: 0.68rem;
          color: var(--text-muted);
          text-transform: uppercase;
          letter-spacing: 0.04em;
          font-weight: 600;
        }
        .cal-metric-num {
          font-size: 1.15rem;
          font-weight: 800;
          font-family: var(--font-heading);
        }

        /* Calendar Layout */
        .parent-calendar-container {
          background: rgba(11, 15, 25, 0.75);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: var(--radius-md);
          padding: 18px 16px;
          width: 100%;
          box-sizing: border-box;
          overflow: hidden;
        }
        .cal-controls-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
          margin-bottom: 12px;
        }
        .cal-month-nav-group {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .cal-current-month-heading {
          font-family: var(--font-heading);
          font-size: 1.125rem;
          font-weight: 800;
          color: #FFF;
          min-width: 140px;
          text-align: center;
          letter-spacing: -0.01em;
        }
        .cal-nav-btn {
          width: 32px;
          height: 32px;
          display: inline-flex !important;
          align-items: center;
          justify-content: center;
          padding: 0 !important;
          border-radius: var(--radius-sm);
          background: rgba(255, 255, 255, 0.06) !important;
          border: 1px solid rgba(255, 255, 255, 0.12) !important;
          color: #F8FAFC !important;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .cal-nav-btn:hover {
          background: rgba(255, 255, 255, 0.14) !important;
          border-color: rgba(255, 255, 255, 0.25) !important;
        }
        .cal-today-btn {
          font-size: 0.72rem !important;
          font-weight: 700 !important;
          padding: 5px 12px !important;
          border-radius: 9999px !important;
          background: rgba(99, 102, 241, 0.15) !important;
          border: 1px solid rgba(99, 102, 241, 0.35) !important;
          color: #A5B4FC !important;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .cal-today-btn:hover {
          background: rgba(99, 102, 241, 0.3) !important;
          color: #FFF !important;
        }

        .cal-week-grid {
          display: grid;
          grid-template-columns: repeat(7, minmax(0, 1fr));
          gap: 6px;
          margin-bottom: 6px;
          width: 100%;
          box-sizing: border-box;
        }
        .cal-week-head {
          text-align: center;
          font-size: 0.7rem;
          font-weight: 700;
          color: #94A3B8;
          padding: 4px 0;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .text-rose-head { color: #FB7185 !important; }

        .cal-days-grid {
          display: grid;
          grid-template-columns: repeat(7, minmax(0, 1fr));
          gap: 6px;
          width: 100%;
          box-sizing: border-box;
        }
        .cal-cell {
          min-height: 62px;
          min-width: 0;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 7px;
          padding: 6px 5px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          box-sizing: border-box;
          overflow: hidden;
          transition: all 0.15s ease;
        }
        .cal-cell-empty {
          background: transparent;
          border-color: transparent;
          min-height: 0;
        }
        .cell-top-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 2px;
          width: 100%;
        }
        .cell-day-number {
          font-size: 0.78rem;
          font-weight: 700;
          color: #CBD5E1;
          line-height: 1;
        }
        .today-pill {
          background: #6366F1;
          color: #FFF;
          width: 20px;
          height: 20px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: 50%;
          font-size: 0.7rem;
          font-weight: 800;
          box-shadow: 0 0 8px rgba(99, 102, 241, 0.6);
        }
        .today-badge {
          font-size: 0.55rem;
          color: #818CF8;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.02em;
        }

        .cell-status-content {
          display: flex;
          flex-direction: column;
          align-items: stretch;
          justify-content: center;
          width: 100%;
          min-width: 0;
        }

        /* Absent Cell Highlight */
        .cell-absent {
          background: rgba(244, 63, 94, 0.14) !important;
          border: 1.5px solid #F43F5E !important;
          box-shadow: 0 0 10px rgba(244, 63, 94, 0.25) !important;
        }
        .absent-marker-box {
          display: flex;
          flex-direction: column;
          gap: 2px;
          width: 100%;
          min-width: 0;
        }
        .status-pill-absent {
          background: #F43F5E;
          border: 1px solid #FDA4AF;
          color: #FFFFFF;
          font-size: 0.62rem;
          font-weight: 800;
          padding: 2px 4px;
          border-radius: 4px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 2px;
          text-align: center;
          box-shadow: 0 2px 6px rgba(244, 63, 94, 0.4);
          width: 100%;
          box-sizing: border-box;
          overflow: hidden;
          white-space: nowrap;
        }
        .cell-remark-text {
          font-size: 0.58rem;
          color: #FDA4AF;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          font-style: italic;
          text-align: center;
        }

        /* Present Cell */
        .cell-present {
          background: rgba(16, 185, 129, 0.07) !important;
          border: 1px solid rgba(16, 185, 129, 0.25) !important;
        }
        .present-marker-box {
          width: 100%;
          min-width: 0;
        }
        .status-pill-present {
          background: rgba(16, 185, 129, 0.15);
          border: 1px solid rgba(16, 185, 129, 0.35);
          color: #34D399;
          font-size: 0.62rem;
          font-weight: 700;
          padding: 2px 4px;
          border-radius: 4px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 2px;
          width: 100%;
          box-sizing: border-box;
          overflow: hidden;
          white-space: nowrap;
        }
        .cal-cell.cell-extra-class {
          background: rgba(245, 158, 11, 0.12) !important;
          border: 1px solid rgba(245, 158, 11, 0.55) !important;
        }
        .status-pill-present.pill-extra-class {
          background: rgba(245, 158, 11, 0.22) !important;
          border: 1px solid rgba(245, 158, 11, 0.65) !important;
          color: #FDE68A !important;
          box-shadow: 0 0 8px rgba(245, 158, 11, 0.3) !important;
        }

        /* Holiday Cell */
        .cell-holiday {
          background: rgba(245, 158, 11, 0.08) !important;
          border: 1px solid rgba(245, 158, 11, 0.45) !important;
        }
        .holiday-marker-box {
          width: 100%;
          min-width: 0;
        }
        .status-pill-holiday {
          background: rgba(245, 158, 11, 0.22);
          border: 1px solid rgba(245, 158, 11, 0.55);
          color: #FDE68A;
          font-size: 0.6rem;
          font-weight: 700;
          padding: 2px 4px;
          border-radius: 4px;
          display: inline-flex;
          align-items: center;
          gap: 3px;
          justify-content: center;
          width: 100%;
          box-sizing: border-box;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .dot-holiday { 
          background: #F59E0B; 
          box-shadow: 0 0 6px rgba(245, 158, 11, 0.6);
        }

        /* Weekend / Future */
        .cell-weekend {
          background: rgba(15, 23, 42, 0.22);
          opacity: 0.55;
        }
        .cell-future {
          background: rgba(15, 23, 42, 0.12);
          opacity: 0.35;
          border-style: dashed;
        }
        .cell-dim-label {
          font-size: 0.6rem;
          color: #64748B;
          text-align: center;
          font-weight: 600;
        }

        /* Calendar Legend */
        .cal-legend-bar {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 14px;
          padding-top: 10px;
          margin-top: 10px;
          border-top: 1px solid rgba(255, 255, 255, 0.08);
          font-size: 0.72rem;
          color: var(--text-secondary);
        }
        .legend-item {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .legend-dot {
          width: 9px;
          height: 9px;
          border-radius: 3px;
        }
        .dot-present { background: #10B981; }
        .dot-extra-class { 
          background: #F59E0B; 
          box-shadow: 0 0 7px rgba(245, 158, 11, 0.85); 
        }
        .dot-absent { background: #F43F5E; box-shadow: 0 0 6px rgba(244, 63, 94, 0.6); }
        .dot-weekend { background: rgba(255, 255, 255, 0.25); }
        .dot-today { background: #6366F1; }
        .badge-extra-class {
          background: rgba(245, 158, 11, 0.2);
          border: 1px solid rgba(245, 158, 11, 0.5);
          color: #FBBF24;
        }
        .log-extra-class {
          border-left: 3px solid #F59E0B !important;
          background: rgba(245, 158, 11, 0.06);
        }

        .attendance-grid-layout {
          display: grid;
          grid-template-columns: 1.2fr 1fr;
          gap: 16px;
        }
        @media (max-width: 800px) {
          .attendance-grid-layout { grid-template-columns: 1fr; }
        }
        .attendance-log-pills { display: flex; flex-direction: column; gap: 6px; }
        .attendance-log-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 12px;
          border-radius: var(--radius-sm);
          background: rgba(15, 23, 42, 0.4);
          border: 1px solid var(--border-subtle);
          font-size: 0.8rem;
        }
        .log-present { border-left: 3px solid #10B981; }
        .log-absent { border-left: 3px solid #F43F5E; background: rgba(244, 63, 94, 0.05); }

        /* Monthly Progress Report Card */
        .progress-summary-table-box {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .progress-summary-row {
          display: grid;
          grid-template-columns: 180px 1fr 1fr;
          align-items: center;
          padding: 10px 14px;
          border-radius: var(--radius-sm);
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid var(--border-subtle);
          font-size: 0.8125rem;
          gap: 12px;
        }
        @media (max-width: 768px) {
          .progress-summary-row {
            grid-template-columns: 1fr;
            gap: 4px;
          }
        }
        .overall-verdict-row {
          background: linear-gradient(135deg, rgba(99, 102, 241, 0.15) 0%, rgba(15, 23, 42, 0.8) 100%);
          border-color: rgba(99, 102, 241, 0.3);
        }

        /* Top Quick Actions Banner */
        .portal-top-banner {
          padding: 10px 16px;
          background: rgba(15, 23, 42, 0.7);
          backdrop-filter: blur(12px);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: var(--radius-md);
          margin-bottom: 16px;
        }
        .top-banner-inner {
          display: flex;
          align-items: center;
          justify-content: flex-start;
          flex-wrap: wrap;
          gap: 10px;
        }
        .top-banner-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 8px 16px;
          border-radius: var(--radius-full);
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: white;
          font-size: 0.8rem;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .top-banner-btn:hover {
          background: var(--primary-600);
          border-color: var(--primary-500);
          transform: translateY(-1px);
        }

        /* Scorecard paper */
        .scorecard-paper {
          background: white;
          color: #0f172a;
          border-radius: var(--radius-md);
          padding: 24px;
          border: 1px solid #cbd5e1;
        }
        .scorecard-banner {
          text-align: center;
          border-bottom: 2px solid #e2e8f0;
          padding-bottom: 12px;
          margin-bottom: 16px;
        }
        .scorecard-inst {
          font-family: 'Times New Roman', Georgia, serif, var(--font-heading);
          font-size: 1.25rem;
          color: #052B76;
          font-weight: 800;
        }
        .scorecard-sub { font-size: 0.775rem; color: #379330; font-weight: 700; }
        .scorecard-details {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px 14px;
          font-size: 0.8125rem;
          margin-bottom: 16px;
          background: #f8fafc;
          border: 1px solid #dbe4f0;
          padding: 12px 14px;
          border-radius: var(--radius-sm);
          color: #1e293b;
        }
        .scorecard-details strong { color: #052B76; }
        .scorecard-marks-highlight {
          display: flex;
          align-items: center;
          gap: 20px;
          padding: 16px;
          background: #f1f5f9;
          border: 1px solid #dbe4f0;
          border-radius: var(--radius-md);
          margin-bottom: 16px;
        }
        .score-circle {
          width: 76px;
          height: 76px;
          border-radius: var(--radius-full);
          background: #052B76;
          color: white;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          box-shadow: 0 4px 12px rgba(5, 43, 118, 0.28);
        }
        .score-num { font-size: 1.45rem; font-weight: 800; line-height: 1; }
        .score-denom { font-size: 0.75rem; opacity: 0.85; }
        .scorecard-teacher-remarks {
          padding: 12px 14px;
          background: #f0fdf4;
          border: 1px solid rgba(55, 147, 48, 0.2);
          border-left: 3.5px solid #379330;
          font-size: 0.8125rem;
          color: #1e293b;
          border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
        }

        /* Fee Clearance Lock Notice */
        .fee-lock-notice-card {
          display: flex;
          align-items: flex-start;
          gap: 16px;
          padding: 20px;
          border-radius: 12px;
          background: linear-gradient(135deg, rgba(245, 158, 11, 0.1) 0%, rgba(244, 63, 94, 0.08) 100%);
          border: 1px solid rgba(245, 158, 11, 0.35);
        }
        .fee-lock-icon-wrap {
          width: 46px;
          height: 46px;
          border-radius: 12px;
          background: rgba(245, 158, 11, 0.16);
          border: 1px solid rgba(245, 158, 11, 0.35);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .fee-lock-body {
          flex: 1;
          min-width: 0;
        }
        .fee-lock-title-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 6px;
        }
        .fee-lock-title {
          margin: 0;
          font-size: 0.96rem;
          font-weight: 700;
          color: #FDE68A;
        }
        .fee-lock-desc {
          margin: 0 0 12px 0;
          font-size: 0.8125rem;
          line-height: 1.55;
          color: #E2E8F0;
        }
        .fee-lock-actions {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
        }

        /* Mobile Responsive */
        @media (max-width: 768px) {
          .fee-lock-notice-card { flex-direction: column; padding: 14px; gap: 10px; }
          .portal-header-card { padding: 16px 14px; }
          .parent-title { font-size: 1.2rem; }
          .student-hero-card { flex-direction: column; align-items: flex-start; }
          .tuition-batch-info-box { width: 100%; }
          .overview-kpis-grid { grid-template-columns: 1fr 1fr; }
          .portal-top-banner { padding: 8px 12px; margin-bottom: 12px; }
          .top-banner-inner { gap: 8px; justify-content: flex-start; }
          .top-banner-btn { padding: 6px 12px; font-size: 0.75rem; gap: 6px; }
          .scorecard-details { grid-template-columns: 1fr; }
          .scorecard-marks-highlight { flex-direction: column; text-align: center; }

          /* Calendar mobile optimization: prevent any horizontal blowout / Saturday clipping */
          .portal-section-card { padding: 14px 8px !important; margin-bottom: 16px !important; }
          .parent-calendar-container { padding: 10px 5px !important; border-radius: 8px !important; }
          .cal-week-grid, .cal-days-grid { gap: 3px !important; }
          .cal-cell { min-height: 48px !important; padding: 3px 2px !important; border-radius: 5px !important; }
          .cell-day-number { font-size: 0.68rem !important; }
          .today-pill { width: 16px !important; height: 16px !important; font-size: 0.6rem !important; }
          .today-badge { display: none !important; }
          .status-pill-present .status-text,
          .status-pill-absent .status-text,
          .status-pill-holiday .status-text { display: none !important; }
          .status-pill-present,
          .status-pill-absent,
          .status-pill-holiday { padding: 1px 2px !important; justify-content: center !important; }
          .status-icon { font-size: 0.65rem !important; line-height: 1 !important; }
          .cal-current-month-heading { font-size: 0.95rem !important; min-width: 110px !important; }
          .cal-nav-btn { width: 28px !important; height: 28px !important; }
          .cal-today-btn { padding: 3px 8px !important; font-size: 0.65rem !important; }
          .cal-legend-bar { gap: 8px 12px !important; font-size: 0.66rem !important; }
        }
      `}</style>
    </div>
  );
}

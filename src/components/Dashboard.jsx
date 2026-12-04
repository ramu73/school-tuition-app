import React, { useState } from 'react';
import { 
  Users, 
  CheckCircle, 
  IndianRupee, 
  AlertCircle, 
  ArrowUpRight, 
  Calendar, 
  UserPlus, 
  Receipt, 
  Clock, 
  BookOpen, 
  MessageSquare, 
  Bell, 
  AlertTriangle, 
  Award,
  Edit3,
  X,
  Check,
  Megaphone,
  UserCheck,
  Sparkles
} from 'lucide-react';
import HayagrivaLogo from './HayagrivaLogo';
import DeclareHolidayModal from './DeclareHolidayModal';
import { calculateStudentFeeCycle, generateFeeReminderWhatsAppUrl, computeFinancialSummary } from '../lib/feeCycle';
import { getLocalDateStr } from '../lib/storage';
import { USER_ROLES } from '../lib/auth';

function getDayOrdinal(day) {
  const n = Number(day);
  if (!n) return `${day}`;
  const j = n % 10, k = n % 100;
  if (j === 1 && k !== 11) return `${n}st`;
  if (j === 2 && k !== 12) return `${n}nd`;
  if (j === 3 && k !== 13) return `${n}rd`;
  return `${n}th`;
}

export default function Dashboard({ 
  data, 
  currentUser,
  onSaveData,
  setActiveTab, 
  setSelectedClassFilter, 
  setAttendanceViewMode,
  onOpenAdmitModal, 
  onOpenFeeCollectModal,
  onOpenInquiries,
  inquiriesCount = 0
}) {
  const { students = [], batches = [], fees = [], attendance = [], classes = [], exams = [], receipts = [] } = data;
  const isTeacher = currentUser?.role === USER_ROLES.TEACHER;
  const assignedBatchIds = Array.isArray(currentUser?.assignedBatchIds) 
    ? currentUser.assignedBatchIds.map(String) 
    : [];
  const assignedStudentIds = Array.isArray(currentUser?.assignedStudentIds) 
    ? currentUser.assignedStudentIds.map(String) 
    : [];

  const accessibleBatches = isTeacher
    ? batches.filter(b => {
        const inBatch = assignedBatchIds.includes(String(b.id));
        const hasAssignedStudent = assignedStudentIds.length > 0 && 
          students.some(s => assignedStudentIds.includes(String(s.id)) && String(s.batchId) === String(b.id));
        return inBatch || hasAssignedStudent;
      })
    : batches;

  const accessibleStudents = isTeacher
    ? students.filter(s => {
        const inBatch = s.batchId && assignedBatchIds.includes(String(s.batchId));
        const directStudent = assignedStudentIds.includes(String(s.id));
        return inBatch || directStudent;
      })
    : students;

  // State for Editing Standard Class Fees
  const [editFeesModalOpen, setEditFeesModalOpen] = useState(false);
  const [feeFormValues, setFeeFormValues] = useState({});
  const [feeSaveSuccess, setFeeSaveSuccess] = useState(false);

  // State for Declaring Holiday / Teacher Leave
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);

  const handleOpenEditFees = () => {
    const vals = {};
    classes.forEach(c => {
      vals[c.code] = c.defaultFee;
    });
    setFeeFormValues(vals);
    setEditFeesModalOpen(true);
  };

  const handleSaveClassFees = (e) => {
    e.preventDefault();
    const updatedClasses = classes.map(cls => ({
      ...cls,
      defaultFee: Number(feeFormValues[cls.code]) !== undefined && !isNaN(Number(feeFormValues[cls.code]))
        ? Number(feeFormValues[cls.code])
        : cls.defaultFee
    }));

    if (onSaveData) {
      onSaveData({
        ...data,
        classes: updatedClasses
      });
    }

    setFeeSaveSuccess(true);
    setTimeout(() => {
      setFeeSaveSuccess(false);
      setEditFeesModalOpen(false);
    }, 1200);
  };

  // 1. Calculations
  const activeStudents = accessibleStudents.filter(s => (s.status || 'ACTIVE') === 'ACTIVE');
  const inactiveStudents = accessibleStudents.filter(s => s.status === 'INACTIVE');
  const totalStudents = activeStudents.length;
  const inactiveStudentsCount = inactiveStudents.length;

  // Today's attendance (scoped to teacher's active students if teacher)
  const todayDateObj = new Date();
  const isTodaySunday = todayDateObj.getDay() === 0;
  const todayStr = getLocalDateStr(todayDateObj);
  const todayHolidayRec = attendance.find(a => a.date === todayStr && (a.status === 'HOLIDAY' || a.status === 'NO_CLASS'));
  const isTodayHoliday = Boolean(todayHolidayRec);
  const todayHolidayTitle = todayHolidayRec?.remarks || 'Tuition Holiday';

  const activeStudentIdSet = new Set(activeStudents.map(s => String(s.id)));
  const todayAttendance = attendance.filter(a => {
    if (a.date !== todayStr) return false;
    return activeStudentIdSet.has(String(a.studentId));
  });
  const todayAbsentees = todayAttendance.filter(a => a.status === 'ABSENT');
  const todayAbsenteesCount = todayAbsentees.length;
  const hasTodayRollCall = todayAttendance.some(a => a.status === 'PRESENT' || a.status === 'ABSENT' || a.status === 'LATE');
  const explicitPresentCount = todayAttendance.filter(a => a.status === 'PRESENT' || a.status === 'LATE').length;
  // On working days, enrolled students default to Present unless marked Absent
  const presentCount = isTodaySunday
    ? explicitPresentCount
    : (hasTodayRollCall ? Math.max(0, totalStudents - todayAbsenteesCount) : 0);
  const attendanceRate = isTodaySunday
    ? (todayAttendance.length > 0 ? Math.round((explicitPresentCount / todayAttendance.length) * 100) : 0)
    : (hasTodayRollCall && totalStudents > 0 ? Math.round((presentCount / totalStudents) * 100) : 0);

  // Universal Financial Summary (Admin Only)
  const currentMonth = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const financialSummary = isTeacher 
    ? { monthlyBilled: 0, monthlyCollected: 0, monthlyPending: 0, collectionRate: 0, allTimeCollected: 0, studentFeeCycles: [], dueOrOverdue: [], defaultersCount: 0 }
    : computeFinancialSummary(activeStudents, fees, receipts);

  const {
    monthlyBilled: totalMonthlyBilled,
    monthlyCollected: totalCollected,
    monthlyPending: totalPending,
    collectionRate,
    studentFeeCycles,
    dueOrOverdue,
    defaultersCount
  } = financialSummary;

  // Class 1 to 10 distribution
  const classCounts = classes.map(cls => {
    const count = activeStudents.filter(s => s.classCode === cls.code).length;
    return {
      ...cls,
      count
    };
  });

  const maxStudentsInAnyClass = Math.max(...classCounts.map(c => c.count), 1);

  const handleClassCardClick = (classCode) => {
    setSelectedClassFilter(classCode);
    if (isTeacher) {
      setActiveTab('batches');
    } else {
      setActiveTab('students');
    }
  };

  return (
    <div className="dashboard-wrapper">
      {/* Header Banner with Official Hayagriva Identity */}
      <div className="dashboard-hero">
        <div className="hero-branding-left">
          <div className="hero-logo-row">
            <HayagrivaLogo size={52} showText={false} showGlow={true} />
            <div>
              <div className="badge badge-class mb-1" style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', color: '#052B76', fontWeight: 700, letterSpacing: '0.12em' }}>
                LEARN • GROW • SUCCEED
              </div>
              <h1 className="hero-heading">
                <span className="brand-plaque hero-brand-plaque">
                  <span className="brand-name-hayagriva">HAYAGRIVA</span>
                  <span className="brand-name-tutorials">TUTORIALS</span>
                </span>
              </h1>
              <div className="hero-tagline-quote">"Building Strong Foundations for Brighter Futures"</div>
            </div>
          </div>

          <div className="maths-focus-banner mt-3">
            <div className="maths-focus-tag">★ SPECIAL FOCUS ON MATHEMATICS</div>
            <div className="maths-bullets">
              <span>● Strong Concepts</span>
              <span>● Smart Methods</span>
              <span>● Better Results</span>
            </div>
          </div>
        </div>

        <div className="hero-actions-right">
          <div className="contact-pills-box">
            <div className="contact-pill-item">
              <span>📞 9848266892 / 9849473251</span>
            </div>
            <div className="contact-pill-item">
              <span>📍 Yellareddyguda, Srinagar Colony, Hyderabad</span>
            </div>
          </div>

          <div className="hero-actions">
            {!isTeacher && (
              <button className="btn btn-primary" onClick={onOpenAdmitModal}>
                <UserPlus size={16} />
                <span>Admit Student</span>
              </button>
            )}
            <button className="btn btn-secondary" onClick={() => setActiveTab('attendance')}>
              <CheckCircle size={16} />
              <span>Roll Call</span>
            </button>
            {isTeacher ? (
              <button className="btn btn-success" onClick={() => setActiveTab('exams')}>
                <Award size={16} />
                <span>Enter Test Marks</span>
              </button>
            ) : (
              <button className="btn btn-success" onClick={onOpenFeeCollectModal}>
                <IndianRupee size={16} />
                <span>Collect Fee</span>
              </button>
            )}
            <button className="btn btn-warning" onClick={() => setActiveTab('notifications')} title="Broadcast custom message or notices to students/parents">
              <Megaphone size={16} />
              <span>Broadcast Notice</span>
            </button>
            <button 
              className={`btn ${isTodayHoliday ? 'btn-warning' : 'btn-secondary'}`}
              onClick={() => setHolidayModalOpen(true)}
              title={isTodayHoliday ? `Today is a declared holiday: ${todayHolidayTitle}. Click to manage or revert.` : "Declare today or upcoming date as tuition holiday / teacher personal leave"}
              style={isTodayHoliday ? { background: 'rgba(245, 158, 11, 0.25)', borderColor: 'rgba(245, 158, 11, 0.6)', color: '#FDE68A', fontWeight: 600 } : {}}
            >
              <span>🌴</span>
              <span>{isTodayHoliday ? 'Holiday Set (Edit)' : 'Declare Leave / Holiday'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Website Leads Notification Banner (Admin Only) */}
      {!isTeacher && inquiriesCount > 0 && onOpenInquiries && (
        <div 
          className="glass-card mb-4 cursor-pointer hover:border-amber/60 transition-all" 
          onClick={onOpenInquiries}
          style={{ 
            padding: '14px 20px', 
            background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.12) 0%, rgba(239, 68, 68, 0.08) 100%)', 
            borderColor: 'rgba(245, 158, 11, 0.35)', 
            borderRadius: 'var(--radius-lg)' 
          }}
        >
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div style={{ background: 'rgba(245, 158, 11, 0.2)', padding: '8px', borderRadius: '10px' }}>
                <Sparkles size={22} className="text-amber animate-pulse" />
              </div>
              <div>
                <div className="font-bold text-white text-sm flex items-center gap-2">
                  <span>{inquiriesCount} New Website Lead{inquiriesCount > 1 ? 's' : ''} Received!</span>
                  <span className="badge badge-danger text-3xs font-extrabold font-mono">ACTION REQUIRED</span>
                </div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Prospective student demo class bookings or faculty inquiries are waiting for your response.
                </div>
              </div>
            </div>
            <button 
              type="button" 
              className="btn btn-warning btn-sm flex items-center gap-1.5"
              onClick={(e) => {
                e.stopPropagation();
                onOpenInquiries();
              }}
            >
              <span>View &amp; Contact Leads ({inquiriesCount})</span>
              <ArrowUpRight size={14} />
            </button>
          </div>
        </div>
      )}

      {isTeacher && (
        <div className="teacher-scope-banner glass-card mb-4" style={{ padding: '12px 18px', background: 'rgba(16, 185, 129, 0.08)', borderColor: 'rgba(16, 185, 129, 0.25)', borderRadius: 'var(--radius-lg)' }}>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <UserCheck size={20} className="text-emerald" />
              <div>
                <div className="font-semibold text-white text-sm">
                  Faculty Portal — Assigned Teaching Batches ({accessibleBatches.length}):
                </div>
                <div className="text-xs text-slate-300 mt-0.5">
                  {accessibleBatches.length > 0 
                    ? accessibleBatches.map(b => `${b.name} (${b.timing})`).join(' • ')
                    : 'No batches currently assigned. Please ask Admin to assign your batches in Settings.'}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <button className="btn btn-secondary btn-sm" onClick={() => setActiveTab('batches')}>
                <span>View Timetable</span>
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => setActiveTab('attendance')}>
                <span>Take Roll Call</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5 Pillars We Offer Strip */}
      <div className="we-offer-strip glass-card">
        <span className="offer-title-pill">WE OFFER</span>
        <div className="offer-items-grid">
          <div className="offer-item">
            <BookOpen size={16} className="text-emerald" />
            <span>One Day One Subject</span>
          </div>
          <div className="offer-item">
            <CheckCircle size={16} className="text-primary" />
            <span>Weekly Tests</span>
          </div>
          <div className="offer-item">
            <Users size={16} className="text-sky" />
            <span>Homework Support</span>
          </div>
          <div className="offer-item">
            <Clock size={16} className="text-amber" />
            <span>CCTV Camera Facility</span>
          </div>
          <div className="offer-item">
            <Award size={16} className="text-rose" />
            <span>Concept-Based Learning</span>
          </div>
        </div>
      </div>

      {/* Top 4 KPI Metrics */}
      <div className="kpi-grid">
        {/* KPI 1: Active Students */}
        <div className="glass-card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Active Students (Class 1–10)</span>
            <div className="kpi-icon-pill icon-indigo">
              <Users size={20} />
            </div>
          </div>
          <div className="kpi-value">{totalStudents}</div>
          <div className="kpi-footer flex items-center justify-between">
            <span className="kpi-tag tag-success">{totalStudents} Active</span>
            {inactiveStudentsCount > 0 ? (
              <span 
                className="kpi-tag tag-warning"
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  setSelectedClassFilter('ALL');
                  setActiveTab('students');
                }}
                title="Click to view Inactive / Paused students"
              >
                {inactiveStudentsCount} Inactive (Paused)
              </span>
            ) : (
              <span className="kpi-note">Across primary, middle & high</span>
            )}
          </div>
        </div>

        {/* KPI 2: Today's Attendance */}
        <div 
          className="glass-card kpi-card clickable-kpi-card"
          onClick={() => {
            if (setAttendanceViewMode) setAttendanceViewMode('all-absentees');
            setActiveTab('attendance');
          }}
          style={{ cursor: 'pointer' }}
          title="Click to view All Absentees Register across all classes"
        >
          <div className="kpi-top">
            <span className="kpi-label">Today's Attendance</span>
            <div className={`kpi-icon-pill ${todayAbsenteesCount > 0 ? 'icon-rose' : 'icon-emerald'}`}>
              <CheckCircle size={20} />
            </div>
          </div>
          <div className="kpi-value">
            {isTodayHoliday ? (
              <span style={{ fontSize: '1.2rem', color: '#FBBF24' }}>Holiday</span>
            ) : isTodaySunday && todayAttendance.length === 0 ? (
              <span style={{ fontSize: '1.25rem', color: '#A5B4FC' }}>Sunday Off</span>
            ) : todayAttendance.length > 0 ? (
              `${attendanceRate}%`
            ) : (
              'Not Marked'
            )}
          </div>
          <div className="kpi-footer">
            {isTodayHoliday ? (
              <span className="kpi-tag tag-warning" style={{ background: 'rgba(245, 158, 11, 0.2)', color: '#FBBF24', border: '1px solid rgba(245, 158, 11, 0.4)', fontWeight: 600 }}>
                🌴 {todayHolidayTitle}
              </span>
            ) : isTodaySunday && todayAttendance.length === 0 ? (
              <span className="kpi-tag tag-sky">🌴 Weekly Holiday</span>
            ) : (
              <span className="kpi-tag tag-success">{presentCount} Present</span>
            )}
            {isTodayHoliday ? (
              <button 
                type="button" 
                className="btn btn-xs btn-warning ml-auto"
                style={{ fontSize: '0.72rem', padding: '2px 8px', fontWeight: 600 }}
                onClick={(e) => {
                  e.stopPropagation();
                  setHolidayModalOpen(true);
                }}
                title="Edit holiday reason or revert back to working day"
              >
                Manage Holiday
              </button>
            ) : isTodaySunday && todayAttendance.length > 0 ? (
              <span className="kpi-tag tag-success" style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#34D399', fontWeight: 600 }}>
                ⚡ Extra Class
              </span>
            ) : todayAbsenteesCount > 0 ? (
              <span className="kpi-tag tag-danger" style={{ background: 'rgba(244, 63, 94, 0.2)', color: '#FB7185', border: '1px solid rgba(244, 63, 94, 0.4)', fontWeight: 600 }}>
                🚨 {todayAbsenteesCount} Absent Today →
              </span>
            ) : isTodaySunday ? (
              <span className="kpi-note">Conduct Extra Class →</span>
            ) : (
              <button
                type="button"
                className="btn btn-xs btn-secondary ml-auto hover:text-amber"
                style={{ fontSize: '0.72rem', padding: '2px 8px', borderColor: 'rgba(245, 158, 11, 0.35)', color: '#FDE68A' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setHolidayModalOpen(true);
                }}
                title="Declare tuition holiday or teacher personal leave for today"
              >
                🌴 Declare Leave
              </button>
            )}
          </div>
        </div>

        {/* KPI 3 & 4: Teacher vs Admin View */}
        {isTeacher ? (
          <>
            {/* Teacher KPI 3: Active Batches */}
            <div className="glass-card kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Active Batches</span>
                <div className="kpi-icon-pill icon-sky">
                  <Clock size={20} />
                </div>
              </div>
              <div className="kpi-value">{accessibleBatches.length}</div>
              <div className="kpi-footer">
                <span className="kpi-tag tag-sky">Assigned Batches</span>
                <span className="kpi-note" onClick={() => setActiveTab('batches')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>
                  View timetable
                </span>
              </div>
            </div>

            {/* Teacher KPI 4: Weekly Tests / Exams */}
            <div className="glass-card kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Tests & Assessments</span>
                <div className="kpi-icon-pill icon-rose">
                  <Award size={20} />
                </div>
              </div>
              <div className="kpi-value">{exams.length}</div>
              <div className="kpi-footer">
                <span className="kpi-tag tag-success">Active Tests</span>
                <span className="kpi-note" onClick={() => setActiveTab('exams')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>
                  Scorecards
                </span>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Admin KPI 3: Fee Collected */}
            <div className="glass-card kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Fees Collected (This Month)</span>
                <div className="kpi-icon-pill icon-sky">
                  <IndianRupee size={20} />
                </div>
              </div>
              <div className="kpi-value">₹{totalCollected.toLocaleString('en-IN')}</div>
              <div className="kpi-footer">
                <span className="kpi-tag tag-sky">{currentMonth}</span>
                <span className="kpi-note">Via Cash, UPI & GPay</span>
              </div>
            </div>

            {/* Admin KPI 4: Pending Dues */}
            <div className="glass-card kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Pending Dues</span>
                <div className="kpi-icon-pill icon-rose">
                  <AlertCircle size={20} />
                </div>
              </div>
              <div className="kpi-value" style={{ color: '#FB7185' }}>
                ₹{totalPending.toLocaleString('en-IN')}
              </div>
              <div className="kpi-footer">
                <span className="kpi-tag tag-danger">{defaultersCount} Students Due</span>
                <span className="kpi-note" onClick={() => setActiveTab('fees')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>
                  View ledger
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Joining Date Fee Due Alerts Banner (Strictly Admin Only) */}
      {!isTeacher && dueOrOverdue.length > 0 && (
        <div className="glass-card fee-cycle-alert-banner">
          <div className="alert-banner-header">
            <div className="flex items-center gap-3">
              <div className="banner-icon-badge">
                <Bell size={18} className="text-amber pulse-anim" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="card-title text-base" style={{ margin: 0 }}>
                    Fees Due Based on Joining Date
                  </h2>
                  <span className="badge badge-warning text-3xs font-mono font-bold">
                    {dueOrOverdue.length} Action Needed
                  </span>
                </div>
                <p className="text-3xs text-muted mt-0.5">
                  Monthly fee cycles recur on the same day students joined. Click below to notify parents on WhatsApp directly.
                </p>
              </div>
            </div>
            <button 
              className="btn btn-secondary btn-sm"
              onClick={() => setActiveTab('fees')}
            >
              <span>View All Reminders</span>
              <ArrowUpRight size={14} />
            </button>
          </div>

          <div className="cycle-alerts-grid">
            {dueOrOverdue.slice(0, 4).map(item => {
              const whatsappUrl = generateFeeReminderWhatsAppUrl(item, 'HAYAGRIVA TUTORIALS');
              const rawClassName = classes.find(c => c.code === item.classCode)?.name || item.classCode;
              const className = (rawClassName || '').replace(/\s*\(SSC\/CBSE\)/gi, '').trim();
              const cycleOrdinal = getDayOrdinal(item.cycleDay);
              const initials = (item.studentName || 'S')
                .split(' ')
                .map(n => n[0])
                .filter(Boolean)
                .slice(0, 2)
                .join('')
                .toUpperCase();

              return (
                <div key={item.studentId} className="cycle-alert-card">
                  {/* Left: Avatar + Details */}
                  <div className="cycle-card-left">
                    <div className="cycle-avatar-badge" title={item.studentName}>
                      {initials}
                    </div>
                    <div className="cycle-student-details">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="cycle-student-title">{item.studentName}</span>
                        {item.cycleStatus === 'OVERDUE' ? (
                          <span className="badge badge-danger text-3xs font-mono font-bold">
                            {Math.abs(item.daysDiff)}d Overdue
                          </span>
                        ) : item.cycleStatus === 'DUE_TODAY' ? (
                          <span className="badge badge-warning text-3xs font-mono font-bold">
                            Due Today
                          </span>
                        ) : (
                          <span className="badge badge-warning text-3xs font-mono">
                            Due ({cycleOrdinal})
                          </span>
                        )}
                      </div>
                      <div className="cycle-meta-sub">
                        <span>{className}</span>
                        <span className="cycle-sep">•</span>
                        <span>Cycle: <strong>{cycleOrdinal} of month</strong></span>
                        {item.parentPhone && (
                          <>
                            <span className="cycle-sep">•</span>
                            <span className="font-mono text-muted">📱 {item.parentPhone}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Balance + Action */}
                  <div className="cycle-card-right">
                    <div className="cycle-balance-block">
                      <span className="cycle-balance-lbl">Balance Due</span>
                      <span className="cycle-balance-val text-rose font-bold font-mono">
                        ₹{Number(item.balance || 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <a 
                      href={whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-whatsapp-pill"
                      title={`Send WhatsApp fee reminder to ${item.parentName || item.studentName} (${item.parentPhone})`}
                    >
                      <MessageSquare size={13} />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>

        </div>
      )}

      {/* Main Grid: Class 1 to 10 Distribution + Today's Schedule */}
      <div className="dashboard-split-grid">
        {/* Left: Class 1 to 10 Enrollment Visualizer */}
        <div className="glass-card class-distribution-card">
          <div className="card-header-flex">
            <div>
              <h2 className="card-title">Enrolled Students (Class 1 to X)</h2>
              <p className="card-subtitle">Click on any class to view roster • Click fee rate to change amount</p>
            </div>
            <div className="flex items-center gap-2">
              {!isTeacher && (
                <button 
                  type="button"
                  className="btn btn-secondary btn-sm edit-fees-btn"
                  onClick={handleOpenEditFees}
                  title="Change Monthly Tuition Fee Rates for Classes 1 to 10"
                >
                  <Edit3 size={13} />
                  <span>Edit Fees</span>
                </button>
              )}
              <button 
                className="btn btn-secondary btn-sm"
                onClick={() => { 
                  setSelectedClassFilter('ALL'); 
                  setActiveTab(isTeacher ? 'batches' : 'students'); 
                }}
              >
                <span>{isTeacher ? 'View Batches' : 'View All'}</span>
                <ArrowUpRight size={14} />
              </button>
            </div>
          </div>

          <div className="classes-bar-grid">
            {classCounts.map((cls) => {
              const fillPercentage = Math.round((cls.count / maxStudentsInAnyClass) * 100);
              return (
                <div 
                  key={cls.code} 
                  className="class-bar-row"
                  onClick={() => handleClassCardClick(cls.code)}
                >
                  <div className="class-label-meta">
                    <span className="class-name">{(cls.name || '').replace(/\s*\(SSC\/CBSE\)/gi, '').trim()}</span>
                    <span className="class-category-badge">{cls.category}</span>
                  </div>
                  <div className="class-bar-track">
                    <div 
                      className="class-bar-fill" 
                      style={{ width: `${Math.max(fillPercentage, 12)}%` }}
                    >
                      <span className="class-count-inside">{cls.count}</span>
                    </div>
                  </div>
                  {!isTeacher ? (
                    <div 
                      className="class-fee-rate clickable-fee-rate"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEditFees();
                      }}
                      title="Click to edit class monthly tuition fee"
                    >
                      <span>₹{cls.defaultFee}/mo</span>
                      <Edit3 size={11} className="fee-edit-hint-icon" />
                    </div>
                  ) : (
                    <div className="class-fee-rate text-xs text-muted">
                      {cls.category}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Today's Batches & Schedule */}
        <div className="glass-card today-batches-card">
          <div className="card-header-flex">
            <div>
              <h2 className="card-title">Today's Batches</h2>
              <p className="card-subtitle">{accessibleBatches.length} scheduled time slots</p>
            </div>
            <button 
              className="btn btn-secondary btn-sm"
              onClick={() => setActiveTab('batches')}
            >
              <span>Timetable</span>
              <Clock size={14} />
            </button>
          </div>

          <div className="batches-mini-list">
            {accessibleBatches.slice(0, 5).map((b) => {
              const enrolledInBatch = activeStudents.filter(s => Number(s.batchId) === Number(b.id)).length;
              return (
                <div key={b.id} className="batch-mini-item">
                  <div className="batch-time-box">
                    <Clock size={15} />
                    <span>{b.timing.split('-')[0]}</span>
                  </div>
                  <div className="batch-info-box">
                    <div className="batch-item-title">{b.name}</div>
                    <div className="batch-item-meta">
                      <span>{b.tutor}</span> • <span className="text-emerald">{b.room}</span>
                    </div>
                  </div>
                  <div className="batch-capacity-badge">
                    {enrolledInBatch}/{b.capacity} Students
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Notice Banner */}
          <div className="quick-tip-box mt-4">
            <BookOpen size={18} className="tip-icon" />
            <div>
              <strong>Class 10 Board Alert:</strong> Morning & Evening revision batches are active. Weekly mock tests are scheduled for Sunday.
            </div>
          </div>
        </div>
      </div>

      {/* Edit Class Fee Structure Modal (Admin Only) */}
      {editFeesModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content edit-fees-modal">
            <div className="modal-header">
              <div className="flex items-center gap-2">
                <IndianRupee size={22} className="text-emerald" />
                <div>
                  <h2 className="modal-title">Standard Tuition Fee Structure</h2>
                  <div className="text-xs text-muted">Set default monthly fee for Classes 1 to 10</div>
                </div>
              </div>
              <button 
                type="button" 
                className="close-btn" 
                onClick={() => setEditFeesModalOpen(false)}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveClassFees} className="mt-4">
              <div className="settings-notice mb-3">
                <strong>Standard Monthly Fees:</strong> These amounts appear on the Dashboard and automatically populate the monthly fee field when admitting new students in each class.
              </div>

              {feeSaveSuccess && (
                <div className="connection-alert alert-success mb-3">
                  <Check size={16} />
                  <span>Fee rates updated successfully!</span>
                </div>
              )}

              <div className="class-fee-inputs-grid">
                {classes.map(cls => (
                  <div key={cls.code} className="class-fee-input-card">
                    <div className="fee-card-meta">
                      <span className="font-bold text-sm text-white">{(cls.name || '').replace(/\s*\(SSC\/CBSE\)/gi, '').trim()}</span>
                      <span className="badge badge-class text-xs">{cls.category}</span>
                    </div>
                    <div className="fee-input-wrap">
                      <span className="currency-prefix">₹</span>
                      <input 
                        type="number"
                        min="0"
                        step="50"
                        required
                        className="form-input font-mono"
                        value={feeFormValues[cls.code] ?? cls.defaultFee}
                        onChange={(e) => setFeeFormValues({
                          ...feeFormValues,
                          [cls.code]: e.target.value
                        })}
                      />
                      <span className="month-suffix">/mo</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="modal-actions-flex mt-4">
                <button 
                  type="button" 
                  className="btn btn-secondary" 
                  onClick={() => setEditFeesModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  <Check size={16} />
                  <span>Save Fee Rates</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Declare Holiday / Teacher Personal Leave Modal */}
      {holidayModalOpen && (
        <DeclareHolidayModal
          isOpen={holidayModalOpen}
          onClose={() => setHolidayModalOpen(false)}
          initialDate={todayStr}
          initialReason={isTodayHoliday ? todayHolidayTitle : ''}
          students={students}
          attendance={attendance}
          announcements={data?.announcements || []}
          currentUser={currentUser}
          onSaveData={({ attendance: updatedAtt, announcements: updatedAnn }) => {
            if (typeof onSaveData === 'function') {
              onSaveData({
                ...data,
                attendance: updatedAtt,
                announcements: updatedAnn
              });
            }
          }}
        />
      )}

      <style>{`
        .dashboard-wrapper {
          display: flex;
          flex-direction: column;
          gap: 24px;
        }
        .dashboard-hero {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 24px;
          padding: 24px 28px;
          background: linear-gradient(135deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.9) 100%);
          border: 1px solid var(--border-subtle);
          border-radius: var(--radius-lg);
          backdrop-filter: blur(12px);
        }
        .hero-branding-left {
          display: flex;
          flex-direction: column;
          flex: 1 1 auto;
          max-width: 580px;
        }
        .hero-logo-row {
          display: flex;
          align-items: center;
          gap: 16px;
        }
        .hero-heading {
          font-size: 1.85rem;
          font-weight: 800;
          letter-spacing: 0.02em;
          line-height: 1.15;
          margin-bottom: 4px;
        }
        .hero-brand-plaque {
          padding: 4px 14px;
          border-radius: 10px;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
        }
        .hero-brand-plaque .brand-name-hayagriva {
          font-size: 1.65rem;
        }
        .hero-brand-plaque .brand-name-tutorials {
          font-size: 1.4rem;
        }
        .hero-tagline-quote {
          font-size: 0.84rem;
          color: #34D399;
          font-style: italic;
          font-weight: 600;
        }
        .maths-focus-banner {
          background: rgba(13, 34, 74, 0.75);
          border: 1px solid rgba(245, 166, 35, 0.4);
          border-radius: var(--radius-md);
          padding: 10px 16px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .maths-focus-tag {
          color: #F5A623;
          font-weight: 800;
          font-size: 0.825rem;
          letter-spacing: 0.06em;
        }
        .maths-bullets {
          display: flex;
          gap: 16px;
          font-size: 0.775rem;
          color: #E2E8F0;
          font-weight: 600;
          flex-wrap: wrap;
        }
        .hero-actions-right {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 14px;
          flex: 0 0 auto;
        }
        .contact-pills-box {
          display: flex;
          flex-direction: row;
          align-items: center;
          justify-content: flex-end;
          gap: 8px;
          flex-wrap: wrap;
          font-size: 0.75rem;
          color: #94A3B8;
        }
        .contact-pill-item {
          background: rgba(255, 255, 255, 0.05);
          padding: 4px 10px;
          border-radius: var(--radius-full);
          border: 1px solid var(--border-subtle);
          white-space: nowrap;
        }

        /* 5 Pillars We Offer Strip */
        .we-offer-strip {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 14px 20px;
          background: linear-gradient(90deg, rgba(13, 34, 74, 0.9) 0%, rgba(30, 130, 56, 0.2) 100%);
          border: 1px solid rgba(30, 130, 56, 0.35);
          flex-wrap: wrap;
        }
        .offer-title-pill {
          background: #1E8238;
          color: white;
          font-size: 0.75rem;
          font-weight: 800;
          letter-spacing: 0.1em;
          padding: 4px 12px;
          border-radius: var(--radius-full);
          white-space: nowrap;
        }
        .offer-items-grid {
          display: flex;
          align-items: center;
          gap: 20px;
          flex-wrap: wrap;
          flex: 1;
        }
        .offer-item {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.8125rem;
          font-weight: 600;
          color: #F1F5F9;
        }
        .hero-actions {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
        }
        .kpi-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
          gap: 20px;
        }
        .kpi-card {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .kpi-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .kpi-label {
          font-size: 0.8125rem;
          font-weight: 600;
          color: var(--text-secondary);
        }
        .kpi-icon-pill {
          width: 38px;
          height: 38px;
          border-radius: var(--radius-md);
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .icon-indigo { background: rgba(99, 102, 241, 0.15); color: #818CF8; }
        .icon-emerald { background: rgba(16, 185, 129, 0.15); color: #34D399; }
        .icon-sky { background: rgba(14, 165, 233, 0.15); color: #38BDF8; }
        .icon-rose { background: rgba(244, 63, 94, 0.15); color: #FB7185; }

        .kpi-value {
          font-family: var(--font-heading);
          font-size: 2rem;
          font-weight: 800;
          color: var(--text-primary);
          line-height: 1.1;
        }
        .kpi-footer {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.775rem;
        }
        .kpi-tag {
          padding: 2px 8px;
          border-radius: var(--radius-full);
          font-weight: 600;
        }
        .tag-success { background: rgba(16, 185, 129, 0.15); color: #34D399; }
        .tag-sky { background: rgba(14, 165, 233, 0.15); color: #38BDF8; }
        .tag-danger { background: rgba(244, 63, 94, 0.15); color: #FB7185; }
        .kpi-note { color: var(--text-muted); }

        .dashboard-split-grid {
          display: grid;
          grid-template-columns: 1.2fr 1fr;
          gap: 24px;
        }
        @media (max-width: 1024px) {
          .dashboard-split-grid { grid-template-columns: 1fr; }
        }
        .card-header-flex {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 20px;
        }
        .card-title {
          font-size: 1.15rem;
          font-weight: 700;
        }
        .card-subtitle {
          font-size: 0.8125rem;
          color: var(--text-secondary);
        }

        .classes-bar-grid {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .class-bar-row {
          display: grid;
          grid-template-columns: 140px 1fr 90px;
          align-items: center;
          gap: 14px;
          padding: 8px 12px;
          border-radius: var(--radius-md);
          background: var(--bg-subtle);
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .class-bar-row:hover {
          background: rgba(255, 255, 255, 0.08);
          transform: translateX(4px);
        }
        .class-label-meta {
          display: flex;
          flex-direction: column;
        }
        .class-name {
          font-weight: 600;
          font-size: 0.875rem;
        }
        .class-category-badge {
          font-size: 0.675rem;
          color: var(--text-muted);
        }
        .class-bar-track {
          height: 20px;
          background: rgba(0, 0, 0, 0.3);
          border-radius: var(--radius-sm);
          overflow: hidden;
        }
        .class-bar-fill {
          height: 100%;
          background: linear-gradient(90deg, var(--primary-600) 0%, #818CF8 100%);
          border-radius: var(--radius-sm);
          display: flex;
          align-items: center;
          justify-content: flex-end;
          padding-right: 8px;
          transition: width 0.6s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .class-count-inside {
          font-size: 0.725rem;
          font-weight: 700;
          color: white;
        }
        .class-fee-rate {
          font-size: 0.8125rem;
          color: #34D399;
          font-weight: 600;
          text-align: right;
        }

        .batches-mini-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .batch-mini-item {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 12px;
          border-radius: var(--radius-md);
          background: var(--bg-subtle);
          border: 1px solid var(--border-subtle);
        }
        .batch-time-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 6px 10px;
          background: rgba(99, 102, 241, 0.15);
          color: #A5B4FC;
          border-radius: var(--radius-sm);
          font-size: 0.725rem;
          font-weight: 600;
          white-space: nowrap;
        }
        .batch-info-box {
          flex: 1;
        }
        .batch-item-title {
          font-weight: 600;
          font-size: 0.875rem;
        }
        .batch-item-meta {
          font-size: 0.775rem;
          color: var(--text-secondary);
        }
        .batch-capacity-badge {
          font-size: 0.75rem;
          font-weight: 600;
          padding: 4px 10px;
          background: var(--bg-surface);
          border-radius: var(--radius-full);
          border: 1px solid var(--border-subtle);
          color: var(--text-secondary);
        }

        .quick-tip-box {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          padding: 14px;
          background: rgba(99, 102, 241, 0.08);
          border: 1px dashed rgba(99, 102, 241, 0.3);
          border-radius: var(--radius-md);
          font-size: 0.8125rem;
          color: #C7D2FE;
        }
        .tip-icon {
          color: #818CF8;
          flex-shrink: 0;
          margin-top: 2px;
        }

        .fee-cycle-alert-banner {
          background: linear-gradient(135deg, rgba(30, 41, 59, 0.8) 0%, rgba(15, 23, 42, 0.9) 100%);
          border: 1px solid rgba(245, 158, 11, 0.35);
          padding: 20px 24px;
        }
        .alert-banner-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 6px;
        }
        .banner-icon-badge {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          background: rgba(245, 158, 11, 0.15);
          border: 1px solid rgba(245, 158, 11, 0.3);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .text-amber { color: #FBBF24; }
        .pulse-anim {
          animation: bellPulse 2s infinite ease-in-out;
        }
        @keyframes bellPulse {
          0%, 100% { transform: rotate(0deg); }
          15% { transform: rotate(14deg); }
          30% { transform: rotate(-14deg); }
          45% { transform: rotate(8deg); }
          60% { transform: rotate(-8deg); }
          75% { transform: rotate(0deg); }
        }
        .cycle-alerts-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 12px;
          margin-top: 14px;
        }
        .cycle-alert-card {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          padding: 12px 16px;
          background: rgba(15, 23, 42, 0.65);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: var(--radius-md);
          transition: all 0.2s ease;
        }
        .cycle-alert-card:hover {
          background: rgba(30, 41, 59, 0.75);
          border-color: rgba(245, 158, 11, 0.35);
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
        }
        .cycle-card-left {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
          flex: 1;
        }
        .cycle-avatar-badge {
          width: 38px;
          height: 38px;
          border-radius: 10px;
          background: linear-gradient(135deg, rgba(99, 102, 241, 0.25) 0%, rgba(168, 85, 247, 0.35) 100%);
          border: 1px solid rgba(168, 85, 247, 0.3);
          color: #E0E7FF;
          font-weight: 700;
          font-size: 0.8rem;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          letter-spacing: 0.02em;
        }
        .cycle-student-details {
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 0;
        }
        .cycle-student-title {
          font-weight: 600;
          font-size: 0.875rem;
          color: #F8FAFC;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .cycle-meta-sub {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.72rem;
          color: var(--text-secondary);
          flex-wrap: wrap;
        }
        .cycle-sep {
          color: rgba(255, 255, 255, 0.25);
          font-size: 0.7rem;
        }
        .cycle-card-right {
          display: flex;
          align-items: center;
          gap: 14px;
          flex-shrink: 0;
        }
        .cycle-balance-block {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 1px;
        }
        .cycle-balance-lbl {
          font-size: 0.62rem;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: var(--text-muted);
        }
        .cycle-balance-val {
          font-size: 0.95rem;
          color: #FB7185;
          letter-spacing: -0.01em;
        }
        .btn-whatsapp-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 13px;
          background: linear-gradient(135deg, #10B981 0%, #059669 100%);
          color: #FFFFFF;
          font-size: 0.75rem;
          font-weight: 600;
          border-radius: 8px;
          text-decoration: none;
          transition: all 0.2s ease;
          box-shadow: 0 2px 6px rgba(16, 185, 129, 0.25);
          border: 1px solid rgba(255, 255, 255, 0.15);
        }
        .btn-whatsapp-pill:hover {
          background: linear-gradient(135deg, #059669 0%, #047857 100%);
          color: #FFFFFF;
          box-shadow: 0 4px 12px rgba(16, 185, 129, 0.4);
          transform: translateY(-1px);
        }

        .edit-fees-btn {
          gap: 6px;
        }
        .clickable-fee-rate {
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 2px 6px;
          border-radius: var(--radius-sm);
          transition: all 0.2s ease;
        }
        .clickable-fee-rate:hover {
          background: rgba(16, 185, 129, 0.15);
          text-decoration: underline;
        }
        .fee-edit-hint-icon {
          opacity: 0.6;
          transition: opacity 0.2s;
        }
        .clickable-fee-rate:hover .fee-edit-hint-icon {
          opacity: 1;
        }
        .edit-fees-modal {
          max-width: 620px;
        }
        .class-fee-inputs-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
          gap: 12px;
          max-height: 52vh;
          overflow-y: auto;
          padding-right: 4px;
        }
        .class-fee-input-card {
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid var(--border-subtle);
          border-radius: var(--radius-md);
          padding: 10px 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .fee-card-meta {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .fee-input-wrap {
          display: flex;
          align-items: center;
          gap: 4px;
          max-width: 120px;
        }
        .currency-prefix {
          font-weight: 700;
          color: #34D399;
          font-size: 0.9rem;
        }
        .month-suffix {
          font-size: 0.725rem;
          color: var(--text-muted);
        }
        .fee-input-wrap .form-input {
          padding: 6px 8px;
          font-size: 0.875rem;
          text-align: right;
        }

        /* Mobile & Tablet Responsive Layout */
        @media (max-width: 1024px) {
          .dashboard-hero {
            padding: 20px 18px;
            flex-direction: column;
            align-items: stretch;
            gap: 16px;
          }
          .hero-branding-left {
            max-width: 100%;
          }
          .hero-actions-right {
            align-items: stretch;
            width: 100%;
            gap: 12px;
          }
          .contact-pills-box {
            justify-content: flex-start;
          }
          .hero-actions {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 8px;
            width: 100%;
          }
          .hero-actions .btn {
            padding: 8px 10px;
            font-size: 0.8rem;
            justify-content: center;
          }
        }
        @media (max-width: 900px) {
          .cycle-alerts-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 640px) {
          .dashboard-hero {
            padding: 16px 14px;
            gap: 14px;
            width: 100%;
            box-sizing: border-box;
          }
          .hero-branding-left {
            width: 100%;
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
          }
          .hero-logo-row {
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
            gap: 8px;
            width: 100%;
          }
          .hero-logo-row > div {
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
            width: 100%;
          }
          .hero-logo-row .hayagriva-emblem-badge {
            width: 48px !important;
            height: 48px !important;
            min-width: 48px !important;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4) !important;
          }
          .hero-heading {
            margin: 4px 0 !important;
            display: flex;
            justify-content: center;
            width: 100%;
          }
          .hero-brand-plaque {
            padding: 4px 12px !important;
            border-radius: 8px !important;
            box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3) !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 6px !important;
          }
          .hero-brand-plaque .brand-name-hayagriva {
            font-size: 1.25rem !important;
            letter-spacing: 0.03em !important;
          }
          .hero-brand-plaque .brand-name-tutorials {
            font-size: 1.05rem !important;
            letter-spacing: 0.05em !important;
          }
          .hero-tagline-quote {
            font-size: 0.78rem !important;
            line-height: 1.35 !important;
            text-align: center;
            margin-top: 3px;
          }
          .maths-focus-banner {
            padding: 10px 14px;
            width: 100%;
            box-sizing: border-box;
            background: rgba(13, 34, 74, 0.85);
            border: 1px solid rgba(245, 166, 35, 0.45);
            border-radius: var(--radius-md);
            text-align: center;
            margin-top: 10px !important;
          }
          .maths-focus-tag {
            font-size: 0.8rem;
            letter-spacing: 0.06em;
            color: #FBBF24;
            font-weight: 800;
            text-align: center;
          }
          .maths-bullets {
            display: flex;
            flex-direction: row;
            justify-content: center;
            gap: 12px;
            font-size: 0.74rem;
            color: #E2E8F0;
            flex-wrap: wrap;
            margin-top: 4px;
          }
          .hero-actions-right {
            width: 100%;
            gap: 10px;
          }
          .contact-pills-box {
            display: flex;
            flex-direction: column;
            align-items: stretch;
            gap: 6px;
            width: 100%;
          }
          .contact-pill-item {
            width: 100%;
            font-size: 0.74rem;
            font-weight: 600;
            color: #F1F5F9;
            background: rgba(30, 41, 59, 0.7);
            border: 1px solid rgba(255, 255, 255, 0.12);
            padding: 7px 10px;
            border-radius: var(--radius-md);
            text-align: center;
            box-sizing: border-box;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .hero-actions {
            display: grid !important;
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 8px !important;
            width: 100% !important;
          }
          .hero-actions .btn {
            padding: 10px 8px !important;
            font-size: 0.8125rem !important;
            font-weight: 600 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 6px !important;
            border-radius: 10px !important;
          }
          .we-offer-strip {
            padding: 12px 14px;
            border-radius: var(--radius-md);
            flex-direction: column;
            align-items: center;
            gap: 10px;
          }
          .offer-title-pill {
            align-self: center;
            font-size: 0.74rem;
            padding: 4px 14px;
          }
          .offer-items-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px 12px;
            width: 100%;
          }
          .offer-item {
            font-size: 0.76rem;
            color: #E2E8F0;
            display: flex;
            align-items: center;
            gap: 6px;
          }
          .kpi-grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 10px;
          }
          .kpi-card {
            padding: 14px 12px;
            gap: 8px;
          }
          .kpi-value {
            font-size: 1.5rem;
          }
          .fee-cycle-alert-banner {
            padding: 14px 12px;
          }
          .cycle-alerts-grid {
            grid-template-columns: 1fr;
            gap: 10px;
          }
          .cycle-alert-card {
            flex-direction: column;
            align-items: stretch;
            gap: 10px;
            padding: 12px;
          }
          .cycle-card-right {
            justify-content: space-between;
            align-items: center;
            padding-top: 8px;
            border-top: 1px solid rgba(255, 255, 255, 0.07);
          }
          .cycle-balance-block {
            align-items: flex-start;
          }
          .btn-whatsapp-pill {
            padding: 6px 12px;
          }
          .class-bar-row {
            grid-template-columns: 95px 1fr 65px;
            gap: 8px;
            padding: 8px;
          }
          .class-name {
            font-size: 0.8rem;
          }
          .class-fee-rate {
            font-size: 0.75rem;
          }
          .batch-mini-item {
            flex-direction: column;
            align-items: stretch;
            gap: 8px;
          }
          .batch-time-box {
            align-self: flex-start;
          }
        }

        @media (max-width: 380px) {
          .hero-brand-plaque .brand-name-hayagriva {
            font-size: 1.1rem !important;
          }
          .hero-brand-plaque .brand-name-tutorials {
            font-size: 0.92rem !important;
          }
          .maths-bullets {
            flex-direction: column;
            align-items: center;
            gap: 3px;
          }
          .offer-items-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}

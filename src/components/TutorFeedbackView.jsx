import React, { useState, useMemo, useEffect } from 'react';
import {
  Sparkles,
  Search,
  CheckCircle2,
  Clock,
  Calendar,
  BookOpen,
  UserCheck,
  Filter
} from 'lucide-react';
import { USER_ROLES } from '../lib/auth';
import { logger } from '../lib/logger';
import { findStudentFeedback, upsertTutorFeedbackList } from '../lib/storage';
import TutorFeedbackModal from './TutorFeedbackModal';

export default function TutorFeedbackView({ data = {}, currentUser, onSaveData }) {
  const {
    students = [],
    batches = [],
    classes = [],
    tutorFeedback = [],
    marks = [],
    attendance = [],
    exams = []
  } = data;

  const isTeacher = currentUser?.role === USER_ROLES.TEACHER;
  const assignedBatchIds = Array.isArray(currentUser?.assignedBatchIds)
    ? currentUser.assignedBatchIds.map(String)
    : [];
  const assignedStudentIds = Array.isArray(currentUser?.assignedStudentIds)
    ? currentUser.assignedStudentIds.map(String)
    : [];

  // Strictly scope batches & students to assigned batch(es) when logged in as Tutor
  const accessibleBatches = useMemo(() => {
    if (!isTeacher) return batches;
    return batches.filter(b => {
      const inBatch = assignedBatchIds.includes(String(b.id));
      const hasAssignedStudent =
        assignedStudentIds.length > 0 &&
        students.some(
          s => assignedStudentIds.includes(String(s.id)) && String(s.batchId) === String(b.id)
        );
      return inBatch || hasAssignedStudent;
    });
  }, [isTeacher, batches, students, assignedBatchIds, assignedStudentIds]);

  const accessibleStudents = useMemo(() => {
    const activeOnly = students.filter(s => {
      const st = String(s.status || 'ACTIVE').toUpperCase();
      return st !== 'INACTIVE' && st !== 'DISABLED' && st !== 'DELETED';
    });
    if (!isTeacher) return activeOnly;
    return activeOnly.filter(s => {
      const inBatch = s.batchId && assignedBatchIds.includes(String(s.batchId));
      const directStudent = assignedStudentIds.includes(String(s.id));
      return inBatch || directStudent;
    });
  }, [isTeacher, students, assignedBatchIds, assignedStudentIds]);

  const [selectedBatchId, setSelectedBatchId] = useState(() =>
    accessibleBatches[0]?.id ? String(accessibleBatches[0].id) : ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'FILED' | 'PENDING'
  const [feedbackStudent, setFeedbackStudent] = useState(null);
  const [saveToast, setSaveToast] = useState(null);

  useEffect(() => {
    if (accessibleBatches.length > 0) {
      const valid = accessibleBatches.some(b => String(b.id) === String(selectedBatchId));
      if (!valid) {
        setSelectedBatchId(String(accessibleBatches[0].id));
      }
    } else if (selectedBatchId !== '') {
      setSelectedBatchId('');
    }
  }, [accessibleBatches, selectedBatchId]);

  const currentMonthYear = new Date().toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric'
  });

  const filteredStudents = useMemo(() => {
    return accessibleStudents.filter(s => {
      if (selectedBatchId && String(s.batchId) !== String(selectedBatchId)) return false;
      if (statusFilter !== 'ALL') {
        const fb = findStudentFeedback(tutorFeedback, s.id, currentMonthYear);
        const isCurrentMonthFiled = Boolean(fb && fb.monthYear === currentMonthYear);
        if (statusFilter === 'FILED' && !isCurrentMonthFiled) return false;
        if (statusFilter === 'PENDING' && isCurrentMonthFiled) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchName = (s.name || '').toLowerCase().includes(q);
        const matchAdm = (s.admissionNo || '').toLowerCase().includes(q);
        return matchName || matchAdm;
      }
      return true;
    });
  }, [accessibleStudents, selectedBatchId, statusFilter, searchQuery, tutorFeedback, currentMonthYear]);

  const getStudentAttendanceRate = (studentId) => {
    const stdAtt = attendance.filter(a => Number(a.studentId) === Number(studentId));
    if (stdAtt.length === 0) return 92;
    const pres = stdAtt.filter(a => a.status === 'PRESENT' || a.status === 'LATE').length;
    return Math.round((pres / stdAtt.length) * 100);
  };

  const getStudentLatestMarks = (studentId) => {
    return marks
      .filter(m => Number(m.studentId) === Number(studentId))
      .map(m => {
        const ex = exams.find(e => String(e.id) === String(m.examId));
        return {
          ...m,
          totalMarks: ex?.totalMarks || 50,
          examTitle: ex?.title || m.examTitle || 'Test',
          subject: m.subject || ex?.subject || 'General',
          date: ex?.date || m.date || ''
        };
      })
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  };

  const handleSaveStudentFeedback = (newFb) => {
    if (!feedbackStudent) return;
    onSaveData((prevData) => ({
      ...prevData,
      tutorFeedback: upsertTutorFeedbackList(prevData?.tutorFeedback || [], newFb)
    }));

    logger.action(
      currentUser,
      'UPDATE_TUTOR_FEEDBACK',
      `Saved ${newFb.monthYear} evaluation for ${feedbackStudent.name}`,
      { studentId: feedbackStudent.id, monthYear: newFb.monthYear }
    );

    setSaveToast(`Feedback saved for ${feedbackStudent.name}`);
    setTimeout(() => setSaveToast(null), 3000);
    setFeedbackStudent(null);
  };

  const batchScopedStudents = selectedBatchId
    ? accessibleStudents.filter(s => String(s.batchId) === String(selectedBatchId))
    : accessibleStudents;
  const filedCount = batchScopedStudents.filter(s =>
    tutorFeedback.some(f => Number(f.studentId) === Number(s.id) && f.monthYear === currentMonthYear)
  ).length;
  const pendingCount = Math.max(0, batchScopedStudents.length - filedCount);

  return (
    <div className="tutor-feedback-page">
      {isTeacher && (
        <div
          className="teacher-scope-banner glass-card mb-3"
          style={{
            padding: '10px 14px',
            background: 'rgba(16, 185, 129, 0.08)',
            borderColor: 'rgba(16, 185, 129, 0.25)'
          }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <UserCheck size={16} className="text-emerald flex-shrink-0" />
            <span className="font-semibold text-white text-xs">
              Assigned Batch Feedback Only:
            </span>
            <span className="text-xs text-muted">
              {accessibleBatches.length > 0
                ? `Showing ${accessibleBatches.length} assigned ${accessibleBatches.length === 1 ? 'batch' : 'batches'} (${accessibleStudents.length} active students). Personal details are hidden.`
                : 'No batches assigned to your account yet. Please contact Administrator.'}
            </span>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="glass-card p-4 mb-4 flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <Sparkles size={22} className="text-amber" />
            <span>Monthly Tutor Feedback</span>
          </h1>
          <p className="page-subtitle mb-0">
            Evaluate students in your assigned batch for <strong>{currentMonthYear}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {saveToast && (
            <span className="badge badge-success text-xs font-semibold">
              ✓ {saveToast}
            </span>
          )}
          <span className="badge badge-success font-mono text-xs">
            ✓ Filed: {filedCount}
          </span>
          <span className="badge badge-warning font-mono text-xs">
            Pending: {pendingCount}
          </span>
        </div>
      </div>

      {/* Filters & Assigned Batch Picker */}
      <div className="glass-card p-4 mb-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-secondary">
              <Calendar size={14} className="text-primary" />
              <span>Batch:</span>
            </div>
            {accessibleBatches.length === 0 ? (
              <span className="text-xs text-amber">No Assigned Batches</span>
            ) : (
              <select
                className="form-select font-semibold"
                style={{ width: 'auto', minWidth: '220px' }}
                value={selectedBatchId}
                onChange={(e) => setSelectedBatchId(e.target.value)}
              >
                {!isTeacher && (
                  <option value="">All Batches ({batches.length})</option>
                )}
                {isTeacher && accessibleBatches.length > 1 && (
                  <option value="">All My Assigned Batches ({accessibleBatches.length})</option>
                )}
                {accessibleBatches.map(b => {
                  const count = accessibleStudents.filter(s => String(s.batchId) === String(b.id)).length;
                  return (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.timing}) — {count} Students
                    </option>
                  );
                })}
              </select>
            )}

            <div className="flex items-center gap-1.5 ml-2">
              <Filter size={13} className="text-muted" />
              {['ALL', 'PENDING', 'FILED'].map(f => (
                <button
                  key={f}
                  type="button"
                  className={`btn btn-xs ${statusFilter === f ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setStatusFilter(f)}
                >
                  {f === 'ALL' ? 'All' : f === 'PENDING' ? 'Pending' : 'Filed'}
                </button>
              ))}
            </div>
          </div>

          <div className="search-box-wrapper" style={{ minWidth: '220px' }}>
            <Search size={15} className="search-icon" />
            <input
              type="text"
              className="search-input"
              placeholder="Search student name or roll no..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Students Table (Zero Personal Info: Name, Class, Batch, Attendance, Latest Test, Feedback Action) */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Roll No</th>
              <th>Student Name</th>
              <th>Class</th>
              <th>Batch</th>
              <th>Attendance</th>
              <th>Latest Test</th>
              <th>{currentMonthYear} Feedback</th>
              <th style={{ textAlign: 'center' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {accessibleBatches.length === 0 && isTeacher ? (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                  No batch is currently assigned to your account. Please ask the Administrator to assign your batch in Settings.
                </td>
              </tr>
            ) : filteredStudents.length === 0 ? (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                  No active students found in this batch filter.
                </td>
              </tr>
            ) : (
              filteredStudents.map(student => {
                const sClass = classes.find(c => c.code === student.classCode);
                const sBatch = batches.find(b => String(b.id) === String(student.batchId));
                const existingFb = findStudentFeedback(tutorFeedback, student.id, currentMonthYear);
                const isFiledThisMonth = Boolean(existingFb && existingFb.monthYear === currentMonthYear);
                const attRate = getStudentAttendanceRate(student.id);
                const stdMarks = getStudentLatestMarks(student.id);
                const latest = stdMarks[0];
                const latestPct = latest && latest.marksObtained !== 'AB' && !isNaN(Number(latest.marksObtained))
                  ? `${Math.round((Number(latest.marksObtained) / (Number(latest.totalMarks) || 50)) * 100)}%`
                  : '—';

                return (
                  <tr key={student.id}>
                    <td className="font-mono text-xs text-muted">{student.admissionNo || '—'}</td>
                    <td className="font-semibold text-white">{student.name}</td>
                    <td>
                      <span className="badge badge-class">
                        {(sClass?.name || student.classCode || '').replace(/\s*\(SSC\/CBSE\)/gi, '').trim()}
                      </span>
                    </td>
                    <td className="text-xs text-secondary">{sBatch?.name || 'Unassigned'}</td>
                    <td className="font-mono text-xs text-emerald font-bold">{attRate}%</td>
                    <td className="font-mono text-xs text-primary font-bold">
                      {latestPct !== '—' ? (
                        <span>
                          {latestPct} <span className="text-muted font-normal">({latest?.subject})</span>
                        </span>
                      ) : (
                        <span className="text-muted font-normal">No test yet</span>
                      )}
                    </td>
                    <td>
                      {isFiledThisMonth ? (
                        <span className="badge badge-success text-xs" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <CheckCircle2 size={12} />
                          <span>Filed</span>
                        </span>
                      ) : (
                        <div className="flex flex-col gap-1" style={{ alignItems: 'flex-start' }}>
                          <span className="badge badge-warning text-xs" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Clock size={12} />
                            <span>Pending</span>
                          </span>
                          {existingFb?.monthYear && (
                            <span className="text-3xs text-muted">Last: {existingFb.monthYear}</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${isFiledThisMonth ? 'btn-secondary' : 'btn-primary'}`}
                        onClick={() => setFeedbackStudent(student)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                      >
                        <Sparkles size={13} />
                        <span>{isFiledThisMonth ? 'Update Feedback' : 'Give Feedback'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* 3-Tap Tutor Feedback Modal */}
      {feedbackStudent && (
        <TutorFeedbackModal
          student={feedbackStudent}
          existingFeedback={findStudentFeedback(tutorFeedback, feedbackStudent.id, currentMonthYear)}
          studentMarks={getStudentLatestMarks(feedbackStudent.id)}
          attendanceRate={getStudentAttendanceRate(feedbackStudent.id)}
          classes={classes}
          currentUser={currentUser}
          onSaveFeedback={handleSaveStudentFeedback}
          onClose={() => setFeedbackStudent(null)}
        />
      )}
    </div>
  );
}

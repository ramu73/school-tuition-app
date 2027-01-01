import React, { useState, useEffect } from 'react';
import { 
  Users, 
  Search, 
  UserPlus, 
  Phone, 
  MessageSquare, 
  School, 
  Eye, 
  Edit, 
  Trash2, 
  CheckCircle, 
  Filter,
  X,
  IndianRupee,
  Award,
  AlertCircle,
  Sparkles,
  PauseCircle,
  PlayCircle,
  Clock,
  Calendar,
  Download,
  ExternalLink
} from 'lucide-react';
import { generateNextId, getLocalDateStr, findStudentFeedback, upsertTutorFeedbackList } from '../lib/storage';
import { USER_ROLES } from '../lib/auth';
import { logger, LOG_CATEGORIES } from '../lib/logger';
import { computeFinancialSummary } from '../lib/feeCycle';
import TutorFeedbackModal from './TutorFeedbackModal';

export default function Students({ 
  data, 
  onSaveData, 
  selectedClassFilter, 
  setSelectedClassFilter,
  admitModalOpen,
  setAdmitModalOpen,
  currentUser,
  prefilledStudentData = null,
  onPreviewParentPortal
}) {
  const { students = [], batches = [], classes = [], fees = [], exams = [], marks = [], tutorFeedback = [], attendance = [], receipts = [] } = data;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [editingStudent, setEditingStudent] = useState(null);
  const [feedbackStudent, setFeedbackStudent] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ACTIVE'); // 'ACTIVE', 'INACTIVE', 'ALL'
  const [deactivateModalStudent, setDeactivateModalStudent] = useState(null);
  const [deactivateReason, setDeactivateReason] = useState('Taking 2 months break / Temporary break');
  const [deleteConfirmStudent, setDeleteConfirmStudent] = useState(null);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [editingMarkExamId, setEditingMarkExamId] = useState(null);
  const [markDraft, setMarkDraft] = useState({ marksObtained: '', isAbsent: false, subject: '', remarks: '' });
  const [markSaveToast, setMarkSaveToast] = useState(null);
  const [selectedProfileExamMonth, setSelectedProfileExamMonth] = useState('ALL');

  const isAdmin = currentUser?.role === USER_ROLES.ADMIN;

  const [formErrors, setFormErrors] = useState({});

  const generateNextAdmissionNo = (existingStudents = []) => {
    let maxNum = 0;
    (existingStudents || []).forEach(s => {
      const match = (s.admissionNo || '').match(/HGT26-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    });
    const nextNum = maxNum > 0 ? maxNum + 1 : ((existingStudents || []).length + 1);
    return `HGT26-${String(nextNum).padStart(3, '0')}`;
  };

  // New Student Form State
  const [formData, setFormData] = useState({
    name: '',
    admissionNo: generateNextAdmissionNo(students),
    gender: 'Male',
    classCode: 'CLASS_1',
    batchId: '',
    school: '',
    parentName: '',
    parentPhone: '',
    monthlyFee: 500,
    status: 'ACTIVE',
    inactiveReason: '',
    admissionDate: new Date().toISOString().split('T')[0],
    address: ''
  });

  // If prefilledStudentData is provided (from lead inquiry direct admit)
  React.useEffect(() => {
    if (prefilledStudentData && admitModalOpen) {
      const classCode = prefilledStudentData.class_grade 
        ? `CLASS_${prefilledStudentData.class_grade}` 
        : 'CLASS_1';
      const matchedClass = classes.find(c => c.code === classCode);
      setFormData(prev => ({
        ...prev,
        name: prefilledStudentData.name || '',
        classCode,
        monthlyFee: matchedClass ? matchedClass.defaultFee : prev.monthlyFee,
        school: prefilledStudentData.school || '',
        parentName: prefilledStudentData.parent_name || '',
        parentPhone: prefilledStudentData.phone || '',
        address: prefilledStudentData.notes || ''
      }));
    }
  }, [prefilledStudentData, admitModalOpen]);

  const clearFieldError = (field) => {
    if (formErrors[field]) {
      setFormErrors(prev => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  // Handle Class change in Admission Form (auto-populate default fee)
  const handleFormClassChange = (e) => {
    const classCode = e.target.value;
    const matchedClass = classes.find(c => c.code === classCode);
    clearFieldError('classCode');
    setFormData(prev => ({
      ...prev,
      classCode,
      monthlyFee: matchedClass ? matchedClass.defaultFee : prev.monthlyFee
    }));
  };

  // Validate form fields
  const validateStudentForm = () => {
    const errors = {};
    if (!formData.name || !formData.name.trim() || formData.name.trim().length < 2) {
      errors.name = 'Full name is required (minimum 2 characters).';
    }
    if (!formData.admissionNo || !formData.admissionNo.trim()) {
      errors.admissionNo = 'Admission / Roll number is required.';
    } else {
      const trimmedAdm = formData.admissionNo.trim().toLowerCase();
      const duplicate = students.some(s => 
        (!editingStudent || s.id !== editingStudent.id) && 
        (s.admissionNo || '').toLowerCase() === trimmedAdm
      );
      if (duplicate) {
        errors.admissionNo = `Admission No "${formData.admissionNo.trim()}" is already assigned to another student.`;
      }
    }
    if (!formData.parentName || !formData.parentName.trim() || formData.parentName.trim().length < 2) {
      errors.parentName = 'Parent / Guardian name is required.';
    }
    const cleanPhone = (formData.parentPhone || '').replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length !== 10) {
      errors.parentPhone = 'Please enter a valid 10-digit mobile number (e.g. 9876543210).';
    }
    if (formData.monthlyFee === '' || isNaN(Number(formData.monthlyFee)) || Number(formData.monthlyFee) < 0) {
      errors.monthlyFee = 'Please enter a valid tuition fee (₹0 or greater).';
    }
    if (!formData.admissionDate) {
      errors.admissionDate = 'Admission date is required.';
    }
    return errors;
  };

  // Submit Admission
  const handleSaveStudent = (e) => {
    e.preventDefault();
    const errors = validateStudentForm();
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      logger.warn(LOG_CATEGORIES.VALIDATION, 'Student admission validation failed', { errors, formData });
      return;
    }
    setFormErrors({});

    if (editingStudent) {
      const prevStatus = editingStudent.status || 'ACTIVE';
      const newStatus = formData.status || 'ACTIVE';
      const statusChanged = prevStatus !== newStatus;
      const mFee = Number(formData.monthlyFee) || Number(editingStudent.monthlyFee) || 1000;
      const todayDateStr = new Date().toISOString().split('T')[0];

      // Update student
      const updatedStudents = students.map(s => 
        s.id === editingStudent.id 
          ? { 
              ...s, 
              ...formData, 
              monthlyFee: mFee, 
              status: newStatus,
              inactiveReason: newStatus === 'INACTIVE' ? (formData.inactiveReason || s.inactiveReason || 'Temporary Break / Discontinued') : null,
              inactiveDate: newStatus === 'INACTIVE' ? (s.inactiveDate || todayDateStr) : null
            }
          : s
      );

      // Synchronize current month fees if status changed
      let updatedFees = [...fees];
      if (statusChanged) {
        const currentMonthYear = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        const sId = Number(editingStudent.id);
        const feeIndex = updatedFees.findIndex(f => f.studentId === sId && f.monthYear === currentMonthYear);

        if (newStatus === 'INACTIVE') {
          // If inactive for this month: fee should NOT be charged for inactive month
          if (feeIndex >= 0) {
            const currentFee = updatedFees[feeIndex];
            const paid = Number(currentFee.amountPaid || 0);
            updatedFees[feeIndex] = {
              ...currentFee,
              amountDue: paid,
              balance: 0,
              status: paid > 0 ? 'PAID' : 'INACTIVE',
              remarks: formData.inactiveReason || 'Student Inactive / Paused this month'
            };
          } else {
            updatedFees.push({
              id: generateNextId(fees),
              studentId: sId,
              monthYear: currentMonthYear,
              amountDue: 0,
              amountPaid: 0,
              balance: 0,
              status: 'INACTIVE',
              remarks: formData.inactiveReason || 'Student Inactive / Paused this month'
            });
          }
        } else if (newStatus === 'ACTIVE') {
          // Reactivated: bill current month fee
          if (feeIndex >= 0) {
            const currentFee = updatedFees[feeIndex];
            const paid = Number(currentFee.amountPaid || 0);
            const balance = Math.max(0, mFee - paid);
            updatedFees[feeIndex] = {
              ...currentFee,
              amountDue: mFee,
              balance,
              status: balance === 0 ? 'PAID' : (paid > 0 ? 'PARTIAL' : 'PENDING'),
              remarks: 'Reactivated'
            };
          } else {
            updatedFees.push({
              id: generateNextId(fees),
              studentId: sId,
              monthYear: currentMonthYear,
              amountDue: mFee,
              amountPaid: 0,
              balance: mFee,
              status: 'PENDING',
              lastPaymentDate: null
            });
          }
        }
      }

      onSaveData({ ...data, students: updatedStudents, fees: updatedFees });
      logger.action(LOG_CATEGORIES.DATABASE, `Updated student details: ${formData.name}`, { id: editingStudent.id, admissionNo: formData.admissionNo, status: newStatus });
      setEditingStudent(null);
    } else {
      // Create new
      const newId = generateNextId(students);
      const newStudent = {
        id: newId,
        admissionNo: formData.admissionNo.trim(),
        name: formData.name.trim(),
        gender: formData.gender,
        classCode: formData.classCode,
        batchId: formData.batchId ? Number(formData.batchId) : null,
        school: formData.school ? formData.school.trim() : '',
        parentName: formData.parentName.trim(),
        parentPhone: formData.parentPhone.trim(),
        monthlyFee: Number(formData.monthlyFee) || 1000,
        status: formData.status || 'ACTIVE',
        inactiveReason: formData.status === 'INACTIVE' ? (formData.inactiveReason || 'Temporary Break / Discontinued') : null,
        admissionDate: formData.admissionDate || new Date().toISOString().split('T')[0]
      };

      // Also create current month fee record for this student if active
      const currentMonthYear = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const newFeeRecord = {
        id: generateNextId(fees),
        studentId: newId,
        monthYear: currentMonthYear,
        amountDue: newStudent.status === 'ACTIVE' ? newStudent.monthlyFee : 0,
        amountPaid: 0,
        balance: newStudent.status === 'ACTIVE' ? newStudent.monthlyFee : 0,
        status: newStudent.status === 'ACTIVE' ? 'PENDING' : 'INACTIVE',
        lastPaymentDate: null
      };

      onSaveData({
        ...data,
        students: [newStudent, ...students],
        fees: [...fees, newFeeRecord]
      });
      logger.action(LOG_CATEGORIES.DATABASE, `Admitted new student: ${newStudent.name} (${newStudent.admissionNo})`, { studentId: newId });
    }

    // Reset
    setFormData({
      name: '',
      admissionNo: `ADM-${Math.floor(1000 + Math.random() * 9000)}`,
      gender: 'Male',
      classCode: 'CLASS_10',
      batchId: '',
      school: '',
      parentName: '',
      parentPhone: '',
      monthlyFee: 1250,
      status: 'ACTIVE',
      inactiveReason: '',
      admissionDate: new Date().toISOString().split('T')[0],
      address: ''
    });
    setFormErrors({});
    setAdmitModalOpen(false);
  };

  // Direct toggle between ACTIVE and INACTIVE with automatic fee synchronization
  const handleToggleStudentStatus = (student, newStatus, reason = '') => {
    const sId = Number(student.id);
    const currentMonthYear = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const todayDateStr = new Date().toISOString().split('T')[0];

    const updatedStudents = students.map(s => {
      if (s.id === sId) {
        return {
          ...s,
          status: newStatus,
          inactiveReason: newStatus === 'INACTIVE' ? (reason || s.inactiveReason || 'Temporary Break / Discontinued') : null,
          inactiveDate: newStatus === 'INACTIVE' ? todayDateStr : null
        };
      }
      return s;
    });

    let updatedFees = [...fees];
    const feeIndex = updatedFees.findIndex(f => f.studentId === sId && f.monthYear === currentMonthYear);

    if (newStatus === 'INACTIVE') {
      // Inactive for this month: fee is NOT charged
      if (feeIndex >= 0) {
        const currentFee = updatedFees[feeIndex];
        const paid = Number(currentFee.amountPaid || 0);
        updatedFees[feeIndex] = {
          ...currentFee,
          amountDue: paid,
          balance: 0,
          status: paid > 0 ? 'PAID' : 'INACTIVE',
          remarks: reason || 'Student Inactive / Paused this month'
        };
      } else {
        updatedFees.push({
          id: generateNextId(fees),
          studentId: sId,
          monthYear: currentMonthYear,
          amountDue: 0,
          amountPaid: 0,
          balance: 0,
          status: 'INACTIVE',
          remarks: reason || 'Student Inactive / Paused this month'
        });
      }
    } else {
      // Reactivate to ACTIVE: resume billing
      const mFee = Number(student.monthlyFee || 1000);
      if (feeIndex >= 0) {
        const currentFee = updatedFees[feeIndex];
        const paid = Number(currentFee.amountPaid || 0);
        const balance = Math.max(0, mFee - paid);
        updatedFees[feeIndex] = {
          ...currentFee,
          amountDue: mFee,
          balance,
          status: balance === 0 ? 'PAID' : (paid > 0 ? 'PARTIAL' : 'PENDING'),
          remarks: 'Reactivated'
        };
      } else {
        updatedFees.push({
          id: generateNextId(fees),
          studentId: sId,
          monthYear: currentMonthYear,
          amountDue: mFee,
          amountPaid: 0,
          balance: mFee,
          status: 'PENDING',
          lastPaymentDate: null
        });
      }
    }

    onSaveData({
      ...data,
      students: updatedStudents,
      fees: updatedFees
    });

    logger.action(
      currentUser,
      newStatus === 'INACTIVE' ? 'PAUSE_STUDENT' : 'REACTIVATE_STUDENT',
      `${newStatus === 'INACTIVE' ? 'Marked Inactive (Paused)' : 'Reactivated'} student ${student.name} (${student.admissionNo}). Fees updated accordingly.`,
      { studentId: sId, reason, status: newStatus }
    );
  };

  const handleEditClick = (student) => {
    setEditingStudent(student);
    setFormData({
      name: student.name,
      admissionNo: student.admissionNo,
      gender: student.gender,
      classCode: student.classCode,
      batchId: student.batchId || '',
      school: student.school || '',
      parentName: student.parentName,
      parentPhone: student.parentPhone,
      monthlyFee: student.monthlyFee,
      status: student.status || 'ACTIVE',
      inactiveReason: student.inactiveReason || '',
      admissionDate: student.admissionDate || new Date().toISOString().split('T')[0],
      address: student.address || ''
    });
    setAdmitModalOpen(true);
  };

  const handleDeleteStudent = (id) => {
    const student = students.find(s => s.id === id);
    if (student) {
      setDeleteConfirmStudent(student);
    }
  };

  const handlePermanentDelete = (id) => {
    const filtered = students.filter(s => s.id !== id);
    onSaveData({ ...data, students: filtered });
    setDeleteConfirmStudent(null);
  };

  const handleOpenEditStudentMark = (exam, existingMark) => {
    setEditingMarkExamId(exam.id);
    const isAbs = Boolean(existingMark?.isAbsent || existingMark?.marksObtained === 'AB');
    setMarkDraft({
      marksObtained: isAbs ? '' : (existingMark?.marksObtained ?? ''),
      isAbsent: isAbs,
      subject: existingMark?.subject || exam.subject || 'Mathematics',
      remarks: existingMark?.remarks || ''
    });
  };

  const handleSaveStudentMark = (student, exam) => {
    if (!student || !exam) return;
    const total = Number(exam.totalMarks) || 50;
    const pass = Number(exam.passingMarks) || 18;
    const isAbs = Boolean(markDraft.isAbsent);
    let finalVal = '';

    if (isAbs) {
      finalVal = 'AB';
    } else {
      if (markDraft.marksObtained === '' || markDraft.marksObtained === null || markDraft.marksObtained === undefined) {
        return;
      }
      const num = Number(markDraft.marksObtained);
      if (isNaN(num)) return;
      finalVal = Math.max(0, Math.min(num, total));
    }

    const finalSubject = (markDraft.subject || exam.subject || 'Mathematics').trim();
    const autoRemark = isAbs ? 'Absent' : (Number(finalVal) >= pass ? 'Passed' : 'Needs improvement');
    const finalRemarks = (markDraft.remarks || '').trim() || autoRemark;

    onSaveData((prevData) => {
      const prevMarks = prevData?.marks || [];
      const existingIdx = prevMarks.findIndex(
        m => Number(m.examId) === Number(exam.id) && Number(m.studentId) === Number(student.id)
      );
      const updated = [...prevMarks];
      if (existingIdx >= 0) {
        updated[existingIdx] = {
          ...updated[existingIdx],
          subject: finalSubject,
          marksObtained: finalVal,
          isAbsent: isAbs,
          remarks: finalRemarks
        };
      } else {
        updated.push({
          id: generateNextId(updated),
          examId: exam.id,
          studentId: student.id,
          subject: finalSubject,
          marksObtained: finalVal,
          isAbsent: isAbs,
          remarks: finalRemarks
        });
      }
      return {
        ...prevData,
        marks: updated
      };
    });

    logger.action(
      currentUser,
      'UPDATE_STUDENT_MARK',
      `Updated ${exam.title} mark for ${student.name}: ${isAbs ? 'AB' : `${finalVal}/${total}`}`,
      { studentId: student.id, examId: exam.id, marksObtained: finalVal, isAbsent: isAbs }
    );

    setEditingMarkExamId(null);
    setMarkSaveToast(`Saved ${exam.title} marks ✓`);
    setTimeout(() => setMarkSaveToast(null), 2500);
  };

  const activeStudentsCount = students.filter(s => (s.status || 'ACTIVE') === 'ACTIVE').length;
  const inactiveStudentsCount = students.filter(s => s.status === 'INACTIVE').length;

  // Filter students
  const filteredStudents = students.filter(student => {
    // 0. Status filter
    if (statusFilter === 'ACTIVE' && student.status === 'INACTIVE') return false;
    if (statusFilter === 'INACTIVE' && (student.status || 'ACTIVE') !== 'INACTIVE') return false;

    // 1. Class filter
    if (selectedClassFilter !== 'ALL') {
      if (selectedClassFilter === 'PRIMARY') {
        const primaryCodes = ['CLASS_1', 'CLASS_2', 'CLASS_3', 'CLASS_4', 'CLASS_5'];
        if (!primaryCodes.includes(student.classCode)) return false;
      } else if (selectedClassFilter === 'MIDDLE') {
        const middleCodes = ['CLASS_6', 'CLASS_7', 'CLASS_8'];
        if (!middleCodes.includes(student.classCode)) return false;
      } else if (selectedClassFilter === 'HIGH') {
        const highCodes = ['CLASS_9', 'CLASS_10'];
        if (!highCodes.includes(student.classCode)) return false;
      } else if (student.classCode !== selectedClassFilter) {
        return false;
      }
    }

    // 2. Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = student.name.toLowerCase().includes(q);
      const matchRoll = student.admissionNo.toLowerCase().includes(q);
      const matchParent = student.parentName.toLowerCase().includes(q);
      const matchPhone = student.parentPhone.includes(q);
      const matchSchool = (student.school || '').toLowerCase().includes(q);
      return matchName || matchRoll || matchParent || matchPhone || matchSchool;
    }

    return true;
  }).sort((a, b) => {
    const aInact = a.status === 'INACTIVE' ? 1 : 0;
    const bInact = b.status === 'INACTIVE' ? 1 : 0;
    return aInact - bInact;
  });

  // Export currently filtered student list as Excel-compatible UTF-8 CSV
  const handleExportStudentsCSV = () => {
    if (!isAdmin || filteredStudents.length === 0) return;

    const escapeCsvField = (val) => {
      const str = String(val ?? '').replace(/\r?\n/g, ' ').trim();
      const safeStr = /^[=+\-@]/.test(str) ? `'${str}` : str;
      if (safeStr.includes(',') || safeStr.includes('"')) {
        return `"${safeStr.replace(/"/g, '""')}"`;
      }
      return safeStr;
    };

    const headers = ['Student Name', 'Parent Name', 'Class', 'Phone No', 'School'];
    const rows = filteredStudents.map(student => {
      const className = classes.find(c => c.code === student.classCode)?.name || student.classCode || '';
      return [
        escapeCsvField(student.name || ''),
        escapeCsvField(student.parentName || ''),
        escapeCsvField(className),
        escapeCsvField(student.parentPhone || ''),
        escapeCsvField(student.school || '')
      ].join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const filterTag = selectedClassFilter && selectedClassFilter !== 'ALL' ? `_${selectedClassFilter}` : '';
    link.href = url;
    link.download = `Students_List${filterTag}_${getLocalDateStr()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    logger.action(currentUser, 'EXPORT_STUDENTS', `Exported ${filteredStudents.length} students list to CSV`, {
      count: filteredStudents.length,
      classFilter: selectedClassFilter,
      statusFilter
    });

    setExportSuccess(true);
    setTimeout(() => setExportSuccess(false), 2500);
  };

  return (
    <div className="students-container">
      {/* Top Controls Header */}
      <div className="students-header">
        <div>
          <h1 className="page-title">Students Directory</h1>
          <p className="page-subtitle">Managing enrollments and admissions for Classes 1 to 10</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {isAdmin && (
            <button
              type="button"
              className={`btn ${exportSuccess ? 'btn-success' : 'btn-secondary'}`}
              onClick={handleExportStudentsCSV}
              disabled={filteredStudents.length === 0}
              title={`Export ${filteredStudents.length} student(s) with Name, Parent Name, Class, Phone No, and School as CSV/Excel`}
            >
              {exportSuccess ? <CheckCircle size={16} /> : <Download size={16} />}
              <span>{exportSuccess ? 'Exported CSV ✓' : `Export CSV (${filteredStudents.length})`}</span>
            </button>
          )}
          <button 
            className="btn btn-primary"
            onClick={() => {
              setEditingStudent(null);
              const defaultClass = selectedClassFilter && selectedClassFilter.startsWith('CLASS_') ? selectedClassFilter : 'CLASS_1';
              const matchedClass = classes.find(c => c.code === defaultClass);
              setFormData({
                name: '',
                admissionNo: generateNextAdmissionNo(students),
                gender: 'Male',
                classCode: defaultClass,
                batchId: '',
                school: '',
                parentName: '',
                parentPhone: '',
                monthlyFee: matchedClass?.defaultFee || 500,
                status: 'ACTIVE',
                inactiveReason: '',
                admissionDate: new Date().toISOString().split('T')[0],
                address: ''
              });
              setAdmitModalOpen(true);
            }}
          >
            <UserPlus size={16} />
            <span>Admit New Student</span>
          </button>
        </div>
      </div>

      {/* Filter Bar & Search */}
      <div className="glass-card filters-card">
        {/* Status Category Tabs: All, Active, Inactive */}
        <div className="status-filter-row mb-3 flex items-center justify-between gap-2 border-b pb-2.5" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button 
              className={`pill-btn ${statusFilter === 'ACTIVE' ? 'active' : ''}`}
              onClick={() => setStatusFilter('ACTIVE')}
              style={statusFilter === 'ACTIVE' ? { borderColor: '#10B981', color: '#10B981' } : {}}
            >
              <span className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: '#10B981' }}></span>
              Active ({activeStudentsCount})
            </button>
            <button 
              className={`pill-btn ${statusFilter === 'INACTIVE' ? 'active' : ''}`}
              onClick={() => setStatusFilter('INACTIVE')}
              style={statusFilter === 'INACTIVE' ? { borderColor: '#F59E0B', color: '#F59E0B' } : {}}
            >
              <span className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: '#F59E0B' }}></span>
              Inactive / Paused ({inactiveStudentsCount})
            </button>
            <button 
              className={`pill-btn ${statusFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setStatusFilter('ALL')}
            >
              All Students ({students.length})
            </button>
          </div>
          {inactiveStudentsCount > 0 && (
            <span className="text-3xs text-muted hidden sm:inline">
              ✓ Inactive students are preserved with ₹0 billed for inactive months.
            </span>
          )}
        </div>

        <div className="filters-flex">
          {/* Class Category Pills */}
          <div className="category-pills">
            <button 
              className={`pill-btn ${selectedClassFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setSelectedClassFilter('ALL')}
            >
              All Classes ({students.length})
            </button>
            <button 
              className={`pill-btn ${selectedClassFilter === 'PRIMARY' ? 'active' : ''}`}
              onClick={() => setSelectedClassFilter('PRIMARY')}
            >
              Primary (1–5)
            </button>
            <button 
              className={`pill-btn ${selectedClassFilter === 'MIDDLE' ? 'active' : ''}`}
              onClick={() => setSelectedClassFilter('MIDDLE')}
            >
              Middle (6–8)
            </button>
            <button 
              className={`pill-btn ${selectedClassFilter === 'HIGH' ? 'active' : ''}`}
              onClick={() => setSelectedClassFilter('HIGH')}
            >
              High School (9–10)
            </button>
          </div>

          {/* Specific Class Dropdown Selector */}
          <div className="specific-class-select">
            <select 
              className="form-select select-class-sm"
              value={selectedClassFilter.startsWith('CLASS_') ? selectedClassFilter : ''}
              onChange={(e) => setSelectedClassFilter(e.target.value || 'ALL')}
            >
              <option value="">Specific Standard (1 to 10)...</option>
              {classes.map(cls => (
                <option key={cls.code} value={cls.code}>{cls.name}</option>
              ))}
            </select>
          </div>

          {/* Search Box */}
          <div className="search-box-wrapper">
            <Search size={16} className="search-icon" />
            <input 
              type="text"
              placeholder="Search by student, roll no, parent phone, or school..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-input"
            />
            {searchQuery && (
              <button className="clear-search" onClick={() => setSearchQuery('')}>
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Students Data Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Adm. No</th>
              <th>Student Name</th>
              <th>Class / Standard</th>
              <th>Batch & Timing</th>
              <th>Parent & Contact</th>
              <th>School</th>
              <th>Monthly Fee</th>
              <th>Status</th>
              <th style={{ textAlign: 'center' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredStudents.length === 0 ? (
              <tr>
                <td colSpan="9" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                  No students found matching current filter criteria.
                </td>
              </tr>
            ) : (
              filteredStudents.map((student, idx) => {
                const isInactive = student.status === 'INACTIVE';
                const prevStudent = idx > 0 ? filteredStudents[idx - 1] : null;
                const showInactiveDivider =
                  statusFilter === 'ALL' &&
                  isInactive &&
                  (!prevStudent || prevStudent.status !== 'INACTIVE');
                const inactiveInListCount = showInactiveDivider
                  ? filteredStudents.filter(s => s.status === 'INACTIVE').length
                  : 0;
                const assignedBatch = batches.find(b => b.id === student.batchId);
                const className = classes.find(c => c.code === student.classCode)?.name || student.classCode;
                const whatsappUrl = `https://wa.me/91${student.parentPhone}?text=Dear%20Sir%2FMam,%20this%20is%20from%20HAYAGRIVA%20TUTORIALS%20regarding%20${encodeURIComponent(student.name)}.`;

                return (
                  <React.Fragment key={student.id}>
                    {showInactiveDivider && (
                      <tr className="inactive-section-divider-row">
                        <td colSpan="9">
                          <div className="inactive-section-divider-bar">
                            <span>⏸️ Paused / Inactive Students ({inactiveInListCount})</span>
                            <span className="text-3xs font-normal text-muted">Preserved with ₹0 monthly billing</span>
                          </div>
                        </td>
                      </tr>
                    )}
                    <tr className={isInactive ? 'row-student-inactive' : ''}>
                      <td>
                        <span className="font-mono text-xs text-muted">{student.admissionNo}</span>
                      </td>
                      <td>
                        <div className="student-name-cell">
                          <div className={`avatar-circle ${isInactive ? 'avatar-inactive' : ''}`}>
                            {student.name.charAt(0)}
                          </div>
                          <div>
                            <div className="student-name-text">{student.name}</div>
                            <span className="text-xs text-muted">{student.gender}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="badge badge-class">{className}</span>
                      </td>
                      <td>
                        {assignedBatch ? (
                          <div>
                            <div className="text-xs font-semibold">{assignedBatch.name}</div>
                            <div className="text-xs text-muted">{assignedBatch.timing}</div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted">{isInactive ? 'Paused' : 'Unassigned'}</span>
                        )}
                      </td>
                      <td>
                        <div>
                          <div className="text-xs font-semibold">{student.parentName}</div>
                          <div className="contact-links-flex">
                            <a href={`tel:${student.parentPhone}`} className="contact-icon-link" title="Call Parent">
                              <Phone size={12} />
                              <span>{student.parentPhone}</span>
                            </a>
                            <a href={whatsappUrl} target="_blank" rel="noreferrer" className="contact-icon-link whatsapp-link" title="WhatsApp Parent">
                              <MessageSquare size={12} />
                            </a>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="text-xs text-secondary">{student.school || '—'}</span>
                      </td>
                      <td>
                        {isInactive ? (
                          <div title="No monthly fee billed while inactive">
                            <span className="text-xs text-muted" style={{ textDecoration: 'line-through' }}>
                              ₹{student.monthlyFee}/mo
                            </span>
                            <div className="text-3xs text-amber-400">Paused</div>
                          </div>
                        ) : (
                          <span className="text-emerald font-semibold text-xs">
                            ₹{student.monthlyFee}/mo
                          </span>
                        )}
                      </td>
                      <td>
                        {isInactive ? (
                          <div>
                            <span 
                              className="badge badge-warning flex items-center gap-1"
                              title={student.inactiveReason ? `Reason: ${student.inactiveReason}` : 'Inactive / On Leave'}
                              style={{ background: 'rgba(245, 158, 11, 0.14)', color: '#FBBF24', border: '1px solid rgba(245, 158, 11, 0.3)' }}
                            >
                              <Clock size={11} />
                              <span>INACTIVE</span>
                            </span>
                            {student.inactiveReason && (
                              <div className="text-3xs text-muted mt-0.5" style={{ maxWidth: '130px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={student.inactiveReason}>
                                {student.inactiveReason}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="badge badge-success flex items-center gap-1">
                            <CheckCircle size={11} />
                            <span>ACTIVE</span>
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div className="action-buttons-flex">
                          {isInactive ? (
                            <button 
                              className="btn-icon" 
                              title="Reactivate Student (Resume enrollment & billing)"
                              style={{ color: '#10B981', borderColor: 'rgba(16, 185, 129, 0.35)' }}
                              onClick={() => {
                                if (window.confirm(`Reactivate ${student.name} (${student.admissionNo}) as Active? Current month tuition fee will be billed.`)) {
                                  handleToggleStudentStatus(student, 'ACTIVE');
                                }
                              }}
                            >
                              <PlayCircle size={15} />
                            </button>
                          ) : (
                            <button 
                              className="btn-icon" 
                              title="Pause / Mark Student Inactive (Preserves all records & skips fee for break)"
                              style={{ color: '#F59E0B', borderColor: 'rgba(245, 158, 11, 0.3)' }}
                              onClick={() => {
                                setDeactivateModalStudent(student);
                                setDeactivateReason('Taking 2 months break / Temporary break');
                              }}
                            >
                              <PauseCircle size={15} />
                            </button>
                          )}
                          {!isInactive && isAdmin && onPreviewParentPortal && (
                            <button
                              className="btn-icon"
                              title={`Open Parent Portal for ${student.name}`}
                              style={{ color: '#FBBF24', borderColor: 'rgba(251, 191, 36, 0.35)' }}
                              onClick={() => onPreviewParentPortal(student)}
                            >
                              <ExternalLink size={15} />
                            </button>
                          )}
                          {!isInactive && (
                            <button 
                              className="btn-icon" 
                              title="3-Tap Monthly Feedback & Goal"
                              style={{ color: '#F59E0B' }}
                              onClick={() => setFeedbackStudent(student)}
                            >
                              <Sparkles size={15} />
                            </button>
                          )}
                          <button 
                            className="btn-icon" 
                            title="View Profile & Ledger"
                            onClick={() => { setSelectedStudent(student); setSelectedProfileExamMonth('ALL'); setEditingMarkExamId(null); }}
                          >
                            <Eye size={15} />
                          </button>
                          <button 
                            className="btn-icon" 
                            title="Edit Student"
                            onClick={() => handleEditClick(student)}
                          >
                            <Edit size={15} />
                          </button>
                          <button 
                            className="btn-icon btn-icon-danger" 
                            title="Remove Student"
                            onClick={() => handleDeleteStudent(student.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Admission / Edit Modal */}
      {admitModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h2 className="modal-title">
                {editingStudent ? 'Edit Student Details' : 'Student Admission (Class 1 to 10)'}
              </h2>
              <button className="close-btn" onClick={() => setAdmitModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="admission-form">
              {Object.keys(formErrors).length > 0 && (
                <div className="form-error-banner">
                  <AlertCircle size={16} className="text-rose flex-shrink-0" />
                  <div className="banner-text">
                    <strong>Please correct the following errors:</strong>
                    <ul className="banner-errors-list">
                      {Object.values(formErrors).map((msg, idx) => (
                        <li key={idx}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              <div className="form-grid-2">
                <div className="form-group">
                  <label className="form-label">Full Name *</label>
                  <input 
                    type="text" 
                    className={`form-input ${formErrors.name ? 'input-error' : ''}`}
                    placeholder="e.g. Aarav Sharma"
                    value={formData.name}
                    onChange={(e) => {
                      clearFieldError('name');
                      setFormData({ ...formData, name: e.target.value });
                    }}
                  />
                  {formErrors.name && (
                    <span className="field-error-text">
                      <AlertCircle size={12} /> {formErrors.name}
                    </span>
                  )}
                </div>
                <div className="form-group">
                  <label className="form-label">Admission / Roll No *</label>
                  <input 
                    type="text" 
                    className={`form-input ${formErrors.admissionNo ? 'input-error' : ''}`}
                    value={formData.admissionNo}
                    onChange={(e) => {
                      clearFieldError('admissionNo');
                      setFormData({ ...formData, admissionNo: e.target.value });
                    }}
                  />
                  {formErrors.admissionNo && (
                    <span className="field-error-text">
                      <AlertCircle size={12} /> {formErrors.admissionNo}
                    </span>
                  )}
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group">
                  <label className="form-label">Standard / Class *</label>
                  <select 
                    className="form-select" 
                    value={formData.classCode}
                    onChange={handleFormClassChange}
                  >
                    {classes.map(cls => (
                      <option key={cls.code} value={cls.code}>{cls.name} ({cls.category})</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Batch Slot</label>
                  <select 
                    className="form-select" 
                    value={formData.batchId}
                    onChange={(e) => {
                      clearFieldError('batchId');
                      setFormData({ ...formData, batchId: e.target.value });
                    }}
                  >
                    <option value="">Select a batch...</option>
                    {batches.map(b => (
                      <option key={b.id} value={b.id}>{b.name} ({b.timing})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group">
                  <label className="form-label">Gender</label>
                  <select 
                    className="form-select"
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Regular School Name</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    placeholder="e.g. St. Joseph's / DPS"
                    value={formData.school}
                    onChange={(e) => setFormData({ ...formData, school: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group">
                  <label className="form-label">Parent / Guardian Name *</label>
                  <input 
                    type="text" 
                    className={`form-input ${formErrors.parentName ? 'input-error' : ''}`}
                    placeholder="Father / Mother name"
                    value={formData.parentName}
                    onChange={(e) => {
                      clearFieldError('parentName');
                      setFormData({ ...formData, parentName: e.target.value });
                    }}
                  />
                  {formErrors.parentName && (
                    <span className="field-error-text">
                      <AlertCircle size={12} /> {formErrors.parentName}
                    </span>
                  )}
                </div>
                <div className="form-group">
                  <label className="form-label">Parent Phone (WhatsApp) *</label>
                  <input 
                    type="tel" 
                    className={`form-input ${formErrors.parentPhone ? 'input-error' : ''}`}
                    placeholder="10-digit mobile number (e.g. 9876543210)"
                    value={formData.parentPhone}
                    onChange={(e) => {
                      clearFieldError('parentPhone');
                      setFormData({ ...formData, parentPhone: e.target.value });
                    }}
                  />
                  {formErrors.parentPhone && (
                    <span className="field-error-text">
                      <AlertCircle size={12} /> {formErrors.parentPhone}
                    </span>
                  )}
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group">
                  <label className="form-label">Monthly Tuition Fee (₹) *</label>
                  <input 
                    type="number" 
                    className={`form-input ${formErrors.monthlyFee ? 'input-error' : ''}`}
                    value={formData.monthlyFee}
                    onChange={(e) => {
                      clearFieldError('monthlyFee');
                      setFormData({ ...formData, monthlyFee: e.target.value });
                    }}
                  />
                  {formErrors.monthlyFee && (
                    <span className="field-error-text">
                      <AlertCircle size={12} /> {formErrors.monthlyFee}
                    </span>
                  )}
                </div>

                <div className="form-group">
                  <label className="form-label">Admission / Joining Date *</label>
                  <input 
                    type="date" 
                    className={`form-input ${formErrors.admissionDate ? 'input-error' : ''}`}
                    value={formData.admissionDate}
                    onChange={(e) => {
                      clearFieldError('admissionDate');
                      setFormData({ ...formData, admissionDate: e.target.value });
                    }}
                  />
                  {formErrors.admissionDate && (
                    <span className="field-error-text">
                      <AlertCircle size={12} /> {formErrors.admissionDate}
                    </span>
                  )}
                  <span className="text-xs text-secondary mt-1">
                    🗓️ <strong>Fee Cycle:</strong> Due on {formData.admissionDate ? new Date(formData.admissionDate).getDate() : 1}th of every month
                  </span>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group">
                  <label className="form-label">Enrollment Status</label>
                  <select 
                    className="form-select"
                    value={formData.status || 'ACTIVE'}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  >
                    <option value="ACTIVE">Active (Enrolled & Billed)</option>
                    <option value="INACTIVE">Inactive (Paused / Taking Break - ₹0 Billed)</option>
                  </select>
                </div>
                {formData.status === 'INACTIVE' ? (
                  <div className="form-group">
                    <label className="form-label">Reason for Inactive / Break</label>
                    <input 
                      type="text"
                      className="form-input"
                      placeholder="e.g. Taking 2 months break, exam prep"
                      value={formData.inactiveReason || ''}
                      onChange={(e) => setFormData({ ...formData, inactiveReason: e.target.value })}
                    />
                  </div>
                ) : (
                  <div className="form-group">
                    <label className="form-label">Residential Address</label>
                    <input 
                      type="text"
                      className="form-input"
                      placeholder="City / Locality"
                      value={formData.address || ''}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    />
                  </div>
                )}
              </div>

              <div className="modal-actions-flex">
                <button type="button" className="btn btn-secondary" onClick={() => {
                  setFormErrors({});
                  setAdmitModalOpen(false);
                }}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingStudent ? 'Save Changes' : 'Confirm Admission'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Student Detail & Profile Modal */}
      {selectedStudent && (
        <div className="modal-overlay">
          <div className="modal-content profile-modal">
            <div className="modal-header">
              <h2 className="modal-title">Student Profile & Ledger</h2>
              <button className="close-btn" onClick={() => { setSelectedStudent(null); setEditingMarkExamId(null); setMarkSaveToast(null); setSelectedProfileExamMonth('ALL'); }}>
                <X size={20} />
              </button>
            </div>

            <div className="student-profile-header">
              <div className="avatar-circle-lg">{selectedStudent.name.charAt(0)}</div>
              <div>
                <h3 className="profile-student-name">{selectedStudent.name}</h3>
                <div className="profile-meta-tags flex items-center gap-2 flex-wrap">
                  <span className="badge badge-class">
                    {classes.find(c => c.code === selectedStudent.classCode)?.name}
                  </span>
                  <span className="text-muted text-xs font-mono">{selectedStudent.admissionNo}</span>
                  {selectedStudent.status === 'INACTIVE' ? (
                    <span className="badge badge-warning flex items-center gap-1" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#F59E0B', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                      <Clock size={11} />
                      <span>INACTIVE (PAUSED)</span>
                    </span>
                  ) : (
                    <span className="badge badge-success flex items-center gap-1">
                      <CheckCircle size={11} />
                      <span>ACTIVE</span>
                    </span>
                  )}
                  {selectedStudent.status === 'INACTIVE' ? (
                    <button 
                      className="btn btn-xs btn-success flex items-center gap-1"
                      onClick={() => {
                        handleToggleStudentStatus(selectedStudent, 'ACTIVE');
                        setSelectedStudent(prev => ({ ...prev, status: 'ACTIVE', inactiveReason: null }));
                      }}
                    >
                      <PlayCircle size={13} />
                      <span>Reactivate Student</span>
                    </button>
                  ) : (
                    <button 
                      className="btn btn-xs btn-secondary flex items-center gap-1 text-amber"
                      onClick={() => {
                        setDeactivateModalStudent(selectedStudent);
                        setDeactivateReason('Taking 2 months break / Temporary break');
                      }}
                    >
                      <PauseCircle size={13} />
                      <span>Mark Inactive</span>
                    </button>
                  )}
                  {isAdmin && onPreviewParentPortal && (
                    <button
                      type="button"
                      className="btn btn-xs btn-primary flex items-center gap-1"
                      onClick={() => {
                        const st = selectedStudent;
                        setSelectedStudent(null);
                        onPreviewParentPortal(st);
                      }}
                      title="Open this student's Parent Portal view directly"
                    >
                      <ExternalLink size={12} />
                      <span>Open Parent Portal</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {selectedStudent.status === 'INACTIVE' && (
              <div className="p-2.5 rounded-lg text-xs mt-3 mb-2" style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', color: '#F59E0B' }}>
                <div className="font-semibold flex items-center gap-1.5">
                  <Clock size={13} />
                  <span>Student currently paused: {selectedStudent.inactiveReason || 'Temporary break / discontinued'}</span>
                </div>
                <span className="block text-muted text-3xs mt-1">
                  All past attendance, exam marks, and fee receipts are preserved. Current month fee is waived (₹0 billed). Reactivate whenever the student resumes.
                </span>
              </div>
            )}

            <div className="profile-details-grid">
              <div className="profile-field">
                <span className="field-title">Parent / Guardian:</span>
                <span className="field-val">{selectedStudent.parentName}</span>
              </div>
              <div className="profile-field">
                <span className="field-title">Contact Number:</span>
                <span className="field-val">{selectedStudent.parentPhone}</span>
              </div>
              <div className="profile-field">
                <span className="field-title">School Name:</span>
                <span className="field-val">{selectedStudent.school || 'Not specified'}</span>
              </div>
              <div className="profile-field">
                <span className="field-title">Agreed Monthly Fee:</span>
                <span className="field-val text-emerald font-bold">₹{selectedStudent.monthlyFee}/month</span>
              </div>
            </div>

            {/* Fee History for this Student */}
            <div className="profile-section-title mt-4">
              <IndianRupee size={15} />
              <span>Tuition Fee Status &amp; Records</span>
            </div>
            {(() => {
              const selSummary = selectedStudent ? computeFinancialSummary([selectedStudent], fees, receipts) : null;
              const selCycle = selSummary?.studentFeeCycles?.[0] || null;
              const selReceipts = receipts.filter(r => r.studentId === selectedStudent?.id);

              return (
                <div className="mini-ledger-table">
                  {selCycle && (
                    <div className="ledger-row" style={{ background: selCycle.balance > 0 ? 'rgba(239, 68, 68, 0.08)' : 'rgba(16, 185, 129, 0.08)', border: selCycle.balance > 0 ? '1px solid rgba(239, 68, 68, 0.25)' : '1px solid rgba(16, 185, 129, 0.25)' }}>
                      <div>
                        <div className="font-semibold flex items-center gap-1.5">
                          <span>{selCycle.monthYearLabel}</span>
                          <span className={`badge ${selCycle.balance > 0 ? (selCycle.cycleStatus === 'OVERDUE' ? 'badge-danger' : 'badge-warning') : 'badge-success'} text-3xs font-mono`}>
                            {selCycle.cycleStatus}
                          </span>
                        </div>
                        <div className="text-xs text-muted">
                          Due Date: {selCycle.formattedDueDate} (Cycle: {selCycle.cycleDay}th)
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="font-semibold text-emerald">Paid: ₹{selCycle.amountPaid}</div>
                        {selCycle.balance > 0 ? (
                          <div className="text-xs text-danger font-bold">Due: ₹{selCycle.balance}</div>
                        ) : (
                          <div className="text-3xs text-emerald font-bold">Cleared ✓</div>
                        )}
                      </div>
                    </div>
                  )}

                  {fees.filter(f => f.studentId === selectedStudent.id).map(fee => {
                    const isFeeInactive = fee.status === 'INACTIVE' || Number(fee.amountDue) === 0;
                    return (
                      <div key={fee.id} className="ledger-row">
                        <div>
                          <span className="font-semibold">{fee.monthYear}</span>
                          <div className="text-xs text-muted flex items-center gap-1.5">
                            <span>Status: {fee.status}</span>
                            {isFeeInactive && (
                              <span className="badge badge-warning text-3xs" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#F59E0B' }}>
                                PAUSED / ₹0 BILLED
                              </span>
                            )}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div className="font-semibold text-emerald">Paid: ₹{fee.amountPaid}</div>
                          {fee.balance > 0 ? (
                            <div className="text-xs text-danger font-bold">Due: ₹{fee.balance}</div>
                          ) : (
                            isFeeInactive && <div className="text-3xs text-muted">No Fee Due</div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {selReceipts.length > 0 && (
                    <div className="p-2 border-t border-slate-800">
                      <div className="text-3xs uppercase font-bold text-muted mb-1">Receipts:</div>
                      {selReceipts.map(r => (
                        <div key={r.id} className="flex items-center justify-between text-xs py-1 text-slate-300">
                          <span className="font-mono">#{r.receiptNo} ({r.date})</span>
                          <span className="font-bold text-emerald">₹{r.amount}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Academic Performance & Inline Mark Editor */}
            <div className="profile-section-title mt-4" style={{ justifyContent: 'space-between' }}>
              <span className="flex items-center gap-1.5">
                <Award size={15} />
                <span>Exam Test Marks</span>
              </span>
              {markSaveToast && (
                <span className="badge badge-success text-3xs font-semibold">
                  {markSaveToast}
                </span>
              )}
            </div>
            {(() => {
              const sId = Number(selectedStudent.id);
              const studentMarksList = (marks || []).filter(m => Number(m.studentId) === sId);
              const markByExamId = new Map(studentMarksList.map(m => [Number(m.examId), m]));
              const relevantExams = (exams || [])
                .filter(e => e.classCode === selectedStudent.classCode || markByExamId.has(Number(e.id)))
                .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
              const classSubjects = classes.find(c => c.code === selectedStudent.classCode)?.subjects || ['Mathematics', 'Science', 'English', 'Social Studies', 'Telugu', 'Hindi', 'Computer'];

              if (relevantExams.length === 0) {
                return (
                  <div className="mini-ledger-table">
                    <div className="text-xs text-muted p-2">No exams recorded for this student yet.</div>
                  </div>
                );
              }

              const monthGroupsMap = new Map();
              relevantExams.forEach(exam => {
                const cleanDate = String(exam.date || '').replace(/\//g, '-').trim();
                let ymKey = 'OTHER';
                let ymLabel = 'Other Tests';
                if (/^\d{4}-\d{2}/.test(cleanDate)) {
                  ymKey = cleanDate.slice(0, 7);
                  const [yr, mo] = ymKey.split('-').map(Number);
                  if (!isNaN(yr) && !isNaN(mo) && mo >= 1 && mo <= 12) {
                    ymLabel = new Date(yr, mo - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
                  }
                }
                if (!monthGroupsMap.has(ymKey)) {
                  monthGroupsMap.set(ymKey, { yearMonth: ymKey, monthLabel: ymLabel, exams: [] });
                }
                monthGroupsMap.get(ymKey).exams.push(exam);
              });

              const monthGroups = Array.from(monthGroupsMap.values()).sort((a, b) => {
                if (a.yearMonth === 'OTHER') return 1;
                if (b.yearMonth === 'OTHER') return -1;
                return b.yearMonth.localeCompare(a.yearMonth);
              });

              const activeMonthKey = (selectedProfileExamMonth === 'ALL' || monthGroupsMap.has(selectedProfileExamMonth))
                ? selectedProfileExamMonth
                : 'ALL';
              const visibleGroups = activeMonthKey === 'ALL'
                ? monthGroups
                : monthGroups.filter(g => g.yearMonth === activeMonthKey);

              return (
                <>
                  {monthGroups.length > 1 && (
                    <div className="flex items-center gap-1.5 flex-wrap mb-2">
                      <button
                        type="button"
                        className={`pill-btn ${activeMonthKey === 'ALL' ? 'active' : ''}`}
                        style={{ padding: '3px 10px', fontSize: '0.7rem' }}
                        onClick={() => setSelectedProfileExamMonth('ALL')}
                      >
                        All Months ({relevantExams.length})
                      </button>
                      {monthGroups.map(g => (
                        <button
                          key={g.yearMonth}
                          type="button"
                          className={`pill-btn ${activeMonthKey === g.yearMonth ? 'active' : ''}`}
                          style={{ padding: '3px 10px', fontSize: '0.7rem' }}
                          onClick={() => setSelectedProfileExamMonth(g.yearMonth)}
                        >
                          {g.monthLabel} ({g.exams.length})
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="mini-ledger-table" style={{ maxHeight: '300px' }}>
                    {visibleGroups.map(group => {
                      let gradedCount = 0;
                      let passedCount = 0;
                      let pctSum = 0;
                      group.exams.forEach(ex => {
                        const mk = markByExamId.get(Number(ex.id));
                        const abs = Boolean(mk && (mk.isAbsent || mk.marksObtained === 'AB'));
                        const valid = Boolean(mk && !abs && mk.marksObtained !== '' && mk.marksObtained !== null && mk.marksObtained !== undefined);
                        if (valid) {
                          gradedCount++;
                          const tot = Number(ex.totalMarks) || 50;
                          const ps = Number(ex.passingMarks) || 18;
                          if (Number(mk.marksObtained) >= ps) passedCount++;
                          pctSum += Math.round((Number(mk.marksObtained) / tot) * 100);
                        }
                      });
                      const avgPct = gradedCount > 0 ? Math.round(pctSum / gradedCount) : null;

                      return (
                        <div key={group.yearMonth} className="mb-2">
                          <div
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded mb-1.5"
                            style={{
                              background: 'rgba(99, 102, 241, 0.1)',
                              border: '1px solid rgba(99, 102, 241, 0.25)',
                              fontSize: '0.74rem'
                            }}
                          >
                            <span className="font-bold text-white flex items-center gap-1.5">
                              <Calendar size={12} className="text-primary" />
                              <span>{group.monthLabel}</span>
                              <span className="text-3xs text-muted font-normal">({group.exams.length} {group.exams.length === 1 ? 'Test' : 'Tests'})</span>
                            </span>
                            <div className="flex items-center gap-2 text-3xs">
                              {avgPct !== null && (
                                <span className="text-sky-300 font-semibold">Avg: {avgPct}%</span>
                              )}
                              {gradedCount > 0 && (
                                <span className="text-emerald font-semibold">{passedCount}/{gradedCount} Passed</span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-col gap-1.5">
                            {group.exams.map(exam => {
                              const mark = markByExamId.get(Number(exam.id));
                              const isEditing = Number(editingMarkExamId) === Number(exam.id);
                              const isAbs = Boolean(mark && (mark.isAbsent || mark.marksObtained === 'AB'));
                              const hasScore = Boolean(mark && !isAbs && mark.marksObtained !== '' && mark.marksObtained !== null && mark.marksObtained !== undefined);
                              const total = Number(exam.totalMarks) || 50;
                              const pass = Number(exam.passingMarks) || 18;
                              const isPassed = hasScore && Number(mark.marksObtained) >= pass;
                              const subjectOptions = Array.from(new Set([exam.subject, mark?.subject, ...classSubjects].filter(Boolean)));

                              if (isEditing) {
                                return (
                                  <div key={exam.id} className="ledger-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px', background: 'rgba(99, 102, 241, 0.08)', borderColor: 'rgba(99, 102, 241, 0.4)' }}>
                                    <div className="flex items-center justify-between gap-2">
                                      <div>
                                        <span className="font-semibold text-white">{exam.title || 'Class Test'}</span>
                                        <span className="text-3xs text-muted ml-2">({exam.date} • Max {total}, Pass {pass})</span>
                                      </div>
                                      <button
                                        type="button"
                                        className="btn btn-xs"
                                        style={{
                                          background: markDraft.isAbsent ? 'rgba(245, 158, 11, 0.25)' : 'rgba(255,255,255,0.06)',
                                          border: markDraft.isAbsent ? '1px solid #F59E0B' : '1px solid rgba(255,255,255,0.15)',
                                          color: markDraft.isAbsent ? '#FDE68A' : '#CBD5E1',
                                          fontWeight: 700,
                                          padding: '2px 8px'
                                        }}
                                        onClick={() => setMarkDraft(prev => ({
                                          ...prev,
                                          isAbsent: !prev.isAbsent,
                                          marksObtained: !prev.isAbsent ? '' : prev.marksObtained
                                        }))}
                                      >
                                        {markDraft.isAbsent ? 'AB (Absent) ✓' : 'Mark AB'}
                                      </button>
                                    </div>

                                    <div className="grid gap-2" style={{ gridTemplateColumns: '95px 1fr 1.2fr' }}>
                                      <input
                                        type="number"
                                        min="0"
                                        max={total}
                                        step="0.5"
                                        disabled={markDraft.isAbsent}
                                        placeholder={markDraft.isAbsent ? 'AB' : `0-${total}`}
                                        className="form-input text-xs"
                                        style={{ padding: '5px 8px' }}
                                        value={markDraft.isAbsent ? '' : markDraft.marksObtained}
                                        onChange={(e) => setMarkDraft(prev => ({ ...prev, marksObtained: e.target.value }))}
                                      />
                                      <select
                                        className="form-select text-xs"
                                        style={{ padding: '5px 8px' }}
                                        value={markDraft.subject}
                                        onChange={(e) => setMarkDraft(prev => ({ ...prev, subject: e.target.value }))}
                                      >
                                        {subjectOptions.map(subj => (
                                          <option key={subj} value={subj}>{subj}</option>
                                        ))}
                                      </select>
                                      <input
                                        type="text"
                                        placeholder="Remarks (optional)"
                                        className="form-input text-xs"
                                        style={{ padding: '5px 8px' }}
                                        value={markDraft.remarks}
                                        onChange={(e) => setMarkDraft(prev => ({ ...prev, remarks: e.target.value }))}
                                      />
                                    </div>

                                    <div className="flex items-center justify-end gap-2">
                                      <button
                                        type="button"
                                        className="btn btn-xs btn-secondary"
                                        onClick={() => setEditingMarkExamId(null)}
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-xs btn-success"
                                        disabled={!markDraft.isAbsent && (markDraft.marksObtained === '' || markDraft.marksObtained === null)}
                                        onClick={() => handleSaveStudentMark(selectedStudent, exam)}
                                      >
                                        Save Mark
                                      </button>
                                    </div>
                                  </div>
                                );
                              }

                              return (
                                <div key={exam.id} className="ledger-row">
                                  <div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-semibold">{exam.title || 'Class Test'}</span>
                                      <span className="text-3xs text-muted">({mark?.subject || exam.subject} • {exam.date})</span>
                                    </div>
                                    {mark?.remarks && (
                                      <div className="text-3xs text-muted mt-0.5 italic">
                                        {mark.remarks}
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {isAbs ? (
                                      <span className="badge badge-warning" style={{ background: 'rgba(245, 158, 11, 0.2)', color: '#FBBF24', borderColor: 'rgba(245, 158, 11, 0.4)' }}>
                                        Absent
                                      </span>
                                    ) : hasScore ? (
                                      <span className={`badge ${isPassed ? 'badge-success' : 'badge-warning'}`}>
                                        {mark.marksObtained} / {total}
                                      </span>
                                    ) : (
                                      <span className="text-3xs text-muted">Not Graded</span>
                                    )}
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-secondary"
                                      style={{ padding: '3px 8px', fontSize: '0.7rem' }}
                                      onClick={() => handleOpenEditStudentMark(exam, mark)}
                                      title={mark ? 'Edit marks or remarks' : 'Enter marks for this test'}
                                    >
                                      {mark ? 'Edit' : '+ Enter'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              );
            })()}

            <div className="modal-actions-flex mt-4" style={{ justifyContent: 'space-between' }}>
              <button 
                type="button"
                className="btn btn-secondary" 
                style={{ borderColor: 'rgba(245, 158, 11, 0.4)', color: '#FBBF24', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                onClick={() => setFeedbackStudent(selectedStudent)}
              >
                <Sparkles size={14} />
                <span>3-Tap Feedback & Goals</span>
              </button>
              <button className="btn btn-secondary" onClick={() => { setSelectedStudent(null); setEditingMarkExamId(null); setMarkSaveToast(null); }}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3-Tap Tutor Feedback & Child Improvement Modal */}
      {feedbackStudent && (
        <TutorFeedbackModal
          student={feedbackStudent}
          existingFeedback={findStudentFeedback(tutorFeedback, feedbackStudent.id)}
          studentMarks={(marks || []).filter(m => Number(m.studentId) === Number(feedbackStudent.id)).map(m => {
            const exam = (exams || []).find(e => e.id === m.examId);
            return {
              ...m,
              totalMarks: exam?.totalMarks || 50,
              passingMarks: exam?.passingMarks || 18,
              subject: m.subject || exam?.subject || 'Mathematics',
              examTitle: exam?.title || 'Class Test'
            };
          })}
          attendanceRate={(() => {
            const stdAtt = (attendance || []).filter(a => Number(a.studentId) === Number(feedbackStudent.id));
            if (stdAtt.length === 0) return 92;
            const pres = stdAtt.filter(a => a.status === 'PRESENT').length;
            return Math.round((pres / stdAtt.length) * 100);
          })()}
          classes={classes}
          currentUser={currentUser}
          onSaveFeedback={(newFb) => {
            onSaveData((prevData) => ({
              ...prevData,
              tutorFeedback: upsertTutorFeedbackList(prevData?.tutorFeedback || [], newFb)
            }));
            logger.action(currentUser, 'UPDATE_TUTOR_FEEDBACK', `Saved 3-tap monthly evaluation for ${feedbackStudent.name}`, { studentId: feedbackStudent.id, monthYear: newFb.monthYear });
          }}
          onClose={() => setFeedbackStudent(null)}
        />
      )}

      {/* Mark Inactive / Pause Enrollment Modal */}
      {deactivateModalStudent && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <div className="flex items-center gap-2">
                <PauseCircle size={20} className="text-amber" />
                <h2 className="modal-title">Pause Enrollment / Mark Inactive</h2>
              </div>
              <button className="close-btn" onClick={() => setDeactivateModalStudent(null)}>
                <X size={20} />
              </button>
            </div>

            <div className="mb-4">
              <p className="text-sm text-slate-200 mb-2">
                Are you marking <strong>{deactivateModalStudent.name}</strong> ({deactivateModalStudent.admissionNo}) as <strong>Inactive</strong>?
              </p>
              <div className="p-3 rounded-lg text-xs mb-3" style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', color: '#FCD34D' }}>
                <p className="font-semibold mb-1">💡 What happens when marked Inactive:</p>
                <ul className="list-disc list-inside space-y-1 text-slate-300">
                  <li><strong>Record preserved:</strong> Student profile, exam marks, and past attendance remain completely intact.</li>
                  <li><strong>No fee billed:</strong> Current month tuition fee will be updated to ₹0 so no fees accumulate during their break.</li>
                  <li><strong>Historical dues safe:</strong> Any unpaid past fees remain saved on their ledger.</li>
                  <li><strong>Easy return:</strong> You can reactivate them anytime when they resume classes.</li>
                </ul>
              </div>

              <div className="form-group">
                <label className="form-label">Reason for break / inactivity (Optional)</label>
                <input 
                  type="text"
                  className="form-input"
                  placeholder="e.g. Taking 2 months break, school exams, personal leave"
                  value={deactivateReason}
                  onChange={(e) => setDeactivateReason(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-actions-flex">
              <button 
                type="button" 
                className="btn btn-secondary" 
                onClick={() => setDeactivateModalStudent(null)}
              >
                Cancel
              </button>
              <button 
                type="button" 
                className="btn btn-warning"
                onClick={() => {
                  handleToggleStudentStatus(deactivateModalStudent, 'INACTIVE', deactivateReason);
                  if (selectedStudent?.id === deactivateModalStudent.id) {
                    setSelectedStudent(prev => ({ ...prev, status: 'INACTIVE', inactiveReason: deactivateReason }));
                  }
                  setDeactivateModalStudent(null);
                }}
              >
                Confirm Mark Inactive
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Remove Student Confirmation Modal (Deactivate vs Delete) */}
      {deleteConfirmStudent && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <div className="flex items-center gap-2">
                <AlertCircle size={20} className="text-rose" />
                <h2 className="modal-title">Remove Student Record</h2>
              </div>
              <button className="close-btn" onClick={() => setDeleteConfirmStudent(null)}>
                <X size={20} />
              </button>
            </div>

            <div className="mb-4">
              <p className="text-sm text-slate-200 mb-3">
                How would you like to handle <strong>{deleteConfirmStudent.name}</strong> ({deleteConfirmStudent.admissionNo})?
              </p>

              <div className="space-y-3">
                {/* Option 1: Mark Inactive */}
                <div 
                  className="p-3.5 rounded-lg border cursor-pointer hover:border-amber-400 transition-all"
                  style={{ background: 'rgba(245, 158, 11, 0.08)', borderColor: 'rgba(245, 158, 11, 0.3)' }}
                  onClick={() => {
                    handleToggleStudentStatus(deleteConfirmStudent, 'INACTIVE', 'Taking break / Inactive');
                    setDeleteConfirmStudent(null);
                  }}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-amber-400 text-sm flex items-center gap-1.5">
                      <PauseCircle size={15} />
                      Mark Inactive / On Leave (Recommended)
                    </span>
                    <span className="badge badge-warning text-3xs">Safe</span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Keeps the student available in your system. Preserves past fee receipts, attendance, and exam marks. Current month tuition fee is set to ₹0. You can reactivate anytime.
                  </p>
                </div>

                {/* Option 2: Permanent Delete */}
                <div 
                  className="p-3.5 rounded-lg border cursor-pointer hover:border-rose-400 transition-all"
                  style={{ background: 'rgba(244, 63, 94, 0.08)', borderColor: 'rgba(244, 63, 94, 0.25)' }}
                  onClick={() => {
                    if (window.confirm(`Are you absolutely sure you want to permanently delete ${deleteConfirmStudent.name}? This will remove all their records from PostgreSQL.`)) {
                      handlePermanentDelete(deleteConfirmStudent.id);
                    }
                  }}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-rose-400 text-sm flex items-center gap-1.5">
                      <Trash2 size={15} />
                      Permanently Delete
                    </span>
                    <span className="badge badge-danger text-3xs">Irreversible</span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Completely removes this student record from Supabase. Use only if entered by mistake.
                  </p>
                </div>
              </div>
            </div>

            <div className="modal-actions-flex">
              <button 
                type="button" 
                className="btn btn-secondary w-full" 
                onClick={() => setDeleteConfirmStudent(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .students-container {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }
        .students-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 16px;
        }
        .page-title {
          font-size: 1.5rem;
          font-weight: 700;
        }
        .page-subtitle {
          color: var(--text-secondary);
          font-size: 0.875rem;
        }
        .filters-card {
          padding: 16px;
        }
        .filters-flex {
          display: flex;
          align-items: center;
          gap: 16px;
          flex-wrap: wrap;
        }
        .category-pills {
          display: flex;
          align-items: center;
          gap: 8px;
          background: rgba(0, 0, 0, 0.3);
          padding: 4px;
          border-radius: var(--radius-md);
        }
        .pill-btn {
          background: transparent;
          border: none;
          color: var(--text-secondary);
          padding: 6px 12px;
          font-size: 0.8125rem;
          font-weight: 600;
          font-family: var(--font-body);
          border-radius: var(--radius-sm);
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .pill-btn:hover {
          color: var(--text-primary);
        }
        .pill-btn.active {
          background: var(--primary-600);
          color: white;
          box-shadow: 0 2px 8px rgba(79, 70, 229, 0.4);
        }
        .select-class-sm {
          width: auto;
          min-width: 180px;
        }
        .search-box-wrapper {
          flex: 1;
          min-width: 250px;
          position: relative;
          display: flex;
          align-items: center;
        }
        .search-icon {
          position: absolute;
          left: 12px;
          color: var(--text-muted);
        }
        .search-input {
          width: 100%;
          background: var(--bg-surface);
          border: 1px solid var(--border-subtle);
          border-radius: var(--radius-md);
          padding: 8px 34px 8px 36px;
          color: var(--text-primary);
          font-size: 0.84rem;
          outline: none;
        }
        .search-input:focus {
          border-color: var(--primary-500);
        }
        .clear-search {
          position: absolute;
          right: 10px;
          background: transparent;
          border: none;
          color: var(--text-muted);
          cursor: pointer;
        }
        .student-name-cell {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .avatar-circle {
          width: 32px;
          height: 32px;
          border-radius: var(--radius-full);
          background: linear-gradient(135deg, var(--primary-600) 0%, #818CF8 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 700;
          color: white;
          font-size: 0.8rem;
          flex-shrink: 0;
        }
        .avatar-circle-lg {
          width: 50px;
          height: 50px;
          border-radius: var(--radius-full);
          background: linear-gradient(135deg, var(--primary-600) 0%, #818CF8 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 700;
          color: white;
          font-size: 1.25rem;
        }
        .student-name-text {
          font-weight: 600;
        }
        .contact-links-flex {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 2px;
        }
        .contact-icon-link {
          display: flex;
          align-items: center;
          gap: 4px;
          color: var(--text-muted);
          text-decoration: none;
          font-size: 0.725rem;
        }
        .contact-icon-link:hover {
          color: var(--text-primary);
        }
        .whatsapp-link {
          color: #34D399;
        }
        .action-buttons-flex {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
        }
        .btn-icon {
          width: 30px;
          height: 30px;
          border-radius: var(--radius-sm);
          border: 1px solid var(--border-subtle);
          background: var(--bg-surface);
          color: var(--text-secondary);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .btn-icon:hover {
          color: var(--text-primary);
          background: rgba(255, 255, 255, 0.08);
        }
        .btn-icon-danger:hover {
          color: var(--rose-500);
          background: rgba(244, 63, 94, 0.12);
        }

        .modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 20px;
        }
        .modal-title {
          font-size: 1.25rem;
          font-weight: 700;
        }
        .close-btn {
          background: transparent;
          border: none;
          color: var(--text-muted);
          cursor: pointer;
        }
        .close-btn:hover { color: white; }
        .form-grid-2 {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
        }
        @media (max-width: 600px) {
          .form-grid-2 { grid-template-columns: 1fr; }
        }
        .modal-actions-flex {
          display: flex;
          justify-content: flex-end;
          gap: 12px;
          margin-top: 24px;
        }
        .student-profile-header {
          display: flex;
          align-items: center;
          gap: 16px;
          padding-bottom: 16px;
          border-bottom: 1px solid var(--border-subtle);
          margin-bottom: 16px;
        }
        .profile-student-name {
          font-size: 1.25rem;
          margin-bottom: 4px;
        }
        .profile-meta-tags {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .profile-details-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
          background: var(--bg-subtle);
          padding: 14px;
          border-radius: var(--radius-md);
        }
        .profile-field {
          display: flex;
          flex-direction: column;
        }
        .field-title {
          font-size: 0.75rem;
          color: var(--text-muted);
        }
        .field-val {
          font-size: 0.85rem;
          font-weight: 600;
        }
        .profile-section-title {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.875rem;
          font-weight: 700;
          margin-bottom: 10px;
        }
        .mini-ledger-table {
          display: flex;
          flex-direction: column;
          gap: 8px;
          max-height: 180px;
          overflow-y: auto;
        }
        .ledger-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 12px;
          border-radius: var(--radius-sm);
          background: var(--bg-surface);
          border: 1px solid var(--border-subtle);
          font-size: 0.8125rem;
        }

        /* Mobile Responsive for Students */
        @media (max-width: 768px) {
          .students-header {
            flex-direction: column;
            align-items: stretch;
            gap: 12px;
          }
          .students-header .btn {
            width: 100%;
          }
          .filters-card {
            padding: 12px 10px;
          }
          .filters-flex {
            flex-direction: column;
            align-items: stretch;
            gap: 10px;
          }
          .category-pills {
            width: 100%;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
          }
          .select-class-sm {
            width: 100%;
            min-width: 100%;
          }
          .search-box-wrapper {
            width: 100%;
            min-width: 100%;
          }
          .profile-details-grid {
            grid-template-columns: 1fr;
          }
        }

        /* Form Validation Error Styles */
        .form-error-banner {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          background: rgba(244, 63, 94, 0.12);
          border: 1px solid rgba(244, 63, 94, 0.4);
          border-radius: var(--radius-md, 8px);
          padding: 12px 14px;
          margin-bottom: 16px;
          color: #FDA4AF;
          font-size: 0.8125rem;
          animation: shake 0.25s ease-in-out;
        }
        .banner-text strong {
          color: #FB7185;
          display: block;
          margin-bottom: 4px;
        }
        .banner-errors-list {
          margin: 0;
          padding-left: 18px;
          line-height: 1.5;
        }
        .input-error {
          border-color: #F43F5E !important;
          box-shadow: 0 0 0 1px rgba(244, 63, 94, 0.35) !important;
          background: rgba(244, 63, 94, 0.04) !important;
        }
        .field-error-text {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          color: #FB7185;
          font-size: 0.725rem;
          margin-top: 4px;
          font-weight: 500;
        }
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-4px); }
          75% { transform: translateX(4px); }
        }
        .row-student-inactive {
          opacity: 0.65;
          background: rgba(15, 23, 42, 0.35);
          transition: opacity 0.15s ease;
        }
        .row-student-inactive:hover {
          opacity: 0.92;
        }
        .avatar-circle.avatar-inactive {
          background: rgba(100, 116, 139, 0.35) !important;
          color: #94A3B8 !important;
          border: 1px solid rgba(148, 163, 184, 0.3);
        }
        .inactive-section-divider-row td {
          padding: 8px 14px !important;
          background: rgba(245, 158, 11, 0.08);
          border-top: 1px dashed rgba(245, 158, 11, 0.35);
          border-bottom: 1px dashed rgba(245, 158, 11, 0.25);
        }
        .inactive-section-divider-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          font-size: 0.75rem;
          font-weight: 700;
          color: #FBBF24;
        }
      `}</style>
    </div>
  );
}

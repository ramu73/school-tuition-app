import React, { useState, useEffect } from 'react';
import { 
  Database, 
  Copy, 
  Check, 
  RefreshCw, 
  Download, 
  AlertTriangle, 
  X, 
  CloudUpload, 
  Trash2,
  ShieldCheck,
  Key,
  User,
  Lock,
  Eye,
  EyeOff,
  FolderArchive,
  Plus,
  GraduationCap,
  Users,
  Search,
  UserCheck,
  ChevronDown,
  ChevronUp,
  Terminal,
  Activity,
  CheckCircle,
  Edit3,
  Phone,
  Mail
} from 'lucide-react';
import { logger, LOG_LEVELS, LOG_CATEGORIES } from '../lib/logger';
import { testSupabaseConnection, syncTuitionDataToSupabase, clearSupabaseDatabase, syncStaffAccountsToSupabase } from '../lib/supabase';
import { 
  getSupabaseConfig, 
  saveSupabaseConfig, 
  getStoredData, 
  saveStoredData, 
  getEmptyTuitionData, 
  INITIAL_CLASSES
} from '../lib/storage';
import { 
  getStaffAccounts, 
  saveStaffAccounts, 
  getTeacherAccounts, 
  addTeacherAccount, 
  updateTeacherAccount,
  deleteTeacherAccount,
  assignBatchesToTeacher,
  assignStudentsToTeacher
} from '../lib/auth';

export default function SettingsModal({ isOpen, onClose, onDataReset, batches = [], students = [], onSaveData }) {
  const [activeSettingsTab, setActiveSettingsTab] = useState('database');

  // Supabase Config State
  const currentConfig = getSupabaseConfig();
  const [url, setUrl] = useState(currentConfig.url || '');
  const [anonKey, setAnonKey] = useState(currentConfig.anonKey || '');
  const [testing, setTesting] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [dbErrors, setDbErrors] = useState({});
  const [adminErrors, setAdminErrors] = useState({});
  const [teacherErrors, setTeacherErrors] = useState({});

  // Staff Credentials State
  const initialAccounts = getStaffAccounts();
  const [adminUser, setAdminUser] = useState(initialAccounts.admin.username || 'admin');
  const [adminPass, setAdminPass] = useState(initialAccounts.admin.password || 'admin123');
  const [showAdminPass, setShowAdminPass] = useState(false);

  // Teacher Accounts State
  const allBatches = batches.length > 0 ? batches : (getStoredData().batches || []);
  const allStudents = students.length > 0 ? students : (getStoredData().students || []);
  const availableClasses = ['ALL', ...Array.from(new Set(allStudents.map(s => s.classCode).filter(Boolean))).sort()];
  const [teachers, setTeachers] = useState(initialAccounts.teachers || []);
  const [showAddTeacher, setShowAddTeacher] = useState(false);
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherSubject, setNewTeacherSubject] = useState('');
  const [newTeacherUsername, setNewTeacherUsername] = useState('');
  const [newTeacherPassword, setNewTeacherPassword] = useState('');
  const [newTeacherPhone, setNewTeacherPhone] = useState('');
  const [newTeacherEmail, setNewTeacherEmail] = useState('');
  const [newTeacherBatches, setNewTeacherBatches] = useState([]);
  const [newTeacherStudents, setNewTeacherStudents] = useState([]);
  const [newTeacherStudentQuery, setNewTeacherStudentQuery] = useState('');
  const [teacherPassVisible, setTeacherPassVisible] = useState({});
  const [staffMsg, setStaffMsg] = useState(null);

  // Edit Teacher State
  const [editingTeacherId, setEditingTeacherId] = useState(null);
  const [editTeacherName, setEditTeacherName] = useState('');
  const [editTeacherSubject, setEditTeacherSubject] = useState('');
  const [editTeacherUsername, setEditTeacherUsername] = useState('');
  const [editTeacherPassword, setEditTeacherPassword] = useState('');
  const [editTeacherPhone, setEditTeacherPhone] = useState('');
  const [editTeacherEmail, setEditTeacherEmail] = useState('');
  const [editTeacherBatches, setEditTeacherBatches] = useState([]);
  const [editTeacherStudents, setEditTeacherStudents] = useState([]);
  const [editTeacherStudentQuery, setEditTeacherStudentQuery] = useState('');
  const [editTeacherErrors, setEditTeacherErrors] = useState({});
  const [editTeacherPassVisible, setEditTeacherPassVisible] = useState(false);
  const [isSavingTeacher, setIsSavingTeacher] = useState(false);

  const [expandedTeacherStudentPicker, setExpandedTeacherStudentPicker] = useState({});
  const [teacherStudentSearchQuery, setTeacherStudentSearchQuery] = useState('');
  // Per-teacher localized feedback for immediate, in-place button & card confirmation
  const [scopeFeedback, setScopeFeedback] = useState({});
  // Per-teacher class filter in student picker (e.g. 'ALL', 'CLASS_10', 'CLASS_9')
  const [teacherStudentClassFilter, setTeacherStudentClassFilter] = useState({});
  const [isSyncingFaculty, setIsSyncingFaculty] = useState(false);
  const [isCreatingTeacher, setIsCreatingTeacher] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const latest = getStaffAccounts();
      setTeachers(latest.teachers || []);
      setAdminUser(latest.admin?.username || 'admin');
      setAdminPass(latest.admin?.password || 'admin123');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSyncTeachersToDb = async () => {
    setIsSyncingFaculty(true);
    try {
      const accounts = getStaffAccounts();
      const res = await syncStaffAccountsToSupabase(accounts);
      if (res && res.success) {
        setStaffMsg({
          type: 'success',
          text: `✓ Successfully synced ${(accounts.teachers || []).length} faculty accounts directly to Supabase Database (staff_accounts table)!`
        });
      } else {
        const err = res?.error || res?.message || 'Check database connection';
        setStaffMsg({
          type: 'error',
          text: `Database sync failed: ${err}`
        });
      }
    } catch (err) {
      setStaffMsg({ type: 'error', text: 'Sync error: ' + err.message });
    } finally {
      setIsSyncingFaculty(false);
      setTimeout(() => setStaffMsg(null), 5000);
    }
  };

  const showScopeFeedback = (teacherId, text, isSaved = true) => {
    setScopeFeedback(prev => ({
      ...prev,
      [teacherId]: {
        saved: isSaved,
        text,
        timestamp: Date.now()
      }
    }));
    setTimeout(() => {
      setScopeFeedback(prev => {
        if (!prev[teacherId]) return prev;
        const next = { ...prev };
        delete next[teacherId];
        return next;
      });
    }, 4000);
  };

  const handleToggleTeacherBatch = (teacherId, batchId) => {
    const teacher = teachers.find(t => t.id === teacherId);
    if (!teacher) return;
    const current = Array.isArray(teacher.assignedBatchIds) ? teacher.assignedBatchIds : [];
    const exists = current.some(id => String(id) === String(batchId));
    const updated = exists
      ? current.filter(id => String(id) !== String(batchId))
      : [...current, batchId];

    assignBatchesToTeacher(teacherId, updated);
    setTeachers(getTeacherAccounts());

    const bObj = allBatches.find(b => String(b.id) === String(batchId));
    const batchName = bObj ? bObj.name : `Batch #${batchId}`;
    const msg = exists 
      ? `Removed batch "${batchName}" from ${teacher.name}. (${updated.length} batches total)`
      : `✓ Assigned batch "${batchName}" to ${teacher.name}. (${updated.length} batches total)`;

    showScopeFeedback(teacherId, msg, true);
    setStaffMsg({ type: 'success', text: msg });
    setTimeout(() => setStaffMsg(null), 2500);
  };

  const handleAssignAllBatches = (teacherId) => {
    const teacher = teachers.find(t => t.id === teacherId);
    const allIds = allBatches.map(b => b.id);
    assignBatchesToTeacher(teacherId, allIds);
    setTeachers(getTeacherAccounts());
    const msg = `✓ Assigned all ${allIds.length} batches to ${teacher?.name || 'faculty'}!`;
    showScopeFeedback(teacherId, msg, true);
    setStaffMsg({ type: 'success', text: msg });
    setTimeout(() => setStaffMsg(null), 2500);
  };

  const handleClearBatches = (teacherId) => {
    const teacher = teachers.find(t => t.id === teacherId);
    assignBatchesToTeacher(teacherId, []);
    setTeachers(getTeacherAccounts());
    const msg = `Cleared batch assignments for ${teacher?.name || 'faculty'}.`;
    showScopeFeedback(teacherId, msg, true);
    setStaffMsg({ type: 'success', text: msg });
    setTimeout(() => setStaffMsg(null), 2500);
  };

  const handleToggleTeacherStudent = (teacherId, studentId) => {
    const teacher = teachers.find(t => t.id === teacherId);
    if (!teacher) return;
    const current = Array.isArray(teacher.assignedStudentIds) ? teacher.assignedStudentIds : [];
    const exists = current.some(id => String(id) === String(studentId));
    const updated = exists
      ? current.filter(id => String(id) !== String(studentId))
      : [...current, studentId];

    assignStudentsToTeacher(teacherId, updated);
    setTeachers(getTeacherAccounts());

    const stObj = allStudents.find(s => String(s.id) === String(studentId));
    const studentName = stObj ? stObj.name : `Student #${studentId}`;
    const msg = exists
      ? `Removed ${studentName} (${updated.length} selected)`
      : `✓ Added ${studentName} (${updated.length} selected)`;

    showScopeFeedback(teacherId, msg, false);
  };

  const handleClearTeacherStudents = (teacherId) => {
    const teacher = teachers.find(t => t.id === teacherId);
    assignStudentsToTeacher(teacherId, []);
    setTeachers(getTeacherAccounts());
    const msg = `Cleared all direct student assignments for ${teacher?.name || 'faculty'}.`;
    showScopeFeedback(teacherId, msg, true);
    setStaffMsg({ type: 'success', text: msg });
    setTimeout(() => setStaffMsg(null), 2500);
  };

  const handleSelectFilteredStudents = (teacherId, filteredIds) => {
    const teacher = teachers.find(t => t.id === teacherId);
    if (!teacher) return;
    const current = Array.isArray(teacher.assignedStudentIds) ? teacher.assignedStudentIds : [];
    const combined = [...new Set([...current.map(String), ...filteredIds.map(String)])];
    assignStudentsToTeacher(teacherId, combined);
    setTeachers(getTeacherAccounts());
    const msg = `✓ Added ${filteredIds.length} filtered students to ${teacher.name}! Total: ${combined.length}`;
    showScopeFeedback(teacherId, msg, true);
    setStaffMsg({ type: 'success', text: msg });
    setTimeout(() => setStaffMsg(null), 2500);
  };

  const handleSaveTeacherStudentScope = (teacherId) => {
    const teacher = teachers.find(t => t.id === teacherId);
    if (!teacher) return;
    const studentIds = teacher.assignedStudentIds || [];

    // 1. Explicitly persist to staff accounts storage
    assignStudentsToTeacher(teacherId, studentIds);
    setTeachers(getTeacherAccounts());

    // 2. Log action to audit logger
    logger.action(
      null,
      'SAVE_TEACHER_STUDENT_SCOPE',
      `Saved student scope for faculty ${teacher.name} (${studentIds.length} students)`,
      { teacherId, teacherName: teacher.name, studentCount: studentIds.length }
    );

    // 3. Dispatch system events so active session / tabs pick up immediately
    window.dispatchEvent(new CustomEvent('tuition-auth-updated', { detail: { teacherId } }));
    window.dispatchEvent(new Event('storage'));

    // 4. Localized tactile & visual confirmation right on the teacher card
    const confirmMsg = `✓ Scope saved successfully! ${teacher.name} will now see ${studentIds.length} assigned student${studentIds.length === 1 ? '' : 's'}.`;
    showScopeFeedback(teacherId, confirmMsg, true);

    // 5. Also update top global banner
    setStaffMsg({
      type: 'success',
      text: confirmMsg
    });
    setTimeout(() => setStaffMsg(null), 4000);
  };

  const handleTestAndSave = async (e) => {
    e.preventDefault();
    const errors = {};
    if (!url || !url.trim().startsWith('http')) {
      errors.url = 'Please enter a valid Supabase project URL starting with https://';
    }
    if (!anonKey || anonKey.trim().length < 20) {
      errors.anonKey = 'Please enter a valid Supabase anon public API key.';
    }

    if (Object.keys(errors).length > 0) {
      setDbErrors(errors);
      logger.warn(logger.CATEGORIES.VALIDATION, 'Supabase config validation failed', errors);
      return;
    }

    setTesting(true);
    setTestResult(null);
    setDbErrors({});

    logger.info(logger.CATEGORIES.SYNC, `Testing connection to Supabase project at ${url.trim()}`);
    const res = await testSupabaseConnection(url.trim(), anonKey.trim());
    setTesting(false);
    setTestResult(res);

    if (res.success) {
      saveSupabaseConfig({
        url: url.trim(),
        anonKey: anonKey.trim(),
        isConnected: true
      });
      logger.action(null, 'CONNECT_SUPABASE', `Connected and saved Supabase project credentials`, { url: url.trim() });
    } else {
      logger.error(logger.CATEGORIES.SYNC, `Supabase connection test failed: ${res.message}`);
    }
  };

  const handleDisconnect = () => {
    saveSupabaseConfig({
      url: '',
      anonKey: '',
      isConnected: false
    });
    setUrl('');
    setAnonKey('');
    setTestResult({ success: false, message: 'Disconnected. Switched back to local storage.' });
    logger.action(null, 'DISCONNECT_SUPABASE', 'Disconnected from Supabase and switched to offline local storage');
  };

  const handlePushToSupabase = async () => {
    setPushing(true);
    try {
      const currentData = getStoredData();
      const res = await syncTuitionDataToSupabase(currentData);
      if (res.success) {
        setTestResult({ success: true, message: 'All local tuition data successfully uploaded & synced to your Supabase PostgreSQL database!' });
        logger.action(null, 'PUSH_DATA_SUPABASE', 'Synced local tuition data to Supabase');
      } else {
        setTestResult({ success: false, message: 'Failed to upload data to Supabase: ' + (res.error || 'Check connection settings') });
        logger.error(logger.CATEGORIES.SYNC, 'Failed to upload data to Supabase', { error: res.error });
      }
    } catch (err) {
      setTestResult({ success: false, message: 'Error during cloud sync: ' + err.message });
      logger.exception(err, { source: 'handlePushToSupabase' });
    } finally {
      setPushing(false);
    }
  };

  const handleSaveAdminCreds = (e) => {
    e.preventDefault();
    const errors = {};
    if (!adminUser || adminUser.trim().length < 3) {
      errors.adminUser = 'Username must be at least 3 characters.';
    }
    if (!adminPass || adminPass.trim().length < 6) {
      errors.adminPass = 'Password must be at least 6 characters.';
    }

    if (Object.keys(errors).length > 0) {
      setAdminErrors(errors);
      logger.warn(logger.CATEGORIES.VALIDATION, 'Admin credentials validation failed', errors);
      return;
    }

    const currentAccs = getStaffAccounts();
    const updated = {
      ...currentAccs,
      admin: {
        ...currentAccs.admin,
        username: adminUser.trim(),
        password: adminPass.trim()
      }
    };
    saveStaffAccounts(updated);
    if (getSupabaseConfig().isConnected) {
      syncStaffAccountsToSupabase(updated).catch(() => {});
    }
    setAdminErrors({});
    logger.action(null, 'UPDATE_ADMIN_CREDENTIALS', `Updated administrator credentials for @${adminUser.trim()}`);
    setStaffMsg({ type: 'success', text: 'Admin login credentials updated successfully!' });
    setTimeout(() => setStaffMsg(null), 3500);
  };

  const handleAddNewTeacher = async (e) => {
    e.preventDefault();
    if (isCreatingTeacher) return;

    const errors = {};
    if (!newTeacherName || newTeacherName.trim().length < 2) {
      errors.newTeacherName = 'Please enter a valid teacher name (min 2 characters).';
    }
    const cleanUser = (newTeacherUsername || '').trim();
    if (!cleanUser || cleanUser.length < 3) {
      errors.newTeacherUsername = 'Teacher username must be at least 3 characters.';
    } else if (/\s/.test(cleanUser)) {
      errors.newTeacherUsername = 'Username cannot contain spaces.';
    }
    if (!newTeacherPassword || newTeacherPassword.trim().length < 6) {
      errors.newTeacherPassword = 'Password must be at least 6 characters.';
    }
    if (newTeacherEmail && newTeacherEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newTeacherEmail.trim())) {
      errors.newTeacherEmail = 'Please enter a valid email address or leave it blank.';
    }

    if (Object.keys(errors).length > 0) {
      errors.form = Object.values(errors)[0];
      setTeacherErrors(errors);
      logger.warn(logger.CATEGORIES.VALIDATION, 'Teacher creation validation failed', errors);
      return;
    }

    setIsCreatingTeacher(true);
    try {
      const createdName = newTeacherName.trim();
      const createdSubject = newTeacherSubject.trim();
      const createdUsername = cleanUser;

      const res = addTeacherAccount({
        name: createdName,
        subject: createdSubject,
        username: createdUsername,
        password: newTeacherPassword.trim(),
        phone: newTeacherPhone ? newTeacherPhone.trim() : '',
        email: newTeacherEmail ? newTeacherEmail.trim() : '',
        assignedBatchIds: newTeacherBatches,
        assignedStudentIds: newTeacherStudents
      });

      if (!res || !res.success) {
        const errMsg = res?.message || res?.error || 'Failed to create teacher account.';
        const fieldErrs = { form: errMsg };
        if (errMsg.toLowerCase().includes('username') || errMsg.toLowerCase().includes('admin')) {
          fieldErrs.newTeacherUsername = errMsg;
        }
        setTeacherErrors(fieldErrs);
        setStaffMsg({ type: 'error', text: errMsg });
        return;
      }

      setTeachers(getTeacherAccounts());
      setShowAddTeacher(false);
      setTeacherErrors({});
      logger.action(null, 'CREATE_TEACHER', `Created faculty account for ${createdName} (@${createdUsername})`);

      // If batches were assigned, update their tutor in data.batches so Batches and Timetable display the new teacher
      if (newTeacherBatches.length > 0) {
        const stored = getStoredData();
        const batchIdSet = new Set(newTeacherBatches.map(String));
        const updatedBatches = (stored.batches || []).map(b => {
          if (batchIdSet.has(String(b.id))) {
            return { ...b, tutor: `${createdName} (${createdSubject || 'Faculty'})` };
          }
          return b;
        });
        if (typeof onSaveData === 'function') {
          await onSaveData({ ...stored, batches: updatedBatches });
        } else {
          saveStoredData({ ...stored, batches: updatedBatches });
        }
      }

      // Sync to Supabase PostgreSQL if configured
      const isDbConnected = getSupabaseConfig().isConnected;
      let dbSynced = false;
      let syncErrDetail = '';
      if (isDbConnected) {
        const syncRes = await syncStaffAccountsToSupabase(getStaffAccounts());
        dbSynced = Boolean(syncRes && syncRes.success);
        syncErrDetail = syncRes?.error || syncRes?.message || 'Database sync issue';
      }

      setNewTeacherName('');
      setNewTeacherSubject('');
      setNewTeacherUsername('');
      setNewTeacherPassword('');
      setNewTeacherPhone('');
      setNewTeacherEmail('');
      setNewTeacherBatches([]);
      setNewTeacherStudents([]);
      setNewTeacherStudentQuery('');

      if (!isDbConnected || dbSynced) {
        setStaffMsg({
          type: 'success',
          text: isDbConnected
            ? `✓ Teacher "${createdName}" account created & saved to Supabase Database!`
            : `✓ Teacher "${createdName}" account created & saved locally!`
        });
      } else {
        setStaffMsg({
          type: 'warning',
          text: `Teacher "${createdName}" created locally, but database sync returned: ${syncErrDetail}`
        });
      }
      setTimeout(() => setStaffMsg(null), 5000);
    } catch (err) {
      const errMsg = `Failed to create teacher: ${err?.message || 'Unexpected error'}`;
      setTeacherErrors({ form: errMsg });
      setStaffMsg({ type: 'error', text: errMsg });
    } finally {
      setIsCreatingTeacher(false);
    }
  };

  const handleStartEditTeacher = (teacher) => {
    setEditingTeacherId(teacher.id);
    setEditTeacherName(teacher.name || '');
    setEditTeacherSubject(teacher.subject || '');
    setEditTeacherUsername(teacher.username || '');
    setEditTeacherPassword(teacher.password || '');
    setEditTeacherPhone(teacher.phone || '');
    setEditTeacherEmail(teacher.email || '');
    setEditTeacherBatches(Array.isArray(teacher.assignedBatchIds) ? [...teacher.assignedBatchIds] : []);
    setEditTeacherStudents(Array.isArray(teacher.assignedStudentIds) ? [...teacher.assignedStudentIds] : []);
    setEditTeacherStudentQuery('');
    setEditTeacherErrors({});
    setEditTeacherPassVisible(false);
  };

  const handleCancelEditTeacher = () => {
    setEditingTeacherId(null);
    setEditTeacherErrors({});
  };

  const handleSaveEditTeacher = async (e) => {
    e.preventDefault();
    const errors = {};
    if (!editTeacherName || editTeacherName.trim().length < 2) {
      errors.name = 'Please enter a valid teacher name (min 2 characters).';
    }
    if (!editTeacherUsername || editTeacherUsername.trim().length < 3) {
      errors.username = 'Teacher username must be at least 3 characters.';
    }
    if (!editTeacherPassword || editTeacherPassword.trim().length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }

    if (Object.keys(errors).length > 0) {
      setEditTeacherErrors(errors);
      return;
    }

    setIsSavingTeacher(true);
    try {
      const updates = {
        name: editTeacherName.trim(),
        subject: editTeacherSubject.trim(),
        username: editTeacherUsername.trim(),
        password: editTeacherPassword.trim(),
        phone: editTeacherPhone ? editTeacherPhone.trim() : '',
        email: editTeacherEmail ? editTeacherEmail.trim() : '',
        assignedBatchIds: editTeacherBatches,
        assignedStudentIds: editTeacherStudents
      };

      const res = updateTeacherAccount(editingTeacherId, updates);
      if (!res.success) {
        setStaffMsg({ type: 'error', text: res.message || 'Failed to update teacher' });
        setIsSavingTeacher(false);
        return;
      }

      // Update batches tutor names if name or subject changed
      const stored = getStoredData();
      const newTutorLabel = `${editTeacherName.trim()} (${editTeacherSubject.trim() || 'Faculty'})`;
      const updatedBatches = (stored.batches || []).map(b => {
        if (editTeacherBatches.includes(b.id)) {
          return { ...b, tutor: newTutorLabel };
        }
        return b;
      });
      if (typeof onSaveData === 'function') {
        onSaveData({ ...stored, batches: updatedBatches });
      } else {
        saveStoredData({ ...stored, batches: updatedBatches });
      }

      // Always sync to Supabase PostgreSQL Database immediately!
      const syncRes = await syncStaffAccountsToSupabase(getStaffAccounts());
      const dbSynced = syncRes && syncRes.success;

      setTeachers(getTeacherAccounts());
      setEditingTeacherId(null);
      if (dbSynced) {
        setStaffMsg({
          type: 'success',
          text: `✓ Teacher "${editTeacherName.trim()}" credentials updated & saved to Supabase Database (staff_accounts)!`
        });
      } else {
        const errDetail = syncRes?.error || syncRes?.message || 'Database sync issue';
        setStaffMsg({
          type: 'warning',
          text: `Credentials updated locally, but database sync returned: ${errDetail}`
        });
      }
      setTimeout(() => setStaffMsg(null), 5000);
    } catch (err) {
      setStaffMsg({ type: 'error', text: 'Error updating teacher: ' + err.message });
    } finally {
      setIsSavingTeacher(false);
    }
  };

  const handleDeleteTeacher = async (teacherId, teacherName) => {
    if (window.confirm(`Are you sure you want to remove the teacher account for "${teacherName}"?`)) {
      const res = deleteTeacherAccount(teacherId);
      if (res.success) {
        const remainingTeachers = getTeacherAccounts();
        setTeachers(remainingTeachers);

        // Update any batches that listed this deleted teacher as tutor
        const stored = getStoredData();
        const replacementTutor = remainingTeachers[0] 
          ? `${remainingTeachers[0].name} (${remainingTeachers[0].subject || 'Faculty'})` 
          : 'Faculty';
        const cleanName = (teacherName || '').trim();
        const firstName = cleanName.split(' ')[0] || '';
        const lastName = cleanName.split(' ').pop() || '';

        const updatedBatches = (stored.batches || []).map(b => {
          if (b.tutor && (
            b.tutor.includes(cleanName) || 
            (lastName.length >= 3 && b.tutor.includes(lastName)) ||
            (firstName.length >= 3 && b.tutor.includes(firstName))
          )) {
            return { ...b, tutor: replacementTutor };
          }
          return b;
        });

        if (typeof onSaveData === 'function') {
          onSaveData({ ...stored, batches: updatedBatches });
        } else {
          saveStoredData({ ...stored, batches: updatedBatches });
        }

        // Always sync deletion to Supabase PostgreSQL cloud so all other devices and logins purge the deleted teacher
        await syncStaffAccountsToSupabase(getStaffAccounts());

        setStaffMsg({ type: 'success', text: `✓ Teacher "${teacherName}" deleted from Database & Local Storage.` });
        setTimeout(() => setStaffMsg(null), 4000);
      } else {
        setStaffMsg({ type: 'error', text: res.message || 'Failed to delete teacher' });
        setTimeout(() => setStaffMsg(null), 3500);
      }
    }
  };

  const toggleTeacherPass = (id) => {
    setTeacherPassVisible(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleStartClean = async () => {
    if (window.confirm('Clear all student, fee, attendance, and exam records to start fresh with 0 students? (Class 1 to 10 structure will be kept).')) {
      const cleanData = getEmptyTuitionData();
      saveStoredData(cleanData);
      onDataReset(cleanData);

      const config = getSupabaseConfig();
      if (config.isConnected) {
        await clearSupabaseDatabase();
      }
      logger.action(null, 'DATABASE_PURGE', 'Cleared all student and fee records for fresh start');
      onClose();
    }
  };

  const handleExportJson = () => {
    const data = localStorage.getItem('vidyatrack_tuition_data_v1') || '{}';
    const blob = new Blob([data], { type: 'application/json' });
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = `Hayagriva_Tutorials_Backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    logger.action(null, 'EXPORT_JSON_BACKUP', 'Exported JSON backup file');
  };

  const sqlCode = `-- Run this in Supabase SQL Editor to create and configure all tables with real-time replication & RLS:
CREATE TABLE IF NOT EXISTS class_levels (
    id SERIAL PRIMARY KEY,
    code VARCHAR(20) UNIQUE NOT NULL,
    display_name VARCHAR(50) NOT NULL,
    category VARCHAR(20) NOT NULL,
    default_monthly_fee NUMERIC(10,2) DEFAULT 800.00
);
CREATE TABLE IF NOT EXISTS batches (
    id SERIAL PRIMARY KEY,
    batch_name VARCHAR(100) NOT NULL,
    class_code VARCHAR(20) REFERENCES class_levels(code),
    timing VARCHAR(50) NOT NULL,
    tutor_name VARCHAR(100) NOT NULL,
    room_number VARCHAR(50),
    max_capacity INT DEFAULT 30
);
CREATE TABLE IF NOT EXISTS students (
    id SERIAL PRIMARY KEY,
    admission_no VARCHAR(50) UNIQUE NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    gender VARCHAR(10) NOT NULL,
    class_code VARCHAR(20) REFERENCES class_levels(code),
    batch_id INT REFERENCES batches(id),
    school_name VARCHAR(150),
    parent_name VARCHAR(150) NOT NULL,
    parent_phone VARCHAR(20) NOT NULL,
    monthly_fee NUMERIC(10,2) NOT NULL,
    status VARCHAR(20) DEFAULT 'ACTIVE'
);
CREATE TABLE IF NOT EXISTS attendance (
    id SERIAL PRIMARY KEY,
    student_id INT REFERENCES students(id),
    batch_id INT REFERENCES batches(id),
    date DATE NOT NULL,
    status VARCHAR(15) NOT NULL,
    remarks VARCHAR(255),
    UNIQUE(student_id, date)
);
CREATE TABLE IF NOT EXISTS fee_records (
    id SERIAL PRIMARY KEY,
    student_id INT REFERENCES students(id),
    month_year VARCHAR(20) NOT NULL,
    amount_due NUMERIC(10,2) NOT NULL,
    amount_paid NUMERIC(10,2) DEFAULT 0.00,
    balance NUMERIC(10,2),
    status VARCHAR(20) DEFAULT 'PENDING'
);
CREATE TABLE IF NOT EXISTS payment_receipts (
    id SERIAL PRIMARY KEY,
    receipt_no VARCHAR(50) UNIQUE NOT NULL,
    student_id INT REFERENCES students(id),
    date DATE DEFAULT CURRENT_DATE,
    amount_paid NUMERIC(10,2) NOT NULL,
    payment_mode VARCHAR(50) DEFAULT 'CASH',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS exams (
    id SERIAL PRIMARY KEY,
    title VARCHAR(150) NOT NULL,
    class_code VARCHAR(20),
    subject VARCHAR(100),
    exam_date DATE NOT NULL,
    total_marks NUMERIC(5,2) DEFAULT 50.00,
    passing_marks NUMERIC(5,2) DEFAULT 18.00,
    status VARCHAR(20) DEFAULT 'ACTIVE',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS exam_marks (
    id SERIAL PRIMARY KEY,
    exam_id INT REFERENCES exams(id),
    student_id INT REFERENCES students(id),
    marks_obtained NUMERIC(5,2),
    status VARCHAR(20) DEFAULT 'GRADED',
    remarks TEXT,
    UNIQUE(exam_id, student_id)
);
CREATE TABLE IF NOT EXISTS announcements (
    id SERIAL PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    target_type VARCHAR(50) DEFAULT 'ALL',
    target_id VARCHAR(50),
    target_name VARCHAR(100),
    posted_by VARCHAR(100) DEFAULT 'Admin',
    announcement_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS tutor_feedback (
    id SERIAL PRIMARY KEY,
    student_id INT REFERENCES students(id),
    month_year VARCHAR(20),
    feedback_date DATE DEFAULT CURRENT_DATE,
    strength VARCHAR(100),
    improvement_area VARCHAR(100),
    next_step VARCHAR(150),
    academic_performance VARCHAR(50),
    concept_understanding VARCHAR(50),
    homework_status VARCHAR(50),
    class_participation VARCHAR(50),
    regularity VARCHAR(50),
    monthly_progress VARCHAR(50),
    focus_area VARCHAR(100),
    auto_message TEXT,
    tutor_remark TEXT,
    goal JSONB,
    created_by VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS homework_records (
    id SERIAL PRIMARY KEY,
    batch_id INT REFERENCES batches(id),
    class_code VARCHAR(20) REFERENCES class_levels(code),
    homework_date DATE DEFAULT CURRENT_DATE,
    subject VARCHAR(100),
    topic VARCHAR(200),
    homework_task TEXT NOT NULL,
    weekly_status VARCHAR(50) DEFAULT 'Regularly Completed',
    due_date DATE,
    status VARCHAR(20) DEFAULT 'ACTIVE',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS staff_accounts (
    id VARCHAR(50) PRIMARY KEY,
    username VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(100) NOT NULL,
    pin VARCHAR(20) DEFAULT '1234',
    name VARCHAR(150) NOT NULL,
    role VARCHAR(20) NOT NULL,
    title VARCHAR(150),
    subject VARCHAR(150),
    phone VARCHAR(20),
    email VARCHAR(100),
    assigned_batch_ids JSONB DEFAULT '[]'::jsonb,
    assigned_student_ids JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS inquiries (
    id SERIAL PRIMARY KEY,
    student_name VARCHAR(150),
    parent_name VARCHAR(150),
    parent_phone VARCHAR(30) NOT NULL,
    class_code VARCHAR(20),
    school_name VARCHAR(150),
    subjects JSONB,
    message TEXT,
    status VARCHAR(30) DEFAULT 'NEW',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable Realtime
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE class_levels, batches, students, attendance, fee_records, payment_receipts, exams, exam_marks, announcements, tutor_feedback, homework_records, staff_accounts;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

-- Enable Row Level Security (RLS) on all tables
ALTER TABLE class_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE tutor_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE homework_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE inquiries ENABLE ROW LEVEL SECURITY;

-- Configure RLS Policies
DO $$
DECLARE
    t text;
    tables text[] := ARRAY[
        'class_levels', 'batches', 'students', 'attendance', 
        'fee_records', 'payment_receipts', 'exams', 'exam_marks', 
        'announcements', 'tutor_feedback', 'homework_records', 
        'staff_accounts', 'inquiries'
    ];
BEGIN
    FOREACH t IN ARRAY tables LOOP
        EXECUTE format('DROP POLICY IF EXISTS "Allow app all access on %I" ON %I;', t, t);
        EXECUTE format('CREATE POLICY "Allow app all access on %I" ON %I FOR ALL USING (true) WITH CHECK (true);', t, t);
    END LOOP;
END $$;`;

  const copySql = () => {
    navigator.clipboard.writeText(sqlCode);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content settings-modal">
        {/* Header */}
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <ShieldCheck size={22} className="text-primary flex-shrink-0" />
            <h2 className="modal-title">Settings & System Management</h2>
          </div>
          <button className="close-btn" onClick={onClose} title="Close Settings">
            <X size={20} />
          </button>
        </div>

        {/* Modal Navigation Tabs */}
        <div className="settings-nav-tabs">
          <button 
            type="button"
            className={`settings-nav-btn ${activeSettingsTab === 'database' ? 'active' : ''}`}
            onClick={() => setActiveSettingsTab('database')}
          >
            <Database size={15} />
            <span>Supabase Cloud DB</span>
          </button>
          <button 
            type="button"
            className={`settings-nav-btn ${activeSettingsTab === 'security' ? 'active' : ''}`}
            onClick={() => setActiveSettingsTab('security')}
          >
            <Users size={15} />
            <span>Staff & Teachers</span>
          </button>
          <button 
            type="button"
            className={`settings-nav-btn ${activeSettingsTab === 'backup' ? 'active' : ''}`}
            onClick={() => setActiveSettingsTab('backup')}
          >
            <FolderArchive size={15} />
            <span>Data & Backup</span>
          </button>
        </div>

        {/* TAB 1: DATABASE & SUPABASE */}
        {activeSettingsTab === 'database' && (
          <div className="settings-tab-content">
            <form onSubmit={handleTestAndSave} className="admission-form">
              <div className="settings-notice">
                <strong>Free Cloud PostgreSQL with Real-time:</strong> Enter your Supabase Project URL and Anon Key to activate permanent live real-time sync.
              </div>

              <div className="form-group">
                <label className="form-label">Supabase Project URL *</label>
                <input 
                  type="url"
                  className={`form-input ${dbErrors.url ? 'input-error' : ''}`}
                  placeholder="https://your-project.supabase.co"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    if (dbErrors.url) setDbErrors(prev => ({ ...prev, url: null }));
                  }}
                />
                {dbErrors.url && (
                  <span className="field-error-text" style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>
                    {dbErrors.url}
                  </span>
                )}
              </div>

              <div className="form-group">
                <label className="form-label">Supabase Anon Public API Key *</label>
                <input 
                  type="password"
                  className={`form-input ${dbErrors.anonKey ? 'input-error' : ''}`}
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                  value={anonKey}
                  onChange={(e) => {
                    setAnonKey(e.target.value);
                    if (dbErrors.anonKey) setDbErrors(prev => ({ ...prev, anonKey: null }));
                  }}
                />
                {dbErrors.anonKey && (
                  <span className="field-error-text" style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>
                    {dbErrors.anonKey}
                  </span>
                )}
              </div>

              {testResult && (
                <div className={`connection-alert ${testResult.success ? 'alert-success' : 'alert-danger'}`}>
                  {testResult.message}
                </div>
              )}

              <div className="modal-actions-flex">
                {currentConfig.isConnected && (
                  <button type="button" className="btn btn-danger btn-sm" onClick={handleDisconnect}>
                    Disconnect
                  </button>
                )}
                <button type="submit" className="btn btn-primary" disabled={testing || !url || !anonKey}>
                  {testing ? 'Testing...' : 'Test & Connect to Supabase'}
                </button>
              </div>
            </form>

            <hr className="divider mt-4 mb-4" />

            {/* SQL Schema Copy Section */}
            <div className="sql-section">
              <div className="flex justify-between items-center mb-2">
                <div className="font-semibold text-xs text-secondary">
                  Supabase SQL Table Schema & Realtime Setup:
                </div>
                <button className="btn btn-secondary btn-sm" onClick={copySql}>
                  {copiedSql ? <Check size={14} className="text-emerald" /> : <Copy size={14} />}
                  <span>{copiedSql ? 'Copied!' : 'Copy SQL Script'}</span>
                </button>
              </div>
              <pre className="sql-snippet-box">
                <code>{sqlCode}</code>
              </pre>
            </div>
          </div>
        )}

        {/* TAB 2: STAFF & TEACHERS MANAGEMENT */}
        {activeSettingsTab === 'security' && (
          <div className="settings-tab-content">
            <div className="settings-notice mb-3">
              <strong>Staff Roles & Student Privacy:</strong>
              <div className="text-xs text-muted mt-1 leading-relaxed">
                • <strong>Admin</strong> has full access to financial data, fees, admissions, and student records.<br />
                • <strong>Teachers</strong> can only take attendance, submit monthly feedback, and enter test marks for their assigned batch(es). <em>All student personal details (parent names, phone numbers, schools, addresses, fee records) are strictly hidden from teachers.</em>
              </div>
            </div>

            {staffMsg && (
              <div className={`connection-alert ${staffMsg.type === 'success' ? 'alert-success' : 'alert-danger'} mb-3`}>
                {staffMsg.type === 'success' ? <Check size={16} /> : <AlertTriangle size={16} />}
                <span>{staffMsg.text}</span>
              </div>
            )}

            {/* Section 1: Admin Account */}
            <div className="security-card mb-4">
              <div className="security-card-header">
                <ShieldCheck size={16} className="text-primary" />
                <span className="font-semibold text-sm text-white">Admin Account (Tuition Director)</span>
              </div>
              <form onSubmit={handleSaveAdminCreds}>
                <div className="form-grid-2">
                  <div className="form-group mb-2">
                    <label className="form-label">Admin Username *</label>
                    <input 
                      type="text" 
                      className={`form-input ${adminErrors.adminUser ? 'input-error' : ''}`}
                      value={adminUser} 
                      onChange={(e) => {
                        setAdminUser(e.target.value);
                        if (adminErrors.adminUser) setAdminErrors(prev => ({ ...prev, adminUser: null }));
                      }} 
                    />
                    {adminErrors.adminUser && (
                      <span className="field-error-text" style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>
                        {adminErrors.adminUser}
                      </span>
                    )}
                  </div>
                  <div className="form-group mb-2">
                    <label className="form-label">Admin Password *</label>
                    <div className="input-with-icon-right">
                      <input 
                        type={showAdminPass ? 'text' : 'password'} 
                        className={`form-input ${adminErrors.adminPass ? 'input-error' : ''}`}
                        value={adminPass} 
                        onChange={(e) => {
                          setAdminPass(e.target.value);
                          if (adminErrors.adminPass) setAdminErrors(prev => ({ ...prev, adminPass: null }));
                        }} 
                      />
                      <button 
                        type="button" 
                        className="pass-eye-btn" 
                        onClick={() => setShowAdminPass(!showAdminPass)}
                        title={showAdminPass ? "Hide password" : "Show password"}
                      >
                        {showAdminPass ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    {adminErrors.adminPass && (
                      <span className="field-error-text" style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>
                        {adminErrors.adminPass}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex justify-end mt-2">
                  <button type="submit" className="btn btn-primary btn-sm">
                    <Check size={14} />
                    <span>Save Admin Credentials</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Section 2: Teacher Accounts Management */}
            <div className="security-card">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <GraduationCap size={18} className="text-emerald" />
                  <div>
                    <span className="font-semibold text-sm text-white">Teacher & Faculty Accounts</span>
                    <span className="badge badge-class ml-2">{teachers.length} Active</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    type="button" 
                    className="btn btn-secondary btn-sm"
                    onClick={handleSyncTeachersToDb}
                    disabled={isSyncingFaculty}
                    title="Directly save/sync all faculty accounts to Supabase PostgreSQL Database"
                  >
                    <RefreshCw size={13} className={isSyncingFaculty ? 'animate-spin' : ''} />
                    <span>{isSyncingFaculty ? 'Syncing...' : 'Sync to Database'}</span>
                  </button>
                  {!showAddTeacher && (
                    <button 
                      type="button" 
                      className="btn btn-success btn-sm"
                      onClick={() => {
                        setTeacherErrors({});
                        setStaffMsg(null);
                        setShowAddTeacher(true);
                      }}
                    >
                      <Plus size={14} />
                      <span>Add New Teacher</span>
                    </button>
                  )}
                </div>
              </div>

              {staffMsg && (
                <div className={`connection-alert ${staffMsg.type === 'success' ? 'alert-success' : 'alert-danger'} mb-3`}>
                  {staffMsg.type === 'success' ? <Check size={16} /> : <AlertTriangle size={16} />}
                  <span>{staffMsg.text}</span>
                </div>
              )}

              {/* Database Status Info Banner */}
              <div className="flex items-center justify-between p-2 mb-3 rounded text-xs" style={{ background: 'rgba(99, 102, 241, 0.08)', border: '1px solid rgba(99, 102, 241, 0.2)' }}>
                <span className="text-slate-300 flex items-center gap-1.5">
                  <Database size={13} className="text-indigo-400" />
                  Database Table: <strong className="text-white">staff_accounts</strong> (Supabase PostgreSQL)
                </span>
                <span className="text-xs text-indigo-300 font-medium">
                  {teachers.length} Teacher{teachers.length === 1 ? '' : 's'} Configured
                </span>
              </div>

              {/* Add New Teacher Form */}
              {showAddTeacher && (
                <div className="add-teacher-form-card mb-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-bold text-xs text-white">Create New Teacher Account</span>
                    <button 
                      type="button" 
                      className="btn-delete-mini"
                      onClick={() => setShowAddTeacher(false)}
                      title="Cancel"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <form onSubmit={handleAddNewTeacher} noValidate>
                    <div className="form-grid-2">
                      <div className="form-group mb-2">
                        <label className="form-label">Teacher Name *</label>
                        <input 
                          type="text" 
                          placeholder="e.g. Mrs. S. Lakshmi"
                          className={`form-input ${teacherErrors.newTeacherName ? 'input-error' : ''}`}
                          value={newTeacherName}
                          onChange={(e) => {
                            setNewTeacherName(e.target.value);
                            if (teacherErrors.newTeacherName || teacherErrors.form) setTeacherErrors(prev => ({ ...prev, newTeacherName: null, form: null }));
                          }}
                        />
                        {teacherErrors.newTeacherName && (
                          <span className="field-error-text" style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>
                            {teacherErrors.newTeacherName}
                          </span>
                        )}
                      </div>
                      <div className="form-group mb-2">
                        <label className="form-label">Subject / Faculty Specialization</label>
                        <input 
                          type="text" 
                          placeholder="e.g. Science & English or Maths"
                          className="form-input"
                          value={newTeacherSubject}
                          onChange={(e) => setNewTeacherSubject(e.target.value)}
                        />
                      </div>
                      <div className="form-group mb-2">
                        <label className="form-label">Teacher Username *</label>
                        <input 
                          type="text" 
                          placeholder="e.g. lakshmi"
                          className={`form-input font-mono ${teacherErrors.newTeacherUsername ? 'input-error' : ''}`}
                          value={newTeacherUsername}
                          onChange={(e) => {
                            setNewTeacherUsername(e.target.value);
                            if (teacherErrors.newTeacherUsername || teacherErrors.form) setTeacherErrors(prev => ({ ...prev, newTeacherUsername: null, form: null }));
                          }}
                        />
                        {teacherErrors.newTeacherUsername && (
                          <span className="field-error-text" style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>
                            {teacherErrors.newTeacherUsername}
                          </span>
                        )}
                      </div>
                      <div className="form-group mb-2">
                        <label className="form-label">Login Password *</label>
                        <input 
                          type="text" 
                          placeholder="e.g. teach123"
                          className={`form-input font-mono ${teacherErrors.newTeacherPassword ? 'input-error' : ''}`}
                          value={newTeacherPassword}
                          onChange={(e) => {
                            setNewTeacherPassword(e.target.value);
                            if (teacherErrors.newTeacherPassword || teacherErrors.form) setTeacherErrors(prev => ({ ...prev, newTeacherPassword: null, form: null }));
                          }}
                        />
                        {teacherErrors.newTeacherPassword && (
                          <span className="field-error-text" style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>
                            {teacherErrors.newTeacherPassword}
                          </span>
                        )}
                      </div>
                      <div className="form-group mb-2">
                        <label className="form-label">Contact Mobile (Optional)</label>
                        <input 
                          type="text" 
                          placeholder="e.g. 9848266892"
                          className="form-input"
                          value={newTeacherPhone}
                          onChange={(e) => setNewTeacherPhone(e.target.value)}
                        />
                      </div>
                      <div className="form-group mb-2">
                        <label className="form-label">Email Address (Optional)</label>
                        <input 
                          type="email" 
                          placeholder="e.g. teacher@hayagriva.edu"
                          className={`form-input ${teacherErrors.newTeacherEmail ? 'input-error' : ''}`}
                          value={newTeacherEmail}
                          onChange={(e) => {
                            setNewTeacherEmail(e.target.value);
                            if (teacherErrors.newTeacherEmail) setTeacherErrors(prev => ({ ...prev, newTeacherEmail: null, form: null }));
                          }}
                        />
                        {teacherErrors.newTeacherEmail && (
                          <span className="field-error-text" style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>
                            {teacherErrors.newTeacherEmail}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="form-group mb-2 mt-2">
                      <div className="flex items-center justify-between mb-1">
                        <label className="form-label mb-0 text-xs text-slate-300 font-semibold">Assign Batches (Multi-Class Student Scope)</label>
                        <span className="text-xs text-muted">Teacher accesses all students in selected batches regardless of class</span>
                      </div>
                      <div className="teacher-batch-chips">
                        {allBatches.map(b => {
                          const isAssigned = newTeacherBatches.some(id => String(id) === String(b.id));
                          return (
                            <button
                              key={b.id}
                              type="button"
                              className={`batch-chip-btn ${isAssigned ? 'assigned' : ''}`}
                              onClick={() => {
                                setNewTeacherBatches(prev => {
                                  const exists = prev.some(id => String(id) === String(b.id));
                                  return exists 
                                    ? prev.filter(id => String(id) !== String(b.id)) 
                                    : [...prev, b.id];
                                });
                              }}
                            >
                              <Check size={11} className={isAssigned ? 'icon-show' : 'icon-hide'} />
                              <span>{b.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Direct Students by Name Picker */}
                    <div className="form-group mb-2 mt-2 pt-2 border-top-subtle">
                      <div className="flex items-center justify-between mb-1">
                        <label className="form-label mb-0 text-xs text-slate-300 font-semibold flex items-center gap-2">
                          <UserCheck size={14} className="text-emerald flex-shrink-0" />
                          <span>Assign Specific Students by Name ({newTeacherStudents.length} selected)</span>
                        </label>
                        {newTeacherStudents.length > 0 && (
                          <button
                            type="button"
                            className="btn-link-action text-xs text-rose-400"
                            onClick={() => setNewTeacherStudents([])}
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <div className="search-input-box mb-2">
                        <Search size={13} className="search-icon" />
                        <input
                          type="text"
                          className="form-input text-xs"
                          placeholder="Search student names by typing..."
                          value={newTeacherStudentQuery}
                          onChange={(e) => setNewTeacherStudentQuery(e.target.value)}
                        />
                      </div>
                      <div className="teacher-student-chips-list" style={{ maxHeight: '140px', overflowY: 'auto' }}>
                        {allStudents
                          .filter(s => {
                            if (!s) return false;
                            const st = String(s.status || '').toUpperCase();
                            return st !== 'INACTIVE' && st !== 'DISABLED' && st !== 'DELETED';
                          })
                          .filter(s => {
                            if (!newTeacherStudentQuery.trim()) return true;
                            const q = newTeacherStudentQuery.toLowerCase().trim();
                            return (s.name && s.name.toLowerCase().includes(q)) || 
                                   (s.admissionNo && s.admissionNo.toLowerCase().includes(q));
                          })
                          .map(student => {
                            const isAssigned = newTeacherStudents.some(id => String(id) === String(student.id));
                            return (
                              <button
                                key={student.id}
                                type="button"
                                className={`student-select-pill ${isAssigned ? 'assigned' : ''}`}
                                onClick={() => {
                                  setNewTeacherStudents(prev => {
                                    const exists = prev.some(id => String(id) === String(student.id));
                                    return exists
                                      ? prev.filter(id => String(id) !== String(student.id))
                                      : [...prev, student.id];
                                  });
                                }}
                              >
                                <Check size={11} className={isAssigned ? 'icon-show' : 'icon-hide'} />
                                <span>{student.name}</span>
                                <span className="pill-class-badge font-mono">({(student.classCode || '').replace('CLASS_', '')})</span>
                              </button>
                            );
                          })}
                      </div>
                    </div>

                    {teacherErrors.form && (
                      <div className="connection-alert alert-danger mt-3 mb-2" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <AlertTriangle size={16} />
                        <span>{teacherErrors.form}</span>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 mt-3">
                      <button 
                        type="button" 
                        className="btn btn-secondary btn-sm"
                        disabled={isCreatingTeacher}
                        onClick={() => {
                          setShowAddTeacher(false);
                          setTeacherErrors({});
                        }}
                      >
                        Cancel
                      </button>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={isCreatingTeacher}>
                        <Plus size={14} />
                        <span>{isCreatingTeacher ? 'Creating Account...' : 'Create Teacher Account'}</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Existing Teachers List */}
              <div className="teachers-list-container">
                {teachers.map((teacher) => {
                  const isVisible = !!teacherPassVisible[teacher.id];
                  return (
                    <div key={teacher.id} className="teacher-account-card">
                      <div className="teacher-account-header-row">
                        <div className="teacher-info-col">
                          <div className="font-semibold text-sm text-white flex items-center gap-2">
                            <span>{teacher.name}</span>
                            {teacher.subject && (
                              <span className="badge badge-class text-xs">{teacher.subject}</span>
                            )}
                          </div>
                          <div className="text-xs text-muted font-mono mt-0.5">
                            Username: <strong className="text-emerald">@{teacher.username}</strong>
                          </div>
                          {(teacher.phone || teacher.email) && (
                            <div className="flex items-center gap-3 mt-1 text-xs text-slate-300">
                              {teacher.phone && (
                                <span className="flex items-center gap-1 font-mono">
                                  <Phone size={11} className="text-muted" /> {teacher.phone}
                                </span>
                              )}
                              {teacher.email && (
                                <span className="flex items-center gap-1">
                                  <Mail size={11} className="text-muted" /> {teacher.email}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="teacher-creds-col">
                            <span className="text-xs text-muted">Password:</span>
                            <span className="font-mono text-xs text-secondary teacher-pass-field">
                              {isVisible ? teacher.password : '••••••••'}
                            </span>
                            <button 
                              type="button" 
                              className="pass-eye-btn-inline"
                              onClick={() => toggleTeacherPass(teacher.id)}
                              title={isVisible ? "Hide password" : "Reveal password"}
                            >
                              {isVisible ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                          </div>

                          <div className="teacher-actions-col flex items-center gap-1.5">
                            <button 
                              type="button" 
                              className="btn-edit-mini"
                              title="Edit Teacher Credentials & Details"
                              onClick={() => {
                                if (editingTeacherId === teacher.id) {
                                  handleCancelEditTeacher();
                                } else {
                                  handleStartEditTeacher(teacher);
                                }
                              }}
                            >
                              <Edit3 size={13} />
                              <span>{editingTeacherId === teacher.id ? 'Close' : 'Edit'}</span>
                            </button>
                            <button 
                              type="button" 
                              className="btn-delete-mini"
                              title="Delete Teacher Account"
                              onClick={() => handleDeleteTeacher(teacher.id, teacher.name)}
                              disabled={teachers.length <= 1}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Inline Edit Form for Teacher Credentials */}
                      {editingTeacherId === teacher.id && (
                        <div className="edit-teacher-form-card mt-3 mb-3 p-3.5" style={{ background: 'rgba(99, 102, 241, 0.08)', borderRadius: '10px', border: '1px solid rgba(99, 102, 241, 0.35)' }}>
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-bold text-xs text-indigo-300 flex items-center gap-1.5">
                              <Edit3 size={13} /> Edit Credentials for {teacher.name}
                            </span>
                            <button 
                              type="button" 
                              className="btn-delete-mini"
                              onClick={handleCancelEditTeacher}
                              title="Cancel"
                            >
                              <X size={14} />
                            </button>
                          </div>

                          <form onSubmit={handleSaveEditTeacher}>
                            <div className="form-grid-2">
                              <div className="form-group mb-2">
                                <label className="form-label">Teacher Name *</label>
                                <input 
                                  type="text" 
                                  className={`form-input ${editTeacherErrors.name ? 'input-error' : ''}`}
                                  value={editTeacherName}
                                  onChange={(e) => {
                                    setEditTeacherName(e.target.value);
                                    if (editTeacherErrors.name) setEditTeacherErrors(prev => ({ ...prev, name: null }));
                                  }}
                                />
                                {editTeacherErrors.name && (
                                  <span className="field-error-text" style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '2px', display: 'block' }}>
                                    {editTeacherErrors.name}
                                  </span>
                                )}
                              </div>

                              <div className="form-group mb-2">
                                <label className="form-label">Subject / Faculty Specialization</label>
                                <input 
                                  type="text" 
                                  className="form-input"
                                  value={editTeacherSubject}
                                  onChange={(e) => setEditTeacherSubject(e.target.value)}
                                />
                              </div>

                              <div className="form-group mb-2">
                                <label className="form-label">Teacher Username *</label>
                                <input 
                                  type="text" 
                                  className={`form-input font-mono ${editTeacherErrors.username ? 'input-error' : ''}`}
                                  value={editTeacherUsername}
                                  onChange={(e) => {
                                    setEditTeacherUsername(e.target.value);
                                    if (editTeacherErrors.username) setEditTeacherErrors(prev => ({ ...prev, username: null }));
                                  }}
                                />
                                {editTeacherErrors.username && (
                                  <span className="field-error-text" style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '2px', display: 'block' }}>
                                    {editTeacherErrors.username}
                                  </span>
                                )}
                              </div>

                              <div className="form-group mb-2">
                                <label className="form-label">Login Password *</label>
                                <div className="input-with-icon-right">
                                  <input 
                                    type={editTeacherPassVisible ? 'text' : 'password'}
                                    className={`form-input font-mono ${editTeacherErrors.password ? 'input-error' : ''}`}
                                    value={editTeacherPassword}
                                    onChange={(e) => {
                                      setEditTeacherPassword(e.target.value);
                                      if (editTeacherErrors.password) setEditTeacherErrors(prev => ({ ...prev, password: null }));
                                    }}
                                  />
                                  <button 
                                    type="button" 
                                    className="pass-eye-btn" 
                                    onClick={() => setEditTeacherPassVisible(!editTeacherPassVisible)}
                                    title={editTeacherPassVisible ? "Hide password" : "Show password"}
                                  >
                                    {editTeacherPassVisible ? <EyeOff size={14} /> : <Eye size={14} />}
                                  </button>
                                </div>
                                {editTeacherErrors.password && (
                                  <span className="field-error-text" style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '2px', display: 'block' }}>
                                    {editTeacherErrors.password}
                                  </span>
                                )}
                              </div>

                              <div className="form-group mb-2">
                                <label className="form-label">Contact Mobile (Optional)</label>
                                <input 
                                  type="text" 
                                  placeholder="e.g. 9848266892"
                                  className="form-input"
                                  value={editTeacherPhone}
                                  onChange={(e) => setEditTeacherPhone(e.target.value)}
                                />
                              </div>

                              <div className="form-group mb-2">
                                <label className="form-label">Email Address (Optional)</label>
                                <input 
                                  type="email" 
                                  placeholder="e.g. teacher@hayagriva.edu"
                                  className="form-input"
                                  value={editTeacherEmail}
                                  onChange={(e) => setEditTeacherEmail(e.target.value)}
                                />
                              </div>
                            </div>

                            <div className="form-group mb-2 mt-2">
                              <label className="form-label mb-1 text-xs text-slate-300 font-semibold">Assigned Batches</label>
                              <div className="teacher-batch-chips">
                                {allBatches.map(b => {
                                  const isAssigned = editTeacherBatches.some(id => String(id) === String(b.id));
                                  return (
                                    <button
                                      key={b.id}
                                      type="button"
                                      className={`batch-chip-btn ${isAssigned ? 'assigned' : ''}`}
                                      onClick={() => {
                                        setEditTeacherBatches(prev => {
                                          const exists = prev.some(id => String(id) === String(b.id));
                                          return exists 
                                            ? prev.filter(id => String(id) !== String(b.id)) 
                                            : [...prev, b.id];
                                        });
                                      }}
                                    >
                                      <Check size={11} className={isAssigned ? 'icon-show' : 'icon-hide'} />
                                      <span>{b.name}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="flex justify-end gap-2 mt-3 pt-2" style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
                              <button 
                                type="button" 
                                className="btn btn-secondary btn-sm"
                                onClick={handleCancelEditTeacher}
                                disabled={isSavingTeacher}
                              >
                                Cancel
                              </button>
                              <button type="submit" className="btn btn-primary btn-sm" disabled={isSavingTeacher}>
                                <Check size={14} />
                                <span>{isSavingTeacher ? 'Saving to Database...' : 'Save Credentials'}</span>
                              </button>
                            </div>
                          </form>
                        </div>
                      )}

                      {/* Local In-Place Feedback Banner for Teacher Scope */}
                      {scopeFeedback[teacher.id] && (
                        <div className={`scope-inline-feedback-banner ${scopeFeedback[teacher.id].saved ? 'success' : 'info'} mt-2 mb-2`}>
                          {scopeFeedback[teacher.id].saved ? (
                            <CheckCircle size={15} className="text-emerald-400 flex-shrink-0 animate-bounce" />
                          ) : (
                            <Check size={14} className="text-indigo-400 flex-shrink-0" />
                          )}
                          <span className="font-semibold">{scopeFeedback[teacher.id].text}</span>
                        </div>
                      )}

                      {/* Scoped Batch Assignment Row */}
                      <div className="teacher-batches-selector-row">
                        <div className="teacher-batches-header">
                          <div className="teacher-batches-title-row">
                            <Users size={14} className="text-emerald flex-shrink-0" />
                            <span className="font-semibold text-slate-200 text-xs">
                              Assigned Batches ({(teacher.assignedBatchIds || []).length}):
                            </span>
                            <span className="text-xs text-muted teacher-batches-desc">— Teacher can access all students enrolled in these batches across any standard</span>
                          </div>
                          <div className="teacher-batches-actions">
                            <button 
                              type="button" 
                              className="btn-link-action text-primary"
                              onClick={() => handleAssignAllBatches(teacher.id)}
                            >
                              All
                            </button>
                            <span className="text-muted">•</span>
                            <button 
                              type="button" 
                              className="btn-link-action text-rose-400"
                              onClick={() => handleClearBatches(teacher.id)}
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        <div className="teacher-batch-chips">
                          {allBatches.map(b => {
                            const isAssigned = (teacher.assignedBatchIds || []).some(id => String(id) === String(b.id));
                            const studentsInB = allStudents.filter(s => {
                              if (!s) return false;
                              const st = String(s.status || '').toUpperCase();
                              if (st === 'INACTIVE' || st === 'DISABLED' || st === 'DELETED') return false;
                              return String(s.batchId) === String(b.id);
                            });
                            const namesInB = studentsInB.map(s => s.name).join(', ');
                            return (
                              <button
                                key={b.id}
                                type="button"
                                className={`batch-chip-btn ${isAssigned ? 'assigned' : ''}`}
                                onClick={() => handleToggleTeacherBatch(teacher.id, b.id)}
                                title={`${b.name} (${b.timing})\nEnrolled students (${studentsInB.length}): ${namesInB || 'None'}`}
                              >
                                <Check size={11} className={isAssigned ? 'icon-show' : 'icon-hide'} />
                                <span>{b.name} ({studentsInB.length})</span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Student-wise Direct Assignment by Name */}
                        <div className="teacher-direct-students-section mt-2 pt-2 border-top-subtle">
                          <div className="teacher-direct-students-header">
                            <button
                              type="button"
                              className="btn-toggle-expand"
                              onClick={() => {
                                setExpandedTeacherStudentPicker(prev => ({
                                  ...prev,
                                  [teacher.id]: prev[teacher.id] !== undefined ? !prev[teacher.id] : true
                                }));
                              }}
                            >
                              <UserCheck size={14} className="text-emerald flex-shrink-0" />
                              <span className="font-semibold text-slate-200 text-xs">
                                Select Specific Students by Name ({(teacher.assignedStudentIds || []).length} assigned)
                              </span>
                              {(expandedTeacherStudentPicker[teacher.id] ?? ((teacher.assignedStudentIds || []).length > 0)) ? <ChevronUp size={14} className="flex-shrink-0 text-muted" /> : <ChevronDown size={14} className="flex-shrink-0 text-muted" />}
                            </button>

                            <div className="flex items-center gap-1.5 text-xs">
                              {(teacher.assignedStudentIds || []).length > 0 && (
                                <button
                                  type="button"
                                  className="btn-link-action text-rose-400"
                                  onClick={() => handleClearTeacherStudents(teacher.id)}
                                >
                                  Clear Students
                                </button>
                              )}
                            </div>
                          </div>

                          {(expandedTeacherStudentPicker[teacher.id] ?? ((teacher.assignedStudentIds || []).length > 0)) && (() => {
                            const curClassFilter = teacherStudentClassFilter[teacher.id] || 'ALL';
                            const filteredStudents = allStudents
                              .filter(s => {
                                if (!s) return false;
                                const st = String(s.status || '').toUpperCase();
                                return st !== 'INACTIVE' && st !== 'DISABLED' && st !== 'DELETED';
                              })
                              .filter(s => {
                                if (curClassFilter !== 'ALL' && s.classCode !== curClassFilter) return false;
                                if (!teacherStudentSearchQuery.trim()) return true;
                                const q = teacherStudentSearchQuery.toLowerCase().trim();
                                return (s.name && s.name.toLowerCase().includes(q)) || 
                                       (s.admissionNo && s.admissionNo.toLowerCase().includes(q));
                              });

                            const isSavedRecently = scopeFeedback[teacher.id]?.saved;

                            return (
                              <div className="teacher-student-picker-box mt-2">
                                <div className="search-input-box mb-1.5">
                                  <Search size={14} className="search-icon" />
                                  <input
                                    type="text"
                                    className="form-input text-xs"
                                    placeholder="Filter student names or roll numbers..."
                                    value={teacherStudentSearchQuery}
                                    onChange={(e) => setTeacherStudentSearchQuery(e.target.value)}
                                  />
                                  {teacherStudentSearchQuery && (
                                    <button
                                      type="button"
                                      className="clear-search-btn-inline"
                                      onClick={() => setTeacherStudentSearchQuery('')}
                                      title="Clear search"
                                    >
                                      <X size={12} />
                                    </button>
                                  )}
                                </div>

                                {/* Quick Class Standard Filter Chips */}
                                <div className="scope-class-filter-chips mb-2 flex items-center gap-1 flex-wrap">
                                  <span className="text-xs text-muted font-medium mr-1">Standard:</span>
                                  {availableClasses.map(clsCode => {
                                    const isCurrent = curClassFilter === clsCode;
                                    const label = clsCode === 'ALL' ? 'All Classes' : clsCode.replace('CLASS_', 'Class ');
                                    return (
                                      <button
                                        key={clsCode}
                                        type="button"
                                        className={`scope-filter-chip ${isCurrent ? 'active' : ''}`}
                                        onClick={() => setTeacherStudentClassFilter(prev => ({
                                          ...prev,
                                          [teacher.id]: clsCode
                                        }))}
                                      >
                                        {label}
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="teacher-student-chips-list">
                                  {filteredStudents.length === 0 ? (
                                    <div className="text-xs text-muted p-2 text-center w-full">
                                      No students match the current search / filter.
                                    </div>
                                  ) : (
                                    filteredStudents.map(student => {
                                      const isAssigned = (teacher.assignedStudentIds || []).some(id => String(id) === String(student.id));
                                      const sBatch = allBatches.find(b => String(b.id) === String(student.batchId));
                                      return (
                                        <button
                                          key={student.id}
                                          type="button"
                                          className={`student-select-pill ${isAssigned ? 'assigned' : ''}`}
                                          onClick={() => handleToggleTeacherStudent(teacher.id, student.id)}
                                          title={`Class: ${student.classCode} • Current Batch: ${sBatch?.name || 'Unassigned'}`}
                                        >
                                          <Check size={11} className={isAssigned ? 'icon-show' : 'icon-hide'} />
                                          <span>{student.name}</span>
                                          <span className="pill-class-badge font-mono">({(student.classCode || '').replace('CLASS_', '')})</span>
                                        </button>
                                      );
                                    })
                                  )}
                                </div>

                                {/* Save & Confirm Footer Bar */}
                                <div className="picker-footer-bar mt-2 pt-2 border-top-subtle flex items-center justify-between flex-wrap gap-2">
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-xs text-primary font-medium"
                                      onClick={() => handleSelectFilteredStudents(teacher.id, filteredStudents.map(s => s.id))}
                                      title={`Select all ${filteredStudents.length} displayed students`}
                                    >
                                      Select Filtered ({filteredStudents.length})
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-xs text-rose-400 font-medium"
                                      onClick={() => handleClearTeacherStudents(teacher.id)}
                                    >
                                      Clear All
                                    </button>
                                  </div>

                                  <button
                                    type="button"
                                    className={`btn ${isSavedRecently ? 'btn-success' : 'btn-primary'} btn-xs flex items-center gap-1.5 transition-all`}
                                    style={isSavedRecently ? { boxShadow: '0 0 12px rgba(16, 185, 129, 0.4)' } : {}}
                                    onClick={() => handleSaveTeacherStudentScope(teacher.id)}
                                    title="Save and lock this student scope to teacher account"
                                  >
                                    {isSavedRecently ? (
                                      <>
                                        <CheckCircle size={14} className="text-white animate-pulse" />
                                        <span className="font-bold">✓ Scope Saved! ({(teacher.assignedStudentIds || []).length} Students)</span>
                                      </>
                                    ) : (
                                      <>
                                        <Check size={13} />
                                        <span>Save Student Scope ({(teacher.assignedStudentIds || []).length} Selected)</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: DATA BACKUP & RESET */}
        {activeSettingsTab === 'backup' && (
          <div className="settings-tab-content">
            {/* Cloud Push */}
            {currentConfig.isConnected && (
              <div className="backup-card mb-4">
                <div>
                  <div className="font-semibold text-sm text-primary">Live Cloud Push</div>
                  <div className="text-xs text-muted">Upload and replace current tuition records directly into your Supabase database</div>
                </div>
                <button 
                  type="button" 
                  className="btn btn-primary btn-sm" 
                  onClick={handlePushToSupabase}
                  disabled={pushing}
                >
                  <CloudUpload size={14} />
                  <span>{pushing ? 'Uploading...' : 'Push Data to Supabase'}</span>
                </button>
              </div>
            )}

            {/* Export JSON */}
            <div className="backup-card mb-3">
              <div>
                <div className="font-semibold text-sm text-white">Download Offline Backup</div>
                <div className="text-xs text-muted">Save a complete JSON snapshot of all students, fees, and marks to your computer</div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={handleExportJson}>
                <Download size={14} />
                <span>Backup JSON</span>
              </button>
            </div>

            <div className="backup-card danger-card">
              <div>
                <div className="font-semibold text-sm text-rose-400">Start Fresh with 0 Students</div>
                <div className="text-xs text-muted">Clears all student, fee, attendance, and exam records while keeping your class and staff structure intact</div>
              </div>
              <button className="btn btn-danger btn-sm" onClick={handleStartClean}>
                <Trash2 size={14} />
                <span>Clear All Records</span>
              </button>
            </div>
          </div>
        )}
      </div>


      <style>{`
        .settings-modal {
          max-width: 650px;
        }
        .modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 20px;
          width: 100%;
        }
        .modal-title {
          font-size: 1.25rem;
          font-weight: 700;
          color: var(--text-primary);
          margin: 0;
        }
        .close-btn {
          background: transparent;
          border: none;
          color: var(--text-muted);
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 32px;
          height: 32px;
          border-radius: var(--radius-sm);
          transition: all 0.15s ease;
          padding: 0;
          flex-shrink: 0;
        }
        .close-btn:hover {
          color: white;
          background: rgba(255, 255, 255, 0.08);
        }
        .settings-notice {
          font-size: 0.8125rem;
          color: #C7D2FE;
          background: rgba(99, 102, 241, 0.1);
          border: 1px solid rgba(99, 102, 241, 0.25);
          padding: 12px 14px;
          border-radius: var(--radius-md);
          margin-bottom: 16px;
        }
        .connection-alert {
          padding: 10px 14px;
          border-radius: var(--radius-sm);
          font-size: 0.8125rem;
          margin-bottom: 14px;
        }
        .alert-success {
          background: rgba(16, 185, 129, 0.12);
          color: #34D399;
          border: 1px solid rgba(16, 185, 129, 0.3);
        }
        .alert-danger {
          background: rgba(244, 63, 94, 0.12);
          color: #FB7185;
          border: 1px solid rgba(244, 63, 94, 0.3);
        }
        .divider {
          border: none;
          border-top: 1px solid var(--border-subtle);
        }
        .sql-snippet-box {
          background: rgba(0, 0, 0, 0.5);
          padding: 12px;
          border-radius: var(--radius-md);
          font-family: monospace;
          font-size: 0.725rem;
          color: #94A3B8;
          max-height: 140px;
          overflow-y: auto;
          white-space: pre-wrap;
          border: 1px solid var(--border-subtle);
        }
        .data-management-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .settings-nav-tabs {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 6px;
          background: rgba(15, 23, 42, 0.6);
          padding: 4px;
          border-radius: var(--radius-lg);
          border: 1px solid var(--border-subtle);
          margin-bottom: 20px;
        }
        .settings-nav-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 9px 10px;
          font-size: 0.8125rem;
          font-weight: 600;
          border-radius: var(--radius-md);
          background: transparent;
          border: none;
          color: var(--text-secondary);
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .settings-nav-btn:hover {
          color: white;
          background: rgba(255, 255, 255, 0.05);
        }
        .settings-nav-btn.active {
          color: white;
          background: var(--primary-600);
          box-shadow: 0 2px 10px rgba(79, 70, 229, 0.4);
        }
        .security-card {
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid var(--border-subtle);
          border-radius: var(--radius-lg);
          padding: 16px;
        }
        .security-card-header {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 14px;
        }
        .input-with-icon-right {
          position: relative;
          display: flex;
          align-items: center;
        }
        .input-with-icon-right .form-input {
          padding-right: 36px;
        }
        .pass-eye-btn {
          position: absolute;
          right: 10px;
          background: transparent;
          border: none;
          color: var(--text-muted);
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 4px;
        }
        .pass-eye-btn:hover {
          color: white;
        }
        .add-teacher-form-card {
          background: rgba(16, 185, 129, 0.05);
          border: 1px solid rgba(16, 185, 129, 0.3);
          border-radius: var(--radius-md);
          padding: 14px;
        }
        .teachers-list-container {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .teacher-account-card {
          display: flex;
          flex-direction: column;
          padding: 12px 14px;
          background: rgba(255, 255, 255, 0.025);
          border: 1px solid rgba(255, 255, 255, 0.07);
          border-radius: var(--radius-md);
          gap: 10px;
        }
        .teacher-account-header-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }
        .teacher-batches-selector-row {
          display: flex;
          flex-direction: column;
          gap: 8px;
          padding-top: 8px;
          border-top: 1px solid rgba(255, 255, 255, 0.06);
        }
        .teacher-batches-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 2px;
        }
        .teacher-batches-title-row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          flex: 1;
        }
        .teacher-batches-desc {
          color: var(--text-muted);
          font-size: 0.725rem;
        }
        .teacher-batches-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.75rem;
        }
        .teacher-batch-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .batch-chip-btn {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 9px;
          border-radius: var(--radius-full);
          font-size: 0.725rem;
          font-weight: 500;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: var(--text-secondary);
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .batch-chip-btn:hover {
          background: rgba(255, 255, 255, 0.08);
          color: white;
          border-color: rgba(255, 255, 255, 0.2);
        }
        .batch-chip-btn.assigned {
          background: rgba(16, 185, 129, 0.15);
          border-color: rgba(16, 185, 129, 0.4);
          color: #A7F3D0;
          font-weight: 600;
        }
        .btn-link-action {
          background: none;
          border: none;
          cursor: pointer;
          font-size: 0.75rem;
          padding: 0 4px;
        }
        .btn-link-action:hover {
          text-decoration: underline;
        }
        .icon-show { display: inline-block; }
        .icon-hide { display: none; }
        .teacher-info-col {
          display: flex;
          flex-direction: column;
          min-width: 140px;
        }
        .teacher-creds-col {
          display: flex;
          align-items: center;
          gap: 6px;
          background: rgba(0, 0, 0, 0.25);
          padding: 4px 10px;
          border-radius: var(--radius-sm);
          border: 1px solid rgba(255, 255, 255, 0.06);
        }
        .teacher-pass-field {
          min-width: 70px;
        }
        .pass-eye-btn-inline {
          background: transparent;
          border: none;
          color: var(--text-muted);
          cursor: pointer;
          display: flex;
          align-items: center;
          padding: 2px;
        }
        .pass-eye-btn-inline:hover {
          color: white;
        }
        .teacher-actions-col {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .btn-edit-mini {
          background: rgba(99, 102, 241, 0.15);
          border: 1px solid rgba(99, 102, 241, 0.35);
          color: #a5b4fc;
          border-radius: var(--radius-sm);
          padding: 4px 8px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 0.75rem;
          font-weight: 500;
          transition: all 0.15s ease;
        }
        .btn-edit-mini:hover {
          background: rgba(99, 102, 241, 0.3);
          color: white;
          border-color: rgba(99, 102, 241, 0.6);
        }
        .btn-delete-mini {
          background: rgba(239, 68, 68, 0.12);
          border: 1px solid rgba(239, 68, 68, 0.3);
          color: #f87171;
          border-radius: var(--radius-sm);
          padding: 4px 6px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          transition: all 0.15s ease;
        }
        .btn-delete-mini:hover:not(:disabled) {
          background: rgba(239, 68, 68, 0.25);
          color: #fca5a5;
          border-color: rgba(239, 68, 68, 0.6);
        }
        .btn-delete-mini:disabled {
          opacity: 0.35;
          cursor: not-allowed;
        }
        .backup-card {
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid var(--border-subtle);
          border-radius: var(--radius-lg);
          padding: 14px 16px;
          gap: 12px;
        }
        .danger-card {
          border-color: rgba(244, 63, 94, 0.25);
          background: rgba(244, 63, 94, 0.05);
        }
        .teacher-direct-students-section {
          background: rgba(0, 0, 0, 0.2);
          border-radius: var(--radius-sm);
          padding: 8px 10px;
        }
        .teacher-direct-students-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
        }
        .btn-toggle-expand {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          background: transparent;
          border: none;
          cursor: pointer;
          padding: 3px 0;
          color: #E2E8F0;
          font-size: 0.78rem;
          font-weight: 600;
          transition: color 0.15s ease;
          text-align: left;
        }
        .btn-toggle-expand:hover {
          color: white;
        }
        .btn-toggle-expand svg {
          flex-shrink: 0;
        }
        .search-input-box {
          position: relative;
          display: flex;
          align-items: center;
          width: 100%;
        }
        .search-input-box .search-icon {
          position: absolute;
          left: 10px;
          top: 50%;
          transform: translateY(-50%);
          color: var(--text-muted);
          pointer-events: none;
          flex-shrink: 0;
        }
        .search-input-box input {
          padding-left: 32px !important;
          width: 100%;
          font-size: 0.78rem;
        }
        .teacher-student-picker-box {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .teacher-student-chips-list {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          max-height: 160px;
          overflow-y: auto;
          padding: 6px;
          background: rgba(0, 0, 0, 0.3);
          border-radius: var(--radius-sm);
          border: 1px solid rgba(255, 255, 255, 0.05);
        }
        .student-select-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 3px 8px;
          border-radius: var(--radius-full);
          font-size: 0.725rem;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: var(--text-secondary);
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .student-select-pill:hover {
          background: rgba(255, 255, 255, 0.08);
          color: white;
        }
        .student-select-pill.assigned {
          background: rgba(16, 185, 129, 0.15);
          border-color: rgba(16, 185, 129, 0.4);
          color: #A7F3D0;
          font-weight: 600;
        }
        .pill-class-badge {
          font-size: 0.65rem;
          color: var(--text-muted);
        }
        .scope-inline-feedback-banner {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 7px 12px;
          border-radius: var(--radius-sm);
          font-size: 0.78rem;
          transition: all 0.2s ease;
        }
        .scope-inline-feedback-banner.success {
          background: rgba(16, 185, 129, 0.15);
          border: 1px solid rgba(16, 185, 129, 0.35);
          color: #A7F3D0;
        }
        .scope-inline-feedback-banner.info {
          background: rgba(99, 102, 241, 0.12);
          border: 1px solid rgba(99, 102, 241, 0.3);
          color: #C7D2FE;
        }
        .scope-class-filter-chips {
          margin-top: 4px;
        }
        .scope-filter-chip {
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: var(--text-secondary);
          padding: 2px 8px;
          border-radius: var(--radius-full);
          font-size: 0.7rem;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .scope-filter-chip:hover {
          background: rgba(255, 255, 255, 0.1);
          color: white;
        }
        .scope-filter-chip.active {
          background: rgba(16, 185, 129, 0.2);
          border-color: rgba(16, 185, 129, 0.45);
          color: #A7F3D0;
          font-weight: 600;
        }
        .clear-search-btn-inline {
          position: absolute;
          right: 10px;
          top: 50%;
          transform: translateY(-50%);
          background: transparent;
          border: none;
          color: var(--text-muted);
          cursor: pointer;
          display: flex;
          align-items: center;
          padding: 2px;
        }
        .clear-search-btn-inline:hover {
          color: white;
        }

        .flex { display: flex; }
        .justify-between { justify-content: space-between; }
        .justify-end { justify-content: flex-end; }
        .items-center { align-items: center; }
        .gap-1 { gap: 4px; }
        .gap-1\.5 { gap: 6px; }
        .gap-2 { gap: 8px; }
        .gap-3 { gap: 12px; }
        .flex-shrink-0 { flex-shrink: 0; }
        .mt-3 { margin-top: 12px; }
        .mt-4 { margin-top: 16px; }
        .mb-3 { margin-bottom: 12px; }
        .mb-4 { margin-bottom: 16px; }
      `}</style>
    </div>
  );
}

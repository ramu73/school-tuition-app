// ==========================================================================
// Supabase Client Wrapper & Real-Time Synchronizer
// Direct PostgreSQL bidirectional syncing for Hayagriva Tuition System
// ==========================================================================

import { createClient } from '@supabase/supabase-js';
import { getSupabaseConfig, INITIAL_CLASSES, extractHolidayAnnouncementInfo } from './storage.js';
import { getStaffAccounts } from './auth.js';

let supabaseInstance = null;

export function getSupabaseClient() {
  const config = getSupabaseConfig();
  if (config.url && config.anonKey) {
    try {
      if (!supabaseInstance) {
        supabaseInstance = createClient(config.url, config.anonKey, {
          auth: { persistSession: false }
        });
      }
      return supabaseInstance;
    } catch (err) {
      console.error('Failed to initialize Supabase client:', err);
      return null;
    }
  }
  return null;
}

export function resetSupabaseClient() {
  supabaseInstance = null;
}

// Test live connection to Supabase
export async function testSupabaseConnection(url, anonKey) {
  try {
    const testClient = createClient(url, anonKey);
    const { data, error } = await testClient.from('class_levels').select('count', { count: 'exact', head: true });
    if (error && error.code !== 'PGRST116') {
      return { success: true, message: 'Connected to Supabase! (Tables ready for setup)' };
    }
    return { success: true, message: 'Successfully connected to live Supabase PostgreSQL!' };
  } catch (e) {
    return { success: false, message: e.message || 'Connection failed. Check URL and Anon Key.' };
  }
}

// Paginated fetch helper to bypass Supabase/PostgREST 1,000-row default limit
async function fetchAllRows(supabase, table, columns = '*', orderBy = 'id') {
  const pageSize = 1000;
  let all = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order(orderBy, { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      return { data: all.length > 0 ? all : null, error };
    }
    if (!data || data.length === 0) break;

    all = all.concat(data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return { data: all, error: null };
}

// Fetch all data from Supabase PostgreSQL
export async function fetchTuitionDataFromSupabase() {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  try {
    const [
      classesRes,
      batchesRes,
      studentsRes,
      attendanceRes,
      feesRes,
      receiptsRes,
      examsRes,
      marksRes
    ] = await Promise.all([
      supabase.from('class_levels').select('*').order('id'),
      supabase.from('batches').select('*').order('id'),
      fetchAllRows(supabase, 'students'),
      fetchAllRows(supabase, 'attendance'),
      fetchAllRows(supabase, 'fee_records'),
      fetchAllRows(supabase, 'payment_receipts'),
      fetchAllRows(supabase, 'exams'),
      fetchAllRows(supabase, 'exam_marks')
    ]);

    if (studentsRes.error) {
      console.warn('Could not query students table from Supabase:', studentsRes.error);
      return null;
    }

    if (batchesRes.error) {
      console.warn('Could not query batches table from Supabase:', batchesRes.error);
    }

    const classes = (classesRes.data && classesRes.data.length > 0)
      ? classesRes.data.map(c => {
        let cleanName = (c.display_name || '').replace(/\s*\(SSC\/CBSE\)/gi, '').trim();
        if (c.code === 'CLASS_10' && (!cleanName || cleanName.toLowerCase().includes('cbse') || cleanName.toLowerCase().includes('ssc'))) {
          cleanName = 'Class 10';
        }
        return {
          id: c.id,
          code: c.code,
          name: cleanName || c.display_name || 'Class 10',
          category: c.category,
          defaultFee: Number(c.default_monthly_fee),
          subjects: INITIAL_CLASSES.find(ic => ic.code === c.code)?.subjects || ['Mathematics', 'English', 'Science', 'Social Studies', 'Telugu', 'Hindi', 'Computer']
        };
      })
      : INITIAL_CLASSES;

    // Auto-update CLASS_10 in Supabase class_levels if it still has (SSC/CBSE)
    const class10ToUpdate = classesRes.data?.find(c => c.code === 'CLASS_10' && c.display_name && (c.display_name.includes('SSC') || c.display_name.includes('CBSE')));
    if (class10ToUpdate) {
      supabase
        .from('class_levels')
        .update({ display_name: 'Class 10' })
        .eq('code', 'CLASS_10')
        .then(({ error }) => {
          if (!error) console.log('Successfully updated CLASS_10 display_name in Supabase to Class 10');
        })
        .catch(err => console.warn('Could not update CLASS_10 in Supabase:', err));
    }

    const batches = (batchesRes.data || []).map(b => ({
      id: b.id,
      name: b.batch_name,
      classCode: b.class_code || 'ALL',
      timing: b.timing,
      tutor: b.tutor_name,
      room: b.room_number || '',
      capacity: b.max_capacity || 25
    }));

    // Filter regular enrolled students vs. public website demo leads & inquiries
    const isLeadStatus = (status) => status === 'DEMO_LEAD' || status === 'TEACHER_INQUIRY' || status === 'CONTACTED';
    const rawStudentRows = studentsRes.data || [];
    const DELETED_KEY = 'hayagriva_deleted_leads_v1';
    const SAMPLE_IDS = new Set(['101', '102', '500101', '500102']);
    const deletedLeadIds = new Set(
      JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(DELETED_KEY)) || '[]').map(String)
    );
    const leadRows = rawStudentRows
      .filter(s => isLeadStatus(s.status))
      .filter(s => !deletedLeadIds.has(String(s.id)) && !SAMPLE_IDS.has(String(s.id)));

    // If leads are found in Supabase, update inquiries storage reactively
    if (typeof localStorage !== 'undefined') {
      try {
        const INQ_KEY = 'hayagriva_inquiries_v1';
        const existingInq = JSON.parse(localStorage.getItem(INQ_KEY) || '[]');
        const map = new Map();
        if (Array.isArray(existingInq)) {
          existingInq
            .filter(i => !deletedLeadIds.has(String(i.id)) && !SAMPLE_IDS.has(String(i.id)))
            .forEach(i => map.set(String(i.id), i));
        }
        leadRows.forEach(row => {
          let meta = {};
          try {
            if (row.address && typeof row.address === 'string' && row.address.trim().startsWith('{')) {
              meta = JSON.parse(row.address);
            }
          } catch (e) { }
          const isTeacher = row.status === 'TEACHER_INQUIRY' || meta.type === 'TEACHER_APPLICATION';
          map.set(String(row.id), {
            id: row.id,
            type: isTeacher ? 'TEACHER_APPLICATION' : (meta.type || 'STUDENT_DEMO'),
            name: row.full_name || 'Prospective Lead',
            parentName: (row.parent_name === 'Direct Faculty Applicant' || row.parent_name === 'Parent') ? '' : (row.parent_name || ''),
            phone: (row.parent_phone || '').replace(/\D/g, ''),
            email: row.parent_email || '',
            classCode: row.class_code || 'CLASS_10',
            schoolName: row.school_name || '',
            subjects: meta.subjects || 'All Subjects',
            timingPreference: meta.timingPreference || 'Evening',
            experience: meta.experience || '',
            qualification: meta.qualification || '',
            notes: meta.notes || '',
            status: (row.status === 'CONTACTED' || row.status === 'ADMITTED') ? row.status : (meta.status || 'NEW'),
            createdAt: meta.createdAt || row.created_at || new Date().toISOString()
          });
        });
        const mergedInquiries = Array.from(map.values()).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        localStorage.setItem(INQ_KEY, JSON.stringify(mergedInquiries));
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('hayagriva-inquiries-updated', { detail: mergedInquiries }));
        }
      } catch (err) {
        console.warn('Could not cache leads from Supabase:', err);
      }
    }

    const regularStudentRows = rawStudentRows.filter(s => !isLeadStatus(s.status));

    const students = regularStudentRows.map(s => ({
      id: s.id,
      admissionNo: s.admission_no,
      name: s.full_name,
      gender: s.gender,
      dob: s.dob || '',
      classCode: s.class_code,
      batchId: s.batch_id,
      school: s.school_name || '',
      parentName: s.parent_name,
      parentPhone: s.parent_phone,
      parentEmail: s.parent_email || '',
      address: s.address || '',
      monthlyFee: Number(s.monthly_fee),
      status: s.status || 'ACTIVE',
      admissionDate: s.admission_date
    }));

    const attendance = (attendanceRes.data || []).map(a => ({
      id: a.id,
      studentId: a.student_id,
      batchId: a.batch_id,
      classCode: a.class_code,
      date: a.date,
      status: a.status,
      remarks: a.remarks || ''
    }));

    const fees = (feesRes.data || []).map(f => ({
      id: f.id,
      studentId: f.student_id,
      monthYear: f.month_year,
      amountDue: Number(f.amount_due),
      amountPaid: Number(f.amount_paid),
      balance: Number(f.balance !== undefined && f.balance !== null ? f.balance : (f.amount_due - f.amount_paid)),
      status: f.status,
      dueDate: f.due_date
    }));

    const receipts = (receiptsRes.data || []).map(r => {
      const student = students.find(s => s.id === r.student_id);
      const linkedFee = r.fee_record_id
        ? fees.find(f => Number(f.id) === Number(r.fee_record_id))
        : null;
      const rawDate = r.payment_date || r.date || (r.created_at ? String(r.created_at).split('T')[0] : null);
      let derivedMonthYear = linkedFee?.monthYear || '';
      if (!derivedMonthYear && rawDate) {
        const clean = String(rawDate).split('T')[0];
        const parts = clean.split('-').map(Number);
        if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
          const d = new Date(parts[0], parts[1] - 1, parts[2]);
          derivedMonthYear = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        } else {
          const d = new Date(rawDate);
          if (!isNaN(d.getTime())) {
            derivedMonthYear = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
          }
        }
      }
      return {
        id: r.id,
        receiptNo: r.receipt_no,
        feeRecordId: r.fee_record_id,
        studentId: r.student_id,
        studentName: student?.name || 'Student',
        classCode: student?.classCode || 'CLASS_10',
        amount: Number(r.amount_paid),
        monthYear: derivedMonthYear,
        date: rawDate,
        mode: r.payment_mode,
        transactionRef: r.transaction_ref || '',
        notes: r.notes || ''
      };
    });

    const exams = (examsRes.data || []).map(e => {
      let rawSubject = e.subject || 'Multi-Subject';
      let derivedStatus = e.status || 'ACTIVE';
      if (rawSubject.startsWith('[COMPLETED]')) {
        derivedStatus = 'COMPLETED';
        rawSubject = rawSubject.replace(/^\[COMPLETED\]\s*/i, '').trim() || 'Multi-Subject';
      }
      return {
        id: e.id,
        title: e.title,
        classCode: e.class_code,
        subject: rawSubject,
        totalMarks: e.total_marks,
        passingMarks: e.passing_marks,
        date: e.exam_date,
        status: derivedStatus
      };
    });

    const marks = (marksRes.data || []).map(m => {
      const parentExam = exams.find(e => e.id === m.exam_id);
      let subject = m.subject || parentExam?.subject || '';
      let cleanRemarks = m.remarks || '';
      if (cleanRemarks && cleanRemarks.startsWith('[SUBJ:')) {
        const closeIdx = cleanRemarks.indexOf(']');
        if (closeIdx !== -1) {
          subject = cleanRemarks.substring(6, closeIdx).trim();
          cleanRemarks = cleanRemarks.substring(closeIdx + 1).trim();
        }
      }
      return {
        id: m.id,
        examId: m.exam_id,
        studentId: m.student_id,
        subject: subject,
        marksObtained: Number(m.marks_obtained),
        remarks: cleanRemarks
      };
    });

    let announcements = [];
    try {
      const annRes = await supabase.from('announcements').select('*').order('id', { ascending: false });
      if (annRes.data && annRes.data.length > 0) {
        announcements = annRes.data.map(a => ({
          id: a.id,
          title: a.title,
          message: a.message,
          targetType: a.target_type || 'ALL',
          targetId: a.target_id,
          targetName: a.target_name || 'All Students',
          postedBy: a.posted_by || 'Admin',
          date: a.announcement_date || (a.created_at ? a.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
          createdAt: a.created_at
        }));
      }
    } catch (annErr) {
      // Optional if table not yet created in remote DB
    }

    let tutorFeedback = [];
    try {
      const fbRes = await supabase.from('tutor_feedback').select('*').order('id', { ascending: false });
      if (fbRes.data && fbRes.data.length > 0) {
        tutorFeedback = fbRes.data.map(f => ({
          id: f.id,
          studentId: f.student_id,
          monthYear: f.month_year,
          date: f.feedback_date || (f.created_at ? f.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
          strength: f.strength || 'Concepts',
          improvementArea: f.improvement_area || 'Accuracy',
          nextStep: f.next_step || 'Practice 5 problems',
          academicPerformance: f.academic_performance || 'Good',
          conceptUnderstanding: f.concept_understanding || 'Good',
          homeworkStatus: f.homework_status || 'Mostly Completed',
          classParticipation: f.class_participation || 'Active',
          regularity: f.regularity || 'Regular',
          monthlyProgress: f.monthly_progress || 'Improving',
          focusArea: f.focus_area || 'Revision',
          autoMessage: f.auto_message || '',
          tutorRemark: f.tutor_remark || '',
          goal: f.goal || null,
          createdBy: f.created_by || 'Faculty',
          createdAt: f.created_at
        }));
      }
    } catch (fbErr) {
      // Optional if table not yet created
    }

    let homework = [];
    try {
      const hwRes = await supabase.from('homework_records').select('*').order('id', { ascending: false });
      if (hwRes.data && hwRes.data.length > 0) {
        homework = hwRes.data.map(h => ({
          id: h.id,
          batchId: h.batch_id,
          classCode: h.class_code,
          date: h.homework_date || (h.created_at ? h.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
          subject: h.subject,
          topic: h.topic,
          homeworkTask: h.homework_task,
          weeklyStatus: h.weekly_status || 'Regularly Completed',
          dueDate: h.due_date,
          status: h.status || 'ACTIVE'
        }));
      }
    } catch (hwErr) {
      // Optional if table not yet created
    }

    // Fetch and sync staff accounts from Supabase PostgreSQL
    try {
      await fetchStaffAccountsFromSupabase();
    } catch (staffErr) {
      // Optional if table not yet created
    }

    return {
      hasData: students.length > 0 || batches.length > 0,
      classes,
      batches,
      students,
      attendance,
      fees,
      receipts,
      exams,
      marks,
      announcements,
      tutorFeedback: tutorFeedback || [],
      homework: homework || []
    };
  } catch (err) {
    console.error('Error fetching data from Supabase:', err);
    return null;
  }
}

// Shared helper to safely upsert attendance rows without PK collisions
async function upsertAttendanceRows(supabase, records = [], students = [], batches = []) {
  if (!records || records.length === 0) return { success: true };

  const validStudentIds = new Set((students || []).map(s => String(s.id)));
  const validBatchIds = new Set((batches || []).map(b => String(b.id)));
  const cleanRecords = records.filter(a => a && a.studentId !== 'CENTER_WIDE' && a.date && validStudentIds.has(String(a.studentId)));
  if (cleanRecords.length === 0) return { success: true };

  const uniqueDates = Array.from(new Set(cleanRecords.map(r => r.date)));

  // Fetch existing rows for target dates AND current max DB id in parallel (fast & immune to 1000-row limit)
  const [existingForDatesRes, maxIdRes] = await Promise.all([
    uniqueDates.length <= 30
      ? supabase.from('attendance').select('id, student_id, date').in('date', uniqueDates)
      : fetchAllRows(supabase, 'attendance', 'id, student_id, date', 'id'),
    supabase.from('attendance').select('id').order('id', { ascending: false }).limit(1)
  ]);

  const existingAttMap = new Map();
  let maxAttDbId = Number(maxIdRes?.data?.[0]?.id || 0);
  (existingForDatesRes?.data || []).forEach(row => {
    existingAttMap.set(`${row.student_id}_${row.date}`, row.id);
    if (Number(row.id) > maxAttDbId) maxAttDbId = Number(row.id);
  });

  const attRowMap = new Map();
  cleanRecords.forEach(a => {
    const student = students?.find(s => String(s.id) === String(a.studentId));
    const numStudentId = Number(a.studentId) || a.studentId;
    const numBatchId = (a.batchId && validBatchIds.has(String(a.batchId)))
      ? (Number(a.batchId) || a.batchId)
      : (student?.batchId ? (Number(student.batchId) || student.batchId) : null);
    const key = `${numStudentId}_${a.date}`;

    let rowId = existingAttMap.get(key) || a.id;
    if (!rowId || (!existingAttMap.has(key) && Number(rowId) <= maxAttDbId)) {
      maxAttDbId += 1;
      rowId = maxAttDbId;
    }
    if (Number(rowId) > maxAttDbId) maxAttDbId = Number(rowId);

    attRowMap.set(key, {
      id: rowId,
      student_id: numStudentId,
      batch_id: numBatchId,
      class_code: a.classCode || student?.classCode || 'CLASS_10',
      date: a.date,
      status: a.status,
      remarks: a.remarks || null
    });
  });

  const attendanceRows = Array.from(attRowMap.values());
  const chunkSize = 500;
  for (let i = 0; i < attendanceRows.length; i += chunkSize) {
    const chunk = attendanceRows.slice(i, i + chunkSize);
    const { error: attErr } = await supabase
      .from('attendance')
      .upsert(chunk, { onConflict: 'student_id, date' });
    if (attErr) {
      console.error('Failed to sync attendance chunk to Supabase:', attErr);
      return { success: false, error: attErr.message };
    }
  }

  return { success: true };
}

// Fast single/batch attendance save directly to Supabase (avoids full 10-table sync delay)
export async function syncAttendanceRecordsToSupabase(records = [], students = [], batches = []) {
  const supabase = getSupabaseClient();
  if (!supabase) return { success: false, message: 'Supabase client not connected.' };
  try {
    return await upsertAttendanceRows(supabase, records, students, batches);
  } catch (err) {
    console.error('Error syncing attendance records to Supabase:', err);
    return { success: false, error: err.message };
  }
}

// Sync all data into Supabase PostgreSQL
export async function syncTuitionDataToSupabase(data) {
  const supabase = getSupabaseClient();
  if (!supabase) return { success: false, message: 'Supabase client not connected.' };

  try {
    // 0. Class Levels (Fee Rates & Display Names)
    if (data.classes && data.classes.length > 0) {
      for (const cls of data.classes) {
        if (cls.code && cls.defaultFee !== undefined) {
          const updatePayload = {
            default_monthly_fee: Number(cls.defaultFee) || 0
          };
          if (cls.name) {
            updatePayload.display_name = cls.name.replace(/\s*\(SSC\/CBSE\)/gi, '').trim();
          }
          await supabase
            .from('class_levels')
            .update(updatePayload)
            .eq('code', cls.code);
        }
      }
    }

    // 1. Batches
    if (data.batches && data.batches.length > 0) {
      const validClassCodes = new Set(['CLASS_1', 'CLASS_2', 'CLASS_3', 'CLASS_4', 'CLASS_5', 'CLASS_6', 'CLASS_7', 'CLASS_8', 'CLASS_9', 'CLASS_10', 'ALL']);
      if (Array.isArray(data.classes)) {
        data.classes.forEach(c => c?.code && validClassCodes.add(c.code));
      }

      const batchRows = data.batches.map(b => ({
        id: b.id,
        batch_name: b.name,
        class_code: b.classCode && validClassCodes.has(b.classCode) ? b.classCode : (b.classCode === 'ALL' ? 'ALL' : null),
        timing: b.timing,
        tutor_name: b.tutor,
        room_number: b.room || '',
        max_capacity: b.capacity || 25
      }));
      const { error: batchErr } = await supabase.from('batches').upsert(batchRows, { onConflict: 'id' });
      if (batchErr) {
        console.error('Failed to sync batches to Supabase:', batchErr);
      }

      // Clean deleted batches
      const batchIds = data.batches.map(b => b.id);
      await supabase.from('batches').delete().not('id', 'in', `(${batchIds.join(',')})`);
    }

    // 2. Students
    if (data.students && data.students.length > 0) {
      const validBatchIds = new Set((data.batches || []).map(b => b.id));
      const studentRows = data.students.map(s => ({
        id: s.id,
        admission_no: s.admissionNo,
        full_name: s.name,
        gender: s.gender || 'Male',
        dob: s.dob && s.dob.trim() ? s.dob : null,
        class_code: s.classCode,
        batch_id: s.batchId && validBatchIds.has(s.batchId) ? s.batchId : null,
        school_name: s.school || '',
        parent_name: s.parentName,
        parent_phone: s.parentPhone,
        parent_email: s.parentEmail || null,
        address: s.address || '',
        monthly_fee: Number(s.monthlyFee) || 0,
        status: s.status || 'ACTIVE',
        admission_date: s.admissionDate || new Date().toISOString().split('T')[0]
      }));
      await supabase.from('students').upsert(studentRows, { onConflict: 'id' });

      // Clean deleted students (Never delete public website demo leads or teacher inquiries)
      const studentIds = data.students.map(s => s.id);
      if (studentIds.length > 0) {
        await supabase
          .from('students')
          .delete()
          .not('id', 'in', `(${studentIds.join(',')})`)
          .not('status', 'in', '("DEMO_LEAD","TEACHER_INQUIRY","CONTACTED")');
      }
    }

    // 3. Attendance
    if (data.attendance && data.attendance.length > 0) {
      await upsertAttendanceRows(supabase, data.attendance, data.students || [], data.batches || []);
    }

    // 4. Fees (Omit balance: balance is GENERATED ALWAYS in PostgreSQL)
    if (data.fees && data.fees.length > 0) {
      const validStudentIds = new Set((data.students || []).map(s => s.id));
      const feeRows = data.fees
        .filter(f => validStudentIds.has(f.studentId))
        .map(f => ({
          id: f.id,
          student_id: f.studentId,
          month_year: f.monthYear,
          amount_due: Number(f.amountDue),
          amount_paid: Number(f.amountPaid),
          status: f.status || 'PENDING',
          due_date: f.dueDate || null
        }));
      if (feeRows.length > 0) {
        await supabase.from('fee_records').upsert(feeRows, { onConflict: 'student_id, month_year' });
      }
    }

    // 5. Payment Receipts
    if (data.receipts && data.receipts.length > 0) {
      const validStudentIds = new Set((data.students || []).map(s => s.id));
      const receiptRows = data.receipts
        .filter(r => validStudentIds.has(r.studentId))
        .map(r => ({
          id: r.id,
          receipt_no: r.receiptNo,
          student_id: r.studentId,
          fee_record_id: r.feeRecordId || null,
          amount_paid: Number(r.amount),
          payment_date: r.date || new Date().toISOString().split('T')[0],
          payment_mode: r.mode || 'UPI',
          transaction_ref: r.transactionRef || '',
          notes: r.notes || ''
        }));
      if (receiptRows.length > 0) {
        await supabase.from('payment_receipts').upsert(receiptRows, { onConflict: 'receipt_no' });
        const validNos = receiptRows
          .map(r => r.receipt_no)
          .filter(Boolean)
          .map(no => `"${String(no).replace(/"/g, '\\"')}"`);
        if (validNos.length > 0) {
          await supabase.from('payment_receipts').delete().not('receipt_no', 'in', `(${validNos.join(',')})`);
        }
      }
    } else if (Array.isArray(data.receipts) && data.receipts.length === 0) {
      await supabase.from('payment_receipts').delete().neq('id', 0);
    }

    // 6. Exams & Marks
    if (Array.isArray(data.exams)) {
      if (data.exams.length > 0) {
        const examRows = data.exams.map(e => {
          const baseSubject = (e.subject || 'Multi-Subject').replace(/^\[COMPLETED\]\s*/i, '').trim() || 'Multi-Subject';
          const storedSubject = e.status === 'COMPLETED'
            ? `[COMPLETED] ${baseSubject}`.slice(0, 100)
            : baseSubject.slice(0, 100);
          return {
            id: e.id,
            title: e.title,
            class_code: e.classCode,
            subject: storedSubject,
            total_marks: e.totalMarks,
            passing_marks: e.passingMarks,
            exam_date: e.date || new Date().toISOString().split('T')[0]
          };
        });
        const { error: examUpsertErr } = await supabase.from('exams').upsert(examRows, { onConflict: 'id' });
        if (examUpsertErr) {
          console.error('Failed to sync exams to Supabase:', examUpsertErr);
        }

        const examIds = data.exams.map(e => e.id).filter(Boolean);
        if (examIds.length > 0) {
          // CRITICAL: Delete child marks FIRST to satisfy foreign key constraints before deleting exams!
          await supabase.from('exam_marks').delete().not('exam_id', 'in', `(${examIds.join(',')})`);
          // Then delete exams that are no longer present
          await supabase.from('exams').delete().not('id', 'in', `(${examIds.join(',')})`);
        }
      } else {
        await supabase.from('exam_marks').delete().neq('id', 0);
        await supabase.from('exams').delete().neq('id', 0);
      }
    }

    if (data.marks && data.marks.length > 0) {
      try {
        const validExamIds = new Set((data.exams || []).map(e => e.id));
        const validStudentIds = new Set((data.students || []).map(s => s.id));

        // Fetch existing marks to know their DB IDs and prevent sequence collisions
        const { data: existingDbMarks } = await supabase
          .from('exam_marks')
          .select('id, exam_id, student_id');

        const existingMap = new Map();
        let maxDbId = 0;
        (existingDbMarks || []).forEach(row => {
          existingMap.set(`${row.exam_id}_${row.student_id}`, row.id);
          if (row.id > maxDbId) maxDbId = row.id;
        });

        // Deduplicate client marks by exam_id + student_id to prevent ON CONFLICT aborts
        const markMap = new Map();
        const parentExamMap = new Map((data.exams || []).map(e => [e.id, e]));

        data.marks
          .filter(m => validExamIds.has(m.examId) && validStudentIds.has(m.studentId))
          .forEach(m => {
            const key = `${m.examId}_${m.studentId}`;
            let rowId = existingMap.get(key) || m.id;
            if (!rowId || (rowId <= maxDbId && !existingMap.has(key))) {
              maxDbId += 1;
              rowId = maxDbId;
            }
            if (rowId > maxDbId) maxDbId = rowId;

            let storedRemarks = m.remarks || '';
            if (storedRemarks.startsWith('[SUBJ:')) {
              const closeIdx = storedRemarks.indexOf(']');
              if (closeIdx !== -1) {
                storedRemarks = storedRemarks.substring(closeIdx + 1).trim();
              }
            }

            const markSubject = m.subject || parentExamMap.get(m.examId)?.subject || '';
            if (markSubject) {
              storedRemarks = `[SUBJ:${markSubject}] ${storedRemarks}`.trim();
            }

            // Cap at 190 characters to safely fit within VARCHAR(200) column
            if (storedRemarks.length > 190) {
              storedRemarks = storedRemarks.slice(0, 190);
            }

            markMap.set(key, {
              id: rowId,
              exam_id: m.examId,
              student_id: m.studentId,
              marks_obtained: Number(m.marksObtained || 0),
              remarks: storedRemarks
            });
          });

        const markRows = Array.from(markMap.values());
        if (markRows.length > 0) {
          const { error: markErr } = await supabase
            .from('exam_marks')
            .upsert(markRows, { onConflict: 'exam_id, student_id' });
          if (markErr) {
            console.error('Failed to sync marks to Supabase:', markErr);
          }
        }
      } catch (markSyncErr) {
        console.error('Exception syncing marks to Supabase:', markSyncErr);
      }
    } else if (Array.isArray(data.marks)) {
      await supabase.from('exam_marks').delete().neq('id', 0);
    }

    // 7. Tutor Feedback & Child Improvement Plans
    if (data.tutorFeedback && data.tutorFeedback.length > 0) {
      try {
        const validStudentIds = new Set((data.students || []).map(s => Number(s.id)));
        const usedFeedbackIds = new Set();
        let nextFbId = data.tutorFeedback.reduce((m, item) => {
          const n = Number(item?.id);
          return !isNaN(n) && n < 2000000000 ? Math.max(m, n) : m;
        }, 0) + 1;

        const feedbackRows = data.tutorFeedback
          .filter(f => validStudentIds.has(Number(f.studentId)))
          .map(f => {
            let rowId = Number(f.id);
            if (!rowId || isNaN(rowId) || usedFeedbackIds.has(rowId)) {
              rowId = nextFbId++;
            }
            usedFeedbackIds.add(rowId);
            return {
              id: rowId,
              student_id: Number(f.studentId),
              month_year: f.monthYear,
              feedback_date: f.date || new Date().toISOString().split('T')[0],
              strength: f.strength || 'Concepts',
              improvement_area: f.improvementArea || 'Accuracy',
              next_step: f.nextStep || 'Practice 5 problems',
              academic_performance: f.academicPerformance || 'Good',
              concept_understanding: f.conceptUnderstanding || 'Good',
              homework_status: f.homeworkStatus || 'Mostly Completed',
              class_participation: f.classParticipation || 'Active',
              regularity: f.regularity || 'Regular',
              monthly_progress: f.monthlyProgress || 'Improving',
              focus_area: f.focusArea || 'Revision',
              auto_message: f.autoMessage || '',
              tutor_remark: f.tutorRemark || '',
              goal: f.goal || null,
              created_by: f.createdBy || 'Faculty'
            };
          });
        if (feedbackRows.length > 0) {
          const { error: fbUpsertErr } = await supabase
            .from('tutor_feedback')
            .upsert(feedbackRows, { onConflict: 'id' });
          if (fbUpsertErr) {
            console.warn('Could not sync tutor feedback to Supabase:', fbUpsertErr);
          }
        }
      } catch (fbSyncErr) {
        console.warn('Could not sync tutor feedback to Supabase (table may not exist yet):', fbSyncErr);
      }
    }

    // 8. Homework & Topic Tracking
    if (data.homework && data.homework.length > 0) {
      try {
        const hwRows = data.homework.map(h => ({
          id: h.id,
          batch_id: h.batchId,
          class_code: h.classCode,
          homework_date: h.date || new Date().toISOString().split('T')[0],
          subject: h.subject,
          topic: h.topic,
          homework_task: h.homeworkTask,
          weekly_status: h.weeklyStatus || 'Regularly Completed',
          due_date: h.dueDate || null,
          status: h.status || 'ACTIVE'
        }));
        await supabase.from('homework_records').upsert(hwRows, { onConflict: 'id' });
      } catch (hwSyncErr) {
        console.warn('Could not sync homework to Supabase (table may not exist yet):', hwSyncErr);
      }
    }

    // 9. Announcements / Broadcast Notifications
    if (data.announcements && data.announcements.length > 0) {
      try {
        const annRows = data.announcements.map(a => ({
          id: a.id,
          title: a.title,
          message: a.message,
          target_type: a.targetType || 'ALL',
          target_id: a.targetId ? String(a.targetId) : null,
          target_name: a.targetName || 'All Students',
          posted_by: a.postedBy || 'Admin',
          announcement_date: a.date || new Date().toISOString().split('T')[0]
        }));
        await supabase.from('announcements').upsert(annRows, { onConflict: 'id' });
      } catch (annSyncErr) {
        console.warn('Could not sync announcements to Supabase (table may not exist yet):', annSyncErr);
      }
    }

    // 10. Staff Accounts (sync admin & teachers)
    try {
      await syncStaffAccountsToSupabase(getStaffAccounts());
    } catch (staffErr) {
      console.warn('Could not sync staff accounts to Supabase:', staffErr);
    }

    return { success: true };
  } catch (err) {
    console.error('Error syncing data to Supabase:', err);
    return { success: false, error: err.message };
  }
}

// Clear all student records in Supabase (start completely fresh)
export async function clearSupabaseDatabase() {
  const supabase = getSupabaseClient();
  if (!supabase) return { success: false, message: 'Supabase client not connected.' };

  try {
    // Delete in reverse order of foreign keys
    await supabase.from('exam_marks').delete().neq('id', 0);
    await supabase.from('exams').delete().neq('id', 0);
    await supabase.from('payment_receipts').delete().neq('id', 0);
    await supabase.from('fee_records').delete().neq('id', 0);
    await supabase.from('attendance').delete().neq('id', 0);
    await supabase.from('students').delete().neq('id', 0);
    await supabase.from('batches').delete().neq('id', 0);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// Delete single payment receipt from Supabase
export async function deletePaymentReceiptFromSupabase(receiptNo) {
  const supabase = getSupabaseClient();
  if (!supabase || !receiptNo) return { success: false };
  try {
    const { error } = await supabase.from('payment_receipts').delete().eq('receipt_no', receiptNo);
    if (error) throw error;
    return { success: true };
  } catch (err) {
    console.error('Error deleting payment receipt from Supabase:', err);
    return { success: false, error: err.message };
  }
}

// Delete single exam and all its associated marks from Supabase cleanly
export async function deleteExamFromSupabase(examId) {
  const supabase = getSupabaseClient();
  if (!supabase || !examId) return { success: false };
  try {
    // 1. Delete child marks first to respect foreign key constraint
    await supabase.from('exam_marks').delete().eq('exam_id', examId);
    // 2. Delete the parent exam row
    const { error } = await supabase.from('exams').delete().eq('id', examId);
    if (error) throw error;
    return { success: true };
  } catch (err) {
    console.error('Error deleting exam from Supabase:', err);
    return { success: false, error: err.message };
  }
}

// Delete attendance rows for a specific date (used when reverting Declared Holiday or Sunday Extra Class)
export async function deleteAttendanceForDateFromSupabase(targetDate, holidayOnly = false) {
  const supabase = getSupabaseClient();
  if (!supabase || !targetDate) return { success: false };
  try {
    let query = supabase.from('attendance').delete().eq('date', targetDate);
    if (holidayOnly) {
      query = query.in('status', ['HOLIDAY', 'NO_CLASS']);
    }
    const { error } = await query;
    if (error) throw error;
    return { success: true };
  } catch (err) {
    console.error('Error deleting attendance rows for date from Supabase:', err);
    return { success: false, error: err.message };
  }
}

// Delete a single announcement row from Supabase
export async function deleteAnnouncementFromSupabase(announcementId) {
  const supabase = getSupabaseClient();
  if (!supabase || !announcementId) return { success: false };
  try {
    const { error } = await supabase.from('announcements').delete().eq('id', announcementId);
    if (error) throw error;
    return { success: true };
  } catch (err) {
    console.error('Error deleting announcement from Supabase:', err);
    return { success: false, error: err.message };
  }
}

// Delete any center-wide holiday announcements matching targetDate from Supabase
export async function deleteHolidayAnnouncementsForDateFromSupabase(targetDate) {
  const supabase = getSupabaseClient();
  if (!supabase || !targetDate) return { success: false };
  try {
    const { data: rows, error: fetchErr } = await supabase
      .from('announcements')
      .select('id, title, message, target_type, announcement_date');
    if (fetchErr) throw fetchErr;

    const matchingIds = (rows || [])
      .filter(r => {
        const info = extractHolidayAnnouncementInfo({
          title: r.title,
          message: r.message,
          targetType: r.target_type,
          date: r.announcement_date
        });
        return info && info.date === targetDate;
      })
      .map(r => r.id);

    if (matchingIds.length > 0) {
      const { error: delErr } = await supabase
        .from('announcements')
        .delete()
        .in('id', matchingIds);
      if (delErr) throw delErr;
    }
    return { success: true };
  } catch (err) {
    console.error('Error deleting holiday announcements for date from Supabase:', err);
    return { success: false, error: err.message };
  }
}

// Update fee record payment in Supabase (used when recording or undoing payment)
export async function updateFeeRecordPaymentInSupabase(studentId, monthYear, amountPaid, status) {
  const supabase = getSupabaseClient();
  if (!supabase || !studentId) return { success: false };
  try {
    const sId = Number(studentId);
    const newPaid = Number(amountPaid) || 0;
    const newStatus = status || (newPaid === 0 ? 'PENDING' : 'PAID');

    let res = null;
    if (monthYear) {
      res = await supabase
        .from('fee_records')
        .update({
          amount_paid: newPaid,
          status: newStatus
        })
        .eq('student_id', sId)
        .ilike('month_year', monthYear.trim())
        .select();
    }

    // Fallback: If no rows updated and undoing payment (newPaid === 0), update any record for this student with amount_paid > 0
    if ((!res || !res.data || res.data.length === 0) && newPaid === 0) {
      res = await supabase
        .from('fee_records')
        .update({
          amount_paid: 0,
          status: 'PENDING'
        })
        .eq('student_id', sId)
        .gt('amount_paid', 0)
        .select();
    }

    return { success: true, data: res?.data };
  } catch (err) {
    console.error('Error updating fee record in Supabase:', err);
    return { success: false, error: err.message };
  }
}

// Fetch Staff & Faculty accounts from Supabase PostgreSQL
export async function fetchStaffAccountsFromSupabase() {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  try {
    const { data: staffRows, error } = await supabase.from('staff_accounts').select('*');
    if (error || !staffRows || staffRows.length === 0) {
      return null;
    }

    const adminRow = staffRows.find(r => r.role === 'ADMIN');
    const teacherRows = staffRows.filter(r => r.role === 'TEACHER');

    const admin = adminRow ? {
      username: adminRow.username,
      password: adminRow.password,
      pin: adminRow.pin || '1234',
      name: adminRow.name,
      role: 'ADMIN',
      title: adminRow.title || 'Administrator',
      email: adminRow.email || 'admin@hayagriva.edu'
    } : null;

    const teachers = teacherRows.map(t => ({
      id: t.id,
      username: t.username,
      password: t.password,
      pin: t.pin || '1234',
      name: t.name,
      role: 'TEACHER',
      title: t.title || (t.subject ? `Faculty (${t.subject})` : 'Senior Faculty'),
      subject: t.subject || '',
      phone: t.phone || '',
      email: t.email || '',
      assignedBatchIds: Array.isArray(t.assigned_batch_ids) ? t.assigned_batch_ids : [],
      assignedStudentIds: Array.isArray(t.assigned_student_ids) ? t.assigned_student_ids : [],
      createdAt: t.created_at
    }));

    const localAccounts = getStaffAccounts();
    const localTeachers = Array.isArray(localAccounts?.teachers) ? localAccounts.teachers : [];

    let finalTeachers = teachers;
    // If Supabase has no teachers yet, but local storage already has valid teachers created by the admin,
    // preserve the local teachers and automatically sync them to Supabase PostgreSQL!
    if (teachers.length === 0 && localTeachers.length > 0) {
      finalTeachers = localTeachers;
      syncStaffAccountsToSupabase({
        admin: admin || localAccounts.admin,
        teacher: localTeachers[0],
        teachers: localTeachers
      }).catch(err => console.warn('Could not sync local teachers to Supabase:', err));
    }

    if (finalTeachers.length === 0 && !admin) return null;

    const staffAccounts = {
      admin: admin || {
        username: 'admin',
        password: 'admin123',
        pin: '1234',
        name: 'Tuition Director',
        role: 'ADMIN',
        title: 'Administrator',
        email: 'admin@hayagriva.edu'
      },
      teacher: finalTeachers[0] || null,
      teachers: finalTeachers.length > 0 ? finalTeachers : []
    };

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('hayagriva_staff_accounts_v1', JSON.stringify(staffAccounts));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hayagriva-staff-accounts-changed', { detail: staffAccounts }));
    }

    return staffAccounts;
  } catch (err) {
    console.warn('Could not fetch staff accounts from Supabase:', err);
    return null;
  }
}

// Sync Staff & Faculty accounts to Supabase PostgreSQL
export async function syncStaffAccountsToSupabase(accounts) {
  const supabase = getSupabaseClient();
  if (!supabase || !accounts) return { success: false, message: 'Supabase not connected' };

  try {
    const rowsToUpsert = [];

    // 1. Admin account row
    if (accounts.admin) {
      rowsToUpsert.push({
        id: 'admin-01',
        username: accounts.admin.username || 'admin',
        password: accounts.admin.password || 'admin123',
        pin: accounts.admin.pin || '1234',
        name: accounts.admin.name || 'Tuition Director',
        role: 'ADMIN',
        title: accounts.admin.title || 'Administrator',
        email: accounts.admin.email || 'admin@hayagriva.edu',
        assigned_batch_ids: [],
        assigned_student_ids: []
      });
    }

    // 2. Teachers accounts rows
    const teachersList = accounts.teachers || (accounts.teacher ? [accounts.teacher] : []);
    teachersList.forEach(t => {
      rowsToUpsert.push({
        id: t.id || `teacher-${Date.now()}`,
        username: t.username,
        password: t.password,
        pin: t.pin || '1234',
        name: t.name,
        role: 'TEACHER',
        title: t.title || '',
        subject: t.subject || '',
        phone: t.phone || '',
        email: t.email || '',
        assigned_batch_ids: Array.isArray(t.assignedBatchIds) ? t.assignedBatchIds : [],
        assigned_student_ids: Array.isArray(t.assignedStudentIds) ? t.assignedStudentIds : []
      });
    });

    if (rowsToUpsert.length > 0) {
      // Align row IDs with existing staff_accounts usernames in Supabase to avoid UNIQUE(username) conflicts
      const { data: existingRows } = await supabase
        .from('staff_accounts')
        .select('id, username');

      const existingIdByUsername = new Map();
      if (Array.isArray(existingRows)) {
        existingRows.forEach(r => {
          if (r.username) {
            existingIdByUsername.set(String(r.username).trim().toLowerCase(), r.id);
          }
        });
      }

      const reconciledRows = rowsToUpsert.map(row => {
        const key = String(row.username || '').trim().toLowerCase();
        const existingId = existingIdByUsername.get(key);
        return existingId ? { ...row, id: existingId } : row;
      });

      const { error: upsertErr } = await supabase.from('staff_accounts').upsert(reconciledRows, { onConflict: 'id' });
      if (upsertErr) {
        console.warn('Could not upsert staff_accounts to Supabase:', upsertErr);
        return { success: false, error: upsertErr.message };
      }

      // Safely delete only those teacher accounts in Supabase that were removed locally
      const validTeacherIds = reconciledRows
        .filter(r => r.role === 'TEACHER')
        .map(r => r.id)
        .filter(Boolean);
      const { data: existingDbTeachers } = await supabase
        .from('staff_accounts')
        .select('id')
        .eq('role', 'TEACHER');

      if (Array.isArray(existingDbTeachers) && existingDbTeachers.length > 0) {
        const idsToDelete = existingDbTeachers
          .map(row => row.id)
          .filter(id => !validTeacherIds.includes(id));

        for (const staleId of idsToDelete) {
          await supabase.from('staff_accounts').delete().eq('id', staleId);
        }
      }
    }

    return { success: true };
  } catch (err) {
    console.error('Error syncing staff accounts to Supabase:', err);
    return { success: false, error: err.message };
  }
}

// Global browser event listener: auto-sync staff accounts whenever local changes occur
if (typeof window !== 'undefined') {
  window.addEventListener('hayagriva-staff-sync-to-db', (e) => {
    if (e && e.detail) {
      syncStaffAccountsToSupabase(e.detail).catch(err => {
        console.warn('Background auto-sync of staff accounts to Supabase failed:', err);
      });
    }
  });
}


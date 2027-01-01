import React, { useState, useEffect, useCallback, useRef } from 'react';
import Navbar from './components/Navbar';
import Dashboard from './components/Dashboard';
import Students from './components/Students';
import Batches from './components/Batches';
import Attendance from './components/Attendance';
import TutorFeedbackView from './components/TutorFeedbackView';
import Fees from './components/Fees';
import Exams from './components/Exams';
import BroadcastNotifications from './components/BroadcastNotifications';
import SettingsModal from './components/SettingsModal';
import LoginModal from './components/LoginModal';
import ParentPortal from './components/ParentPortal';
import LandingPage from './components/LandingPage';
import DemoRegistrationModal from './components/DemoRegistrationModal';
import TeacherInquiryModal from './components/TeacherInquiryModal';
import InquiriesModal from './components/InquiriesModal';
import SessionExpiryModal from './components/SessionExpiryModal';
import { useSessionManager } from './hooks/useSessionManager';
import { getStoredData, saveStoredData, getSupabaseConfig, getEmptyTuitionData } from './lib/storage';
import { getStoredInquiries, fetchInquiriesFromSupabase } from './lib/inquiries';
import { getSupabaseClient, fetchTuitionDataFromSupabase, syncTuitionDataToSupabase, syncAttendanceRecordsToSupabase, fetchStaffAccountsFromSupabase } from './lib/supabase';
import { getAuthSession, setAuthSession, clearAuthSession, getStaffAccounts, USER_ROLES, canAccessTab, hasPermission, PERMISSIONS } from './lib/auth';
import { logger } from './lib/logger';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

class TabErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Caught error in TabErrorBoundary:", error, errorInfo);
    logger.exception(error, { 
      tabName: this.props.tabName, 
      tabKey: this.props.tabKey, 
      componentStack: errorInfo?.componentStack 
    });
  }

  componentDidUpdate(prevProps) {
    if (prevProps.tabKey !== this.props.tabKey && this.state.hasError) {
      this.setState({ hasError: false, error: null });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="glass-card text-center p-6 my-4" style={{ maxWidth: 640, margin: '40px auto' }}>
          <div className="text-amber font-semibold text-base mb-2">
            Notice: Error loading {this.props.tabName || 'Section'}
          </div>
          <p className="text-xs text-muted mb-4 font-mono">
            {this.state.error?.message || 'An unexpected rendering error occurred.'}
          </p>
          <div className="flex justify-center gap-3">
            <button 
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => this.setState({ hasError: false, error: null })}
            >
              Retry View
            </button>
            <button 
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                this.setState({ hasError: false, error: null });
                if (this.props.onResetTab) this.props.onResetTab();
              }}
            >
              Back to Dashboard
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [currentUser, setCurrentUser] = useState(getAuthSession);
  const getDefaultTabForRole = (role) => {
    if (role === USER_ROLES.PARENT) return 'parent-portal';
    if (role === USER_ROLES.TEACHER) return 'attendance';
    return 'dashboard';
  };
  const [activeTab, setActiveTab] = useState(() => getDefaultTabForRole(getAuthSession()?.role));
  const [data, setData] = useState(getStoredData);
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  useEffect(() => {
    if (currentUser && !canAccessTab(currentUser, activeTab)) {
      setActiveTab(getDefaultTabForRole(currentUser.role));
    }
  }, [currentUser, activeTab]);
  const [selectedClassFilter, setSelectedClassFilter] = useState('ALL');
  const [attendanceViewMode, setAttendanceViewMode] = useState('all-absentees');
  const [selectedAttendanceBatchId, setSelectedAttendanceBatchId] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);


  // Shared Modals
  const [admitModalOpen, setAdmitModalOpen] = useState(false);
  const [feeCollectModalOpen, setFeeCollectModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  // Helper to detect if user requested the dedicated /admin endpoint
  const checkIsAdminEndpoint = () => {
    if (typeof window === 'undefined') return false;
    const path = (window.location.pathname || '').toLowerCase();
    const p = new URLSearchParams(window.location.search);
    const hash = (window.location.hash || '').toLowerCase();
    return (
      path === '/admin' || 
      path.startsWith('/admin/') || 
      path === '/manage' ||
      p.get('admin') === 'true' || 
      p.get('admin') === '1' || 
      p.get('role') === 'admin' ||
      hash === '#admin' || 
      hash.includes('admin')
    );
  };

  // Landing page & Public modals state
  const [loginModalOpen, setLoginModalOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      return checkIsAdminEndpoint() || p.get('login') === 'true' || p.get('parent') === 'true';
    }
    return false;
  });
  const [loginInitialRole, setLoginInitialRole] = useState(() => {
    if (checkIsAdminEndpoint()) return 'ADMIN';
    return 'PARENT';
  });
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);

  // Inquiries / Leads state
  const [inquiries, setInquiries] = useState(getStoredInquiries);
  const [inquiriesModalOpen, setInquiriesModalOpen] = useState(false);
  const [prefilledStudentData, setPrefilledStudentData] = useState(null);

  // Admin direct Parent Portal preview state (allows inspecting any parent portal without logging out)
  const [previewParentStudentId, setPreviewParentStudentId] = useState(null);

  // Supabase connection state & sync concurrency guards
  const [isSupabaseLive, setIsSupabaseLive] = useState(getSupabaseConfig().isConnected);
  const pendingSyncCountRef = useRef(0);
  const lastLocalSyncTimeRef = useRef(0);
  const realtimeRefreshTimerRef = useRef(null);

  // Listen for dedicated /admin URL navigation (e.g. typing /admin or #admin)
  useEffect(() => {
    const handleUrlRoute = () => {
      if (checkIsAdminEndpoint() && !currentUser) {
        setLoginInitialRole('ADMIN');
        setLoginModalOpen(true);
      }
    };
    handleUrlRoute();
    window.addEventListener('popstate', handleUrlRoute);
    window.addEventListener('hashchange', handleUrlRoute);
    return () => {
      window.removeEventListener('popstate', handleUrlRoute);
      window.removeEventListener('hashchange', handleUrlRoute);
    };
  }, [currentUser]);

  // Inquiries listener for real-time lead updates across components and Supabase cloud sync
  useEffect(() => {
    // Initial fetch from Supabase to catch leads submitted from other devices/browsers
    fetchInquiriesFromSupabase().then(latest => {
      if (latest && Array.isArray(latest)) {
        setInquiries(latest);
      }
    });

    const handleInquiriesChange = (e) => {
      setInquiries(e.detail || getStoredInquiries());
    };
    window.addEventListener('hayagriva-inquiries-updated', handleInquiriesChange);
    return () => {
      window.removeEventListener('hayagriva-inquiries-updated', handleInquiriesChange);
    };
  }, []);

  // When admin logs in, pull latest inquiries from Supabase
  useEffect(() => {
    if (currentUser?.role === USER_ROLES.ADMIN) {
      fetchInquiriesFromSupabase().then(latest => {
        if (latest && Array.isArray(latest)) {
          setInquiries(latest);
        }
      });
    }
  }, [currentUser]);

  const unreadInquiriesCount = (inquiries || []).filter(i => i.status === 'NEW').length;

  // Centralized Logout Handler
  const handleLogout = useCallback(() => {
    logger.action(currentUser, 'LOGOUT', `User "${currentUser?.name || 'User'}" logged out`);
    clearAuthSession();
    setPreviewParentStudentId(null);
    setCurrentUser(null);
    setData(getStoredData());
    setActiveTab('dashboard');
  }, [currentUser]);

  // Direct jump from Admin session into Parent Portal preview (or Parent Login screen)
  const handleOpenParentPreview = useCallback((targetStudentId = null) => {
    if (currentUser?.role !== USER_ROLES.ADMIN) return;
    const allStudents = data?.students || [];
    const candidate = targetStudentId
      ? allStudents.find(s => String(s.id) === String(targetStudentId))
      : (allStudents.find(s => (s.status || 'ACTIVE') === 'ACTIVE') || allStudents[0]);
    if (!candidate) {
      alert('No enrolled students found yet. Admit a student first to preview their Parent Portal.');
      return;
    }
    setPreviewParentStudentId(candidate.id);
  }, [currentUser?.role, data?.students]);

  const handleSwitchToParentLogin = useCallback(() => {
    clearAuthSession();
    setPreviewParentStudentId(null);
    setCurrentUser(null);
    setData(getStoredData());
    setLoginInitialRole('PARENT');
    setLoginModalOpen(true);
  }, []);

  // Automatic Session Management & Inactivity Monitoring
  const { showWarningModal, warningSecondsLeft, extendSession } = useSessionManager({
    currentUser,
    onLogout: handleLogout
  });

  // Native mobile features & hardware back-button handler (Android / Capacitor)
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: '#0B0F19' }).catch(() => {});
      SplashScreen.hide().catch(() => {});

      const backListener = CapApp.addListener('backButton', () => {
        if (demoModalOpen) {
          setDemoModalOpen(false);
        } else if (teacherModalOpen) {
          setTeacherModalOpen(false);
        } else if (inquiriesModalOpen) {
          setInquiriesModalOpen(false);
        } else if (loginModalOpen) {
          setLoginModalOpen(false);
        } else if (admitModalOpen) {
          setAdmitModalOpen(false);
        } else if (feeCollectModalOpen) {
          setFeeCollectModalOpen(false);
        } else if (settingsModalOpen) {
          setSettingsModalOpen(false);
        } else if (activeTab !== getDefaultTabForRole(currentUser?.role) && currentUser?.role !== USER_ROLES.PARENT) {
          setActiveTab(getDefaultTabForRole(currentUser?.role));
        } else {
          clearAuthSession();
          CapApp.exitApp();
        }
      });

      return () => {
        backListener.then(handle => handle.remove()).catch(() => {});
      };
    }
  }, [demoModalOpen, teacherModalOpen, inquiriesModalOpen, loginModalOpen, admitModalOpen, feeCollectModalOpen, settingsModalOpen, activeTab, currentUser]);

  // Role-Based Authorization Guard: Redirect if attempting to access unauthorized tab
  useEffect(() => {
    if (currentUser) {
      if (!canAccessTab(currentUser, activeTab)) {
        setActiveTab(getDefaultTabForRole(currentUser.role));
      }
    }
  }, [currentUser, activeTab]);

  const handleStaffChange = useCallback(() => {
    const session = getAuthSession();
    if (!session) {
      setCurrentUser(null);
      return;
    }
    if (session.role === USER_ROLES.TEACHER) {
      const accounts = getStaffAccounts();
      const freshTeacher = (accounts.teachers || []).find(
        t => t.id === session.id || t.username?.toLowerCase() === session.username?.toLowerCase()
      );
      if (freshTeacher) {
        const updatedUser = {
          ...session,
          id: freshTeacher.id,
          name: freshTeacher.name,
          title: freshTeacher.title || session.title,
          subject: freshTeacher.subject || session.subject,
          email: freshTeacher.email || session.email,
          phone: freshTeacher.phone || session.phone,
          assignedBatchIds: freshTeacher.assignedBatchIds || [],
          assignedStudentIds: freshTeacher.assignedStudentIds || []
        };
        setCurrentUser(updatedUser);
        setAuthSession(updatedUser);
      } else {
        // The teacher account was deleted by Admin! Invalidate immediately
        clearAuthSession();
        setCurrentUser(null);
      }
    } else if (session.role === USER_ROLES.ADMIN) {
      const accounts = getStaffAccounts();
      if (accounts.admin) {
        const updatedAdmin = {
          ...session,
          name: accounts.admin.name || session.name,
          title: accounts.admin.title || session.title,
          email: accounts.admin.email || session.email
        };
        setCurrentUser(updatedAdmin);
      }
    } else {
      setCurrentUser(session);
    }
  }, []);

  const loadFromSupabase = useCallback(async () => {
    const config = getSupabaseConfig();
    if (!config.isConnected) return;

    setIsSyncing(true);
    try {
      const [remote, remoteStaff] = await Promise.all([
        fetchTuitionDataFromSupabase(),
        fetchStaffAccountsFromSupabase()
      ]);
      if (remoteStaff) {
        handleStaffChange();
      }
      if (remote) {
        setData(remote);
        saveStoredData(remote);
      }
    } catch (err) {
      console.warn('Supabase initial fetch warning:', err);
    } finally {
      setIsSyncing(false);
    }
  }, [handleStaffChange]);

  // Sync data whenever changed locally or by custom event
  useEffect(() => {
    const handleDbUpdate = (e) => {
      setData(e.detail || getStoredData());
    };

    const handleConfigChange = (e) => {
      setIsSupabaseLive(e.detail?.isConnected || false);
    };

    const handleAuthChange = (e) => {
      setCurrentUser(e.detail !== undefined ? e.detail : getAuthSession());
    };

    // Cross-tab synchronization listener (fires in all OTHER tabs when localStorage updates)
    const handleStorageEvent = (e) => {
      if (e.key === 'hayagriva_staff_accounts_v1' || e.key === 'hayagriva_auth_session_v1') {
        const latestSession = getAuthSession();
        setCurrentUser(latestSession);
        if (latestSession) {
          handleStaffChange();
        }
      }
      if (e.key === 'vidyatrack_tuition_data_v1') {
        setData(getStoredData());
      }
    };

    window.addEventListener('tuition-db-updated', handleDbUpdate);
    window.addEventListener('tuition-supabase-config-changed', handleConfigChange);
    window.addEventListener('hayagriva-auth-changed', handleAuthChange);
    window.addEventListener('hayagriva-staff-accounts-changed', handleStaffChange);
    window.addEventListener('storage', handleStorageEvent);

    return () => {
      window.removeEventListener('tuition-db-updated', handleDbUpdate);
      window.removeEventListener('tuition-supabase-config-changed', handleConfigChange);
      window.removeEventListener('hayagriva-auth-changed', handleAuthChange);
      window.removeEventListener('hayagriva-staff-accounts-changed', handleStaffChange);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, [handleStaffChange]);

  // Fetch remote database records from Supabase on mount / connection change
  useEffect(() => {
    loadFromSupabase();
  }, [isSupabaseLive, loadFromSupabase]);

  // Supabase Real-Time Subscriptions Listener (cross-tab & multi-device sync)
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const handleRemoteTableChange = () => {
      // Skip overwriting local UI while a local save is actively syncing or just finished (echo suppression)
      if (pendingSyncCountRef.current > 0) return;
      if (Date.now() - lastLocalSyncTimeRef.current < 1500) return;

      if (realtimeRefreshTimerRef.current) {
        clearTimeout(realtimeRefreshTimerRef.current);
      }
      realtimeRefreshTimerRef.current = setTimeout(async () => {
        if (pendingSyncCountRef.current > 0) return;
        if (Date.now() - lastLocalSyncTimeRef.current < 1500) return;
        const refreshed = await fetchTuitionDataFromSupabase();
        if (refreshed && pendingSyncCountRef.current === 0) {
          setData(refreshed);
          saveStoredData(refreshed);
        }
      }, 300);
    };

    const channel = supabase
      .channel('tuition-live-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'students' }, handleRemoteTableChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'batches' }, handleRemoteTableChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, handleRemoteTableChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fee_records' }, handleRemoteTableChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_receipts' }, handleRemoteTableChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, handleRemoteTableChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_accounts' }, async () => {
        const refreshedStaff = await fetchStaffAccountsFromSupabase();
        if (refreshedStaff) {
          handleStaffChange();
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exams' }, handleRemoteTableChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_marks' }, handleRemoteTableChange)
      .subscribe();

    return () => {
      if (realtimeRefreshTimerRef.current) {
        clearTimeout(realtimeRefreshTimerRef.current);
      }
      supabase.removeChannel(channel);
    };
  }, [isSupabaseLive, handleStaffChange]);

  const handleSaveData = async (updatedDataOrUpdater, options = {}) => {
    const nextData = typeof updatedDataOrUpdater === 'function'
      ? updatedDataOrUpdater(dataRef.current)
      : updatedDataOrUpdater;

    dataRef.current = nextData;
    setData(nextData);
    saveStoredData(nextData);

    const config = getSupabaseConfig();
    if (config.isConnected) {
      pendingSyncCountRef.current += 1;
      setIsSyncing(true);
      try {
        if (options?.attendanceRecordsOnly) {
          await syncAttendanceRecordsToSupabase(
            options.attendanceRecordsOnly,
            nextData.students,
            nextData.batches
          );
        } else {
          await syncTuitionDataToSupabase(nextData);
        }
        lastLocalSyncTimeRef.current = Date.now();
      } catch (err) {
        console.error('Failed to sync to Supabase:', err);
      } finally {
        pendingSyncCountRef.current = Math.max(0, pendingSyncCountRef.current - 1);
        if (pendingSyncCountRef.current === 0) {
          setIsSyncing(false);
        }
      }
    }
  };

  if (!currentUser) {
    return (
      <div className="landing-app-wrapper">
        <LandingPage 
          onOpenParentLogin={() => {
            setLoginInitialRole('PARENT');
            setLoginModalOpen(true);
          }}
          onOpenDemo={() => setDemoModalOpen(true)}
          onOpenTeacher={() => setTeacherModalOpen(true)}
          onOpenTeacherInquiry={() => setTeacherModalOpen(true)}
          attendance={data?.attendance || []}
          announcements={data?.announcements || []}
        />

        {/* Demo Registration Modal */}
        <DemoRegistrationModal 
          isOpen={demoModalOpen}
          onClose={() => setDemoModalOpen(false)}
        />

        {/* Teacher Job Application Modal */}
        <TeacherInquiryModal 
          isOpen={teacherModalOpen}
          onClose={() => setTeacherModalOpen(false)}
        />

        {/* Login Modal (Parent by default, Admin exclusively via /admin endpoint) */}
        {loginModalOpen && (
          <LoginModal 
            initialRole={loginInitialRole}
            students={data.students}
            onClose={() => {
              setLoginModalOpen(false);
              if (typeof window !== 'undefined') {
                const path = (window.location.pathname || '').toLowerCase();
                const hash = (window.location.hash || '').toLowerCase();
                if (path === '/admin' || path.startsWith('/admin') || hash === '#admin') {
                  window.history.replaceState({}, '', '/');
                }
              }
            }}
            onLoginSuccess={(user) => {
              setData(getStoredData());
              setCurrentUser(user);
              setLoginModalOpen(false);
              loadFromSupabase();
              setActiveTab(getDefaultTabForRole(user.role));
              if (user.role === USER_ROLES.TEACHER) {
                setAttendanceViewMode('batch');
              }
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* Top Navigation Bar */}
      <Navbar 
        activeTab={activeTab} 
        setActiveTab={(tab) => {
          setPreviewParentStudentId(null);
          setActiveTab(tab);
        }} 
        onOpenSettings={() => hasPermission(currentUser, PERMISSIONS.MANAGE_SETTINGS) && setSettingsModalOpen(true)}
        onOpenInquiries={() => setInquiriesModalOpen(true)}
        onOpenParentPreview={() => handleOpenParentPreview()}
        onSwitchToParentLogin={handleSwitchToParentLogin}
        isPreviewingParent={Boolean(previewParentStudentId && currentUser.role === USER_ROLES.ADMIN)}
        inquiriesCount={unreadInquiriesCount}
        isSupabaseLive={isSupabaseLive}
        isSyncing={isSyncing}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {/* Main Content View based on Active Tab & User Role */}
      <main className="main-content">
        {/* Parent Portal View (or Admin Direct Parent Portal Preview) */}
        {currentUser.role === USER_ROLES.PARENT ? (
          <ParentPortal 
            currentUser={currentUser} 
            data={data} 
            onLogout={handleLogout} 
          />
        ) : (currentUser.role === USER_ROLES.ADMIN && previewParentStudentId) ? (
          (() => {
            const allStudents = data.students || [];
            const previewStudent = allStudents.find(s => String(s.id) === String(previewParentStudentId)) || allStudents[0];
            if (!previewStudent) return null;
            const previewParentUser = {
              role: USER_ROLES.PARENT,
              name: previewStudent.parentName || 'Parent',
              studentId: previewStudent.id,
              studentName: previewStudent.name,
              parentPhone: previewStudent.parentPhone
            };
            return (
              <div className="admin-parent-preview-wrapper">
                <div className="glass-card admin-preview-bar mb-4" style={{
                  padding: '10px 16px',
                  background: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.4)',
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px'
                }}>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="badge" style={{ background: 'rgba(245, 158, 11, 0.25)', color: '#FDE68A', border: '1px solid rgba(245, 158, 11, 0.5)', fontWeight: 700 }}>
                      👁️ Admin Parent View
                    </span>
                    <label className="text-xs text-slate-300 font-semibold" htmlFor="admin-preview-student-select">
                      Student:
                    </label>
                    <select
                      id="admin-preview-student-select"
                      className="form-select font-semibold"
                      style={{ width: 'auto', minWidth: '220px', padding: '5px 10px', fontSize: '0.82rem' }}
                      value={previewStudent.id}
                      onChange={(e) => setPreviewParentStudentId(e.target.value)}
                    >
                      {allStudents.map(st => {
                        const clsName = (data.classes || []).find(c => c.code === st.classCode)?.name || st.classCode;
                        return (
                          <option key={st.id} value={st.id}>
                            {st.name} ({clsName} • {st.parentPhone || st.admissionNo})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleSwitchToParentLogin}
                      title="Log out of Admin and open the Parent Login screen"
                    >
                      Parent Login Screen
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setPreviewParentStudentId(null)}
                    >
                      ← Back to Admin
                    </button>
                  </div>
                </div>
                <ParentPortal
                  key={previewStudent.id}
                  currentUser={previewParentUser}
                  data={data}
                  onLogout={() => setPreviewParentStudentId(null)}
                  isAdminPreview={true}
                />
              </div>
            );
          })()
        ) : (

          (() => {
            const isTeacherRole = currentUser?.role === USER_ROLES.TEACHER;
            const teacherSafeData = isTeacherRole
              ? {
                  ...data,
                  students: (data.students || []).map(s => ({
                    id: s.id,
                    name: s.name,
                    classCode: s.classCode,
                    batchId: s.batchId,
                    status: s.status,
                    admissionNo: s.admissionNo,
                    admissionDate: s.admissionDate
                  })),
                  fees: [],
                  receipts: [],
                  announcements: (data.announcements || []).filter(a => !a.targetType || a.targetType === 'ALL')
                }
              : data;
            const scopedSaveData = isTeacherRole
              ? (updatedSliceOrUpdater, options) => handleSaveData((prev) => {
                  const resolved = typeof updatedSliceOrUpdater === 'function'
                    ? updatedSliceOrUpdater(prev)
                    : updatedSliceOrUpdater;
                  return {
                    ...prev,
                    attendance: resolved?.attendance ?? prev.attendance,
                    exams: resolved?.exams ?? prev.exams,
                    marks: resolved?.marks ?? prev.marks,
                    tutorFeedback: resolved?.tutorFeedback ?? prev.tutorFeedback,
                    homework: resolved?.homework ?? prev.homework
                  };
                }, options)
              : handleSaveData;

            return (
              <>
                {activeTab === 'dashboard' && canAccessTab(currentUser, 'dashboard') && (
                  <Dashboard 
                    data={data} 
                    currentUser={currentUser}
                    onSaveData={handleSaveData}
                    setActiveTab={setActiveTab}
                    setSelectedClassFilter={setSelectedClassFilter}
                    setAttendanceViewMode={setAttendanceViewMode}
                    onOpenAdmitModal={() => {
                      if (hasPermission(currentUser, PERMISSIONS.MANAGE_STUDENTS)) {
                        setActiveTab('students');
                        setAdmitModalOpen(true);
                      }
                    }}
                    onOpenFeeCollectModal={() => {
                      if (hasPermission(currentUser, PERMISSIONS.COLLECT_FEES)) {
                        setActiveTab('fees');
                        setFeeCollectModalOpen(true);
                      }
                    }}
                    onOpenInquiries={() => setInquiriesModalOpen(true)}
                    inquiriesCount={unreadInquiriesCount}
                  />
                )}

                {activeTab === 'students' && canAccessTab(currentUser, 'students') && (
                  <Students 
                    data={data}
                    currentUser={currentUser}
                    onSaveData={handleSaveData}
                    selectedClassFilter={selectedClassFilter}
                    setSelectedClassFilter={setSelectedClassFilter}
                    admitModalOpen={admitModalOpen}
                    setAdmitModalOpen={setAdmitModalOpen}
                    prefilledStudentData={prefilledStudentData}
                    onPreviewParentPortal={(student) => handleOpenParentPreview(student?.id)}
                  />
                )}

                {activeTab === 'batches' && canAccessTab(currentUser, 'batches') && (
                  <Batches 
                    data={data}
                    currentUser={currentUser}
                    onSaveData={handleSaveData}
                    setActiveTab={setActiveTab}
                    setSelectedClassFilter={setSelectedClassFilter}
                    onSelectBatchForAttendance={(batchId) => {
                      setSelectedAttendanceBatchId(batchId);
                      setAttendanceViewMode('batch');
                    }}
                  />
                )}

                {activeTab === 'attendance' && canAccessTab(currentUser, 'attendance') && (
                  <Attendance 
                    data={teacherSafeData} 
                    currentUser={currentUser}
                    onSaveData={scopedSaveData}
                    viewMode={isTeacherRole ? 'batch' : attendanceViewMode}
                    onViewModeChange={setAttendanceViewMode}
                    selectedBatchId={selectedAttendanceBatchId}
                    onSelectedBatchChange={setSelectedAttendanceBatchId}
                  />
                )}

                {activeTab === 'feedback' && canAccessTab(currentUser, 'feedback') && (
                  <TutorFeedbackView 
                    data={teacherSafeData}
                    currentUser={currentUser}
                    onSaveData={scopedSaveData}
                  />
                )}

                {activeTab === 'fees' && canAccessTab(currentUser, 'fees') && (
                  <Fees 
                    data={data}
                    currentUser={currentUser}
                    onSaveData={handleSaveData}
                    feeCollectModalOpen={feeCollectModalOpen}
                    setFeeCollectModalOpen={setFeeCollectModalOpen}
                  />
                )}

                {activeTab === 'exams' && canAccessTab(currentUser, 'exams') && (
                  <Exams 
                    data={teacherSafeData}
                    currentUser={currentUser}
                    onSaveData={scopedSaveData}
                    initialClassFilter={selectedClassFilter !== 'ALL' ? selectedClassFilter : undefined}
                  />
                )}

                {activeTab === 'notifications' && canAccessTab(currentUser, 'notifications') && (
                  <TabErrorBoundary tabName="Broadcast & Notices" tabKey="notifications" onResetTab={() => setActiveTab('dashboard')}>
                    <BroadcastNotifications 
                      data={data}
                      currentUser={currentUser}
                      onSaveData={handleSaveData}
                    />
                  </TabErrorBoundary>
                )}
              </>
            );
          })()
        )}
      </main>

      {/* Settings Modal (Admin Only) */}
      {hasPermission(currentUser, PERMISSIONS.MANAGE_SETTINGS) && (
        <SettingsModal 
          isOpen={settingsModalOpen}
          onClose={() => setSettingsModalOpen(false)}
          onDataReset={(newData) => setData(newData)}
          batches={data.batches || []}
          students={data.students || []}
          onSaveData={handleSaveData}
        />
      )}

      {/* Inquiries & Leads Management Modal (Admin Only) */}
      {currentUser?.role === USER_ROLES.ADMIN && (
        <InquiriesModal 
          isOpen={inquiriesModalOpen}
          onClose={() => setInquiriesModalOpen(false)}
          inquiries={inquiries}
          classes={data.classes || []}
          onAdmitStudent={(lead) => {
            setActiveTab('students');
            setPrefilledStudentData({
              name: lead.name || lead.studentName || '',
              class_grade: lead.class_grade || (lead.classCode ? lead.classCode.replace('CLASS_', '') : '10'),
              classCode: lead.classCode || (lead.class_grade ? `CLASS_${lead.class_grade}` : 'CLASS_10'),
              school: lead.school || lead.schoolName || '',
              parent_name: lead.parent_name || lead.parentName || '',
              parentName: lead.parent_name || lead.parentName || '',
              phone: lead.phone || lead.parentPhone || '',
              parentPhone: lead.phone || lead.parentPhone || '',
              notes: lead.notes || `Demo inquiry (${lead.subjects || 'General'})`
            });
            setAdmitModalOpen(true);
          }}
          onAdmitLead={(lead) => {
            setActiveTab('students');
            setPrefilledStudentData({
              name: lead.name || lead.studentName || '',
              class_grade: lead.class_grade || (lead.classCode ? lead.classCode.replace('CLASS_', '') : '10'),
              classCode: lead.classCode || (lead.class_grade ? `CLASS_${lead.class_grade}` : 'CLASS_10'),
              school: lead.school || lead.schoolName || '',
              parent_name: lead.parent_name || lead.parentName || '',
              parentName: lead.parent_name || lead.parentName || '',
              phone: lead.phone || lead.parentPhone || '',
              parentPhone: lead.phone || lead.parentPhone || '',
              notes: lead.notes || `Demo inquiry (${lead.subjects || 'General'})`
            });
            setAdmitModalOpen(true);
          }}
        />
      )}

      {/* Inactivity & Session Expiry Countdown Warning Modal */}
      <SessionExpiryModal 
        isOpen={showWarningModal}
        secondsLeft={warningSecondsLeft}
        onExtend={extendSession}
        onLogout={handleLogout}
        userRole={currentUser?.role || 'Staff'}
      />

      {/* Footer */}
      <footer className="tuition-footer">
        <div className="footer-inner">
          <div>
            <span className="brand-plaque" style={{ padding: '2px 8px', marginRight: '8px' }}>
              <span className="brand-name-hayagriva">HAYAGRIVA</span>
              <span className="brand-name-tutorials">TUTORIALS</span>
            </span>
            — School Tuition &amp; Coaching Management System
            <span className="text-muted ml-2">| Classes 1 to 10 Specialized</span>
          </div>
          <div className="footer-links">
            <span className="footer-tag">100% Free Hosting Ready</span>
            <span className="footer-tag">Supabase Real-Time</span>
            <span className="footer-tag">Offline Capable</span>
          </div>
        </div>
      </footer>

      <style>{`
        .tuition-footer {
          border-top: 1px solid var(--border-subtle);
          background: rgba(11, 15, 25, 0.95);
          padding: 16px 20px;
          margin-top: auto;
          font-size: 0.8125rem;
          color: var(--text-secondary);
        }
        .footer-inner {
          max-width: 1360px;
          margin: 0 auto;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
        }
        .footer-links {
          display: flex;
          gap: 8px;
        }
        .footer-tag {
          font-size: 0.725rem;
          padding: 2px 8px;
          border-radius: var(--radius-full);
          background: var(--bg-subtle);
          border: 1px solid var(--border-subtle);
        }
        .ml-2 { margin-left: 8px; }
      `}</style>
    </div>
  );
}

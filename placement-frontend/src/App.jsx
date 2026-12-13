import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';

import DashboardLayout from './components/layout/DashboardLayout';
import StudentTopbar from './components/layout/StudentTopbar';
import PlacementCycles from './pages/PlacementCycles';
import PlacementCycleDetails from './pages/PlacementCycleDetails';
import JobProfileDetails from './pages/JobProfileDetails';
import DriveApplicants from './pages/DriveApplicants';
import StudentPlacementReport from './pages/StudentPlacementReport';
import StudentDetailReport from './pages/StudentDetailReport';
import StudentLogin from './features/auth/StudentLogin';
import StudentDashboard from './features/dashboard/student/StudentDashboard';
import StudentProfile from './features/profile/pages/StudentProfile';
import StudentJobProfiles from './features/jobs/StudentJobProfiles';
import studentApi, { auth } from './services/studentApi';

function getDefaultRouteForRole(role) {
  if (role === 'FPC' || role === 'ADMIN') {
    return '/placement-statistics';
  }
  return '/student/profile';
}

function RequireAuth({ session, checkingSession, allowedRoles, children }) {
  const location = useLocation();

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading session...
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return <Navigate to={getDefaultRouteForRole(session.role)} replace />;
  }

  return children;
}

function AppRoutes() {
  const [session, setSession] = useState(null);
  const [checkingSession, setCheckingSession] = useState(() => Boolean(auth.getToken()));

  useEffect(() => {
    let active = true;

    const verifySession = async () => {
      if (!auth.getToken()) {
        if (active) setCheckingSession(false);
        return;
      }

      try {
        const response = await studentApi.auth.me();
        if (active) {
          setSession(response?.data || null);
        }
      } catch (err) {
        if (err?.status === 401) {
          auth.clearToken();
          if (active) setSession(null);
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    };

    verifySession();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const syncAuthFromToken = () => {
      if (!auth.getToken()) {
        setSession(null);
      }
    };

    window.addEventListener('popstate', syncAuthFromToken);
    window.addEventListener('storage', syncAuthFromToken);

    return () => {
      window.removeEventListener('popstate', syncAuthFromToken);
      window.removeEventListener('storage', syncAuthFromToken);
    };
  }, []);

  const handleLogin = useCallback(async (user) => {
    if (user) {
      setSession(user);
      return;
    }
    try {
      const response = await studentApi.auth.me();
      setSession(response?.data || null);
    } catch {
      setSession(null);
    }
  }, []);

  const handleLogout = useCallback(() => {
    studentApi.auth.logout();
    setSession(null);
  }, []);

  const defaultRoute = session ? getDefaultRouteForRole(session.role) : '/login';

  return (
    <Routes>
      <Route
        path="/login"
        element={
          checkingSession ? (
            <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
              Loading session...
            </div>
          ) : session ? (
            <Navigate to={defaultRoute} replace />
          ) : (
            <StudentLogin onLogin={handleLogin} />
          )
        }
      />

      <Route
        path="/"
        element={
          checkingSession ? (
            <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
              Loading session...
            </div>
          ) : (
            <Navigate to={defaultRoute} replace />
          )
        }
      />

      {/* Student Details routes (preserved layout, not wrapped in Placement DashboardLayout) */}
      <Route
        path="/student/profile"
        element={
          <RequireAuth
            session={session}
            checkingSession={checkingSession}
            allowedRoles={['STUDENT']}
          >
            <main className="min-h-screen bg-white">
              <StudentProfile user={session} onLogout={handleLogout} />
            </main>
          </RequireAuth>
        }
      />

      <Route
        path="/student/dashboard"
        element={
          <RequireAuth
            session={session}
            checkingSession={checkingSession}
            allowedRoles={['STUDENT']}
          >
            <div className="min-h-screen bg-slate-50">
              <StudentTopbar user={session} onLogout={handleLogout} />
              <main className="p-6 md:p-8">
                <StudentDashboard />
              </main>
            </div>
          </RequireAuth>
        }
      />

      <Route
        path="/student/jobs"
        element={
          <RequireAuth
            session={session}
            checkingSession={checkingSession}
            allowedRoles={['STUDENT']}
          >
            <div className="min-h-screen bg-slate-50">
              <StudentTopbar user={session} onLogout={handleLogout} />
              <main className="p-6 md:p-8">
                <StudentJobProfiles />
              </main>
            </div>
          </RequireAuth>
        }
      />

      {/* Placement Statistics routes (preserved DashboardLayout for FPC / ADMIN) */}
      <Route
        element={
          <RequireAuth
            session={session}
            checkingSession={checkingSession}
            allowedRoles={['FPC', 'ADMIN']}
          >
            <DashboardLayout user={session} onLogout={handleLogout} />
          </RequireAuth>
        }
      >
        <Route path="/placement-statistics" element={<PlacementCycles />} />
        <Route path="/placement-cycle/:cycleId" element={<PlacementCycleDetails />} />
        <Route path="/placement-cycle/:cycleId/report" element={<StudentPlacementReport />} />
        <Route path="/placement-report" element={<StudentPlacementReport />} />
        <Route path="/job-profile/:driveId" element={<JobProfileDetails />} />
        <Route path="/job-profile/:driveId/applicants" element={<DriveApplicants />} />
        <Route path="/students/:studentId" element={<StudentDetailReport />} />
      </Route>

      <Route path="*" element={<Navigate to={defaultRoute} replace />} />
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

export default App;

import { Navigate, Route, Routes } from 'react-router';
import { AuthProvider, useAuth } from './auth/AuthProvider';

import { DashboardPage } from './pages/DashboardPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';

import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { OwnerInvitationPage } from './pages/OwnerInvitationPage';
import { RoomsPage } from './pages/RoomsPage';
import { AdmissionsPage } from './pages/AdmissionsPage';
import { FeesPage } from './pages/FeesPage';
import { OwnerStaffPage } from './pages/OwnerStaffPage';
import { OwnerLayout } from './layouts/OwnerLayout';

import { StaffInvitationPage } from './pages/StaffInvitationPage';
import { StaffDashboardPage } from './pages/StaffDashboardPage';
import { ResidentsPage } from './pages/ResidentsPage';
import { StaffLayout } from './layouts/StaffLayout';

import { StudentDashboardPage } from './pages/StudentDashboardPage';
import { StudentFeesPage } from './pages/StudentFeesPage';
import { StudentPaymentsPage } from './pages/StudentPaymentsPage';
import { StudentLayout } from './layouts/StudentLayout';
import { StudentInvitationPage } from './pages/StudentInvitationPage';

function ProtectedAdmin() {
  const { user, status } = useAuth();

  if (status === 'loading') {
    return <div className="auth-loading">Loading your secure workspace...</div>;
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace />;
  }

  if (user?.role !== 'super_admin') {
    return <div className="auth-loading">This account does not have Super Admin access.</div>;
  }

  return <DashboardPage />;
}

function ProtectedOwner() {
  const { user, status } = useAuth();

  if (status === 'loading') {
    return <div className="auth-loading">Loading your owner workspace...</div>;
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace />;
  }

  if (user?.role !== 'owner') {
    return <div className="auth-loading">This account does not have Owner access.</div>;
  }

  return (
    <Routes>
      <Route element={<OwnerLayout />}>
        <Route index element={<OwnerDashboardPage />} />
        <Route path="rooms" element={<RoomsPage />} />
        <Route path="residents" element={<ResidentsPage />} />
        <Route path="admissions" element={<AdmissionsPage />} />
        <Route path="fees" element={<FeesPage />} />
        <Route path="staff" element={<OwnerStaffPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

function ProtectedStaff() {
  const { user, status } = useAuth();

  if (status === 'loading') {
    return <div className="auth-loading">Loading your staff workspace...</div>;
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace />;
  }

  if (user?.role !== 'staff') {
    return <div className="auth-loading">This account does not have Staff access.</div>;
  }

  return (
    <Routes>
      <Route element={<StaffLayout />}>
        <Route index element={<StaffDashboardPage />} />
        <Route path="residents" element={<ResidentsPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

function ProtectedStudent() {
  const { user, status } = useAuth();

  if (status === 'loading') {
    return <div className="auth-loading">Loading your student portal...</div>;
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace />;
  }

  if (user?.role !== 'student') {
    return <div className="auth-loading">This account does not have Student access.</div>;
  }

  return (
    <Routes>
      <Route element={<StudentLayout />}>
        <Route index element={<StudentDashboardPage />} />
        <Route path="fees" element={<StudentFeesPage />} />
        <Route path="payments" element={<StudentPaymentsPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<LoginPage />} />

      <Route path="/owner-invitation/accept" element={<OwnerInvitationPage />} />
      <Route path="/staff-invitation/accept" element={<StaffInvitationPage />} />
      <Route path="/student-invitation/accept" element={<StudentInvitationPage />} />

      <Route path="/admin/*" element={<ProtectedAdmin />} />
      <Route path="/owner/*" element={<ProtectedOwner />} />
      <Route path="/staff/*" element={<ProtectedStaff />} />
      <Route path="/student/*" element={<ProtectedStudent />} />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}

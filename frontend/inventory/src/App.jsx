import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './auth/Login';
import AdminDashboard from './Dashboards/Admin_dashboard';
import ManagerDashboard from './Dashboards/Manager_dashboard';
import StaffDashboard from './Dashboards/Staff_dashoboard';
import ProtectedRoute from './Components/ProtectedRoute';
import { useAuth } from './auth/AuthContext';

function AppRoutes() {
  const { user, token, booting } = useAuth();

  // Wait for session restore, but show nothing (no loader)
  if (booting) return null;

  const homeForUser = () => {
    const r = String(user?.role || '').toLowerCase();
    if (r === 'admin') return '/admin/dashboard';
    if (r === 'manager' || r === 'account manager' || r === 'account_manager') return '/manager/dashboard';
    if (r === 'staff') return '/staff/dashboard';
    return '/login';
  };

  return (
    <Routes>
      <Route
        path="/"
        element={<Navigate to={token ? homeForUser() : '/login'} replace />}
      />
      <Route
        path="/login"
        element={token ? <Navigate to={homeForUser()} replace /> : <Login />}
      />

      <Route
        path="/admin/dashboard"
        element={
          <ProtectedRoute allow={['admin']}>
            <AdminDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/manager/dashboard"
        element={
          <ProtectedRoute allow={['manager', 'account manager', 'account_manager']}>
            <ManagerDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/staff/dashboard"
        element={
          <ProtectedRoute allow={['staff']}>
            <StaffDashboard />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to={token ? homeForUser() : '/login'} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
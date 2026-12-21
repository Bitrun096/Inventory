import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export default function ProtectedRoute({ children, allow = [] }) {
  const { user, token } = useAuth();
  if (!token || !user) return <Navigate to="/login" replace />;
  const role = String(user.role || '').toLowerCase();
  const allowed = allow.map((r) => r.toLowerCase());
  if (!allowed.includes(role)) return <Navigate to="/login" replace />;
  return children;
}
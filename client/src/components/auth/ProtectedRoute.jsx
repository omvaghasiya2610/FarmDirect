import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldAlert, Sprout } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { localizeRole } from '../../i18n/localizeDomain';

/**
 * Protects routes requiring authentication and optional role membership.
 */
export default function ProtectedRoute({ children, allowedRoles = [] }) {
  const { t } = useTranslation();
  const { user, loading, isAuthenticated } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-farm-700">
        <Sprout className="h-9 w-9 animate-pulse" aria-hidden="true" />
        <p className="text-sm font-medium">{t('common.sessionLoading')}</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto my-12 max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-xl font-bold text-stone-900">
          {t('common.accessRestrictedTitle')}
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          {t('common.accessRestrictedDesc', { role: localizeRole(user.role) })}
        </p>
      </div>
    );
  }

  return children;
}

import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Eye, EyeOff, LogIn, Sprout } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { localizeRole } from '../../i18n/localizeDomain';
import {
  attachAccessibleValidation,
  validateAndFocusForm,
} from '../../utils/formValidation';

export default function Login() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const formRef = useRef(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    return attachAccessibleValidation(formRef.current);
  }, []);

  const getRedirectPath = (role) => {
    if (location.state?.from?.pathname) {
      return location.state.from.pathname;
    }
    switch (role) {
      case 'farmer':
        return '/farmer/dashboard';
      case 'admin':
        return '/admin';
      case 'restaurant':
        return '/bulk-requests';
      default:
        return '/marketplace';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');

    if (!validateAndFocusForm(formRef.current)) {
      return;
    }

    setIsSubmitting(true);
    try {
      const { user } = await login(email.trim(), password);
      toast.success(t('auth.welcomeBack', { name: user.name }));
      navigate(getRedirectPath(user.role), { replace: true });
    } catch (err) {
      setServerError(err.message || 'Unable to sign in. Please check your credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-12 sm:px-6">
      <div className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-farm-600 text-white shadow-sm">
            <Sprout className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 id="login-heading" className="font-display text-2xl font-bold text-stone-900">
            {t('auth.signInTitle')}
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            {t('auth.signInSub')}
          </p>
        </div>

        {serverError && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <form
          ref={formRef}
          method="POST"
          onSubmit={handleSubmit}
          aria-labelledby="login-heading"
          noValidate
          className="space-y-5"
        >
          <div className="field-group flex flex-col">
            <label
              htmlFor="login-email"
              className="mb-1 text-sm font-semibold text-stone-800"
            >
              {t('auth.emailLabel')} <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <span id="login-email-hint" className="mb-1.5 text-xs text-stone-500">
              {t('auth.emailHint')}
            </span>
            <input
              id="login-email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              required
              aria-describedby="login-email-hint"
              data-error="login-email-error"
              className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900 placeholder:text-stone-400 focus:border-farm-600"
              placeholder="farmer@example.com"
            />
            <div
              id="login-email-error"
              className="form-error-msg mt-1.5 items-center gap-1.5 text-xs font-medium text-red-600"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t('auth.emailErr')}</span>
            </div>
          </div>

          <div className="field-group flex flex-col">
            <label
              htmlFor="login-password"
              className="mb-1.5 text-sm font-semibold text-stone-800"
            >
              {t('auth.passwordLabel')} <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                enterKeyHint="done"
                required
                data-error="login-password-error"
                className="form-control w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-3.5 pr-12 text-stone-900 focus:border-farm-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-pressed={showPassword}
                aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                aria-describedby="login-toggle-warning"
                className="absolute inset-y-0 right-1.5 my-auto flex h-10 w-10 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <span id="login-toggle-warning" className="visually-hidden">
                {t('auth.passwordWarning')}
              </span>
            </div>
            <div
              id="login-password-error"
              className="form-error-msg mt-1.5 items-center gap-1.5 text-xs font-medium text-red-600"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t('auth.passwordErr')}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-farm-600 px-5 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-farm-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>{isSubmitting ? t('auth.signingIn') : t('auth.signInBtn')}</span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-stone-600">
          {t('auth.newToFarmDirect')}{' '}
          <Link to="/register" className="font-semibold text-farm-700 hover:underline">
            {t('auth.createAccountLink')}
          </Link>
        </p>

        {/* Seeded Demo Accounts Quick-Fill */}
        <div className="mt-6 rounded-2xl border border-earth-200 bg-earth-50/70 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-stone-600">
            {t('auth.demoAccountsTitle')}
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {[
              { roleKey: 'farmer', email: 'ramesh@farmdirect.in', pass: 'Farmer@123' },
              { roleKey: 'customer', email: 'asha@farmdirect.in', pass: 'Customer@123' },
              { roleKey: 'restaurant', email: 'chef@farmdirect.in', pass: 'Restaurant@123' },
              { roleKey: 'admin', email: 'admin@farmdirect.in', pass: 'Admin@123' },
            ].map((demo) => (
              <button
                key={demo.roleKey}
                type="button"
                onClick={() => {
                  setEmail(demo.email);
                  setPassword(demo.pass);
                  setServerError('');
                }}
                className="rounded-xl border border-earth-200 bg-white px-3 py-2 text-left text-xs transition hover:border-farm-400 hover:bg-farm-50"
              >
                <span className="block font-bold text-farm-800">{localizeRole(demo.roleKey)}</span>
                <span className="block truncate text-[11px] text-stone-500">
                  {demo.email}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

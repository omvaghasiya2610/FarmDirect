import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Eye,
  EyeOff,
  ShoppingBag,
  Sprout,
  Store,
  Tractor,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { localizeRole } from '../../i18n/localizeDomain';
import {
  attachAccessibleValidation,
  validateAndFocusForm,
} from '../../utils/formValidation';

const ROLE_OPTIONS = [
  {
    value: 'customer',
    descKey: 'auth.roleCustomerDesc',
    icon: ShoppingBag,
  },
  {
    value: 'farmer',
    descKey: 'auth.roleFarmerDesc',
    icon: Tractor,
  },
  {
    value: 'restaurant',
    descKey: 'auth.roleRestaurantDesc',
    icon: Store,
  },
];

export default function Register() {
  const { t } = useTranslation();
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const formRef = useRef(null);

  const [role, setRole] = useState('customer');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Address / business fields
  const [businessName, setBusinessName] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');

  // Farmer fields
  const [farmName, setFarmName] = useState('');
  const [district, setDistrict] = useState('');
  const [farmSizeAcres, setFarmSizeAcres] = useState('');
  const [bio, setBio] = useState('');
  const [isOrganicCertified, setIsOrganicCertified] = useState(false);

  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    return attachAccessibleValidation(formRef.current);
  }, [role]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');

    if (!validateAndFocusForm(formRef.current)) {
      return;
    }

    const payload = {
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      password,
      role,
      address: {
        street: street.trim(),
        city: city.trim() || district.trim(),
        state: stateName.trim(),
        pincode: pincode.trim(),
      },
    };

    if (role === 'restaurant') {
      payload.businessName = businessName.trim();
    }

    if (role === 'farmer') {
      payload.farmName = farmName.trim();
      payload.bio = bio.trim();
      payload.farmSizeAcres = farmSizeAcres ? Number(farmSizeAcres) : 1;
      payload.certifications = isOrganicCertified ? ['Organic Certified'] : [];
      payload.location = {
        address: street.trim(),
        district: district.trim(),
        state: stateName.trim(),
        pincode: pincode.trim(),
      };
    }

    setIsSubmitting(true);
    try {
      const { user } = await register(payload);
      toast.success(
        role === 'farmer'
          ? t('auth.farmerCreatedToast')
          : t('auth.welcomeToast', { name: user.name })
      );
      if (user.role === 'farmer') {
        navigate('/profile', { replace: true });
      } else if (user.role === 'restaurant') {
        navigate('/bulk-requests', { replace: true });
      } else {
        navigate('/marketplace', { replace: true });
      }
    } catch (err) {
      setServerError(err.message || 'Registration failed. Please check your inputs.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <div className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-farm-600 text-white shadow-sm">
            <Sprout className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 id="register-heading" className="font-display text-2xl font-bold text-stone-900">
            {t('auth.registerTitle')}
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            {t('auth.registerSub')}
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
          aria-labelledby="register-heading"
          noValidate
          className="space-y-6"
        >
          {/* Role Selection Radio Group inside Fieldset/Legend */}
          <fieldset>
            <legend className="mb-2.5 text-sm font-semibold text-stone-800">
              {t('auth.joiningAs')} <span className="text-red-600" aria-hidden="true">*</span>
            </legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {ROLE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const isSelected = role === option.value;
                return (
                  <label
                    key={option.value}
                    htmlFor={`role-${option.value}`}
                    className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${
                      isSelected
                        ? 'border-farm-600 bg-farm-50 ring-2 ring-farm-600/20'
                        : 'border-stone-200 bg-white hover:border-farm-300'
                    }`}
                  >
                    <input
                      id={`role-${option.value}`}
                      type="radio"
                      name="role"
                      value={option.value}
                      checked={isSelected}
                      onChange={(e) => setRole(e.target.value)}
                      className="mt-1 h-4 w-4 accent-farm-600"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold text-stone-900">
                        <Icon className="h-4 w-4 text-farm-700" aria-hidden="true" />
                        <span>{localizeRole(option.value)}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-stone-600">{t(option.descKey)}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Core Identity Inputs */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="field-group flex flex-col sm:col-span-2">
              <label htmlFor="reg-name" className="mb-1 text-sm font-semibold text-stone-800">
                {t('auth.fullNameLabel')} <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <input
                id="reg-name"
                name="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                enterKeyHint="next"
                required
                minLength={2}
                maxLength={100}
                data-error="reg-name-error"
                className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                placeholder="Ramesh Patel"
              />
              <div
                id="reg-name-error"
                className="form-error-msg mt-1.5 items-center gap-1.5 text-xs font-medium text-red-600"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('auth.fullNameErr')}</span>
              </div>
            </div>

            <div className="field-group flex flex-col">
              <label htmlFor="reg-email" className="mb-1 text-sm font-semibold text-stone-800">
                {t('auth.emailLabel')} <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <span id="reg-email-hint" className="mb-1.5 text-xs text-stone-500">
                {t('auth.emailHint')}
              </span>
              <input
                id="reg-email"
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
                aria-describedby="reg-email-hint"
                data-error="reg-email-error"
                className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                placeholder="ramesh@farmdirect.in"
              />
              <div
                id="reg-email-error"
                className="form-error-msg mt-1.5 items-center gap-1.5 text-xs font-medium text-red-600"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('auth.emailErr')}</span>
              </div>
            </div>

            <div className="field-group flex flex-col">
              <label htmlFor="reg-phone" className="mb-1 text-sm font-semibold text-stone-800">
                {t('auth.phoneLabel')} <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <span id="reg-phone-hint" className="mb-1.5 text-xs text-stone-500">
                {t('auth.phoneHint')}
              </span>
              <input
                id="reg-phone"
                name="phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
                inputMode="tel"
                enterKeyHint="next"
                required
                minLength={8}
                maxLength={18}
                aria-describedby="reg-phone-hint"
                data-error="reg-phone-error"
                className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                placeholder="+91 9876543210"
              />
              <div
                id="reg-phone-error"
                className="form-error-msg mt-1.5 items-center gap-1.5 text-xs font-medium text-red-600"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('auth.phoneErr')}</span>
              </div>
            </div>

            <div className="field-group flex flex-col sm:col-span-2">
              <label htmlFor="reg-password" className="mb-1 text-sm font-semibold text-stone-800">
                {t('auth.passwordLabel')} <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <span id="reg-password-rules" className="mb-1.5 text-xs text-stone-500">
                {t('auth.passwordRules')}
              </span>
              <div className="relative">
                <input
                  id="reg-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  enterKeyHint="next"
                  required
                  minLength={6}
                  aria-describedby="reg-password-rules"
                  data-error="reg-password-error"
                  className="form-control w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-3.5 pr-12 text-stone-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  aria-describedby="reg-toggle-warning"
                  className="absolute inset-y-0 right-1.5 my-auto flex h-10 w-10 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <span id="reg-toggle-warning" className="visually-hidden">
                  {t('auth.passwordWarning')}
                </span>
              </div>
              <div
                id="reg-password-error"
                className="form-error-msg mt-1.5 items-center gap-1.5 text-xs font-medium text-red-600"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('auth.passwordLenErr')}</span>
              </div>
            </div>
          </div>

          {/* Role-Specific Fields: Restaurant */}
          {role === 'restaurant' && (
            <div className="rounded-2xl border border-amber-200 bg-harvest-50/70 p-4 space-y-4">
              <h2 className="text-sm font-bold text-stone-900">{t('auth.restaurantDetails')}</h2>
              <div className="field-group flex flex-col">
                <label htmlFor="reg-business" className="mb-1 text-sm font-semibold text-stone-800">
                  {t('auth.businessNameLabel')} <span className="text-red-600" aria-hidden="true">*</span>
                </label>
                <input
                  id="reg-business"
                  name="businessName"
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  autoComplete="organization"
                  required
                  data-error="reg-business-error"
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                  placeholder="Green Leaf Kitchen"
                />
                <div
                  id="reg-business-error"
                  className="form-error-msg mt-1.5 items-center gap-1.5 text-xs font-medium text-red-600"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t('auth.businessNameErr')}</span>
                </div>
              </div>
            </div>
          )}

          {/* Role-Specific Fields: Farmer */}
          {role === 'farmer' && (
            <div className="rounded-2xl border border-farm-200 bg-farm-50/70 p-4 space-y-4">
              <h2 className="text-sm font-bold text-farm-900">{t('auth.farmDetails')}</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="field-group flex flex-col sm:col-span-2">
                  <label htmlFor="reg-farm-name" className="mb-1 text-sm font-semibold text-stone-800">
                    {t('auth.farmNameLabel')} <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="reg-farm-name"
                    name="farmName"
                    type="text"
                    value={farmName}
                    onChange={(e) => setFarmName(e.target.value)}
                    required
                    data-error="reg-farm-name-error"
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                    placeholder="Green Valley Organic Farm"
                  />
                  <div
                    id="reg-farm-name-error"
                    className="form-error-msg mt-1.5 items-center gap-1.5 text-xs font-medium text-red-600"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('auth.farmNameErr')}</span>
                  </div>
                </div>

                <div className="field-group flex flex-col">
                  <label htmlFor="reg-district" className="mb-1 text-sm font-semibold text-stone-800">
                    {t('auth.districtLabel')} <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="reg-district"
                    name="district"
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    required
                    data-error="reg-district-error"
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                    placeholder="Nashik"
                  />
                  <div
                    id="reg-district-error"
                    className="form-error-msg mt-1.5 items-center gap-1.5 text-xs font-medium text-red-600"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('auth.districtErr')}</span>
                  </div>
                </div>

                <div className="field-group flex flex-col">
                  <label htmlFor="reg-farm-state" className="mb-1 text-sm font-semibold text-stone-800">
                    {t('auth.stateLabel')} <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="reg-farm-state"
                    name="state"
                    type="text"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    autoComplete="address-level1"
                    required
                    data-error="reg-farm-state-error"
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                    placeholder="Maharashtra"
                  />
                  <div
                    id="reg-farm-state-error"
                    className="form-error-msg mt-1.5 items-center gap-1.5 text-xs font-medium text-red-600"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('auth.stateErr')}</span>
                  </div>
                </div>

                <div className="field-group flex flex-col">
                  <label htmlFor="reg-acres" className="mb-1 text-sm font-semibold text-stone-800">
                    {t('auth.farmSizeLabel')}
                  </label>
                  <input
                    id="reg-acres"
                    name="farmSizeAcres"
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={farmSizeAcres}
                    onChange={(e) => setFarmSizeAcres(e.target.value)}
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                    placeholder="5"
                  />
                </div>

                <div className="flex items-center pt-5">
                  <input
                    id="reg-organic"
                    name="organic"
                    type="checkbox"
                    checked={isOrganicCertified}
                    onChange={(e) => setIsOrganicCertified(e.target.checked)}
                    className="h-5 w-5 rounded accent-farm-600"
                  />
                  <label htmlFor="reg-organic" className="ml-2.5 text-sm font-medium text-stone-800">
                    {t('auth.organicFarmLabel')}
                  </label>
                </div>

                <div className="field-group flex flex-col sm:col-span-2">
                  <label htmlFor="reg-bio" className="mb-1 text-sm font-semibold text-stone-800">
                    {t('auth.farmBioLabel')}
                  </label>
                  <textarea
                    id="reg-bio"
                    name="bio"
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900"
                    placeholder={t('auth.farmBioPlaceholder')}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Optional Address for Customers / Restaurants */}
          {role !== 'farmer' && (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="field-group flex flex-col sm:col-span-3">
                <label htmlFor="reg-street" className="mb-1 text-sm font-semibold text-stone-800">
                  {t('auth.streetLabel')}
                </label>
                <input
                  id="reg-street"
                  name="street"
                  type="text"
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  autoComplete="street-address"
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                  placeholder="42 MG Road, Indiranagar"
                />
              </div>
              <div className="field-group flex flex-col">
                <label htmlFor="reg-city" className="mb-1 text-sm font-semibold text-stone-800">
                  {t('auth.cityLabel')}
                </label>
                <input
                  id="reg-city"
                  name="city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  autoComplete="address-level2"
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                  placeholder="Bengaluru"
                />
              </div>
              <div className="field-group flex flex-col">
                <label htmlFor="reg-state" className="mb-1 text-sm font-semibold text-stone-800">
                  {t('auth.stateLabel')}
                </label>
                <input
                  id="reg-state"
                  name="state"
                  type="text"
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  autoComplete="address-level1"
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                  placeholder="Karnataka"
                />
              </div>
              <div className="field-group flex flex-col">
                <label htmlFor="reg-pincode" className="mb-1 text-sm font-semibold text-stone-800">
                  {t('auth.pincodeLabel')}
                </label>
                <input
                  id="reg-pincode"
                  name="pincode"
                  type="text"
                  inputMode="numeric"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  autoComplete="postal-code"
                  enterKeyHint="done"
                  className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900"
                  placeholder="560038"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-farm-600 px-5 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-farm-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>{isSubmitting ? t('auth.creatingAccount') : t('auth.createAccountBtn')}</span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-stone-600">
          {t('auth.alreadyHaveAccount')}{' '}
          <Link to="/login" className="font-semibold text-farm-700 hover:underline">
            {t('auth.signInBtn')}
          </Link>
        </p>
      </div>
    </div>
  );
}

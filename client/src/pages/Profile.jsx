import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  Save,
  ShieldCheck,
  Star,
  Tractor,
  Trash2,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { localizeRole } from '../i18n/localizeDomain';

export default function Profile() {
  const { t } = useTranslation();
  const { user, farmerProfile, updateProfile, syncSavedAddresses } = useAuth();
  const toast = useToast();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [whatsappSandboxJoined, setWhatsappSandboxJoined] = useState(
    Boolean(user?.whatsappSandboxJoined)
  );
  const [businessName, setBusinessName] = useState(user?.businessName || '');
  const [street, setStreet] = useState(user?.address?.street || '');
  const [city, setCity] = useState(user?.address?.city || '');
  const [stateName, setStateName] = useState(user?.address?.state || '');
  const [pincode, setPincode] = useState(user?.address?.pincode || '');

  const [farmName, setFarmName] = useState(farmerProfile?.farmName || '');
  const [bio, setBio] = useState(farmerProfile?.bio || '');
  const [district, setDistrict] = useState(farmerProfile?.location?.district || '');
  const [farmState, setFarmState] = useState(farmerProfile?.location?.state || '');
  const [saving, setSaving] = useState(false);

  const isBuyerRole = ['customer', 'restaurant'].includes(user?.role);
  const [savedAddresses, setSavedAddresses] = useState(
    () => user?.savedAddresses || []
  );
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [editingAddrId, setEditingAddrId] = useState('');
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrPincode, setAddrPincode] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');
  const [addrPhone, setAddrPhone] = useState(user?.phone || '');
  const [addrDefault, setAddrDefault] = useState(false);
  const [savingAddr, setSavingAddr] = useState(false);

  useEffect(() => {
    if (!isBuyerRole) return;
    api
      .get('/auth/addresses')
      .then((res) => {
        const list = res.data.data.savedAddresses || [];
        setSavedAddresses(list);
        syncSavedAddresses(list);
      })
      .catch(() => {});
  }, [isBuyerRole, syncSavedAddresses]);

  const resetAddrForm = () => {
    setEditingAddrId('');
    setAddrLabel('Home');
    setAddrStreet('');
    setAddrCity('');
    setAddrState('');
    setAddrPincode('');
    setAddrLandmark('');
    setAddrPhone(user?.phone || '');
    setAddrDefault(false);
    setShowAddrForm(false);
  };

  const startEditAddress = (addr) => {
    setEditingAddrId(addr._id);
    setAddrLabel(addr.label || 'Home');
    setAddrStreet(addr.street || '');
    setAddrCity(addr.city || '');
    setAddrState(addr.state || '');
    setAddrPincode(addr.pincode || '');
    setAddrLandmark(addr.landmark || '');
    setAddrPhone(addr.phone || user?.phone || '');
    setAddrDefault(Boolean(addr.isDefault));
    setShowAddrForm(true);
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    setSavingAddr(true);
    try {
      const payload = {
        label: addrLabel.trim() || 'Home',
        street: addrStreet.trim(),
        city: addrCity.trim(),
        state: addrState.trim(),
        pincode: addrPincode.trim(),
        landmark: addrLandmark.trim(),
        phone: addrPhone.trim(),
        isDefault: addrDefault,
      };
      const res = editingAddrId
        ? await api.put(`/auth/addresses/${editingAddrId}`, payload)
        : await api.post('/auth/addresses', payload);
      const next = res.data.data.savedAddresses || [];
      setSavedAddresses(next);
      syncSavedAddresses(next);
      toast.success(res.data.message || t('profile.addressSavedToast'));
      resetAddrForm();
    } catch (err) {
      toast.error(err.message || 'Could not save address.');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleDeleteAddress = async (addressId) => {
    try {
      const res = await api.delete(`/auth/addresses/${addressId}`);
      const next = res.data.data.savedAddresses || [];
      setSavedAddresses(next);
      syncSavedAddresses(next);
      toast.success(t('profile.addressRemovedToast'));
    } catch (err) {
      toast.error(err.message || 'Could not delete address.');
    }
  };

  const handleSetDefaultAddress = async (addressId) => {
    try {
      const res = await api.put(`/auth/addresses/${addressId}`, {
        isDefault: true,
      });
      const next = res.data.data.savedAddresses || [];
      setSavedAddresses(next);
      syncSavedAddresses(next);
      toast.success(t('profile.defaultAddressToast'));
    } catch (err) {
      toast.error(err.message || 'Could not set default address.');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        phone: phone.trim(),
        whatsappSandboxJoined,
        businessName: businessName.trim(),
        address: {
          street: street.trim(),
          city: city.trim(),
          state: stateName.trim(),
          pincode: pincode.trim(),
        },
      };
      if (user.role === 'farmer') {
        payload.farmName = farmName.trim();
        payload.bio = bio.trim();
        payload.location = {
          ...farmerProfile?.location,
          district: district.trim(),
          state: farmState.trim(),
          address: street.trim(),
          pincode: pincode.trim(),
        };
      }
      await updateProfile(payload);
      toast.success(t('profile.updatedToast'));
    } catch (err) {
      toast.error(err.message || 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="rounded-3xl border border-earth-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-earth-100 pb-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-stone-900">
              {t('profile.title')}
            </h1>
            <p className="mt-1 text-sm text-stone-600">{user?.email}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-farm-200 bg-farm-50 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide text-farm-800">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            {localizeRole(user?.role)}
          </span>
        </div>

        {user?.role === 'farmer' && farmerProfile && (
          <div
            className={`mt-6 flex items-start gap-3 rounded-2xl border p-4 ${
              farmerProfile.isApproved
                ? 'border-farm-200 bg-farm-50 text-farm-900'
                : 'border-amber-200 bg-harvest-50 text-amber-900'
            }`}
          >
            {farmerProfile.isApproved ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-farm-600" aria-hidden="true" />
            ) : (
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
            )}
            <div className="text-sm">
              <p className="font-semibold">
                {farmerProfile.isApproved
                  ? t('profile.verifiedFarm')
                  : t('profile.pendingVerification')}
              </p>
              <p className="mt-0.5 opacity-90">
                {farmerProfile.isApproved
                  ? t('profile.verifiedFarmDesc')
                  : t('profile.pendingVerificationDesc')}
              </p>
            </div>
          </div>
        )}

        <form method="POST" onSubmit={handleSave} className="mt-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prof-name" className="mb-1 block text-sm font-semibold text-stone-800">
                {t('profile.fullName')}
              </label>
              <input
                id="prof-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
              />
            </div>

            <div>
              <label htmlFor="prof-phone" className="mb-0.5 block text-sm font-semibold text-stone-800">
                {t('profile.phoneWhatsapp')}
              </label>
              <span id="prof-phone-hint" className="mb-1 block text-[11px] text-stone-500">
                {t('profile.phoneHint')}
              </span>
              <input
                id="prof-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                aria-describedby="prof-phone-hint"
                autoComplete="tel"
                required
                className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-farm-200 bg-farm-50/70 px-3.5 py-2.5 text-xs font-semibold text-farm-900">
                <input
                  type="checkbox"
                  checked={whatsappSandboxJoined}
                  onChange={(e) => setWhatsappSandboxJoined(e.target.checked)}
                  className="h-4 w-4 rounded accent-farm-600"
                />
                <span>
                  {t('profile.whatsappOptIn')}
                </span>
              </label>
            </div>

            {user?.role === 'restaurant' && (
              <div className="sm:col-span-2">
                <label htmlFor="prof-biz" className="mb-1 block text-sm font-semibold text-stone-800">
                  {t('profile.businessName')}
                </label>
                <input
                  id="prof-biz"
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
                />
              </div>
            )}
          </div>

          {user?.role === 'farmer' && (
            <div className="rounded-2xl border border-farm-200 bg-farm-50/50 p-4 space-y-4">
              <div className="flex items-center gap-2 font-semibold text-farm-900">
                <Tractor className="h-4 w-4" aria-hidden="true" />
                <span>{t('profile.farmInfoTitle')}</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="prof-farm" className="mb-1 block text-sm font-semibold text-stone-800">
                    {t('profile.farmName')}
                  </label>
                  <input
                    id="prof-farm"
                    type="text"
                    value={farmName}
                    onChange={(e) => setFarmName(e.target.value)}
                    required
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="prof-district" className="mb-1 block text-sm font-semibold text-stone-800">
                    {t('profile.district')}
                  </label>
                  <input
                    id="prof-district"
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    required
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="prof-fstate" className="mb-1 block text-sm font-semibold text-stone-800">
                    {t('profile.state')}
                  </label>
                  <input
                    id="prof-fstate"
                    type="text"
                    value={farmState}
                    onChange={(e) => setFarmState(e.target.value)}
                    required
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="prof-bio" className="mb-1 block text-sm font-semibold text-stone-800">
                    {t('profile.farmBioLabel')}
                  </label>
                  <textarea
                    id="prof-bio"
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-stone-800">
              <MapPin className="h-4 w-4 text-farm-600" aria-hidden="true" />
              <span>{t('profile.addressDetails')}</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label htmlFor="prof-street" className="mb-1 block text-xs font-medium text-stone-600">
                  {t('profile.streetVillage')}
                </label>
                <input
                  id="prof-street"
                  type="text"
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
                />
              </div>
              <div>
                <label htmlFor="prof-city" className="mb-1 block text-xs font-medium text-stone-600">
                  {t('profile.city')}
                </label>
                <input
                  id="prof-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
                />
              </div>
              <div>
                <label htmlFor="prof-state" className="mb-1 block text-xs font-medium text-stone-600">
                  {t('profile.state')}
                </label>
                <input
                  id="prof-state"
                  type="text"
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
                />
              </div>
              <div>
                <label htmlFor="prof-pin" className="mb-1 block text-xs font-medium text-stone-600">
                  {t('profile.postalCode')}
                </label>
                <input
                  id="prof-pin"
                  type="text"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  className="form-control w-full rounded-xl border border-stone-300 px-3.5 py-2.5"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-farm-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-farm-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? t('common.saving') : t('common.save')}</span>
          </button>
        </form>
      </div>

      {isBuyerRole && (
        <section className="mt-8 rounded-3xl border border-earth-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-earth-100 pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-stone-900">
                {t('profile.savedAddressesTitle')}
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                {t('profile.savedAddressesSub')}
              </p>
            </div>
            {!showAddrForm && (
              <button
                type="button"
                onClick={() => {
                  resetAddrForm();
                  setShowAddrForm(true);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-farm-600 px-4 py-2 text-xs font-bold text-white hover:bg-farm-700"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t('profile.addAddressBtn')}
              </button>
            )}
          </div>

          {showAddrForm && (
            <form
              onSubmit={handleSaveAddress}
              className="mt-5 rounded-2xl border border-farm-200 bg-earth-50/70 p-4"
            >
              <p className="text-sm font-bold text-stone-900">
                {editingAddrId ? t('profile.editAddressTitle') : t('profile.newAddressTitle')}
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="addr-label" className="mb-1 block text-xs font-semibold text-stone-700">
                    {t('profile.labelField')}
                  </label>
                  <input
                    id="addr-label"
                    type="text"
                    value={addrLabel}
                    onChange={(e) => setAddrLabel(e.target.value)}
                    placeholder={t('profile.labelPlaceholder')}
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="addr-phone" className="mb-1 block text-xs font-semibold text-stone-700">
                    {t('profile.contactPhone')}
                  </label>
                  <input
                    id="addr-phone"
                    type="tel"
                    value={addrPhone}
                    onChange={(e) => setAddrPhone(e.target.value)}
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="addr-street" className="mb-1 block text-xs font-semibold text-stone-700">
                    {t('profile.streetAddressReq')}
                  </label>
                  <input
                    id="addr-street"
                    type="text"
                    required
                    value={addrStreet}
                    onChange={(e) => setAddrStreet(e.target.value)}
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="addr-city" className="mb-1 block text-xs font-semibold text-stone-700">
                    {t('profile.cityReq')}
                  </label>
                  <input
                    id="addr-city"
                    type="text"
                    required
                    value={addrCity}
                    onChange={(e) => setAddrCity(e.target.value)}
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="addr-state" className="mb-1 block text-xs font-semibold text-stone-700">
                    {t('profile.stateReq')}
                  </label>
                  <input
                    id="addr-state"
                    type="text"
                    required
                    value={addrState}
                    onChange={(e) => setAddrState(e.target.value)}
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="addr-pin" className="mb-1 block text-xs font-semibold text-stone-700">
                    {t('profile.postalCodeReq')}
                  </label>
                  <input
                    id="addr-pin"
                    type="text"
                    required
                    value={addrPincode}
                    onChange={(e) => setAddrPincode(e.target.value)}
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="addr-landmark" className="mb-1 block text-xs font-semibold text-stone-700">
                    {t('profile.landmarkOptional')}
                  </label>
                  <input
                    id="addr-landmark"
                    type="text"
                    value={addrLandmark}
                    onChange={(e) => setAddrLandmark(e.target.value)}
                    className="form-control w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <label className="mt-3 flex items-center gap-2 text-xs font-medium text-stone-700">
                <input
                  type="checkbox"
                  checked={addrDefault}
                  onChange={(e) => setAddrDefault(e.target.checked)}
                  className="h-4 w-4 rounded text-farm-600"
                />
                <span>{t('profile.setDefaultLabel')}</span>
              </label>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={savingAddr}
                  className="inline-flex min-h-[40px] items-center rounded-xl bg-farm-600 px-4 py-2 text-xs font-bold text-white hover:bg-farm-700 disabled:opacity-60"
                >
                  {savingAddr ? t('common.saving') : t('profile.saveAddressBtn')}
                </button>
                <button
                  type="button"
                  onClick={resetAddrForm}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700"
                >
                  {t('common.cancel')}
                </button>
              </div>
            </form>
          )}

          {savedAddresses.length === 0 ? (
            <p className="mt-5 rounded-2xl bg-earth-50 p-6 text-center text-sm text-stone-500">
              {t('profile.emptyAddresses')}
            </p>
          ) : (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {savedAddresses.map((addr) => (
                <div
                  key={addr._id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 ${
                    addr.isDefault
                      ? 'border-farm-400 bg-farm-50/60'
                      : 'border-earth-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-stone-900">
                        {addr.label || t('profile.savedAddressFallback')}
                      </span>
                      {addr.isDefault && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-farm-100 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-farm-800">
                          <Star className="h-3 w-3 fill-farm-600" aria-hidden="true" />
                          {t('profile.defaultBadge')}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-stone-600">
                      {addr.street}, {addr.city}, {addr.state} – {addr.pincode}
                    </p>
                    {addr.landmark && (
                      <p className="mt-0.5 text-[11px] text-stone-500">
                        {t('profile.landmarkPrefix')} {addr.landmark}
                      </p>
                    )}
                    {addr.phone && (
                      <p className="mt-0.5 text-[11px] text-stone-500">
                        {t('profile.phonePrefix')} {addr.phone}
                      </p>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-earth-100 pt-2.5">
                    {!addr.isDefault && (
                      <button
                        type="button"
                        onClick={() => handleSetDefaultAddress(addr._id)}
                        className="text-xs font-bold text-farm-700 hover:underline"
                      >
                        {t('profile.setDefaultBtn')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startEditAddress(addr)}
                      className="text-xs font-semibold text-stone-700 hover:underline"
                    >
                      {t('common.edit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAddress(addr._id)}
                      className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      {t('common.remove')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

import i18n from '../i18n';

const DATE_LOCALES = {
  en: 'en-IN',
  gu: 'gu-IN',
  hi: 'hi-IN',
};

export const CURRENCY_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

export function formatPrice(amount) {
  return CURRENCY_FORMATTER.format(Number(amount) || 0);
}

export function formatDate(dateInput) {
  if (!dateInput) return i18n.t('common.na');
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return i18n.t('common.na');
  const locale = DATE_LOCALES[i18n.language] || 'en-IN';
  return date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getFreshnessLabel(harvestDate) {
  if (!harvestDate) return i18n.t('domain.freshness.fresh');
  const harvest = new Date(harvestDate);
  if (Number.isNaN(harvest.getTime())) return i18n.t('domain.freshness.fresh');

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startHarvest = new Date(
    harvest.getFullYear(),
    harvest.getMonth(),
    harvest.getDate()
  );
  const diffDays = Math.round((startToday - startHarvest) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return i18n.t('domain.freshness.scheduled');
  if (diffDays === 0) return i18n.t('domain.freshness.today');
  if (diffDays === 1) return i18n.t('domain.freshness.yesterday');
  if (diffDays <= 7) return i18n.t('domain.freshness.daysAgo', { days: diffDays });
  return i18n.t('domain.freshness.harvestedOn', {
    date: formatDate(harvestDate),
  });
}

export function getDaysUntilDate(targetDate) {
  if (!targetDate) return null;
  const target = new Date(targetDate);
  if (Number.isNaN(target.getTime())) return null;

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  );
  return Math.round((startTarget - startToday) / (1000 * 60 * 60 * 24));
}

export function getPreHarvestBadgeText(product) {
  if (!product || product.listingType !== 'pre_harvest') return '';
  if (product.harvestStatus === 'ready_to_ship') {
    return i18n.t('domain.preHarvest.readyToShip');
  }
  if (product.harvestStatus === 'harvesting') {
    return i18n.t('domain.preHarvest.harvestingNow');
  }
  const days = getDaysUntilDate(product.expectedHarvestDate || product.harvestDate);
  if (days === null) return i18n.t('domain.preHarvest.badgeDefault');
  if (days <= 0) return i18n.t('domain.preHarvest.harvestDue');
  if (days === 1) return i18n.t('domain.preHarvest.readyInOne');
  return i18n.t('domain.preHarvest.readyInDays', { days });
}

export function formatHarvestStatusLabel(status) {
  return i18n.t(`domain.harvestStatus.${status}`, {
    defaultValue: i18n.t('domain.harvestStatus.scheduled'),
  });
}

export const RESCUE_REASON_LABELS = {
  imperfect_shape: 'Imperfect Shape • Same Fresh Taste',
  surplus_harvest: 'Surplus Harvest Lot',
  near_expiry: 'Peak Ripeness • Fast Rescue',
};

export function formatRescueCountdown(expiresAt, nowMs = Date.now()) {
  if (!expiresAt) {
    return {
      expired: true,
      label: i18n.t('domain.countdown.expired'),
      urgent: false,
    };
  }
  const diffMs = new Date(expiresAt).getTime() - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return {
      expired: true,
      label: i18n.t('domain.countdown.expired'),
      urgent: true,
    };
  }

  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');

  if (days >= 1) {
    return {
      expired: false,
      label: i18n.t('domain.countdown.daysLeft', {
        days,
        hours: pad(hours),
        minutes: pad(minutes),
      }),
      urgent: false,
    };
  }

  return {
    expired: false,
    label: i18n.t('domain.countdown.hoursLeft', {
      hours: pad(hours),
      minutes: pad(minutes),
      seconds: pad(seconds),
    }),
    urgent: hours < 4,
  };
}

export const PRODUCE_IMAGE_PRESETS = {
  vegetables: [
    {
      label: 'Fresh Mixed Vegetables',
      url: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Vine Tomatoes',
      url: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Organic Spinach & Greens',
      url: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Red Onions & Potatoes',
      url: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=800&q=80',
    },
  ],
  fruits: [
    {
      label: 'Orchard Fruits',
      url: 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Alphonso Mangoes',
      url: 'https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Fresh Strawberries',
      url: 'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Farm Bananas',
      url: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=800&q=80',
    },
  ],
  grains: [
    {
      label: 'Golden Wheat & Grains',
      url: 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Basmati Rice',
      url: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Organic Millets & Pulses',
      url: 'https://images.unsplash.com/photo-1515543904379-3d757afe72e4?auto=format&fit=crop&w=800&q=80',
    },
  ],
};

export function getFallbackProductImage(category) {
  return (
    PRODUCE_IMAGE_PRESETS[category]?.[0]?.url ||
    PRODUCE_IMAGE_PRESETS.vegetables[0].url
  );
}

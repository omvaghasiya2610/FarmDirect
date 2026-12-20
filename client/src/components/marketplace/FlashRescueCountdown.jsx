import React, { useEffect, useState } from 'react';
import { Flame } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatRescueCountdown } from '../../utils/formatters';

/**
 * Live 1-second countdown badge for Flash Rescue produce deals.
 */
export default function FlashRescueCountdown({
  expiresAt,
  onExpire,
  className = '',
}) {
  const { i18n } = useTranslation();
  const [countdown, setCountdown] = useState(() =>
    formatRescueCountdown(expiresAt)
  );

  useEffect(() => {
    const sync = () => {
      const next = formatRescueCountdown(expiresAt);
      setCountdown(next);
      if (next.expired) {
        onExpire?.();
      }
    };

    sync();
    const timer = setInterval(sync, 1000);
    return () => clearInterval(timer);
  }, [expiresAt, onExpire, i18n.language]);

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-sm ${
        countdown.expired
          ? 'bg-red-100 text-red-800'
          : countdown.urgent
          ? 'bg-orange-600 text-white'
          : 'bg-amber-400 text-stone-950'
      } ${className}`}
    >
      <Flame className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{countdown.label}</span>
    </span>
  );
}

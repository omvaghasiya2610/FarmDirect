import React from 'react';
import { Link } from 'react-router-dom';
import { Sprout } from 'lucide-react';

export default function PhasePlaceholder({ title, phase, description }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
      <div className="rounded-3xl border border-earth-200 bg-white p-10 shadow-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-farm-100 text-farm-700">
          <Sprout className="h-7 w-7" aria-hidden="true" />
        </div>
        <span className="inline-block rounded-full bg-farm-50 px-3 py-1 text-xs font-semibold text-farm-700">
          Scheduled for {phase}
        </span>
        <h1 className="mt-3 font-display text-2xl font-bold text-stone-900">{title}</h1>
        <p className="mt-2 text-sm text-stone-600">{description}</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
          >
            Back to Home
          </Link>
          <Link
            to="/profile"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-farm-600 px-4 py-2 text-sm font-semibold text-white hover:bg-farm-700"
          >
            View My Profile
          </Link>
        </div>
      </div>
    </div>
  );
}

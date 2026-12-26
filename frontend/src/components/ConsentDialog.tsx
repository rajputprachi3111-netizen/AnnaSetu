import { ShieldCheck } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

const CONSENT_KEY = 'annasetu_consent_v1';

export function ConsentDialog() {
  const [open, setOpen] = useState(() => !localStorage.getItem(CONSENT_KEY));
  const [isAdult, setIsAdult] = useState(true);
  const [analytics, setAnalytics] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function saveConsent(allowAnalytics: boolean) {
    if (!isAdult) return;
    localStorage.setItem(
      CONSENT_KEY,
      JSON.stringify({ acceptedAt: new Date().toISOString(), analytics: allowAnalytics })
    );
    setOpen(false);
  }

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
      }}
    >
      <div className="bg-white rounded-2xl border border-[#EAE4DC] shadow-2xl p-6 text-[#1F2421]">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-11 h-11 rounded-xl bg-[#EAF4EE] text-[#2D6A4F] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 id={titleId} className="text-lg font-bold leading-snug">
              Privacy &amp; Cookie Notice
            </h1>
            <p className="text-xs text-[#5C6460]">Policy v2026-12-26 • Anna Setu</p>
          </div>
        </div>

        <p className="text-sm text-[#5C6460] leading-relaxed mb-4">
          We use essential local storage for offline feed caching and authentication. Optional analytics cookies are{' '}
          <strong className="text-[#1F2421]">off by default</strong>. No ads, no data sale.
        </p>

        <div className="rounded-xl bg-[#FBF7F0] border border-[#EAE4DC] p-3.5 space-y-2.5 mb-5 text-xs sm:text-sm">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isAdult}
              onChange={(e) => setIsAdult(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#D95D39]"
            />
            <span className="font-medium text-[#1F2421]">I confirm I am 18 years or older.</span>
          </label>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#D95D39]"
            />
            <span className="text-[#5C6460]">Optional: Allow anonymised product analytics (off by default).</span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={!isAdult}
            onClick={() => saveConsent(false)}
            className="min-h-11 px-4 rounded-xl border border-[#EAE4DC] text-sm font-semibold text-[#1F2421] hover:bg-[#F7F4EF] disabled:opacity-50"
          >
            Essential Only
          </button>
          <button
            type="button"
            disabled={!isAdult}
            onClick={() => saveConsent(analytics)}
            className="min-h-11 px-5 rounded-xl bg-[#D95D39] hover:bg-[#C94D2B] text-white text-sm font-semibold disabled:opacity-50"
          >
            Accept &amp; Continue
          </button>
        </div>
      </div>
    </dialog>
  );
}

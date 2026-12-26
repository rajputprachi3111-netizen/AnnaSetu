import { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, ShieldCheck, X } from 'lucide-react';

interface OtpDialogProps {
  open: boolean;
  onClose: () => void;
  orderCode: string;
  title: string;
  subtitle?: string;
  expectedHint?: string;
  onVerify: (otp: string) => Promise<void>;
}

export function OtpDialog({
  open,
  onClose,
  orderCode,
  title,
  subtitle,
  expectedHint,
  onVerify,
}: OtpDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const inputId = useId();
  const errorId = useId();

  const [otp, setOtp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setOtp('');
      setError('');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = otp.trim();
    if (!/^\d{4}$/.test(cleaned)) {
      setError('Enter the 4-digit numeric handover OTP.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onVerify(cleaned);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="bg-white rounded-2xl border border-[#EAE4DC] shadow-2xl p-6 text-[#1F2421]">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#EAF4EE] text-[#2D6A4F] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <span className="inline-block text-xs font-semibold uppercase tracking-wider text-[#D95D39]">
                Order #{orderCode}
              </span>
              <h1 id={titleId} className="text-lg font-bold leading-snug">
                {title}
              </h1>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl text-[#5C6460] hover:bg-[#F7F4EF]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {subtitle && <p className="text-sm text-[#5C6460] mb-4">{subtitle}</p>}

        {expectedHint && (
          <div className="mb-4 rounded-xl bg-[#FBF7F0] border border-[#EAE4DC] px-3.5 py-2.5 text-xs text-[#5C6460]">
            Active OTP: <strong className="text-[#1F2421] tracking-widest font-mono">{expectedHint}</strong>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="mb-5">
            <label htmlFor={inputId} className="block text-sm font-semibold mb-1.5">
              4-Digit Handover OTP <span aria-hidden="true" className="text-[#D95D39]">*</span>
            </label>
            <input
              id={inputId}
              name="otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{4}"
              maxLength={4}
              required
              autoFocus
              value={otp}
              onChange={(e) => {
                setOtp(e.target.value.replace(/\D/g, '').slice(0, 4));
                if (error) setError('');
              }}
              aria-invalid={error ? 'true' : 'false'}
              aria-describedby={error ? errorId : undefined}
              placeholder="e.g. 4821"
              className="w-full min-h-12 px-4 py-3 text-center text-2xl font-mono font-bold tracking-[0.5em] rounded-xl border border-[#EAE4DC] focus:outline-2 focus:outline-[#D95D39]"
            />
            {error && (
              <p id={errorId} role="status" className="mt-2 text-sm text-[#D93025] font-medium">
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-12 px-4 py-2.5 rounded-xl border border-[#EAE4DC] text-sm font-semibold text-[#5C6460] hover:bg-[#F7F4EF]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-12 px-5 py-2.5 rounded-xl bg-[#2D6A4F] hover:bg-[#23543E] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Verifying...' : 'Confirm Handover'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

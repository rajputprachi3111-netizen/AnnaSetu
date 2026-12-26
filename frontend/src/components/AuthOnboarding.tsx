import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  HeartHandshake,
  Lock,
  Mail,
  Smartphone,
  Utensils,
} from 'lucide-react';
import { useId, useState } from 'react';
import { api, setStoredTokens } from '../api';
import type { Organization, User, UserRole } from '../types';
import { BrandMark } from './BrandMark';

interface AuthOnboardingProps {
  onSuccess: (user: User, organizations: Organization[]) => void;
}

export function AuthOnboarding({ onSuccess }: AuthOnboardingProps) {
  const [view, setView] = useState<'signin' | 'role' | 'onboarding'>('signin');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState<UserRole>('donor');
  const [orgName, setOrgName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [address, setAddress] = useState('Kot Kapura, Punjab');
  const [is80g, setIs80g] = useState(true);
  const [consentChecked, setConsentChecked] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const contactId = useId();
  const passId = useId();
  const nameId = useId();
  const regEmailId = useId();
  const regPhoneId = useId();
  const regPassId = useId();
  const orgId = useId();
  const fssaiId = useId();
  const addrId = useId();

  async function handleDemoLogin(demoEmail: string) {
    setLoading(true);
    setError('');
    try {
      const res = await api.login(demoEmail, 'demo1234');
      setStoredTokens(res.accessToken, res.refreshToken);
      onSuccess(res.user, res.organizations);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!contact.trim() || !password) {
      setError('Enter your phone or email and password.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.login(contact.trim(), password);
      setStoredTokens(res.accessToken, res.refreshToken);
      onSuccess(res.user, res.organizations);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCompleteRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || (!email.trim() && !phone.trim()) || regPassword.length < 6) {
      setError('Enter your full name, email or phone, and a password (6+ characters).');
      return;
    }
    if (!orgName.trim()) {
      setError('Organization / Hostel / NGO name is required.');
      return;
    }
    if (!consentChecked) {
      setError('Please confirm you are 18 years or older.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.register({
        full_name: fullName.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        password: regPassword,
        active_role: selectedRole,
        org_name: orgName.trim(),
        reg_or_fssai_no: regNo.trim() || undefined,
        is_80g_verified: selectedRole === 'ngo' ? is80g : false,
        address: address.trim(),
      });
      setStoredTokens(res.accessToken, res.refreshToken);
      onSuccess(res.user, res.organizations);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#F7F4EF] flex flex-col items-center justify-center p-4 sm:p-6">
      {/* SIGN IN CARD */}
      {view === 'signin' && (
        <div className="w-full max-w-md bg-white rounded-3xl border border-[#EAE4DC] shadow-xl overflow-hidden">
          <div className="bg-gradient-to-br from-[#DF6B45] to-[#C94D2B] text-white px-7 py-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur mx-auto flex items-center justify-center font-extrabold text-lg mb-2.5">
              AS
            </div>
            <h1 className="text-xl font-extrabold tracking-tight">Anna Setu</h1>
            <p className="text-xs text-white/90 mt-0.5">Share surplus, stop waste</p>
          </div>

          <div className="p-7 space-y-5">
            <div>
              <h2 className="text-xl font-extrabold text-[#1F2421]">Welcome Back</h2>
              <p className="text-sm text-[#5C6460]">Sign in to rescue and share meals</p>
            </div>

            {error && (
              <div
                role="status"
                className="rounded-xl bg-[#FDF2F2] border border-[#F5C2C0] px-4 py-3 text-sm text-[#D93025] font-medium"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label htmlFor={contactId} className="block text-sm font-semibold mb-1.5">
                  Phone or Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#5C6460] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id={contactId}
                    name="contact"
                    type="text"
                    autoComplete="username"
                    required
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="Enter phone or email"
                    className="w-full min-h-12 pl-10 pr-3.5 rounded-xl border border-[#EAE4DC] text-base"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor={passId} className="block text-sm font-semibold">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setError('Use demo credentials (password: demo1234) or create a new account.')}
                    className="text-xs font-semibold text-[#D95D39] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5C6460] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id={passId}
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full min-h-12 pl-10 pr-12 rounded-xl border border-[#EAE4DC] text-base"
                  />
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1 top-1 min-h-10 min-w-10 flex items-center justify-center text-[#5C6460] rounded-lg"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-12 rounded-full bg-[#D95D39] hover:bg-[#C94D2B] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
              >
                {loading ? 'Signing in...' : 'Sign In'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[#EAE4DC]" />
              <span className="shrink mx-3 text-xs text-[#5C6460]">or instant demo sign in</span>
              <div className="flex-grow border-t border-[#EAE4DC]" />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemoLogin('ngo@fdc.demo')}
                className="min-h-11 px-3 rounded-2xl border border-[#EAE4DC] bg-[#EAF4EE] text-[#2D6A4F] hover:brightness-95 text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <span className="w-5 h-5 rounded-full bg-white text-[#2D6A4F] flex items-center justify-center text-[11px] font-extrabold">
                  G
                </span>
                Demo NGO
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemoLogin('donor@fdc.demo')}
                className="min-h-11 px-3 rounded-2xl border border-[#EAE4DC] bg-[#FDF1EC] text-[#D95D39] hover:brightness-95 text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Smartphone className="w-4 h-4" />
                Demo Donor
              </button>
            </div>

            <p className="text-center text-xs text-[#5C6460] pt-1">
              New to the movement?{' '}
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setView('role');
                }}
                className="font-bold text-[#D95D39] hover:underline"
              >
                Create account
              </button>
            </p>
          </div>
        </div>
      )}

      {/* ROLE SELECTION (STEP 1 OF 2) */}
      {view === 'role' && (
        <div className="w-full max-w-xl bg-white rounded-3xl border border-[#EAE4DC] shadow-xl p-7 space-y-6">
          <div className="flex items-center justify-between text-xs font-semibold text-[#5C6460]">
            <button
              type="button"
              onClick={() => {
                setError('');
                setView('signin');
              }}
              className="inline-flex items-center gap-1 hover:text-[#1F2421]"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
            <span>Step 1 of 2</span>
          </div>

          <div className="text-center space-y-2">
            <span className="inline-block px-3 py-1 rounded-full bg-[#FDF1EC] text-[#D95D39] text-[11px] font-extrabold tracking-wider">
              JOIN THE ZERO-WASTE MOVEMENT
            </span>
            <h1 className="text-2xl font-extrabold text-[#1F2421]">How will you participate?</h1>
            <p className="text-sm text-[#5C6460]">Select your role to get started</p>
          </div>

          <fieldset className="grid sm:grid-cols-2 gap-4">
            <legend className="visually-hidden">Participation role</legend>
            <label
              className={`relative cursor-pointer rounded-2xl border-2 p-5 flex flex-col gap-3 transition ${
                selectedRole === 'donor'
                  ? 'border-[#D95D39] bg-[#FDF1EC]/50'
                  : 'border-[#EAE4DC] hover:bg-[#FBF7F0]'
              }`}
            >
              <input
                type="radio"
                name="role"
                value="donor"
                checked={selectedRole === 'donor'}
                onChange={() => setSelectedRole('donor')}
                className="visually-hidden"
              />
              {selectedRole === 'donor' && (
                <CheckCircle2 className="w-5 h-5 text-[#D95D39] absolute top-4 right-4" />
              )}
              <div className="w-11 h-11 rounded-xl bg-[#FDF1EC] text-[#D95D39] flex items-center justify-center">
                <Utensils className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-base text-[#1F2421]">Donate Surplus Food</div>
                <p className="text-xs text-[#5C6460] mt-1 leading-relaxed">
                  Hostels, Messes, Cafes &amp; Event Organisers posting surplus meals.
                </p>
              </div>
              <span className="self-start px-2.5 py-1 rounded-full bg-[#FDF1EC] text-[#D95D39] text-[11px] font-bold">
                Food Donor
              </span>
            </label>

            <label
              className={`relative cursor-pointer rounded-2xl border-2 p-5 flex flex-col gap-3 transition ${
                selectedRole === 'ngo'
                  ? 'border-[#2D6A4F] bg-[#EAF4EE]/60'
                  : 'border-[#EAE4DC] hover:bg-[#FBF7F0]'
              }`}
            >
              <input
                type="radio"
                name="role"
                value="ngo"
                checked={selectedRole === 'ngo'}
                onChange={() => setSelectedRole('ngo')}
                className="visually-hidden"
              />
              {selectedRole === 'ngo' && (
                <CheckCircle2 className="w-5 h-5 text-[#2D6A4F] absolute top-4 right-4" />
              )}
              <div className="w-11 h-11 rounded-xl bg-[#EAF4EE] text-[#2D6A4F] flex items-center justify-center">
                <HeartHandshake className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-base text-[#1F2421]">Rescue &amp; Distribute</div>
                <p className="text-xs text-[#5C6460] mt-1 leading-relaxed">
                  Verified NGOs, Shelters &amp; Volunteers claiming meals nearby.
                </p>
              </div>
              <span className="self-start px-2.5 py-1 rounded-full bg-[#EAF4EE] text-[#2D6A4F] text-[11px] font-bold">
                NGO / Shelter
              </span>
            </label>
          </fieldset>

          <button
            type="button"
            onClick={() => {
              setError('');
              setView('onboarding');
            }}
            className="w-full min-h-12 rounded-full bg-[#D95D39] hover:bg-[#C94D2B] text-white font-semibold text-sm inline-flex items-center justify-center gap-2"
          >
            Continue
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="text-center text-xs text-[#5C6460] space-y-1">
            <p>You can change your role anytime in settings.</p>
            <p>
              Already have an account?{' '}
              <button type="button" onClick={() => setView('signin')} className="font-bold text-[#D95D39] hover:underline">
                Sign In
              </button>
            </p>
          </div>
        </div>
      )}

      {/* ORGANIZATION PROFILE (STEP 2 OF 2) */}
      {view === 'onboarding' && (
        <div className="w-full max-w-lg bg-white rounded-3xl border border-[#EAE4DC] shadow-xl p-7 space-y-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#5C6460]">
            <button
              type="button"
              onClick={() => {
                setError('');
                setView('role');
              }}
              className="inline-flex items-center gap-1 hover:text-[#1F2421]"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
            <span>Step 2 of 2</span>
          </div>

          <div>
            <h1 className="text-2xl font-extrabold text-[#1F2421]">Organization Profile</h1>
            <p className="text-sm text-[#5C6460]">
              {selectedRole === 'ngo' ? 'Add your NGO or shelter details' : 'Add your kitchen or hostel details'}
            </p>
          </div>

          {error && (
            <div
              role="status"
              className="rounded-xl bg-[#FDF2F2] border border-[#F5C2C0] px-4 py-3 text-sm text-[#D93025] font-medium"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleCompleteRegister} className="space-y-4">
            <div>
              <label htmlFor={nameId} className="block text-sm font-semibold mb-1">
                Coordinator Full Name
              </label>
              <input
                id={nameId}
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Gurpreet Singh"
                className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor={regEmailId} className="block text-sm font-semibold mb-1">
                  Email
                </label>
                <input
                  id={regEmailId}
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@org.org"
                  className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
                />
              </div>
              <div>
                <label htmlFor={regPhoneId} className="block text-sm font-semibold mb-1">
                  Phone
                </label>
                <input
                  id={regPhoneId}
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 00000"
                  className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
                />
              </div>
            </div>

            <div>
              <label htmlFor={regPassId} className="block text-sm font-semibold mb-1">
                Password (6+ characters)
              </label>
              <input
                id={regPassId}
                type="password"
                autoComplete="new-password"
                minLength={6}
                required
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
              />
            </div>

            <div>
              <label htmlFor={orgId} className="block text-sm font-semibold mb-1">
                Organization Name
              </label>
              <input
                id={orgId}
                required
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder={selectedRole === 'ngo' ? 'e.g. Helping Hands NGO' : 'e.g. Boys Hostel #2'}
                className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor={fssaiId} className="block text-sm font-semibold mb-1">
                  {selectedRole === 'ngo' ? 'NGO Reg. Number' : 'FSSAI License (14 digits)'}
                </label>
                <input
                  id={fssaiId}
                  value={regNo}
                  onChange={(e) => setRegNo(e.target.value)}
                  placeholder={selectedRole === 'ngo' ? 'NGO-98421' : '10020011000123'}
                  className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
                />
              </div>
              <div>
                <label htmlFor={addrId} className="block text-sm font-semibold mb-1">
                  Pickup / Base Address
                </label>
                <input
                  id={addrId}
                  required
                  autoComplete="street-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
                />
              </div>
            </div>

            {selectedRole === 'ngo' && (
              <label className="flex items-center gap-2 text-xs font-semibold text-[#2D6A4F] cursor-pointer">
                <input
                  type="checkbox"
                  checked={is80g}
                  onChange={(e) => setIs80g(e.target.checked)}
                  className="w-4 h-4 accent-[#2D6A4F]"
                />
                80G Tax-Exempt Verified NGO
              </label>
            )}

            <div className="rounded-xl bg-[#FBF7F0] border border-[#EAE4DC] p-3.5 text-xs">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#D95D39]"
                />
                <span>I confirm I am 18 years or older and accept the Privacy Policy.</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-12 rounded-full bg-[#D95D39] hover:bg-[#C94D2B] text-white font-semibold text-sm disabled:opacity-60"
            >
              {loading ? 'Creating account...' : 'Complete Setup & Continue'}
            </button>
          </form>
        </div>
      )}

      {/* Page Footer */}
      <footer className="mt-6 flex items-center gap-2 text-xs text-[#5C6460]">
        <BrandMark size="sm" />
        <span className="font-bold text-[#1F2421]">Anna Setu</span>
        <span>•</span>
        <span>Share Surplus, Stop Waste</span>
      </footer>
    </div>
  );
}

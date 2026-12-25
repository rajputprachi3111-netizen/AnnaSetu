import { ArrowRight, Building2, Eye, EyeOff, HandHeart, ShieldCheck, Utensils } from 'lucide-react';
import { useId, useState } from 'react';
import { api, setStoredTokens } from '../api';
import type { Organization, User, UserRole } from '../types';

interface AuthOnboardingProps {
  onSuccess: (user: User, organizations: Organization[]) => void;
}

export function AuthOnboarding({ onSuccess }: AuthOnboardingProps) {
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [step, setStep] = useState<'credentials' | 'role'>('credentials');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedRole, setSelectedRole] = useState<UserRole>('donor');
  const [orgName, setOrgName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [address, setAddress] = useState('Kot Kapura, Punjab');
  const [is80g, setIs80g] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const contactId = useId();
  const passId = useId();
  const nameId = useId();
  const regEmailId = useId();
  const regPhoneId = useId();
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
      setError('Enter your email or phone and password.');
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

  function handleContinueToRole(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || (!email.trim() && !phone.trim()) || password.length < 6) {
      setError('Provide your full name, email or phone, and a password (6+ characters).');
      return;
    }
    setError('');
    setStep('role');
  }

  async function handleCompleteRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!orgName.trim()) {
      setError('Organization / Hostel / NGO name is required.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.register({
        full_name: fullName.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        password,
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
    <div className="min-h-dvh bg-[#FBF8F3] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid md:grid-cols-2 bg-white rounded-3xl border border-[#EAE2D6] shadow-xl overflow-hidden">
        {/* Left Brand Panel */}
        <div className="bg-gradient-to-br from-[#D95D39] to-[#B74322] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 bg-white/15 backdrop-blur px-3.5 py-1.5 rounded-full text-xs font-semibold mb-6">
              <Utensils className="w-4 h-4" />
              <span>Food Donation Connect</span>
            </div>
            <h1 className="text-3xl font-extrabold leading-tight mb-4">
              Rescue surplus meals before they expire.
            </h1>
            <p className="text-white/90 text-sm leading-relaxed mb-6">
              Real-time geo-fenced radar connecting hostels, mess halls, and restaurants with verified 80G NGOs and volunteer fleets.
            </p>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/80">
              Instant Kot Kapura Demo Accounts
            </p>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoLogin('donor@fdc.demo')}
              className="w-full min-h-12 px-4 py-3 rounded-2xl bg-white text-[#1E1B18] hover:bg-[#FBF8F3] text-left flex items-center justify-between gap-3 transition shadow-sm"
            >
              <div>
                <div className="text-sm font-bold">Demo Donor • Boys Hostel #2</div>
                <div className="text-xs text-[#6B6259]">donor@fdc.demo • Post & track handovers</div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#D95D39] shrink-0" />
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoLogin('ngo@fdc.demo')}
              className="w-full min-h-12 px-4 py-3 rounded-2xl bg-[#1F6E43] hover:bg-[#175533] text-white text-left flex items-center justify-between gap-3 transition shadow-sm"
            >
              <div>
                <div className="text-sm font-bold">Demo NGO • Helping Hands NGO (80G)</div>
                <div className="text-xs text-white/80">ngo@fdc.demo • Live radar, claim & OTP</div>
              </div>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="p-7 sm:p-9">
          <div className="flex gap-2 p-1 bg-[#FBF8F3] rounded-xl border border-[#EAE2D6] mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setStep('credentials');
                setError('');
              }}
              className={`flex-1 min-h-11 rounded-lg text-sm font-semibold transition ${
                mode === 'signin' ? 'bg-white text-[#1E1B18] shadow-sm' : 'text-[#6B6259]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setStep('credentials');
                setError('');
              }}
              className={`flex-1 min-h-11 rounded-lg text-sm font-semibold transition ${
                mode === 'register' ? 'bg-white text-[#1E1B18] shadow-sm' : 'text-[#6B6259]'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div role="status" className="mb-4 rounded-xl bg-[#FDF2F2] border border-[#F5C2C0] px-4 py-3 text-sm text-[#D93025] font-medium">
              {error}
            </div>
          )}

          {mode === 'signin' ? (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <h2 className="text-xl font-bold">Welcome Back</h2>
                <p className="text-sm text-[#6B6259]">Sign in with your email or phone number.</p>
              </div>
              <div>
                <label htmlFor={contactId} className="block text-sm font-semibold mb-1">
                  Email or Phone
                </label>
                <input
                  id={contactId}
                  name="contact"
                  type="text"
                  autoComplete="username"
                  required
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="donor@fdc.demo or +919876500001"
                  className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6] text-base"
                />
              </div>
              <div>
                <label htmlFor={passId} className="block text-sm font-semibold mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    id={passId}
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full min-h-12 px-3.5 pr-12 rounded-xl border border-[#EAE2D6] text-base"
                  />
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1 top-1 min-h-10 min-w-10 flex items-center justify-center text-[#6B6259] rounded-lg"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-12 rounded-xl bg-[#D95D39] hover:bg-[#C24D2B] text-white font-semibold text-sm transition disabled:opacity-60"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>

              <div className="pt-3 border-t border-[#EAE2D6]">
                <p className="text-xs text-center text-[#6B6259] mb-2.5">Or continue with</p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleDemoLogin('ngo@fdc.demo')}
                    className="min-h-11 rounded-xl border border-[#EAE2D6] text-xs font-semibold hover:bg-[#FBF8F3]"
                  >
                    Google (Demo NGO)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDemoLogin('donor@fdc.demo')}
                    className="min-h-11 rounded-xl border border-[#EAE2D6] text-xs font-semibold hover:bg-[#FBF8F3]"
                  >
                    Apple (Demo Donor)
                  </button>
                </div>
              </div>
            </form>
          ) : step === 'credentials' ? (
            <form onSubmit={handleContinueToRole} className="space-y-4">
              <div>
                <h2 className="text-xl font-bold">Create your account</h2>
                <p className="text-sm text-[#6B6259]">Step 1 of 2 • Contact & security</p>
              </div>
              <div>
                <label htmlFor={nameId} className="block text-sm font-semibold mb-1">Full Name</label>
                <input
                  id={nameId}
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Gurpreet Singh"
                  className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor={regEmailId} className="block text-sm font-semibold mb-1">Email</label>
                  <input
                    id={regEmailId}
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@org.org"
                    className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                  />
                </div>
                <div>
                  <label htmlFor={regPhoneId} className="block text-sm font-semibold mb-1">Phone</label>
                  <input
                    id={regPhoneId}
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 00000"
                    className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor={passId} className="block text-sm font-semibold mb-1">Password (6+ chars)</label>
                <input
                  id={passId}
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-12 rounded-xl bg-[#D95D39] hover:bg-[#C24D2B] text-white font-semibold text-sm"
              >
                Continue to Role Selection →
              </button>
            </form>
          ) : (
            <form onSubmit={handleCompleteRegister} className="space-y-4">
              <div>
                <h2 className="text-xl font-bold">How will you participate?</h2>
                <p className="text-sm text-[#6B6259]">You can switch between Donor and NGO mode anytime.</p>
              </div>
              <fieldset className="grid grid-cols-2 gap-3">
                <legend className="visually-hidden">Primary participation role</legend>
                <label
                  className={`cursor-pointer rounded-2xl border p-3.5 flex flex-col gap-1.5 transition ${
                    selectedRole === 'donor'
                      ? 'border-[#D95D39] bg-[#FFF5F2]'
                      : 'border-[#EAE2D6] hover:bg-[#FBF8F3]'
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
                  <Building2 className="w-5 h-5 text-[#D95D39]" />
                  <span className="font-bold text-sm">Donate Surplus Food</span>
                  <span className="text-xs text-[#6B6259]">Hostel, Mess, Restaurant</span>
                </label>

                <label
                  className={`cursor-pointer rounded-2xl border p-3.5 flex flex-col gap-1.5 transition ${
                    selectedRole === 'ngo'
                      ? 'border-[#1F6E43] bg-[#E8F5EE]'
                      : 'border-[#EAE2D6] hover:bg-[#FBF8F3]'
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
                  <HandHeart className="w-5 h-5 text-[#1F6E43]" />
                  <span className="font-bold text-sm">Rescue & Distribute</span>
                  <span className="text-xs text-[#6B6259]">NGO / Shelter / Fleet</span>
                </label>
              </fieldset>

              <div>
                <label htmlFor={orgId} className="block text-sm font-semibold mb-1">
                  {selectedRole === 'ngo' ? 'NGO / Shelter Name' : 'Hostel / Mess / Restaurant Name'}
                </label>
                <input
                  id={orgId}
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder={selectedRole === 'ngo' ? 'e.g. Seva Shelter Trust' : 'e.g. Sunrise Hostel Mess'}
                  className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor={fssaiId} className="block text-sm font-semibold mb-1">
                    {selectedRole === 'ngo' ? 'NGO Reg. No.' : 'FSSAI License (optional)'}
                  </label>
                  <input
                    id={fssaiId}
                    value={regNo}
                    onChange={(e) => setRegNo(e.target.value)}
                    placeholder={selectedRole === 'ngo' ? 'NGO-98421' : 'FSSAI-12124...'}
                    className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                  />
                </div>
                <div>
                  <label htmlFor={addrId} className="block text-sm font-semibold mb-1">City / Address</label>
                  <input
                    id={addrId}
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                  />
                </div>
              </div>

              {selectedRole === 'ngo' && (
                <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={is80g}
                    onChange={(e) => setIs80g(e.target.checked)}
                    className="w-4 h-4 accent-[#1F6E43]"
                  />
                  <ShieldCheck className="w-4 h-4 text-[#1F6E43]" />
                  <span>80G Tax-Exempt Verified Organization</span>
                </label>
              )}

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep('credentials')}
                  className="min-h-12 px-4 rounded-xl border border-[#EAE2D6] text-sm font-semibold"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 min-h-12 rounded-xl bg-[#D95D39] hover:bg-[#C24D2B] text-white font-semibold text-sm disabled:opacity-60"
                >
                  {loading ? 'Creating account...' : 'Complete Setup'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { DEMO_CUSTOMERS } from '../data/catalog'
import type { CustomerUser } from '../types'
import { inferStateFromGstin, isValidGstinFormat } from '../utils/storage'

interface LoginPageProps {
  onLogin: (user: CustomerUser) => void
}

export function LoginPage({ onLogin }: LoginPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('aarav@mehtaprecision.in')
  const [password, setPassword] = useState('demo1234')
  const [fullName, setFullName] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [gstin, setGstin] = useState('')
  const [error, setError] = useState<string | null>(null)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    const trimmedEmail = email.trim().toLowerCase()
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid work email address.')
      return
    }
    if (password.trim().length < 4) {
      setError('Password must be at least 4 characters.')
      return
    }

    if (mode === 'signup') {
      if (!fullName.trim() || !businessName.trim()) {
        setError('Enter your full name and legal business name.')
        return
      }
      const cleanGstin = gstin.trim().toUpperCase()
      if (cleanGstin && !isValidGstinFormat(cleanGstin)) {
        setError('GSTIN must be 15 characters (e.g. 27AABCM4821K1Z5).')
        return
      }
      onLogin({
        id: `cust-${Date.now()}`,
        name: fullName.trim(),
        email: trimmedEmail,
        businessName: businessName.trim(),
        gstin: cleanGstin || '27AABCM4821K1Z5',
        stateName: inferStateFromGstin(cleanGstin || '27AABCM4821K1Z5'),
      })
      return
    }

    const matchedDemo = DEMO_CUSTOMERS.find(
      (c) => c.email.toLowerCase() === trimmedEmail,
    )
    if (matchedDemo) {
      onLogin(matchedDemo)
      return
    }

    const emailPrefix = trimmedEmail.split('@')[0] || 'Business Owner'
    const displayName =
      emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1)

    onLogin({
      id: `cust-${Date.now()}`,
      name: displayName,
      email: trimmedEmail,
      businessName: `${displayName} Enterprises`,
      gstin: '27AABCU9603R1ZM',
      stateName: 'Maharashtra (27)',
    })
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 grid lg:grid-cols-2">
      {/* Left Architectural Editorial Column */}
      <div className="hidden lg:flex flex-col justify-between border-r border-zinc-800/80 bg-[#0C0C0E] p-12 xl:p-16">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#D2FF00]" />
            <span className="text-sm font-semibold tracking-tight text-white">
              SettleDesk
            </span>
          </div>
          <span className="font-mono text-[11px] text-zinc-500">
            GST &amp; Accounting · India
          </span>
        </div>

        <div className="max-w-lg space-y-10 animate-enter">
          <div className="space-y-4">
            <p className="text-xs font-medium tracking-wide text-zinc-400">
              AI-Native Tax Operations
            </p>
            <h1 className="text-4xl xl:text-[44px] font-semibold tracking-[-0.03em] leading-[1.12] text-[#F5F5F0]">
              Upload your records once. Receive{' '}
              <span className="font-serif italic font-normal text-[#D2FF00] text-[46px] xl:text-[50px]">
                CA-verified
              </span>{' '}
              GST filings.
            </h1>
            <p className="text-[15px] leading-relaxed text-zinc-400">
              Built for Indian small businesses. Instead of managing spreadsheets
              and reconciliation tools yourself, hand off your sales and purchase
              data—we execute the filing end to end.
            </p>
          </div>

          <div className="divide-y divide-zinc-800/80 border-y border-zinc-800/80">
            <div className="grid grid-cols-12 gap-4 py-4 items-baseline">
              <span className="col-span-2 font-mono text-xs text-zinc-500">
                01
              </span>
              <div className="col-span-10">
                <p className="text-sm font-medium text-zinc-200">
                  Submit source documents
                </p>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Tally/Zoho CSV, purchase invoices, or GSTR-2B JSON. Your work
                  ends on upload.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-12 gap-4 py-4 items-baseline">
              <span className="col-span-2 font-mono text-xs text-zinc-500">
                02
              </span>
              <div className="col-span-10">
                <p className="text-sm font-medium text-zinc-200">
                  AI extraction &amp; ITC reconciliation
                </p>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Automated CGST, SGST, IGST computation and vendor mismatch
                  checks.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-12 gap-4 py-4 items-baseline">
              <span className="col-span-2 font-mono text-xs text-zinc-500">
                03
              </span>
              <div className="col-span-10">
                <p className="text-sm font-medium text-zinc-200">
                  Chartered Accountant sign-off
                </p>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Track status live from Received to Done and download your
                  validated return.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-zinc-500">
          <span>GSTR-1 · GSTR-3B · GSTR-2B · GSTR-9</span>
          <span>256-bit encrypted intake</span>
        </div>
      </div>

      {/* Right Focused Auth Column */}
      <div className="flex flex-col justify-between p-6 sm:p-12">
        {/* Mobile header */}
        <div className="flex items-center justify-between lg:hidden">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#D2FF00]" />
            <span className="text-sm font-semibold tracking-tight text-white">
              SettleDesk
            </span>
          </div>
          <span className="font-mono text-[11px] text-zinc-500">India GST</span>
        </div>

        <div className="mx-auto my-auto w-full max-w-[390px] py-10 animate-enter">
          <div className="mb-8">
            <h2 className="text-2xl font-semibold tracking-tight text-[#F5F5F0]">
              {mode === 'signin'
                ? 'Sign in to your account'
                : 'Create business account'}
            </h2>
            <p className="mt-1.5 text-sm text-zinc-400">
              {mode === 'signin'
                ? 'Access your GST filing desk and upload documents.'
                : 'Register your entity to start submitting GST data.'}
            </p>
          </div>

          {/* Understated underline tabs */}
          <div className="mb-6 flex gap-6 border-b border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setMode('signin')
                setError(null)
              }}
              className={`pb-2.5 text-sm font-medium transition-colors border-b-2 -mb-px cursor-pointer ${
                mode === 'signin'
                  ? 'border-[#D2FF00] text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup')
                setError(null)
              }}
              className={`pb-2.5 text-sm font-medium transition-colors border-b-2 -mb-px cursor-pointer ${
                mode === 'signup'
                  ? 'border-[#D2FF00] text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              New business
            </button>
          </div>

          {error && (
            <div className="mb-5 rounded-md border border-rose-500/30 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-4 animate-enter">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Full name
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Rohan Sharma"
                    className="h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 transition-colors focus:border-zinc-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Legal business name
                  </label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Sharma Hardware Pvt. Ltd."
                    className="h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 transition-colors focus:border-zinc-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    GSTIN{' '}
                    <span className="font-normal text-zinc-500">
                      (optional)
                    </span>
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    placeholder="27AABCM4821K1Z5"
                    className="h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 font-mono text-sm uppercase text-zinc-100 placeholder:text-zinc-600 transition-colors focus:border-zinc-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Work email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.in"
                className="h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 transition-colors focus:border-zinc-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 transition-colors focus:border-zinc-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="group mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#F5F5F0] px-4 text-sm font-medium text-zinc-950 transition-colors duration-200 hover:bg-[#D2FF00] cursor-pointer"
            >
              <span>
                {mode === 'signin' ? 'Continue' : 'Create business account'}
              </span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          </form>

          {/* Quiet Demo Access */}
          <div className="mt-8 border-t border-zinc-800/80 pt-6">
            <p className="mb-3 text-xs font-medium text-zinc-500">
              Instant demo access
            </p>
            <div className="space-y-2">
              {DEMO_CUSTOMERS.map((demo) => (
                <button
                  key={demo.id}
                  type="button"
                  onClick={() => onLogin(demo)}
                  className="group flex w-full items-center justify-between rounded-md border border-zinc-800/90 bg-zinc-950/60 px-3.5 py-2.5 text-left transition-colors duration-150 hover:border-zinc-600 hover:bg-zinc-900/70 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-zinc-200 group-hover:text-white">
                      {demo.businessName}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                      {demo.gstin}
                    </p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-600 transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-[#D2FF00]" />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="text-center text-[11px] text-zinc-600 lg:text-right">
          Prototype environment · Data stored locally in browser
        </div>
      </div>
    </div>
  )
}

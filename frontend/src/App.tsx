import { useEffect, useState } from 'react'
import { LogOut } from 'lucide-react'
import { LoginPage } from './components/LoginPage'
import { ServiceCatalog } from './components/ServiceCatalog'
import { SubmissionsView } from './components/SubmissionsView'
import { UploadDataPage } from './components/UploadDataPage'
import type { CustomerUser, GstService, ServiceRequest } from './types'
import { deleteSubmission, fetchSubmissions } from './utils/api'
import {
  loadLoggedInUser,
  saveLoggedInUser,
} from './utils/storage'

export function App() {
  const [user, setUser] = useState<CustomerUser | null>(() =>
    loadLoggedInUser(),
  )
  const [selectedIndustryId, setSelectedIndustryId] = useState('accounting')
  const [selectedService, setSelectedService] = useState<GstService | null>(
    null,
  )
  const [requests, setRequests] = useState<ServiceRequest[]>([])
  const [isLoadingRequests, setIsLoadingRequests] = useState(true)
  const [requestError, setRequestError] = useState<string | null>(null)
  const [showUploadsDrawer, setShowUploadsDrawer] = useState(false)

  useEffect(() => {
    if (!user) return

    let isCurrent = true

    fetchSubmissions(user.gstin, user.name)
      .then((loadedRequests) => {
        if (isCurrent) setRequests(loadedRequests)
      })
      .catch((cause: unknown) => {
        if (isCurrent) {
          setRequestError(
            cause instanceof Error
              ? cause.message
              : 'Could not load submissions from the backend.',
          )
        }
      })
      .finally(() => {
        if (isCurrent) setIsLoadingRequests(false)
      })

    return () => {
      isCurrent = false
    }
  }, [user])

  function handleLogin(loggedInUser: CustomerUser) {
    saveLoggedInUser(loggedInUser)
    setRequests([])
    setIsLoadingRequests(true)
    setRequestError(null)
    setUser(loggedInUser)
    setSelectedService(null)
    setShowUploadsDrawer(false)
  }

  function handleLogout() {
    saveLoggedInUser(null)
    setRequests([])
    setIsLoadingRequests(false)
    setRequestError(null)
    setUser(null)
    setSelectedService(null)
    setShowUploadsDrawer(false)
  }

  function handleRequestSubmitted(newRequest: ServiceRequest) {
    setRequests((prev) => [newRequest, ...prev])
    setRequestError(null)
  }

  async function handleRemoveRequest(requestId: string) {
    try {
      await deleteSubmission(requestId)
      setRequests((prev) => prev.filter((request) => request.id !== requestId))
      setRequestError(null)
    } catch (cause) {
      setRequestError(
        cause instanceof Error
          ? cause.message
          : 'Could not remove the submission from the backend.',
      )
      throw cause
    }
  }

  if (!user) {
    return <LoginPage onLogin={handleLogin} />
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100">
      {/* Executive Top Bar */}
      <header className="sticky top-0 z-20 border-b border-zinc-800/80 bg-[#09090B]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-6">
          <button
            type="button"
            onClick={() => {
              setSelectedService(null)
              setShowUploadsDrawer(false)
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <span className="h-2.5 w-2.5 rounded-xs bg-[#D2FF00]" />
            <span className="text-sm font-semibold tracking-tight text-white">
              SettleDesk
            </span>
            <span className="hidden sm:inline text-xs text-zinc-600">/</span>
            <span className="hidden sm:inline text-xs text-zinc-400">
              GST Compliance
            </span>
          </button>

          <div className="flex items-center gap-4">
            <div className="hidden md:flex items-center gap-2 text-xs text-zinc-400">
              <span className="text-zinc-200 font-medium">
                {user.businessName}
              </span>
              <span className="text-zinc-700">·</span>
              <span className="font-mono text-[11px] text-zinc-500">
                {user.gstin}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowUploadsDrawer((v) => !v)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                showUploadsDrawer
                  ? 'border-zinc-600 bg-zinc-800 text-white'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-white'
              }`}
            >
              Submissions ({requests.length})
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-white cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-6 py-10">
        {showUploadsDrawer ? (
          <SubmissionsView
            requests={requests}
            isLoading={isLoadingRequests}
            error={requestError}
            onBack={() => setShowUploadsDrawer(false)}
            onRemoveRequest={handleRemoveRequest}
          />
        ) : selectedService ? (
          <UploadDataPage
            user={user}
            service={selectedService}
            onBack={() => setSelectedService(null)}
            onSubmitted={handleRequestSubmitted}
          />
        ) : (
          <ServiceCatalog
            selectedIndustryId={selectedIndustryId}
            onSelectIndustry={setSelectedIndustryId}
            onSelectService={(service) => setSelectedService(service)}
          />
        )}
      </main>
    </div>
  )
}

export default App

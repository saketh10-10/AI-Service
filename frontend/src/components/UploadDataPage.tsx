import { useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  FileText,
  Trash2,
  Upload,
} from 'lucide-react'
import { FILING_PERIODS } from '../data/catalog'
import type {
  CustomerUser,
  DocCategory,
  GstService,
  ServiceRequest,
  UploadedDoc,
} from '../types'
import { submitServiceRequest } from '../utils/api'
import {
  evaluateServiceReadiness,
  getDocCoveredCategories,
  inspectUploadedFile,
} from '../utils/docValidation'
import {
  formatInr,
  inferStateFromGstin,
  isValidGstinFormat,
} from '../utils/storage'

interface UploadDataPageProps {
  user: CustomerUser
  service: GstService
  onBack: () => void
  onSubmitted: (request: ServiceRequest) => void
}

const DOC_CATEGORIES: DocCategory[] = [
  'Sales Register',
  'Purchase Invoices',
  'GSTR-2B JSON/Excel',
  'Bank Statement',
  'Other',
]

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024
const MAX_FILE_COUNT = 15

export function UploadDataPage({
  user,
  service,
  onBack,
  onSubmitted,
}: UploadDataPageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [businessName, setBusinessName] = useState(user.businessName)
  const [gstin, setGstin] = useState(user.gstin)
  const [filingPeriod, setFilingPeriod] = useState(FILING_PERIODS[0])
  const [customerNotes, setCustomerNotes] = useState('')
  const [files, setFiles] = useState<UploadedDoc[]>([])
  const [browserFiles, setBrowserFiles] = useState<Record<string, File>>({})
  const [isDragging, setIsDragging] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submittedRequest, setSubmittedRequest] =
    useState<ServiceRequest | null>(null)

  const readiness = evaluateServiceReadiness(files, service)

  async function addBrowserFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return
    const incomingFiles = Array.from(fileList)
    const acceptedBySize = incomingFiles.filter(
      (file) => file.size <= MAX_FILE_SIZE_BYTES,
    )
    const oversizedCount = incomingFiles.length - acceptedBySize.length
    const availableSlots = Math.max(0, MAX_FILE_COUNT - files.length)
    const selectedFiles = acceptedBySize.slice(0, availableSlots)
    const skippedCount = acceptedBySize.length - selectedFiles.length
    const messages: string[] = []

    if (oversizedCount > 0) {
      messages.push(
        `${oversizedCount} file(s) exceed the 15 MB per-file limit and were not added.`,
      )
    }
    if (skippedCount > 0) {
      messages.push(
        `A submission can contain at most ${MAX_FILE_COUNT} files; ${skippedCount} file(s) were not added.`,
      )
    }

    setError(messages.length > 0 ? messages.join(' ') : null)
    if (selectedFiles.length === 0) return

    const inspected = await Promise.all(
      selectedFiles.map(async (file) => ({
        file,
        document: await inspectUploadedFile(file, service),
      })),
    )
    const documents = inspected.map(({ document }) =>
      document.validationStatus === 'valid'
        ? {
            ...document,
            validationStatus: 'pending_verification' as const,
            validationMessage:
              'The server will verify this file when you submit.',
          }
        : document,
    )
    setBrowserFiles((prev) => ({
      ...prev,
      ...Object.fromEntries(
        inspected.map(({ file, document }) => [document.id, file]),
      ),
    }))
    setFiles((prev) => [...prev, ...documents])
  }

  function updateFileCategory(id: string, category: DocCategory) {
    setError(null)
    setFiles((prev) =>
      prev.map((doc) => {
        if (doc.id !== id) return doc
        if (doc.validationStatus === 'invalid') {
          return { ...doc, docCategory: category }
        }
        const isNeeded =
          service.requiredCategories.includes(category) ||
          Boolean(service.recommendedCategories?.includes(category))
        if (category === 'Other') {
          return {
            ...doc,
            docCategory: category,
            coveredCategories: undefined,
            validationStatus: 'needs_classification',
            validationMessage: `Select a valid GST category (${service.requiredCategories.join(' or ')}), or replace this file.`,
          }
        }
        return {
          ...doc,
          docCategory: category,
          coveredCategories: [category],
          validationStatus: 'pending_verification',
          validationMessage: isNeeded
            ? 'The server will verify this file’s contents when you submit.'
            : `${category} is not required for ${service.shortCode}. Needed: ${service.requiredCategories.join(', ')}.`,
        }
      }),
    )
  }

  function removeFile(id: string) {
    setError(null)
    setFiles((prev) => prev.filter((doc) => doc.id !== id))
    setBrowserFiles((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    const cleanGstin = gstin.trim().toUpperCase()
    if (!businessName.trim()) {
      setError('Confirm your legal business name.')
      return
    }
    if (!isValidGstinFormat(cleanGstin)) {
      setError('Enter a valid 15-character GSTIN (e.g. 27AABCM4821K1Z5).')
      return
    }
    if (files.length === 0) {
      setError(
        `No files uploaded yet. Needed for ${service.name}: ${service.requiredCategories.join(' and ')}.`,
      )
      return
    }
    if (readiness.invalidDocs.length > 0) {
      setError(
        `Remove or replace wrong file(s): ${readiness.invalidDocs.map((d) => d.name).join(', ')}. Required right now: ${service.requiredCategories.join(', ')}.`,
      )
      return
    }
    if (readiness.unclassifiedDocs.length > 0) {
      setError(
        `Identify the uploaded file(s) marked "Needs type" or replace them. Required: ${service.requiredCategories.join(', ')}.`,
      )
      return
    }
    if (readiness.missingCategories.length > 0) {
      setError(
        `Missing required file(s) for ${service.name}: ${readiness.missingCategories.join(' and ')} ${readiness.missingCategories.length === 1 ? 'is' : 'are'} needed right now.`,
      )
      return
    }

    const selectedFiles = files.map((doc) => browserFiles[doc.id])
    if (selectedFiles.some((file) => !file)) {
      setError('One or more selected files are unavailable. Remove and re-upload them.')
      return
    }

    setIsSubmitting(true)
    try {
      const newRequest = await submitServiceRequest({
        serviceId: service.id,
        businessName,
        customerName: user.name,
        gstin: cleanGstin,
        filingPeriod,
        customerNotes,
        files: selectedFiles,
        fileCategories: files.map((doc) => doc.docCategory),
      })
      setSubmittedRequest(newRequest)
      onSubmitted(newRequest)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not submit the filing to the backend.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  if (submittedRequest) {
    return (
      <div className="mx-auto max-w-2xl animate-enter rounded-lg border border-zinc-800 bg-[#0E0E11] p-8">
        <div className="flex items-start gap-4 border-b border-zinc-800/80 pb-6">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#D2FF00]/40 bg-[#D2FF00]/10 text-[#D2FF00]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 13l4 4L19 7" className="animate-draw-stroke" />
            </svg>
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[#D2FF00]">
              Submission received · {submittedRequest.id}
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">
              Your GST records are with our team
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              All required files for {submittedRequest.serviceName} have been
              verified and received. We’ll process{' '}
              {submittedRequest.filingPeriod} and route it to a Chartered
              Accountant for validation.
            </p>
          </div>
        </div>

        {/* Clean 4-stage pipeline */}
        <div className="mt-6 grid grid-cols-4 gap-2 text-center font-mono text-[11px]">
          <div className="rounded-md border border-[#D2FF00]/40 bg-[#D2FF00]/10 py-2 text-[#D2FF00] font-medium">
            1. Received
          </div>
          <div className="rounded-md border border-zinc-800 bg-zinc-950 py-2 text-zinc-500">
            2. In Progress
          </div>
          <div className="rounded-md border border-zinc-800 bg-zinc-950 py-2 text-zinc-500">
            3. CA Review
          </div>
          <div className="rounded-md border border-zinc-800 bg-zinc-950 py-2 text-zinc-500">
            4. Done
          </div>
        </div>

        {/* Structured summary table */}
        <div className="mt-6 divide-y divide-zinc-800/80 rounded-md border border-zinc-800 bg-zinc-950/60 text-sm">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-xs text-zinc-500">Service</span>
            <span className="text-xs font-medium text-zinc-200">
              {submittedRequest.serviceName}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-xs text-zinc-500">Entity &amp; GSTIN</span>
            <span className="font-mono text-xs text-zinc-200">
              {submittedRequest.businessName} · {submittedRequest.gstin}
            </span>
          </div>
          <div className="px-4 py-3">
            <span className="text-xs text-zinc-500 block mb-2">
              Verified files ({submittedRequest.documents.length})
            </span>
            <div className="space-y-1.5">
              {submittedRequest.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between rounded-sm bg-zinc-900/70 px-3 py-1.5 text-xs"
                >
                  <span className="text-zinc-200 truncate">{doc.name}</span>
                  <span className="ml-3 shrink-0 font-mono text-[11px] text-zinc-500">
                    {doc.coveredCategories?.length
                      ? doc.coveredCategories.join(' + ')
                      : doc.docCategory}{' '}
                    · {doc.sizeLabel}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-600 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to services
          </button>
          <span className="text-xs text-zinc-500">
            Saved on the SettleDesk server
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-enter">
      {/* Top breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to GST services
        </button>
        <div className="flex items-center gap-3 font-mono text-xs text-zinc-400">
          <span>{service.shortCode}</span>
          <span className="text-zinc-700">·</span>
          <span>SLA {service.turnaround}</span>
          <span className="text-zinc-700">·</span>
          <span className="text-zinc-200">{formatInr(service.priceInr)}</span>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Intake Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 space-y-6 rounded-lg border border-zinc-800/90 bg-[#0E0E11] p-6 sm:p-8"
        >
          <div className="border-b border-zinc-800/80 pb-5">
            <h1 className="text-xl font-semibold tracking-tight text-[#F5F5F0]">
              {service.name}
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Confirm entity details and upload the required tax records below.
              Files are checked automatically against this service’s
              requirements.
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-md border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Entity Details */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Legal business name
              </label>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 transition-colors focus:border-zinc-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                GSTIN
              </label>
              <input
                type="text"
                maxLength={15}
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                className="h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 font-mono text-sm uppercase text-zinc-100 transition-colors focus:border-zinc-500 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-zinc-500">
                {inferStateFromGstin(gstin)}
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Filing period
              </label>
              <select
                value={filingPeriod}
                onChange={(e) => setFilingPeriod(e.target.value)}
                className="h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 transition-colors focus:border-zinc-500 focus:outline-none"
              >
                {FILING_PERIODS.map((period) => (
                  <option key={period} value={period}>
                    {period}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Live Required Files Status Strip */}
          <div className="rounded-md border border-zinc-800 bg-zinc-950/70 p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-zinc-300">
                Required files for {service.shortCode}
              </p>
              <span className="font-mono text-[11px] text-zinc-500">
                {readiness.satisfiedCategories.length}/
                {service.requiredCategories.length} categories identified
              </span>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {service.requiredCategories.map((cat) => {
                const matchedFile = files.find((d) =>
                  getDocCoveredCategories(d).includes(cat),
                )
                return (
                  <div
                    key={cat}
                    className={`flex items-center justify-between rounded-sm border px-3 py-2 text-xs ${
                      matchedFile
                        ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900/50 text-zinc-400'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {matchedFile ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#D2FF00]" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />
                      )}
                      <span className="truncate font-medium">{cat}</span>
                    </div>
                    <span className="ml-2 shrink-0 font-mono text-[10px] uppercase">
                      {matchedFile ? 'Uploaded' : 'Needed'}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Document Dropzone */}
          <div>
            <label className="mb-2 block text-xs font-medium text-zinc-300">
              Source documents
            </label>

            <div
              onDragOver={(e) => {
                e.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setIsDragging(false)
                void addBrowserFiles(e.dataTransfer.files)
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`flex flex-col items-center justify-center rounded-md border border-dashed px-6 py-9 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-[#D2FF00] bg-zinc-900/90'
                  : 'border-zinc-700 bg-zinc-950/60 hover:border-zinc-500'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.csv,.xlsx,.xls,.json"
                onChange={(e) => {
                  void addBrowserFiles(e.target.files)
                  e.target.value = ''
                }}
                className="hidden"
              />
              <Upload className="h-5 w-5 text-zinc-400" />
              <p className="mt-2.5 text-sm font-medium text-zinc-200">
                Drop files here or click to browse
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Accepted: CSV, Excel (.xlsx/.xls), PDF invoices, or GSTR-2B JSON
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Maximum 15 files, 15 MB each
              </p>
            </div>

            {files.length > 0 && (
              <div className="mt-3 divide-y divide-zinc-800/80 rounded-md border border-zinc-800 bg-zinc-950/70">
                {files.map((doc) => {
                  const isInvalid = doc.validationStatus === 'invalid'
                  const covered = getDocCoveredCategories(doc)
                  const isMultiSheet = covered.length > 1
                  const needsAttention =
                    doc.validationStatus === 'needs_classification' ||
                    (!isInvalid && covered.length === 0)
                  const isPendingVerification =
                    doc.validationStatus === 'pending_verification'

                  return (
                    <div key={doc.id} className="px-3.5 py-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText
                            className={`h-4 w-4 shrink-0 ${
                              isInvalid
                                ? 'text-rose-400'
                                : needsAttention
                                  ? 'text-amber-400'
                                  : 'text-zinc-300'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="truncate text-xs font-medium text-zinc-200">
                                {doc.name}
                              </p>
                              {isInvalid ? (
                                <span className="shrink-0 rounded-sm bg-rose-950/70 border border-rose-500/30 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                                  Wrong file
                                </span>
                              ) : needsAttention ? (
                                <span className="shrink-0 rounded-sm bg-amber-950/60 border border-amber-500/30 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                                  Needs type
                                </span>
                              ) : isPendingVerification ? (
                                <span className="shrink-0 rounded-sm bg-amber-950/60 border border-amber-500/30 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                                  Pending server check
                                </span>
                              ) : (
                                <span className="shrink-0 rounded-sm bg-zinc-900 border border-zinc-700 px-1.5 py-0.5 font-mono text-[10px] text-[#D2FF00]">
                                  {isMultiSheet ? 'Multi-sheet valid' : 'Valid'}
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[11px] text-zinc-500">
                              {doc.sizeLabel} · {doc.uploadedAt}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {isMultiSheet ? (
                            <span className="rounded-sm border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-[11px] text-zinc-300">
                              {covered.join(' + ')}
                            </span>
                          ) : (
                            <select
                              value={doc.docCategory}
                              disabled={isInvalid}
                              onChange={(e) =>
                                updateFileCategory(
                                  doc.id,
                                  e.target.value as DocCategory,
                                )
                              }
                              className="h-7 rounded-sm border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-300 focus:border-zinc-500 focus:outline-none disabled:opacity-45"
                            >
                              {DOC_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => removeFile(doc.id)}
                            aria-label={`Remove ${doc.name}`}
                            className="rounded-sm p-1 text-zinc-500 transition-colors hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {doc.detectedSheets && doc.detectedSheets.length > 0 && (
                        <div className="pl-6 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[10px] uppercase text-zinc-500">
                            Sheets:
                          </span>
                          {doc.detectedSheets.map((sheet) => (
                            <span
                              key={sheet}
                              className="rounded-sm border border-zinc-800 bg-zinc-900/70 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                            >
                              {sheet}
                            </span>
                          ))}
                        </div>
                      )}

                      {doc.validationMessage && (
                        <p
                          className={`text-[11px] pl-6 ${
                            isInvalid ? 'text-rose-300' : 'text-amber-300'
                          }`}
                        >
                          {doc.validationMessage}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {/* Live Actionable Feedback when files are uploaded but incomplete/wrong */}
            {files.length > 0 && !readiness.isReady && (
              <div className="mt-3 rounded-md border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-200 space-y-1">
                {readiness.invalidDocs.length > 0 && (
                  <p>
                    <span className="font-semibold">Wrong file(s):</span> Remove{' '}
                    {readiness.invalidDocs.map((d) => d.name).join(', ')} and
                    upload valid GST documents.
                  </p>
                )}
                {readiness.unclassifiedDocs.length > 0 && (
                  <p>
                    <span className="font-semibold">Action needed:</span> Choose
                    the matching document type from the dropdown for{' '}
                    {readiness.unclassifiedDocs.map((d) => d.name).join(', ')}.
                  </p>
                )}
                {readiness.missingCategories.length > 0 && (
                  <p>
                    <span className="font-semibold">Still needed now:</span>{' '}
                    Please upload{' '}
                    <span className="underline underline-offset-2">
                      {readiness.missingCategories.join(' and ')}
                    </span>{' '}
                    for {service.name}.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Notes for the CA team{' '}
              <span className="font-normal text-zinc-500">(optional)</span>
            </label>
            <textarea
              rows={3}
              value={customerNotes}
              onChange={(e) => setCustomerNotes(e.target.value)}
              placeholder="e.g. Credit notes issued this month, or specific vendor ITC to verify..."
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 transition-colors focus:border-zinc-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 pt-5">
            <span className="text-xs text-zinc-500">
              {readiness.isReady
                ? 'Required categories identified. Submit to verify file contents on the server.'
                : `Required: ${service.requiredCategories.join(' + ')}`}
            </span>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-10 rounded-md bg-[#F5F5F0] px-5 text-sm font-medium text-zinc-950 transition-colors duration-200 hover:bg-[#D2FF00] disabled:cursor-wait disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting
                ? 'Verifying and submitting…'
                : `Submit filing data (${files.length})`}
            </button>
          </div>
        </form>

        {/* Quiet Sidebar */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="rounded-lg border border-zinc-800/90 bg-[#0E0E11] p-5 space-y-5">
            <div>
              <h3 className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                Required for {service.shortCode}
              </h3>
              <ul className="mt-3 space-y-2">
                {service.requiredDocs.map((req) => (
                  <li
                    key={req}
                    className="flex items-start gap-2 text-xs text-zinc-300"
                  >
                    <span className="mt-1.5 h-1 w-1 rounded-full bg-zinc-500 shrink-0" />
                    <span>{req}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-zinc-800/80 pt-5">
              <h3 className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                What you receive
              </h3>
              <ul className="mt-3 space-y-2">
                {service.deliverables.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2 text-xs text-zinc-300"
                  >
                    <span className="mt-1.5 h-1 w-1 rounded-full bg-[#D2FF00] shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

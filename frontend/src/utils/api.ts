import type { DocCategory, ServiceRequest } from '../types'

async function readResponse(response: Response): Promise<unknown> {
  const text = await response.text()
  let payload: unknown

  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    const detail = text.trim().slice(0, 300)
    throw new Error(
      response.ok
        ? 'The backend returned an invalid response.'
        : `Request failed (${response.status}). ${detail}`,
    )
  }

  if (!response.ok) {
    if (payload && typeof payload === 'object' && 'errors' in payload) {
      const errors = payload.errors
      if (Array.isArray(errors) && errors.every((item) => typeof item === 'string')) {
        throw new Error(errors.join(' '))
      }
    }

    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? payload.error
        : null
    throw new Error(
      typeof message === 'string'
        ? message
        : `Request failed with status ${response.status}.`,
    )
  }

  return payload
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export async function fetchSubmissions(
  gstin: string,
  customerName: string,
): Promise<ServiceRequest[]> {
  const params = new URLSearchParams({ gstin, customerName })
  const payload = await readResponse(
    await fetch(`/api/submissions?${params.toString()}`),
  )

  if (!isRecord(payload) || !Array.isArray(payload.submissions)) {
    throw new Error('The backend returned an invalid submissions response.')
  }

  return payload.submissions as ServiceRequest[]
}

export async function submitServiceRequest(params: {
  serviceId: string
  businessName: string
  customerName: string
  gstin: string
  filingPeriod: string
  customerNotes: string
  files: File[]
  fileCategories: DocCategory[]
}): Promise<ServiceRequest> {
  const formData = new FormData()
  formData.set('serviceId', params.serviceId)
  formData.set('businessName', params.businessName)
  formData.set('customerName', params.customerName)
  formData.set('gstin', params.gstin)
  formData.set('filingPeriod', params.filingPeriod)
  formData.set('customerNotes', params.customerNotes)
  formData.set('fileCategories', JSON.stringify(params.fileCategories))
  for (const file of params.files) {
    formData.append('files', file)
  }

  const payload = await readResponse(
    await fetch('/api/submissions/verify-and-submit', {
      method: 'POST',
      body: formData,
    }),
  )

  if (
    !isRecord(payload) ||
    payload.accepted !== true ||
    !isRecord(payload.submission) ||
    typeof payload.submission.id !== 'string'
  ) {
    throw new Error('The backend returned an invalid submission response.')
  }

  return payload.submission as unknown as ServiceRequest
}

export async function deleteSubmission(requestId: string): Promise<void> {
  await readResponse(
    await fetch(`/api/submissions/${encodeURIComponent(requestId)}`, {
      method: 'DELETE',
    }),
  )
}

export type DocCategory =
  | 'Sales Register'
  | 'Purchase Invoices'
  | 'GSTR-2B JSON/Excel'
  | 'Bank Statement'
  | 'Other'

export type RequestStatus =
  | 'received'
  | 'in_progress'
  | 'under_expert_review'
  | 'done'

export interface FileVerificationReport {
  fileName: string
  sizeLabel: string
  mimeType: string
  status: 'valid' | 'invalid'
  coveredCategories: DocCategory[]
  detectedSheets?: string[]
  rowCount?: number
  reason?: string
}

export interface UploadedDoc {
  id: string
  name: string
  sizeLabel: string
  fileType: string
  docCategory: DocCategory
  coveredCategories?: DocCategory[]
  detectedSheets?: string[]
  uploadedAt: string
  validationStatus?: 'valid' | 'needs_classification' | 'invalid'
  validationMessage?: string
}

export interface TimelineEvent {
  id: string
  status: RequestStatus
  label: string
  actor: string
  timestamp: string
  note?: string
}

export interface ServiceRequest {
  id: string
  industryId: string
  categoryId: string
  serviceId: string
  serviceName: string
  priceInr: number
  customerName: string
  businessName: string
  gstin: string
  stateName: string
  filingPeriod: string
  customerNotes: string
  status: RequestStatus
  createdAt: string
  updatedAt: string
  documents: UploadedDoc[]
  verificationSummary?: string
  timeline: TimelineEvent[]
}

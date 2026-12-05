export type Role = 'customer' | 'owner' | 'expert'

export interface CustomerUser {
  id: string
  name: string
  email: string
  phone?: string
  businessName: string
  gstin: string
  stateName: string
}

export type RequestStatus =
  | 'received'
  | 'in_progress'
  | 'under_expert_review'
  | 'done'

export interface GstService {
  id: string
  name: string
  shortCode: string
  priceInr: number
  turnaround: string
  description: string
  deliverables: string[]
  requiredDocs: string[]
  requiredCategories: DocCategory[]
  recommendedCategories?: DocCategory[]
  badge?: string
}

export interface ServiceCategory {
  id: string
  name: string
  description: string
  status: 'active' | 'coming_soon'
  services: GstService[]
}

export interface Industry {
  id: string
  name: string
  tagline: string
  description: string
  status: 'active' | 'coming_soon'
  categories: ServiceCategory[]
}

export type DocCategory =
  | 'Sales Register'
  | 'Purchase Invoices'
  | 'GSTR-2B JSON/Excel'
  | 'Bank Statement'
  | 'Other'

export type DocValidationStatus =
  | 'valid'
  | 'pending_verification'
  | 'needs_classification'
  | 'invalid'

export interface UploadedDoc {
  id: string
  name: string
  sizeLabel: string
  fileType: string
  docCategory: DocCategory
  coveredCategories?: DocCategory[]
  detectedSheets?: string[]
  uploadedAt: string
  validationStatus?: DocValidationStatus
  validationMessage?: string
  previewRows?: string[][]
}

export interface AiFlag {
  id: string
  severity: 'warning' | 'info' | 'resolved'
  title: string
  detail: string
  amountInr?: number
}

export interface HsnRow {
  hsn: string
  description: string
  taxableValue: number
  ratePct: number
  taxAmount: number
}

export interface AiGstDraft {
  generatedAt: string
  confidenceScore: number
  summaryNotes: string
  outwardTaxableValue: number
  outputCgst: number
  outputSgst: number
  outputIgst: number
  eligibleItc: number
  ineligibleOrMismatchedItc: number
  lateFeeOrInterest: number
  invoiceCountSales: number
  invoiceCountPurchase: number
  flags: AiFlag[]
  hsnBreakdown: HsnRow[]
}

export interface ChecklistItem {
  id: string
  label: string
  checked: boolean
}

export interface ExpertValidation {
  expertName: string
  icaiMembershipNo: string
  assignedAt: string
  validatedAt?: string
  checklist: ChecklistItem[]
  expertNotes: string
  returnReason?: string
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
  aiDraft?: AiGstDraft
  expertValidation?: ExpertValidation
  timeline: TimelineEvent[]
}

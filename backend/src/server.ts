import cors from 'cors'
import express from 'express'
import multer from 'multer'
import {
  deleteSubmissionById,
  readAllSubmissions,
  saveSubmissionWithFiles,
} from './store.js'
import type { DocCategory, ServiceRequest, UploadedDoc } from './types.js'
import { verifySubmissionPayload } from './verifier.js'

const app = express()
const port = Number(process.env.PORT ?? 4000)

app.use(cors())
app.use(express.json())

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 15,
  },
})

const STATE_CODE_MAP: Record<string, string> = {
  '07': 'Delhi (07)',
  '09': 'Uttar Pradesh (09)',
  '24': 'Gujarat (24)',
  '27': 'Maharashtra (27)',
  '29': 'Karnataka (29)',
  '33': 'Tamil Nadu (33)',
  '36': 'Telangana (36)',
}

const DOC_CATEGORIES = new Set<DocCategory>([
  'Sales Register',
  'Purchase Invoices',
  'GSTR-2B JSON/Excel',
  'Bank Statement',
  'Other',
])

function parseFileCategories(
  raw: string | undefined,
  fileCount: number,
): DocCategory[] | null {
  if (!raw) return Array.from({ length: fileCount }, () => 'Other')

  try {
    const parsed: unknown = JSON.parse(raw)
    if (
      !Array.isArray(parsed) ||
      parsed.length !== fileCount ||
      !parsed.every(
        (category): category is DocCategory =>
          typeof category === 'string' &&
          DOC_CATEGORIES.has(category as DocCategory),
      )
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function inferStateFromGstin(gstin: string): string {
  const code = gstin.trim().slice(0, 2)
  return STATE_CODE_MAP[code] || (code.length === 2 ? `State Code ${code}` : 'India')
}

function isValidGstinFormat(gstin: string): boolean {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(
    gstin.trim().toUpperCase(),
  )
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'settledesk-backend' })
})

app.get('/api/submissions', async (req, res) => {
  const gstin = typeof req.query.gstin === 'string' ? req.query.gstin.trim().toUpperCase() : ''
  const customerName =
    typeof req.query.customerName === 'string' ? req.query.customerName.trim() : ''

  const all = await readAllSubmissions()
  const filtered =
    gstin || customerName
      ? all.filter(
          (item) =>
            (gstin && item.gstin === gstin) ||
            (customerName && item.customerName === customerName),
        )
      : all

  res.json({ submissions: filtered })
})

app.post(
  '/api/submissions/verify-and-submit',
  upload.array('files', 15),
  async (req, res) => {
    const body = req.body as Record<string, string | undefined>
    const serviceId = body.serviceId ?? 'gst-monthly-1-3b'
    const businessName = (body.businessName ?? '').trim()
    const customerName = (body.customerName ?? '').trim() || 'Business User'
    const gstin = (body.gstin ?? '').trim().toUpperCase()
    const filingPeriod = (body.filingPeriod ?? '').trim() || 'Nov 2026'
    const customerNotes = (body.customerNotes ?? '').trim()

    if (!businessName) {
      res.status(400).json({
        accepted: false,
        errors: ['Business legal name is required.'],
        fileReports: [],
        missingCategories: [],
      })
      return
    }

    if (!isValidGstinFormat(gstin)) {
      res.status(400).json({
        accepted: false,
        errors: ['Invalid 15-character GSTIN format (e.g. 27AABCM4821K1Z5).'],
        fileReports: [],
        missingCategories: [],
      })
      return
    }

    const uploadedFiles = (req.files as Express.Multer.File[] | undefined) ?? []
    const fileCategories = parseFileCategories(body.fileCategories, uploadedFiles.length)
    if (!fileCategories) {
      res.status(400).json({
        accepted: false,
        errors: ['Document types do not match the uploaded files. Please review the file list and try again.'],
        fileReports: [],
        missingCategories: [],
      })
      return
    }
    const verification = await verifySubmissionPayload(
      serviceId,
      uploadedFiles,
      fileCategories,
    )

    if (!verification.accepted) {
      res.status(422).json({
        accepted: false,
        errors: verification.errors,
        fileReports: verification.fileReports,
        missingCategories: verification.missingCategories,
        coveredCategories: verification.coveredCategories,
      })
      return
    }

    const nowIso = new Date().toISOString()
    const nowTimeLabel = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    })
    const requestId = `GST-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`

    const documents: UploadedDoc[] = verification.fileReports.map((report, idx) => ({
      id: `doc-${Date.now()}-${idx}`,
      name: report.fileName,
      sizeLabel: report.sizeLabel,
      fileType: report.mimeType,
      docCategory: report.coveredCategories[0] ?? 'Other',
      coveredCategories: report.coveredCategories,
      detectedSheets: report.detectedSheets,
      uploadedAt: nowTimeLabel,
      validationStatus: 'valid',
    }))

    const submission: ServiceRequest = {
      id: requestId,
      industryId: 'accounting',
      categoryId: 'gst-tax',
      serviceId: verification.serviceRule.id,
      serviceName: verification.serviceRule.name,
      priceInr: verification.serviceRule.priceInr,
      customerName,
      businessName,
      gstin,
      stateName: inferStateFromGstin(gstin),
      filingPeriod,
      customerNotes,
      status: 'received',
      createdAt: nowIso,
      updatedAt: nowIso,
      documents,
      verificationSummary: `Verified ${documents.length} file(s) covering ${verification.coveredCategories.join(' + ')}.`,
      timeline: [
        {
          id: `evt-${Date.now()}`,
          status: 'received',
          label: 'Documents verified and received',
          actor: `${customerName} (${businessName})`,
          timestamp: nowIso,
          note: `Server verified ${verification.coveredCategories.join(' + ')} for ${filingPeriod}.`,
        },
      ],
    }

    await saveSubmissionWithFiles(submission, uploadedFiles)

    res.status(201).json({
      accepted: true,
      submission,
      fileReports: verification.fileReports,
      coveredCategories: verification.coveredCategories,
    })
  },
)

app.delete('/api/submissions/:id', async (req, res) => {
  const deleted = await deleteSubmissionById(req.params.id)
  if (!deleted) {
    res.status(404).json({ ok: false, error: 'Submission not found.' })
    return
  }
  res.json({ ok: true })
})

app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!(error instanceof multer.MulterError)) {
    next(error)
    return
  }

  const message =
    error.code === 'LIMIT_FILE_SIZE'
      ? 'One or more files exceed the 15 MB per-file upload limit.'
      : error.code === 'LIMIT_FILE_COUNT'
        ? 'A maximum of 15 files can be uploaded per submission.'
        : 'The uploaded files could not be accepted. Check the file selection and try again.'
  const status = error.code === 'LIMIT_FILE_SIZE' || error.code === 'LIMIT_FILE_COUNT' ? 413 : 400

  res.status(status).json({
    accepted: false,
    errors: [message],
    fileReports: [],
    missingCategories: [],
  })
})

app.listen(port, () => {
  console.log(`SettleDesk backend running on http://localhost:${port}`)
})

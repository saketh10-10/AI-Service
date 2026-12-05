import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ServiceRequest } from './types.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const BACKEND_ROOT = path.resolve(__dirname, '..')
const DATA_DIR = path.join(BACKEND_ROOT, 'data')
const UPLOADS_DIR = path.join(BACKEND_ROOT, 'uploads')
const SUBMISSIONS_FILE = path.join(DATA_DIR, 'submissions.json')

async function ensureDirs(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true })
  await fs.mkdir(UPLOADS_DIR, { recursive: true })
}

export async function readAllSubmissions(): Promise<ServiceRequest[]> {
  await ensureDirs()
  try {
    const raw = await fs.readFile(SUBMISSIONS_FILE, 'utf-8')
    return JSON.parse(raw) as ServiceRequest[]
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'ENOENT'
    ) {
      return []
    }
    throw error
  }
}

export async function saveSubmissionWithFiles(
  submission: ServiceRequest,
  files: Express.Multer.File[],
): Promise<void> {
  await ensureDirs()
  const requestDir = path.join(UPLOADS_DIR, submission.id)
  await fs.mkdir(requestDir, { recursive: true })

  for (const file of files) {
    const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_')
    await fs.writeFile(path.join(requestDir, safeName), file.buffer)
  }

  const existing = await readAllSubmissions()
  const next = [submission, ...existing]
  await fs.writeFile(SUBMISSIONS_FILE, JSON.stringify(next, null, 2), 'utf-8')
}

export async function deleteSubmissionById(requestId: string): Promise<boolean> {
  await ensureDirs()
  const existing = await readAllSubmissions()
  const filtered = existing.filter((item) => item.id !== requestId)
  if (filtered.length === existing.length) {
    return false
  }

  await fs.writeFile(SUBMISSIONS_FILE, JSON.stringify(filtered, null, 2), 'utf-8')

  const requestDir = path.join(UPLOADS_DIR, path.basename(requestId))
  await fs.rm(requestDir, { recursive: true, force: true })
  return true
}

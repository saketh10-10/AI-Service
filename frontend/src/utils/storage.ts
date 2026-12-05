import type { CustomerUser } from '../types'

const USER_STORAGE_KEY = 'settledesk_customer_user_v1'

export function loadLoggedInUser(): CustomerUser | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as CustomerUser
  } catch {
    return null
  }
}

export function saveLoggedInUser(user: CustomerUser | null): void {
  if (!user) {
    localStorage.removeItem(USER_STORAGE_KEY)
    return
  }
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user))
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount)
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(0)} KB`
  return `${(kb / 1024).toFixed(2)} MB`
}

const STATE_CODE_MAP: Record<string, string> = {
  '07': 'Delhi (07)',
  '09': 'Uttar Pradesh (09)',
  '24': 'Gujarat (24)',
  '27': 'Maharashtra (27)',
  '29': 'Karnataka (29)',
  '33': 'Tamil Nadu (33)',
  '36': 'Telangana (36)',
}

export function inferStateFromGstin(gstin: string): string {
  const code = gstin.trim().slice(0, 2)
  return STATE_CODE_MAP[code] || (code.length === 2 ? `State Code ${code}` : 'India')
}

export function isValidGstinFormat(gstin: string): boolean {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(
    gstin.trim().toUpperCase(),
  )
}


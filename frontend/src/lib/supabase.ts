/**
 * API client for Dataelytics Elis.
 *
 * SECURITY: All data access flows through the FastAPI backend with Bearer token
 * authentication when logged in. No Supabase keys are exposed in the frontend.
 */

export const API_BASE = import.meta.env.VITE_API_URL || '/api'

export async function apiFetch<T = any>(path: string, options?: RequestInit): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null
  const isFormData = typeof FormData !== 'undefined' && options?.body instanceof FormData

  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options?.headers as Record<string, string>) || {}),
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (!res.ok) {
    let detail = `Erro HTTP ${res.status}`
    try {
      const errJson = await res.json()
      detail = errJson.detail || errJson.error || errJson.message || detail
    } catch {
      const txt = await res.text().catch(() => '')
      if (txt) detail = txt
    }
    throw new Error(detail)
  }

  return res.json()
}

export function triggerGlobalRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('data-refresh'))
    window.dispatchEvent(new CustomEvent('alerts-updated'))
  }
}

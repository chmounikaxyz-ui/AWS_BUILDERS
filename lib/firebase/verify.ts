import { createVerify } from 'node:crypto'

const GOOGLE_CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && cachedCerts.expiresAt > Date.now()) {
    return cachedCerts.certs
  }
  const res = await fetch(GOOGLE_CERTS_URL, { cache: 'no-store' })
  if (!res.ok) {
    throw new Error('Failed to fetch Firebase public certificates.')
  }
  const certs = (await res.json()) as Record<string, string>
  const cacheControl = res.headers.get('cache-control') || ''
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/)
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000
  cachedCerts = { certs, expiresAt: Date.now() + ttlMs }
  return certs
}

export type VerifiedFirebaseClaims = {
  uid: string
  email: string
  name?: string
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseClaims> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  if (!projectId) {
    throw new Error('Firebase project ID is not configured.')
  }

  const parts = idToken.split('.')
  if (parts.length !== 3) {
    throw new Error('Invalid Firebase ID token format.')
  }

  const [headerB64, payloadB64, signatureB64] = parts
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
    alg?: string
    kid?: string
  }
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
    aud?: string
    iss?: string
    sub?: string
    exp?: number
    iat?: number
    email?: string
    name?: string
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Firebase token algorithm.')
  }

  const certs = await getFirebasePublicCerts()
  const cert = certs[header.kid]
  if (!cert) {
    throw new Error('Unknown Firebase signing key.')
  }

  const verifier = createVerify('RSA-SHA256')
  verifier.update(`${headerB64}.${payloadB64}`)
  verifier.end()
  const validSig = verifier.verify(cert, Buffer.from(signatureB64, 'base64url'))
  if (!validSig) {
    throw new Error('Invalid Firebase token signature.')
  }

  const nowSec = Math.floor(Date.now() / 1000)
  if (payload.aud !== projectId) throw new Error('Invalid Firebase audience.')
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) throw new Error('Invalid Firebase issuer.')
  if (!payload.sub) throw new Error('Missing Firebase subject.')
  if (!payload.exp || payload.exp <= nowSec) throw new Error('Firebase token expired.')
  if (!payload.iat || payload.iat > nowSec + 300) throw new Error('Invalid Firebase issued-at timestamp.')
  if (!payload.email) throw new Error('Firebase account must have an email address.')

  return {
    uid: payload.sub,
    email: payload.email.toLowerCase(),
    name: payload.name,
  }
}

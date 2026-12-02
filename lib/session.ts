// Ký / xác minh cookie phiên. Chỉ dùng `jose` để chạy được cả trong middleware (Edge).
import { SignJWT, jwtVerify } from 'jose'

export const SESSION_COOKIE = 'mcm_session'
const MAX_AGE_SECONDS = 60 * 60 * 12 // 12 giờ

function secretKey(): Uint8Array {
  const s = process.env.AUTH_SECRET
  if (!s || s.length < 32) {
    throw new Error('Thiếu AUTH_SECRET (>= 32 ký tự) trong file .env')
  }
  return new TextEncoder().encode(s)
}

export async function signSession(userId: number): Promise<string> {
  return new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(secretKey())
}

export async function verifySession(token: string | undefined): Promise<{ uid: number; iat: number } | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secretKey())
    if (typeof payload.uid !== 'number' || typeof payload.iat !== 'number') return null
    return { uid: payload.uid, iat: payload.iat }
  } catch {
    return null
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.COOKIE_SECURE === 'true',
  path: '/',
  maxAge: MAX_AGE_SECONDS,
}

const TE = new TextEncoder()

function bytesToHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,8}$/.test(pin)
}

export async function createPinRecord(pin: string): Promise<{ salt: string; hash: string }> {
  if (!isValidPinFormat(pin)) throw new Error('PIN must be 4–8 digits')
  const saltBytes = crypto.getRandomValues(new Uint8Array(16))
  const salt = bytesToHex(saltBytes.buffer)
  const hash = await hashPin(pin, salt)
  return { salt, hash }
}

export async function hashPin(pin: string, saltHex: string): Promise<string> {
  const salt = hexToBytes(saltHex)
  const pinBytes = TE.encode(pin)
  const combined = new Uint8Array(salt.length + pinBytes.length)
  combined.set(salt, 0)
  combined.set(pinBytes, salt.length)
  const digest = await crypto.subtle.digest('SHA-256', combined)
  return bytesToHex(digest)
}

export async function verifyPin(
  pin: string,
  record: { salt: string; hash: string },
): Promise<boolean> {
  if (!isValidPinFormat(pin)) return false
  const hash = await hashPin(pin, record.salt)
  return hash === record.hash
}

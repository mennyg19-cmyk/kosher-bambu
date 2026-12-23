import { useState } from 'react'
import { createPinRecord, isValidPinFormat, verifyPin } from '../lib/pin'
import * as db from '../lib/db'
import type { ParentPinRecord } from '../types'

interface Props {
  pinRecord: ParentPinRecord | null
  onUnlocked: (record: ParentPinRecord) => void
  onCancel: () => void
}

export function ParentPinGate({ pinRecord, onUnlocked, onCancel }: Props) {
  const isSetup = !pinRecord
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!isValidPinFormat(pin)) {
      setError('Use a 4–8 digit PIN.')
      return
    }
    setBusy(true)
    try {
      if (isSetup) {
        if (pin !== confirm) {
          setError('PINs do not match.')
          setBusy(false)
          return
        }
        const { salt, hash } = await createPinRecord(pin)
        const record: ParentPinRecord = { salt, hash, createdAt: new Date().toISOString() }
        await db.setPinRecord(record)
        onUnlocked(record)
      } else if (pinRecord) {
        const ok = await verifyPin(pin, pinRecord)
        if (!ok) {
          setError('Incorrect PIN. Try again.')
          setPin('')
          setBusy(false)
          return
        }
        onUnlocked(pinRecord)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl"
      >
        <h2 className="text-xl font-bold text-bambu-ink">
          {isSetup ? 'Create Parent PIN' : 'Enter Parent PIN'}
        </h2>
        <p className="mt-1 text-sm text-bambu-muted">
          {isSetup
            ? 'Choose a 4–8 digit PIN for this device. It stays on your iPhone only.'
            : 'Unlock Parent Mode to manage the library and filters.'}
        </p>

        <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-bambu-muted">
          PIN
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            maxLength={8}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
            className="mt-1 h-12 w-full rounded-xl border border-bambu-line bg-bambu-bg px-3 text-center text-2xl tracking-[0.4em] text-bambu-ink outline-none focus:border-bambu-green"
            autoFocus
          />
        </label>

        {isSetup && (
          <label className="mt-3 block text-xs font-semibold uppercase tracking-wide text-bambu-muted">
            Confirm PIN
            <input
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              maxLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value.replace(/\D/g, '').slice(0, 8))}
              className="mt-1 h-12 w-full rounded-xl border border-bambu-line bg-bambu-bg px-3 text-center text-2xl tracking-[0.4em] text-bambu-ink outline-none focus:border-bambu-green"
            />
          </label>
        )}

        {error && <p className="mt-3 text-sm font-medium text-amber-700">{error}</p>}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-12 flex-1 rounded-xl bg-bambu-bg font-semibold text-bambu-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-12 flex-1 rounded-xl bg-bambu-green font-bold text-white disabled:opacity-60"
          >
            {isSetup ? 'Save PIN' : 'Unlock'}
          </button>
        </div>
      </form>
    </div>
  )
}

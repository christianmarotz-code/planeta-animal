'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { PawIcon } from '@/components/Logo'
import { PasswordInput } from '@/components/PasswordInput'

const MENSAJE_VENCIDO =
  'El link venció o ya se usó. Pedí uno nuevo con "¿Olvidaste tu contraseña?" o que te inviten de nuevo.'

const INPUT_CLASS =
  'rounded-[var(--r-sm)] border border-line bg-surface-sunk p-3 text-sm text-ink outline-none transition focus:border-accent'

export default function ElegirContrasenaPage() {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- el hash solo se puede leer en el navegador
    if (window.location.hash.includes('error_code=otp_expired')) setError(MENSAJE_VENCIDO)
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (password.length < 8) return setError('La contraseña tiene que tener al menos 8 caracteres.')
    if (password !== confirmacion) return setError('Las contraseñas no coinciden.')
    const supabase = createClient()
    // El cliente de @supabase/ssr usa PKCE y rechaza el formato de los links de mail
    // (tokens en el #hash), así que armamos la sesión a mano con los tokens de la URL.
    const params = new URLSearchParams(window.location.hash.slice(1))
    const accessToken = params.get('access_token')
    const refreshToken = params.get('refresh_token')
    if (accessToken && refreshToken) {
      const { error: errorSesion } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      })
      if (errorSesion) return setError(MENSAJE_VENCIDO)
      window.history.replaceState(null, '', window.location.pathname)
    }
    const { data } = await supabase.auth.getSession()
    if (!data.session) return setError(MENSAJE_VENCIDO)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) return setError('No se pudo guardar la contraseña. Intentá de nuevo.')
    router.push('/')
    router.refresh()
  }

  return (
    <main className="app-bg dashboard-shell flex min-h-[100dvh] items-center justify-center px-4">
      <div className="shell w-full max-w-sm rise">
        <div className="core">
          <div className="mb-7 flex flex-col items-center gap-4">
            <PawIcon className="h-14 w-14" />
            <div className="text-center">
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                Tu cuenta
              </p>
              <h1 className="mt-1 text-[22px] text-ink">Elegí tu contraseña</h1>
            </div>
          </div>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <PasswordInput
              placeholder="Contraseña nueva (mínimo 8 caracteres)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={INPUT_CLASS}
              required
            />
            <PasswordInput
              placeholder="Repetí la contraseña"
              value={confirmacion}
              onChange={(e) => setConfirmacion(e.target.value)}
              className={INPUT_CLASS}
              required
            />
            {error && <p className="text-sm text-negative">{error}</p>}
            <button type="submit" className="pill-btn mt-2 justify-center">
              Guardar y entrar
            </button>
          </form>
        </div>
      </div>
    </main>
  )
}

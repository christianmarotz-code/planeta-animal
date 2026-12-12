'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { listarPlanillas } from '@/lib/data/planillasCaja'
import { formatearMonto } from '@/lib/calc/factura'
import { etiquetaMes, rangoDelMes } from '@/lib/facturas/meses'
import { NOMBRE_TURNO, resumirPorMedio } from '@/lib/cierres/medios'
import { useEsAdministrador } from '@/lib/hooks/useEsAdministrador'
import { mensajeDeError } from '@/lib/errores'
import { SkeletonList } from '@/components/Skeleton'
import type { PlanillaCaja } from '@/lib/data/planillasCaja'
import { ResumenMedios, fechaConDia } from './ResumenMedios'

export default function CajaPage() {
  const esAdmin = useEsAdministrador()
  const [mes, setMes] = useState(() => new Date().toLocaleDateString('sv-SE').slice(0, 7))
  const [cierres, setCierres] = useState<PlanillaCaja[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listarPlanillas(rangoDelMes(mes))
      .then(setCierres)
      .catch((err) => setError(mensajeDeError(err, 'No se pudieron cargar los cierres de caja.')))
  }, [mes])

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-5 sm:p-8">
      <div className="flex items-center justify-between rise">
        <div>
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Operación</p>
          <h1 className="mt-1 text-[27px] text-ink">Caja</h1>
        </div>
        <Link href="/caja/nueva" className="pill-btn">
          + Cerrar turno
        </Link>
      </div>

      <input
        type="month"
        value={mes}
        onChange={(e) => {
          if (!e.target.value) return
          setCierres(null)
          setMes(e.target.value)
        }}
        className="w-fit rounded-[var(--r-sm)] border border-line bg-surface p-2.5 text-sm text-ink outline-none transition focus:border-accent rise"
      />

      {error && <p className="text-sm text-negative">{error}</p>}
      {!cierres && !error && <SkeletonList filas={5} />}

      {cierres && (
        <div className="grid gap-5 rise lg:grid-cols-[1fr_1.2fr]">
          {esAdmin && <ResumenMedios cierres={cierres} titulo={`Ingresos por medio · ${etiquetaMes(mes)}`} />}
          <div className={`card divide-y divide-line ${esAdmin ? '' : 'lg:col-span-2'}`}>
            {cierres.length === 0 && (
              <p className="px-5 py-6 text-sm text-ink-faint">Sin cierres de caja en {etiquetaMes(mes)}.</p>
            )}
            {cierres.map((c) => (
              <Link
                key={c.id}
                href={`/caja/${c.id}`}
                className="flex items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-surface-sunk"
              >
                <span className="flex flex-col">
                  <span className="text-sm font-medium text-ink">{fechaConDia(c.fecha)}</span>
                  <span className="text-xs text-ink-soft">Turno {NOMBRE_TURNO[c.turno].toLowerCase()}</span>
                </span>
                <span className="mono text-sm font-semibold text-ink">
                  {formatearMonto(resumirPorMedio([c]).total)}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

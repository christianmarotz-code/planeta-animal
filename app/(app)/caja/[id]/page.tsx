'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { borrarPlanilla, obtenerPlanilla } from '@/lib/data/planillasCaja'
import { NOMBRE_TURNO, efectivoCobrado, resumirPorMedio } from '@/lib/cierres/medios'
import { listarCajas, type CierreCaja } from '@/lib/data/cierresCaja'
import { formatearMonto } from '@/lib/calc/factura'
import { mensajeDeError } from '@/lib/errores'
import { useEsAdministrador } from '@/lib/hooks/useEsAdministrador'
import { SkeletonList } from '@/components/Skeleton'
import type { PlanillaCaja } from '@/lib/data/planillasCaja'
import { ResumenMedios, fechaConDia } from '../ResumenMedios'

function Dato({ label, valor }: { label: string; valor: number }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-ink-soft">{label}</span>
      <span className="mono text-sm font-semibold text-ink">{formatearMonto(valor)}</span>
    </div>
  )
}

/**
 * Cruza lo cobrado según la planilla con lo vendido según el archivo de MyVete de la
 * misma caja. Si ese día se cerró como día completo, compara contra el día entero.
 */
function CruceMyVete({ planilla, cierres }: { planilla: PlanillaCaja; cierres: CierreCaja[] }) {
  const mismo = cierres.find((c) => c.turno === planilla.turno)
  const delDia = cierres.find((c) => c.turno === 'dia')
  const cierre = mismo ?? delDia
  if (!cierre) {
    return (
      <p className="card p-5 text-sm text-ink-soft rise">
        Todavía no se subió el archivo de MyVete de esta caja: cuando esté, acá se compara lo vendido con lo cobrado.
      </p>
    )
  }
  const cobrado = resumirPorMedio([planilla]).total
  const diferencia = cobrado - cierre.total
  return (
    <section className="card flex flex-col gap-2 p-5 text-sm rise">
      <h2 className="text-[15px] font-semibold text-ink">Contra MyVete{mismo ? '' : ' (día completo)'}</h2>
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        <span className="text-ink-soft">
          Vendido según MyVete <span className="mono font-semibold text-ink">{formatearMonto(cierre.total)}</span>
        </span>
        <span className="text-ink-soft">
          Cobrado según planilla <span className="mono font-semibold text-ink">{formatearMonto(cobrado)}</span>
        </span>
        <span className={Math.abs(diferencia) < 1 ? 'text-positive' : 'text-negative'}>
          {Math.abs(diferencia) < 1
            ? 'Coinciden'
            : `${diferencia > 0 ? 'Sobran' : 'Faltan'} ${formatearMonto(Math.abs(diferencia))}`}
        </span>
      </div>
    </section>
  )
}

export default function CierrePage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const esAdmin = useEsAdministrador()
  const [cierre, setCierre] = useState<PlanillaCaja | null | undefined>(undefined)
  const [myvete, setMyvete] = useState<CierreCaja[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    obtenerPlanilla(id)
      .then(async (p) => {
        setCierre(p)
        if (p) setMyvete((await listarCajas(p.fecha, p.fecha)).cierres)
      })
      .catch((err) => setError(mensajeDeError(err, 'No se pudo cargar el cierre.')))
  }, [id])

  async function borrar() {
    if (!confirm('¿Borrar este cierre de caja? No se puede deshacer.')) return
    try {
      await borrarPlanilla(id)
      router.push('/caja')
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo borrar el cierre.'))
    }
  }

  if (error) return <p className="p-8 text-sm text-negative">{error}</p>
  if (cierre === undefined)
    return (
      <div className="p-8">
        <SkeletonList filas={6} />
      </div>
    )
  if (cierre === null) return <p className="p-8 text-sm text-ink-soft">No existe ese cierre de caja.</p>

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 p-5 sm:p-8">
      <div className="flex items-start justify-between gap-3 rise">
        <div>
          <Link href="/caja" className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
            ← Caja
          </Link>
          <h1 className="mt-1 text-[27px] text-ink">{fechaConDia(cierre.fecha)}</h1>
          <p className="text-sm text-ink-soft">Turno {NOMBRE_TURNO[cierre.turno].toLowerCase()}</p>
        </div>
        {esAdmin && (
          <button onClick={borrar} className="text-sm text-ink-soft transition hover:text-negative">
            Borrar
          </button>
        )}
      </div>

      <section className="card grid grid-cols-2 gap-4 p-5 rise sm:grid-cols-5">
        <Dato label="Caja inicial" valor={cierre.caja_inicial} />
        <Dato label="Sube" valor={cierre.sube} />
        <Dato label="Queda" valor={cierre.queda} />
        <Dato label="Egresos" valor={cierre.egresos} />
        <Dato label="Efectivo cobrado" valor={efectivoCobrado(cierre)} />
      </section>

      {myvete && <CruceMyVete planilla={cierre} cierres={myvete} />}

      <div className="rise">
        <ResumenMedios cierres={[cierre]} titulo="Ingresos del turno por medio" />
      </div>

      {(cierre.entregas.length > 0 || cierre.notas) && (
        <section className="card flex flex-col gap-2 p-5 rise">
          <h2 className="text-[15px] font-semibold text-ink">Observaciones</h2>
          {cierre.entregas.map((e, i) => (
            <div key={i} className="flex justify-between text-sm">
              <span className="text-ink">{e.persona}</span>
              <span className="mono text-ink">{formatearMonto(e.monto)}</span>
            </div>
          ))}
          {cierre.notas && <p className="text-sm text-ink-soft">{cierre.notas}</p>}
        </section>
      )}
    </div>
  )
}

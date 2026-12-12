import { formatearMonto } from '@/lib/calc/factura'
import { resumirPorMedio } from '@/lib/cierres/medios'
import type { PlanillaCaja } from '@/lib/data/planillasCaja'

/** Cuánto entró por cada medio y qué parte del total representa. */
export function ResumenMedios({ cierres, titulo }: { cierres: PlanillaCaja[]; titulo: string }) {
  const { total, filas } = resumirPorMedio(cierres)
  return (
    <section className="card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[17px] font-semibold text-ink">{titulo}</h2>
        <span className="mono text-lg font-semibold text-ink">{formatearMonto(total)}</span>
      </div>
      {filas.length === 0 ? (
        <p className="text-sm text-ink-faint">Sin cobros cargados.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {filas.map((f) => (
            <li key={f.grupo} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium text-ink">{f.grupo}</span>
                <span className="mono text-ink">
                  {formatearMonto(f.total)} <span className="text-ink-soft">· {f.porcentaje.toFixed(1)} %</span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-sunk">
                <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(f.porcentaje, 0)}%` }} />
              </div>
              {f.detalle.length > 0 && (
                <p className="text-xs text-ink-soft">
                  {f.detalle.map((d) => `${d.etiqueta}: ${formatearMonto(d.total)}`).join(' · ')}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** "Sábado 12/12/2026" a partir de "2026-12-12". */
export function fechaConDia(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number)
  const dia = new Date(a, m - 1, d).toLocaleDateString('es-AR', {
    weekday: 'long',
  })
  return `${dia[0].toUpperCase()}${dia.slice(1)} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`
}

'use client'

import { useMemo, useState } from 'react'
import { leerArchivoMyVete, type VentaArchivo } from '@/lib/cierres/archivoMyVete'
import { diaDeSemana, diasDelMes, inicioDeSemana, sumarDias, type TipoDia } from '@/lib/cierres/calendario'
import { planificarPeriodo, type AccionDia } from '@/lib/cierres/periodo'
import { registrarCierresPeriodo, type CierreCaja, type DiaCaja } from '@/lib/data/cierresCaja'
import { mensajeDeError } from '@/lib/errores'
import { fechaCorta, fechaLarga, nombreMes, pesos } from './formato'

interface Props {
  modo: 'semana' | 'mes'
  hoy: string
  cierres: CierreCaja[]
  dias: DiaCaja[]
  onListo: (desde: string) => void
  onCancelar: () => void
}

const QUE_PASA: Record<AccionDia, string> = {
  dia_completo: 'Se cierra como día completo',
  caja_unica: 'Se cierra (caja única)',
  saltear: 'Ya estaba cerrado: no se toca',
  no_trabajado: 'Sin ventas: queda como “no se trabajó”',
  domingo: 'Domingo sin ventas',
}

export default function CerrarPeriodo({ modo, hoy, cierres, dias, onListo, onCancelar }: Props) {
  const [referencia, setReferencia] = useState(modo === 'semana' ? inicioDeSemana(hoy) : hoy.slice(0, 7))
  const [archivo, setArchivo] = useState<{ nombre: string; ventas: VentaArchivo[]; errores: string[] } | null>(null)
  const [feriados, setFeriados] = useState<string[]>([])
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  let desde: string
  let hasta: string
  if (modo === 'semana') {
    desde = inicioDeSemana(referencia)
    hasta = sumarDias(desde, 6)
  } else {
    desde = `${referencia}-01`
    hasta = diasDelMes(referencia).at(-1)!
  }
  if (hasta > hoy) hasta = hoy

  const plan = useMemo(() => {
    if (!archivo || desde > hasta) return null
    const tipoGuardado = (f: string): TipoDia | null => dias.find((d) => d.fecha === f)?.tipo ?? null
    const cerradas = (f: string) => cierres.filter((c) => c.fecha === f).map((c) => c.turno)
    return planificarPeriodo(desde, hasta, archivo.ventas, cerradas, tipoGuardado, feriados)
  }, [archivo, desde, hasta, feriados, cierres, dias])

  const esFeriadoGuardado = (f: string) => dias.some((d) => d.fecha === f && d.tipo === 'feriado')

  async function elegirArchivo(file: File | undefined) {
    setError(null)
    setArchivo(null)
    if (!file) return
    if (/\.xlsx?$/i.test(file.name)) {
      setError('Ese archivo es de Excel. Subí el archivo .csv que baja MyVete al exportar las ventas.')
      return
    }
    if (file.size > 10_000_000) {
      setError('El archivo es demasiado grande.')
      return
    }
    setArchivo({ nombre: file.name, ...leerArchivoMyVete(await file.text()) })
  }

  function cambiarFeriado(fecha: string, marcado: boolean) {
    setFeriados((actual) => (marcado ? [...actual, fecha] : actual.filter((f) => f !== fecha)))
  }

  async function confirmar() {
    if (!archivo || !plan) return
    setGuardando(true)
    setError(null)
    try {
      await registrarCierresPeriodo({
        desde,
        hasta,
        feriados: feriados.filter((f) => f >= desde && f <= hasta),
        archivo_nombre: archivo.nombre,
        ventas: archivo.ventas,
      })
      onListo(desde)
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudieron guardar los cierres.'))
    } finally {
      setGuardando(false)
    }
  }

  const aCerrar = plan?.dias.filter((d) => d.accion === 'dia_completo' || d.accion === 'caja_unica') ?? []
  const salteados = plan?.dias.filter((d) => d.accion === 'saltear') ?? []
  const sinVentas = plan?.dias.filter((d) => d.accion === 'no_trabajado') ?? []
  const totalPeriodo = aCerrar.reduce((s, d) => s + d.total, 0)
  const ventasPeriodo = aCerrar.reduce((s, d) => s + d.cantidad, 0)
  const puedeConfirmar =
    !!plan &&
    !!archivo &&
    archivo.errores.length === 0 &&
    plan.fueraDelPeriodo === 0 &&
    aCerrar.length + sinVentas.length > 0

  return (
    <section className="card rise flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[19px] text-ink">Cerrar caja por {modo === 'semana' ? 'semana' : 'mes'}</h2>
        <button type="button" className="pill-btn ghost" onClick={onCancelar}>
          Cancelar
        </button>
      </div>

      <label className="flex flex-col gap-1 text-sm text-ink-soft">
        {modo === 'semana' ? 'Elegí cualquier día de la semana' : 'Mes'}
        <input
          type={modo === 'semana' ? 'date' : 'month'}
          value={referencia}
          max={modo === 'semana' ? hoy : hoy.slice(0, 7)}
          onChange={(e) => {
            if (!e.target.value) return
            setReferencia(e.target.value)
            setArchivo(null)
            setFeriados([])
          }}
          className="w-fit rounded-[var(--r-sm)] border border-line bg-surface px-3 py-2 text-ink"
        />
        <span className="text-[12.5px] text-ink-faint">
          {modo === 'mes' && `${nombreMes(referencia)}: `}
          del {fechaLarga(desde).toLowerCase()} al {fechaLarga(hasta).toLowerCase()}
        </span>
      </label>

      <p className="text-[12.5px] text-ink-faint">
        El archivo no trae la hora de cada venta, así que de lunes a viernes cada día se guarda como “día completo”
        (mañana y tarde juntas). Sábados y feriados quedan con su caja única.
      </p>

      <label className="flex flex-col gap-1 text-sm text-ink-soft">
        Archivo de ventas de MyVete de ese período (.csv)
        <input
          key={`${desde}-${hasta}`}
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => elegirArchivo(e.target.files?.[0])}
          className="text-ink file:mr-3 file:rounded-[var(--r-pill)] file:border-0 file:bg-[var(--accent)] file:px-4 file:py-2 file:font-semibold file:text-[var(--accent-ink)]"
        />
      </label>

      {archivo && archivo.errores.length > 0 && (
        <div className="rounded-[var(--r-sm)] bg-[var(--negative-soft)] p-3 text-sm text-negative">
          <p className="font-semibold">El archivo tiene problemas, revisalo antes de cargarlo:</p>
          <ul className="mt-1 list-disc pl-5">
            {archivo.errores.slice(0, 8).map((e) => (
              <li key={e}>{e}</li>
            ))}
            {archivo.errores.length > 8 && <li>y {archivo.errores.length - 8} más…</li>}
          </ul>
        </div>
      )}

      {plan && plan.fueraDelPeriodo > 0 && (
        <p className="rounded-[var(--r-sm)] bg-[var(--negative-soft)] p-3 text-sm text-negative">
          El archivo tiene {plan.fueraDelPeriodo} ventas que no son de este período ({fechaCorta(desde)} al{' '}
          {fechaCorta(hasta)}). Elegí el período correcto o bajá de MyVete solo esas fechas.
        </p>
      )}

      {plan && archivo && archivo.errores.length === 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-6 rounded-[var(--r-sm)] border border-line p-4">
            <Dato titulo="Total a cargar" valor={pesos(totalPeriodo)} grande />
            <Dato titulo="Ventas" valor={String(ventasPeriodo)} />
            <Dato titulo="Días que se cierran" valor={String(aCerrar.length)} />
            {sinVentas.length > 0 && <Dato titulo="Quedan “no se trabajó”" valor={String(sinVentas.length)} />}
            {salteados.length > 0 && <Dato titulo="Ya cerrados (no se tocan)" valor={String(salteados.length)} />}
          </div>

          <p className="text-[12.5px] text-ink-faint">
            Marcá los feriados de lunes a viernes: esos días quedan con caja única en vez de día completo.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[12px] text-ink-faint">
                  <th className="py-1 pr-3 font-normal">Día</th>
                  <th className="py-1 pr-3 font-normal">Feriado</th>
                  <th className="py-1 pr-3 font-normal">Qué pasa</th>
                  <th className="py-1 pr-3 text-right font-normal">Ventas</th>
                  <th className="py-1 text-right font-normal">Total</th>
                </tr>
              </thead>
              <tbody>
                {plan.dias.map((d) => {
                  const yaFeriado = esFeriadoGuardado(d.fecha)
                  const editable = diaDeSemana(d.fecha) <= 5 && !yaFeriado && d.accion !== 'saltear'
                  const apagado = d.accion === 'saltear' || d.accion === 'domingo'
                  return (
                    <tr key={d.fecha} className="border-t border-line">
                      <td className="py-1.5 pr-3 text-ink">{fechaLarga(d.fecha)}</td>
                      <td className="py-1.5 pr-3">
                        {editable ? (
                          <input
                            type="checkbox"
                            aria-label={`Feriado ${fechaCorta(d.fecha)}`}
                            checked={feriados.includes(d.fecha)}
                            onChange={(e) => cambiarFeriado(d.fecha, e.target.checked)}
                          />
                        ) : (
                          yaFeriado && <span className="text-ink-soft">Sí</span>
                        )}
                      </td>
                      <td className={`py-1.5 pr-3 ${apagado ? 'text-ink-faint' : 'text-ink-soft'}`}>
                        {QUE_PASA[d.accion]}
                      </td>
                      <td className="mono py-1.5 pr-3 text-right text-ink-soft">{d.cantidad || ''}</td>
                      <td className="mono py-1.5 text-right text-ink">{d.total ? pesos(d.total) : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-negative">{error}</p>}

      {archivo && (
        <button type="button" className="pill-btn w-fit" disabled={!puedeConfirmar || guardando} onClick={confirmar}>
          {guardando ? 'Guardando…' : `Confirmar cierre de ${aCerrar.length} días`}
        </button>
      )}
    </section>
  )
}

function Dato({ titulo, valor, grande }: { titulo: string; valor: string; grande?: boolean }) {
  return (
    <div>
      <p className="text-[12px] text-ink-faint">{titulo}</p>
      <p className={`mono text-ink ${grande ? 'text-[27px]' : 'text-[20px]'}`}>{valor}</p>
    </div>
  )
}

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  INICIO_CIERRES,
  cajasDelDia,
  cajasPendientes,
  diaDeSemana,
  diasDelMes,
  estadoDelDia,
  hoyEnArgentina,
  moverMes,
  nombreCaja,
  type EstadoDia,
  type TipoDia,
  type Turno,
} from '@/lib/cierres/calendario'
import {
  borrarCierreCaja,
  listarCajas,
  listarVentasDeCierre,
  marcarDiaCaja,
  type CierreCaja,
  type DiaCaja,
  type VentaMyVete,
} from '@/lib/data/cierresCaja'
import { useEsAdministrador } from '@/lib/hooks/useEsAdministrador'
import { mensajeDeError } from '@/lib/errores'
import CerrarCaja from './CerrarCaja'
import CerrarPeriodo from './CerrarPeriodo'
import { fechaCorta, fechaLarga, nombreMes, pesos } from './formato'

const ESTILO: Record<EstadoDia, { celda: string; texto: string }> = {
  cerrado: { celda: 'bg-[var(--positive-soft)] border-[var(--positive)]', texto: 'Cerrado' },
  falta: { celda: 'bg-[var(--negative-soft)] border-[var(--negative)]', texto: 'Falta cerrar' },
  hoy: { celda: 'border-[var(--accent)] border-2', texto: 'Hoy' },
  no_trabajado: { celda: 'bg-[var(--surface-sunk)] border-line opacity-70', texto: 'No se trabajó' },
  futuro: { celda: 'border-line opacity-60', texto: '' },
  sin_datos: { celda: 'border-line opacity-50', texto: '' },
}

const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

function nombreTurnoCorto(t: Turno) {
  if (t === 'manana') return 'mañana'
  if (t === 'tarde') return 'tarde'
  return t === 'dia' ? 'día completo' : 'caja única'
}

function diaSiguiente(fecha: string) {
  const d = new Date(`${fecha}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

export default function VentasPage() {
  const hoy = hoyEnArgentina()
  const esAdmin = useEsAdministrador()
  const [mes, setMes] = useState(hoy.slice(0, 7))
  const [cierres, setCierres] = useState<CierreCaja[]>([])
  const [dias, setDias] = useState<DiaCaja[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [diaElegido, setDiaElegido] = useState<string>(hoy)
  const [formulario, setFormulario] = useState<{ fecha: string; turno?: Turno } | null>(null)
  const [periodo, setPeriodo] = useState<'semana' | 'mes' | null>(null)

  const cargar = useCallback(() => {
    const primero = `${mes}-01`
    const ultimo = diasDelMes(mes).at(-1)!
    const desde = primero < INICIO_CIERRES ? primero : INICIO_CIERRES
    const hasta = ultimo > hoy ? ultimo : hoy
    return listarCajas(desde, hasta)
      .then((datos) => {
        setCierres(datos.cierres)
        setDias(datos.dias)
        setError(null)
      })
      .catch((err) => setError(mensajeDeError(err, 'No se pudieron cargar las cajas.')))
      .finally(() => setCargando(false))
  }, [mes, hoy])

  useEffect(() => {
    cargar()
  }, [cargar])

  const tipoDe = useCallback((f: string): TipoDia | null => dias.find((d) => d.fecha === f)?.tipo ?? null, [dias])
  const cierresDe = useCallback((f: string) => cierres.filter((c) => c.fecha === f), [cierres])

  // Cajas sin cargar desde que se empezó a usar el cierre, sin contar hoy.
  const faltantes = useMemo(() => {
    const lista: { fecha: string; turno: Turno }[] = []
    for (let f = INICIO_CIERRES; f < hoy; f = diaSiguiente(f)) {
      const cerradas = cierresDe(f).map((c) => c.turno)
      for (const t of cajasPendientes(f, tipoDe(f), cerradas)) lista.push({ fecha: f, turno: t })
    }
    return lista
  }, [hoy, tipoDe, cierresDe])

  const diasMes = diasDelMes(mes)
  const cierresMes = cierres.filter((c) => c.fecha.startsWith(mes))
  const totalMes = cierresMes.reduce((s, c) => s + c.total, 0)
  const ventasMes = cierresMes.reduce((s, c) => s + c.cantidad_ventas, 0)
  const huecos = diaDeSemana(diasMes[0]) - 1

  function abrirFormulario(fecha: string, turno?: Turno) {
    setPeriodo(null)
    setFormulario({ fecha: fecha > hoy ? hoy : fecha, turno })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 p-5 sm:p-8">
      <div className="rise flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Cierre de caja</p>
          <h1 className="mt-1 text-[27px] text-ink">Ventas</h1>
        </div>
        {!formulario && !periodo && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-soft">Cerrar caja:</span>
            <button type="button" className="pill-btn" onClick={() => abrirFormulario(hoy)}>
              Por día
            </button>
            <button type="button" className="pill-btn ghost" onClick={() => setPeriodo('semana')}>
              Por semana
            </button>
            <button type="button" className="pill-btn ghost" onClick={() => setPeriodo('mes')}>
              Por mes
            </button>
          </div>
        )}
      </div>

      {periodo && (
        <CerrarPeriodo
          modo={periodo}
          hoy={hoy}
          cierres={cierres}
          dias={dias}
          onCancelar={() => setPeriodo(null)}
          onListo={(desde) => {
            setPeriodo(null)
            setMes(desde.slice(0, 7))
            cargar()
          }}
        />
      )}

      {formulario && (
        <CerrarCaja
          key={`${formulario.fecha}-${formulario.turno ?? ''}`}
          fechaInicial={formulario.fecha}
          turnoInicial={formulario.turno}
          hoy={hoy}
          cierres={cierres}
          dias={dias}
          onCancelar={() => setFormulario(null)}
          onListo={(fecha) => {
            setFormulario(null)
            setDiaElegido(fecha)
            setMes(fecha.slice(0, 7))
            cargar()
          }}
        />
      )}

      {error && <p className="text-sm text-negative">{error}</p>}

      {!cargando && faltantes.length > 0 && (
        <div className="card rise flex flex-col gap-2 p-4">
          <p className="text-sm font-semibold text-negative">
            {faltantes.length === 1 ? 'Falta cerrar 1 caja' : `Faltan cerrar ${faltantes.length} cajas`}
          </p>
          <div className="flex flex-wrap gap-2">
            {faltantes.slice(0, 12).map((f) => (
              <button
                key={`${f.fecha}-${f.turno}`}
                type="button"
                className="chip down"
                onClick={() => abrirFormulario(f.fecha, f.turno)}
              >
                {fechaCorta(f.fecha).slice(0, 5)} · {nombreTurnoCorto(f.turno)}
              </button>
            ))}
            {faltantes.length > 12 && <span className="text-sm text-ink-soft">y {faltantes.length - 12} más</span>}
          </div>
        </div>
      )}

      <section className="card rise flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="pill-btn ghost"
              onClick={() => setMes(moverMes(mes, -1))}
              aria-label="Mes anterior"
            >
              ‹
            </button>
            <h2 className="min-w-[150px] text-center text-[19px] text-ink">{nombreMes(mes)}</h2>
            <button
              type="button"
              className="pill-btn ghost"
              onClick={() => setMes(moverMes(mes, 1))}
              aria-label="Mes siguiente"
            >
              ›
            </button>
          </div>
          <p className="text-sm text-ink-soft">
            Vendido en el mes: <span className="mono text-ink">{pesos(totalMes)}</span> · {ventasMes} ventas
          </p>
        </div>

        {cargando ? (
          <p className="text-sm text-ink-soft">Cargando…</p>
        ) : (
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {DIAS_SEMANA.map((d) => (
              <p key={d} className="text-center text-[11.5px] font-semibold uppercase text-ink-faint">
                {d}
              </p>
            ))}
            {Array.from({ length: huecos }, (_, i) => (
              <span key={`h${i}`} />
            ))}
            {diasMes.map((f) => {
              const tipo = tipoDe(f)
              const delDia = cierresDe(f)
              const estado = estadoDelDia(
                f,
                hoy,
                tipo,
                delDia.map((c) => c.turno),
              )
              const total = delDia.reduce((s, c) => s + c.total, 0)
              const esperadas = cajasDelDia(f, tipo)
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setDiaElegido(f)}
                  className={`flex min-h-[64px] flex-col items-start gap-0.5 rounded-[var(--r-sm)] border p-1.5 text-left sm:min-h-[84px] sm:p-2 ${ESTILO[estado].celda} ${diaElegido === f ? 'ring-2 ring-[var(--accent)]' : ''}`}
                >
                  <span className="text-sm font-semibold text-ink">{Number(f.slice(8))}</span>
                  {tipo === 'feriado' && <span className="text-[10.5px] text-ink-soft">Feriado</span>}
                  {delDia.some((c) => c.turno === 'dia') && (
                    <span className="text-[10.5px] text-ink-soft">Día completo</span>
                  )}
                  {esperadas.length > 1 &&
                    !delDia.some((c) => c.turno === 'dia') &&
                    estado !== 'futuro' &&
                    estado !== 'sin_datos' && (
                      <span className="text-[10.5px] text-ink-soft">
                        {esperadas.map((t) => (delDia.some((c) => c.turno === t) ? '✓' : '·')).join(' ')}
                      </span>
                    )}
                  {total > 0 && <span className="mono hidden text-[11px] text-ink sm:block">{pesos(total)}</span>}
                  <span className="hidden text-[10.5px] text-ink-soft sm:block">{ESTILO[estado].texto}</span>
                </button>
              )
            })}
          </div>
        )}

        <div className="flex flex-wrap gap-3 text-[12px] text-ink-soft">
          <Referencia clase="bg-[var(--positive-soft)] border-[var(--positive)]" texto="Cerrado" />
          <Referencia clase="bg-[var(--negative-soft)] border-[var(--negative)]" texto="Falta cerrar" />
          <Referencia clase="bg-[var(--surface-sunk)] border-line" texto="No se trabajó / domingo" />
          <span>✓ · = caja de la mañana y de la tarde</span>
        </div>
      </section>

      {!cargando && (
        <DetalleDia
          key={diaElegido}
          fecha={diaElegido}
          hoy={hoy}
          tipo={tipoDe(diaElegido)}
          cierres={cierresDe(diaElegido)}
          esAdmin={esAdmin === true}
          onCargar={(turno) => abrirFormulario(diaElegido, turno)}
          onCambio={cargar}
        />
      )}
    </div>
  )
}

function Referencia({ clase, texto }: { clase: string; texto: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <i className={`inline-block h-3 w-3 rounded border ${clase}`} />
      {texto}
    </span>
  )
}

function DetalleDia({
  fecha,
  hoy,
  tipo,
  cierres,
  esAdmin,
  onCargar,
  onCambio,
}: {
  fecha: string
  hoy: string
  tipo: TipoDia | null
  cierres: CierreCaja[]
  esAdmin: boolean
  onCargar: (turno: Turno) => void
  onCambio: () => Promise<void>
}) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const esperadas = cajasDelDia(fecha, tipo)
  // Un día cargado completo (semana o mes) tiene una sola caja que cubre mañana y tarde.
  const cajas: Turno[] = cierres.some((c) => c.turno === 'dia')
    ? cierres.map((c) => c.turno)
    : [...new Set([...esperadas, ...cierres.map((c) => c.turno)])]
  const total = cierres.reduce((s, c) => s + c.total, 0)
  const cantidad = cierres.reduce((s, c) => s + c.cantidad_ventas, 0)

  async function hacer(accion: () => Promise<void>, fallback: string) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      await onCambio()
    } catch (err) {
      setError(mensajeDeError(err, fallback))
    } finally {
      setOcupado(false)
    }
  }

  let resumen = 'Sin cajas cerradas'
  if (tipo === 'no_trabajado') resumen = 'No se trabajó'
  else if (cierres.length > 0) resumen = `${cantidad} ventas · ${pesos(total)}`
  else if (esperadas.length === 0) resumen = 'Domingo: no se trabaja'

  return (
    <section className="card rise flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[19px] text-ink">{fechaLarga(fecha)}</h2>
          <p className="text-sm text-ink-soft">
            {tipo === 'feriado' && 'Feriado · '}
            {resumen}
          </p>
        </div>
        {fecha <= hoy && (
          <div className="flex flex-wrap gap-2">
            {tipo === null && cierres.length === 0 && (
              <button
                type="button"
                className="pill-btn ghost"
                disabled={ocupado}
                onClick={() => hacer(() => marcarDiaCaja(fecha, 'no_trabajado'), 'No se pudo marcar el día.')}
              >
                No se trabajó
              </button>
            )}
            {tipo === null && !cierres.some((c) => c.turno !== 'unica') && diaDeSemana(fecha) !== 7 && (
              <button
                type="button"
                className="pill-btn ghost"
                disabled={ocupado}
                onClick={() => hacer(() => marcarDiaCaja(fecha, 'feriado'), 'No se pudo marcar el día.')}
              >
                Es feriado
              </button>
            )}
            {tipo !== null && !(tipo === 'feriado' && cierres.length > 0) && (
              <button
                type="button"
                className="pill-btn ghost"
                disabled={ocupado}
                onClick={() => hacer(() => marcarDiaCaja(fecha, null), 'No se pudo desmarcar el día.')}
              >
                {tipo === 'feriado' ? 'No era feriado' : 'Sí se trabajó'}
              </button>
            )}
          </div>
        )}
      </div>

      {tipo !== 'no_trabajado' && cajas.length > 0 && (
        <ul className="flex flex-col gap-3">
          {cajas.map((t) => {
            const cierre = cierres.find((c) => c.turno === t)
            return (
              <li key={t} className="rounded-[var(--r-sm)] border border-line p-3">
                {cierre ? (
                  <CajaCerrada
                    cierre={cierre}
                    titulo={nombreCaja(t, fecha, tipo)}
                    esAdmin={esAdmin}
                    ocupado={ocupado}
                    onBorrar={() => {
                      if (
                        !confirm(
                          '¿Borrar este cierre de caja? Se borran sus ventas y hay que volver a subir el archivo.',
                        )
                      )
                        return
                      hacer(() => borrarCierreCaja(cierre.id), 'No se pudo borrar el cierre.')
                    }}
                  />
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-ink">{nombreCaja(t, fecha, tipo)}</p>
                      <p className="text-sm text-ink-soft">{fecha > hoy ? 'Todavía no llegó' : 'Falta cerrar'}</p>
                    </div>
                    {fecha <= hoy && (
                      <button type="button" className="pill-btn" onClick={() => onCargar(t)}>
                        Subir archivo
                      </button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {error && <p className="text-sm text-negative">{error}</p>}
    </section>
  )
}

function CajaCerrada({
  cierre,
  titulo,
  esAdmin,
  ocupado,
  onBorrar,
}: {
  cierre: CierreCaja
  titulo: string
  esAdmin: boolean
  ocupado: boolean
  onBorrar: () => void
}) {
  const [ventas, setVentas] = useState<VentaMyVete[] | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function alternar() {
    const abrir = !abierto
    setAbierto(abrir)
    if (!abrir || ventas) return
    try {
      setVentas(await listarVentasDeCierre(cierre.id))
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudieron cargar las ventas.'))
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink">
            {titulo} <span className="chip up ml-1">Cerrada</span>
          </p>
          <p className="text-sm text-ink-soft">
            <span className="mono text-ink">{pesos(cierre.total)}</span> · {cierre.cantidad_ventas} ventas
            {cierre.cantidad_anuladas > 0 && ` · ${cierre.cantidad_anuladas} anuladas`}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="pill-btn ghost" onClick={alternar}>
            {abierto ? 'Ocultar ventas' : 'Ver ventas'}
          </button>
          {esAdmin && (
            <button type="button" className="pill-btn ghost" disabled={ocupado} onClick={onBorrar}>
              Borrar cierre
            </button>
          )}
        </div>
      </div>
      {error && <p className="text-sm text-negative">{error}</p>}
      {abierto && ventas && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[12px] text-ink-faint">
                <th className="py-1 pr-3 font-normal">Comprobante</th>
                <th className="py-1 pr-3 font-normal">Cliente</th>
                <th className="py-1 pr-3 font-normal">Vendedor</th>
                <th className="py-1 text-right font-normal">Importe</th>
              </tr>
            </thead>
            <tbody>
              {ventas.map((v) => (
                <tr
                  key={v.id}
                  className={`border-t border-line ${v.estado !== 'EMITIDO' ? 'line-through opacity-50' : ''}`}
                >
                  <td className="mono py-1 pr-3 text-ink-soft">{v.comprobante}</td>
                  <td className="py-1 pr-3 text-ink">{v.cliente ?? '—'}</td>
                  <td className="py-1 pr-3 text-ink-soft">{v.vendedor ?? '—'}</td>
                  <td className="mono py-1 text-right text-ink">{pesos(v.importe)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

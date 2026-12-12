'use client'

import { useMemo, useState } from 'react'
import { leerArchivoMyVete, resumirVentas, type VentaArchivo } from '@/lib/cierres/archivoMyVete'
import { cajasDelDia, diaDeSemana, nombreCaja, type TipoDia, type Turno } from '@/lib/cierres/calendario'
import { registrarCierreCaja, type CierreCaja, type DiaCaja } from '@/lib/data/cierresCaja'
import { mensajeDeError } from '@/lib/errores'
import { fechaCorta, fechaLarga, pesos } from './formato'

interface Props {
  fechaInicial: string
  turnoInicial?: Turno
  hoy: string
  cierres: CierreCaja[]
  dias: DiaCaja[]
  onListo: (fecha: string) => void
  onCancelar: () => void
}

export default function CerrarCaja({ fechaInicial, turnoInicial, hoy, cierres, dias, onListo, onCancelar }: Props) {
  const [fecha, setFecha] = useState(fechaInicial)
  const tipoGuardado = dias.find((d) => d.fecha === fecha)?.tipo ?? null
  const [feriadoElegido, setFeriadoElegido] = useState<boolean | null>(null)
  const feriado = feriadoElegido ?? tipoGuardado === 'feriado'
  const tipo: TipoDia | null = feriado ? 'feriado' : tipoGuardado === 'feriado' ? null : tipoGuardado

  const cerradasDelDia = cierres.filter((c) => c.fecha === fecha).map((c) => c.turno)
  const tieneMananaOTarde = cerradasDelDia.some((t) => t !== 'unica')
  const esperadas = cajasDelDia(fecha, tipo)
  const opciones: Turno[] = esperadas.length > 0 ? esperadas : ['unica']
  const pendientes = cerradasDelDia.includes('dia') ? [] : opciones.filter((t) => !cerradasDelDia.includes(t))

  // Orden pedido por Nacho: primero "¿es feriado?" (obligatorio de lunes a viernes),
  // después la caja. Mañana o tarde se elige siempre a mano, sin valor por defecto.
  const esDeSemana = diaDeSemana(fecha) <= 5
  const feriadoRespondido = !esDeSemana || feriadoElegido !== null || tipoGuardado === 'feriado' || tieneMananaOTarde
  const [turnoElegido, setTurnoElegido] = useState<Turno | null>(turnoInicial ?? null)
  let turno: Turno | null = null
  if (feriadoRespondido) {
    if (opciones.length === 1) turno = pendientes[0] ?? null
    else if (turnoElegido && pendientes.includes(turnoElegido)) turno = turnoElegido
  }

  const [archivo, setArchivo] = useState<{
    nombre: string
    ventas: VentaArchivo[]
    errores: string[]
  } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const resumen = useMemo(() => (archivo ? resumirVentas(archivo.ventas) : null), [archivo])
  const otrasFechas = archivo ? [...new Set(archivo.ventas.map((v) => v.fecha).filter((f) => f !== fecha))] : []

  async function elegirArchivo(file: File | undefined) {
    setError(null)
    setArchivo(null)
    if (!file) return
    if (/\.xlsx?$/i.test(file.name)) {
      setError('Ese archivo es de Excel. Subí el archivo .csv que baja MyVete al exportar las ventas.')
      return
    }
    if (file.size > 2_000_000) {
      setError('El archivo es demasiado grande para ser las ventas de un día.')
      return
    }
    const texto = await file.text()
    setArchivo({ nombre: file.name, ...leerArchivoMyVete(texto) })
  }

  async function confirmar() {
    if (!archivo || !turno) return
    setGuardando(true)
    setError(null)
    try {
      await registrarCierreCaja({
        fecha,
        turno,
        feriado: feriado && tipoGuardado !== 'feriado',
        archivo_nombre: archivo.nombre,
        ventas: archivo.ventas,
      })
      onListo(fecha)
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo guardar el cierre de caja.'))
    } finally {
      setGuardando(false)
    }
  }

  const puedeConfirmar =
    !!archivo && archivo.ventas.length > 0 && archivo.errores.length === 0 && otrasFechas.length === 0 && !!turno

  return (
    <section className="card rise flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[19px] text-ink">Cerrar caja</h2>
        <button type="button" className="pill-btn ghost" onClick={onCancelar}>
          Cancelar
        </button>
      </div>

      <label className="flex flex-col gap-1 text-sm text-ink-soft">
        Día
        <input
          type="date"
          value={fecha}
          max={hoy}
          onChange={(e) => {
            setFecha(e.target.value || hoy)
            setFeriadoElegido(null)
            setTurnoElegido(null)
            setArchivo(null)
          }}
          className="w-fit rounded-[var(--r-sm)] border border-line bg-surface px-3 py-2 text-ink"
        />
        <span className="text-[12.5px] text-ink-faint">{fechaLarga(fecha)}</span>
      </label>

      {tipoGuardado === 'no_trabajado' ? (
        <p className="rounded-[var(--r-sm)] bg-[var(--negative-soft)] p-3 text-sm text-negative">
          Este día está marcado como “no se trabajó”. Desmarcalo en el calendario para cargar la caja.
        </p>
      ) : (
        <>
          {diaDeSemana(fecha) === 7 ? (
            <p className="text-[12.5px] text-ink-faint">Los domingos normalmente no se trabaja.</p>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-ink">¿Este día es feriado?</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={`pill-btn ${feriado ? '' : 'ghost'}`}
                  disabled={tieneMananaOTarde}
                  onClick={() => setFeriadoElegido(true)}
                >
                  Sí, es feriado
                </button>
                <button
                  type="button"
                  className={`pill-btn ${feriadoRespondido && !feriado ? '' : 'ghost'}`}
                  disabled={tipoGuardado === 'feriado' && cerradasDelDia.length > 0}
                  onClick={() => setFeriadoElegido(false)}
                >
                  No
                </button>
              </div>
              {feriado && (
                <p className="text-[12.5px] text-ink-faint">
                  Los feriados tienen una sola caja, de 10 a 14.
                  {tipoGuardado !== 'feriado' && ' Al confirmar, el día queda marcado como feriado.'}
                </p>
              )}
            </div>
          )}

          {feriadoRespondido && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-ink">¿Qué caja estás cerrando?</p>
              {opciones.length > 1 && !turno && pendientes.length > 0 && (
                <p className="text-[12.5px] text-ink-faint">Elegí si es la caja de la mañana o la de la tarde.</p>
              )}
              {pendientes.length === 0 ? (
                <p className="chip up w-fit">Todas las cajas de este día ya están cerradas.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {opciones.map((t) => {
                    const yaCerrada = cerradasDelDia.includes(t)
                    return (
                      <button
                        key={t}
                        type="button"
                        disabled={yaCerrada}
                        className={`pill-btn ${turno === t ? '' : 'ghost'} ${yaCerrada ? 'opacity-50' : ''}`}
                        onClick={() => setTurnoElegido(t)}
                      >
                        {nombreCaja(t, fecha, tipo)}
                        {yaCerrada && ' · ya cerrada'}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {turno && (
            <label className="flex flex-col gap-1 text-sm text-ink-soft">
              Archivo de ventas de MyVete (.csv)
              <input
                key={`${fecha}-${turno}`}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => elegirArchivo(e.target.files?.[0])}
                className="text-ink file:mr-3 file:rounded-[var(--r-pill)] file:border-0 file:bg-[var(--accent)] file:px-4 file:py-2 file:font-semibold file:text-[var(--accent-ink)]"
              />
            </label>
          )}
        </>
      )}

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

      {otrasFechas.length > 0 && (
        <p className="rounded-[var(--r-sm)] bg-[var(--negative-soft)] p-3 text-sm text-negative">
          Este archivo tiene ventas de otro día ({otrasFechas.map(fechaCorta).join(', ')}). Elegí el día correcto arriba
          o bajá de MyVete solo las ventas del {fechaCorta(fecha)}.
        </p>
      )}

      {archivo && resumen && archivo.errores.length === 0 && (
        <div className="flex flex-col gap-3 rounded-[var(--r-sm)] border border-line p-4">
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
            Lo que dice el archivo
          </p>
          <div className="flex flex-wrap gap-6">
            <Dato titulo="Total vendido" valor={pesos(resumen.total)} grande />
            <Dato titulo="Ventas" valor={String(resumen.cantidad)} />
            <Dato titulo="Ventas al paso" valor={String(resumen.alPaso)} />
            {resumen.anuladas > 0 && <Dato titulo="Anuladas (no suman)" valor={String(resumen.anuladas)} />}
          </div>
          <ul className="text-sm text-ink-soft">
            {resumen.porVendedor.map((v) => (
              <li key={v.vendedor}>
                {v.vendedor}: {v.cantidad} ventas · <span className="mono">{pesos(v.total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && <p className="text-sm text-negative">{error}</p>}

      {archivo && (
        <button type="button" className="pill-btn w-fit" disabled={!puedeConfirmar || guardando} onClick={confirmar}>
          {guardando ? 'Guardando…' : 'Confirmar cierre de caja'}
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

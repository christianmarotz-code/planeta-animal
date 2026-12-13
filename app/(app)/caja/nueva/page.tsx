'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { listarPersonasCaja, registrarPlanilla, type PersonaCaja } from '@/lib/data/planillasCaja'
import { GRUPOS_MEDIOS, efectivoCobrado } from '@/lib/cierres/medios'
import { formatearMonto } from '@/lib/calc/factura'
import { mensajeDeError } from '@/lib/errores'
import type { TurnoPlanilla } from '@/lib/data/planillasCaja'
import { cajasDelDia, hoyEnArgentina } from '@/lib/cierres/calendario'
import { fechaConDia } from '../ResumenMedios'

const CAMPO =
  'w-full rounded-[var(--r-sm)] border border-line bg-surface p-2.5 text-sm text-ink outline-none transition focus:border-accent'

// Lunes a viernes: mañana antes de las 14 y tarde después; sábado y feriado: caja única.
function turnoSugerido(fecha: string): TurnoPlanilla {
  const cajas = cajasDelDia(fecha, null)
  if (cajas.includes('unica')) return 'unica'
  return new Date().getHours() < 14 ? 'manana' : 'tarde'
}

const num = (v: string) => (v.trim() === '' ? 0 : Number(v.replace(',', '.')))

function Monto({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-ink-soft">
      {label}
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        placeholder="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${CAMPO} mono`}
      />
    </label>
  )
}

export default function NuevoCierrePage() {
  const router = useRouter()
  const [fecha, setFecha] = useState(hoyEnArgentina)
  const [turno, setTurno] = useState<TurnoPlanilla>(() => turnoSugerido(hoyEnArgentina()))
  const [efectivo, setEfectivo] = useState({
    caja_inicial: '',
    sube: '',
    queda: '',
    egresos: '',
  })
  const [montos, setMontos] = useState<Record<string, string>>({})
  const [entregas, setEntregas] = useState<{ persona: string; monto: string }[]>([])
  const [notas, setNotas] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [personas, setPersonas] = useState<PersonaCaja[]>([])
  const [transferencias, setTransferencias] = useState<{ perfil_id: string; monto: string }[]>([])

  useEffect(() => {
    listarPersonasCaja()
      .then(setPersonas)
      .catch((err) => setError(mensajeDeError(err, 'No se pudo cargar la lista de usuarios.')))
  }, [])

  const cierre = useMemo(
    () => ({
      caja_inicial: num(efectivo.caja_inicial),
      sube: num(efectivo.sube),
      queda: num(efectivo.queda),
      egresos: num(efectivo.egresos),
      entregas: entregas
        .filter((e) => e.persona.trim() || num(e.monto))
        .map((e) => ({ persona: e.persona.trim(), monto: num(e.monto) })),
      transferencias: transferencias
        .filter((t) => t.perfil_id || num(t.monto))
        .map((t) => ({
          perfil_id: t.perfil_id,
          nombre: personas.find((p) => p.id === t.perfil_id)?.nombre ?? '',
          monto: num(t.monto),
        })),
      montos: Object.fromEntries(
        Object.entries(montos)
          .map(([k, v]) => [k, num(v)] as const)
          .filter(([, v]) => v !== 0),
      ),
    }),
    [efectivo, montos, entregas, transferencias, personas],
  )
  const cobradoEfectivo = efectivoCobrado(cierre)
  const cobradoOtros =
    Object.values(cierre.montos).reduce((a, b) => a + b, 0) + cierre.transferencias.reduce((a, t) => a + t.monto, 0)

  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const valores = [cierre.caja_inicial, cierre.sube, cierre.queda, cierre.egresos, ...Object.values(cierre.montos)]
    if (valores.some((v) => !Number.isFinite(v) || v < 0)) return setError('Hay un monto inválido o negativo.')
    if (cierre.transferencias.some((t) => !t.perfil_id || !(t.monto > 0)))
      return setError('Cada transferencia necesita a quién se le hizo y un monto mayor a 0.')
    if (cierre.entregas.some((x) => !x.persona || !(x.monto > 0)))
      return setError('Cada observación necesita el nombre de la persona y un monto mayor a 0.')
    if (cobradoEfectivo < 0)
      return setError('El efectivo no cierra: lo que sube, queda y se entregó es menor que la caja inicial.')
    setSaving(true)
    try {
      const nuevo = await registrarPlanilla({
        fecha,
        turno,
        ...cierre,
        notas: notas.trim() || null,
      })
      router.push(`/caja/${nuevo.id}`)
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo guardar el cierre. Intentá de nuevo.'))
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 p-5 sm:p-8">
      <div className="rise">
        <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Caja</p>
        <h1 className="mt-1 text-[27px] text-ink">Cerrar turno</h1>
      </div>

      <form onSubmit={guardar} className="flex flex-col gap-5 rise">
        <section className="card flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-ink-soft">
              Fecha
              <input
                required
                type="date"
                value={fecha}
                onChange={(e) => {
                  setFecha(e.target.value)
                  if (e.target.value) setTurno(turnoSugerido(e.target.value))
                }}
                className={CAMPO}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-soft">
              Turno
              <select value={turno} onChange={(e) => setTurno(e.target.value as TurnoPlanilla)} className={CAMPO}>
                <option value="manana">Mañana</option>
                <option value="tarde">Tarde</option>
                <option value="unica">Caja única (sábado o feriado)</option>
              </select>
            </label>
            {fecha && <span className="pb-2.5 text-sm text-ink-soft">{fechaConDia(fecha).split(' ')[0]}</span>}
          </div>
        </section>

        <section className="card flex flex-col gap-3 p-5">
          <h2 className="text-[15px] font-semibold text-ink">Efectivo</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Monto
              label="Caja inicial"
              value={efectivo.caja_inicial}
              onChange={(v) => setEfectivo({ ...efectivo, caja_inicial: v })}
            />
            <Monto
              label="Sube (se guarda)"
              value={efectivo.sube}
              onChange={(v) => setEfectivo({ ...efectivo, sube: v })}
            />
            <Monto
              label="Queda (próximo turno)"
              value={efectivo.queda}
              onChange={(v) => setEfectivo({ ...efectivo, queda: v })}
            />
            <Monto
              label="Egresos"
              value={efectivo.egresos}
              onChange={(v) => setEfectivo({ ...efectivo, egresos: v })}
            />
          </div>
        </section>

        {GRUPOS_MEDIOS.map((g) =>
          g.grupo === 'Transferencias' ? (
            <section key={g.grupo} className="card flex flex-col gap-3 p-5">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">Transferencias</h2>
                <p className="text-xs text-ink-soft">
                  Las que entran a la cuenta de la veterinaria y las que se le hacen a cada persona.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {g.medios.map((m) => (
                  <Monto
                    key={m.clave}
                    label={m.etiqueta}
                    value={montos[m.clave] ?? ''}
                    onChange={(v) => setMontos({ ...montos, [m.clave]: v })}
                  />
                ))}
              </div>
              {transferencias.map((t, i) => (
                <div key={i} className="flex gap-2">
                  <select
                    value={t.perfil_id}
                    onChange={(e) =>
                      setTransferencias(
                        transferencias.map((y, j) => (j === i ? { ...y, perfil_id: e.target.value } : y)),
                      )
                    }
                    className={CAMPO}
                    aria-label="A quién se le hizo la transferencia"
                  >
                    <option value="">¿A quién?</option>
                    {personas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    placeholder="Monto"
                    value={t.monto}
                    onChange={(e) =>
                      setTransferencias(transferencias.map((y, j) => (j === i ? { ...y, monto: e.target.value } : y)))
                    }
                    className={`${CAMPO} mono max-w-40`}
                  />
                  <button
                    type="button"
                    onClick={() => setTransferencias(transferencias.filter((_, j) => j !== i))}
                    className="px-2 text-sm text-ink-soft hover:text-negative"
                    aria-label="Quitar transferencia"
                  >
                    ✕
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setTransferencias([...transferencias, { perfil_id: '', monto: '' }])}
                className="w-fit text-sm font-medium text-accent"
              >
                + Transferencia a una persona
              </button>
            </section>
          ) : (
            <section key={g.grupo} className="card flex flex-col gap-3 p-5">
              <h2 className="text-[15px] font-semibold text-ink">{g.grupo}</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {g.medios.map((m) => (
                  <Monto
                    key={m.clave}
                    label={m.etiqueta}
                    value={montos[m.clave] ?? ''}
                    onChange={(v) => setMontos({ ...montos, [m.clave]: v })}
                  />
                ))}
              </div>
            </section>
          ),
        )}

        <section className="card flex flex-col gap-3 p-5">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Observaciones</h2>
            <p className="text-xs text-ink-soft">Efectivo que se le dio a cada persona desde la caja.</p>
          </div>
          {entregas.map((x, i) => (
            <div key={i} className="flex gap-2">
              <input
                placeholder="Persona"
                value={x.persona}
                onChange={(e) => setEntregas(entregas.map((y, j) => (j === i ? { ...y, persona: e.target.value } : y)))}
                className={CAMPO}
              />
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                placeholder="Monto"
                value={x.monto}
                onChange={(e) => setEntregas(entregas.map((y, j) => (j === i ? { ...y, monto: e.target.value } : y)))}
                className={`${CAMPO} mono max-w-40`}
              />
              <button
                type="button"
                onClick={() => setEntregas(entregas.filter((_, j) => j !== i))}
                className="px-2 text-sm text-ink-soft hover:text-negative"
                aria-label="Quitar observación"
              >
                ✕
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setEntregas([...entregas, { persona: '', monto: '' }])}
            className="w-fit text-sm font-medium text-accent"
          >
            + Agregar persona
          </button>
          <textarea
            placeholder="Notas (opcional)"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            rows={2}
            className={CAMPO}
          />
        </section>

        <section className="card flex flex-wrap justify-between gap-3 p-5 text-sm">
          <span className="text-ink-soft">
            Efectivo cobrado <span className="mono font-semibold text-ink">{formatearMonto(cobradoEfectivo)}</span>
          </span>
          <span className="text-ink-soft">
            Otros medios <span className="mono font-semibold text-ink">{formatearMonto(cobradoOtros)}</span>
          </span>
          <span className="text-ink-soft">
            Total del turno{' '}
            <span className="mono font-semibold text-ink">{formatearMonto(cobradoEfectivo + cobradoOtros)}</span>
          </span>
        </section>

        {error && <p className="text-sm text-negative">{error}</p>}
        <button type="submit" disabled={saving} className="pill-btn w-fit disabled:opacity-50">
          {saving ? 'Guardando…' : 'Guardar cierre'}
        </button>
      </form>
    </div>
  )
}

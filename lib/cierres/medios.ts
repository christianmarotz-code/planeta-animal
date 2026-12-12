import type { PlanillaCaja } from '@/lib/data/planillasCaja'

// Los medios de cobro de la planilla de cierre de caja, en el mismo orden y
// agrupados igual que en el papel. La clave es la que se guarda en
// cierres_caja.montos: no cambiarla sin migrar los datos.
export interface GrupoMedios {
  grupo: string
  medios: { clave: string; etiqueta: string }[]
}

export const GRUPOS_MEDIOS: GrupoMedios[] = [
  {
    grupo: 'Cuenta DNI',
    medios: [{ clave: 'cuenta_dni', etiqueta: 'Cuenta DNI (Banco Provincia)' }],
  },
  {
    grupo: 'Cabal',
    medios: [
      { clave: 'cabal_debito', etiqueta: 'Débito' },
      { clave: 'cabal_credito_1p', etiqueta: 'Crédito 1 pago' },
      { clave: 'cabal_credito_mas', etiqueta: 'Crédito +1 pago' },
    ],
  },
  {
    grupo: 'Mastercard',
    medios: [
      { clave: 'mastercard_debito', etiqueta: 'Débito' },
      { clave: 'mastercard_credito_1p', etiqueta: 'Crédito 1 pago' },
      { clave: 'mastercard_credito_mas', etiqueta: 'Crédito +1 pago' },
      { clave: 'mastercard_prepago', etiqueta: 'Prepago' },
    ],
  },
  {
    grupo: 'Visa',
    medios: [
      { clave: 'visa_debito', etiqueta: 'Débito' },
      { clave: 'visa_credito_1p', etiqueta: 'Crédito 1 pago' },
      { clave: 'visa_credito_mas', etiqueta: 'Crédito +1 pago' },
      { clave: 'visa_prepago', etiqueta: 'Prepago' },
    ],
  },
  {
    grupo: 'Amex',
    medios: [
      { clave: 'amex_credito_1p', etiqueta: 'Crédito 1 pago' },
      { clave: 'amex_credito_mas', etiqueta: 'Crédito +1 pago' },
    ],
  },
  {
    grupo: 'Naranja',
    medios: [
      { clave: 'naranja_plan_z', etiqueta: 'Plan Z' },
      { clave: 'naranja_credito_1p', etiqueta: 'Crédito 1 pago' },
      { clave: 'naranja_credito_mas', etiqueta: 'Crédito +1 pago' },
    ],
  },
  {
    grupo: 'Billeteras',
    medios: [
      { clave: 'mp_qr', etiqueta: 'Mercado Pago QR' },
      { clave: 'galicia', etiqueta: 'Galicia' },
    ],
  },
  {
    grupo: 'Transferencias',
    medios: [{ clave: 'trf_vete', etiqueta: 'A la veterinaria' }],
  },
]

export const CLAVES_MEDIOS = new Set(GRUPOS_MEDIOS.flatMap((g) => g.medios.map((m) => m.clave)))

export const NOMBRE_TURNO = {
  manana: 'Mañana',
  tarde: 'Tarde',
  unica: 'Caja única',
} as const

type Efectivo = Pick<PlanillaCaja, 'caja_inicial' | 'sube' | 'queda' | 'egresos' | 'entregas'>

/** Total de las observaciones: efectivo entregado a personas desde la caja. */
export function totalEntregas(c: Pick<PlanillaCaja, 'entregas'>): number {
  return c.entregas.reduce((acc, e) => acc + e.monto, 0)
}

/**
 * Efectivo cobrado en el turno. Lo que había al cerrar (sube + queda) más lo
 * que salió en el turno (egresos y entregas), menos con lo que arrancó.
 */
export function efectivoCobrado(c: Efectivo): number {
  return c.sube + c.queda + c.egresos + totalEntregas(c) - c.caja_inicial
}

/** Transferencias a usuarios sumadas por persona, de mayor a menor. */
function transferenciasPorPersona(cierres: PlanillaCaja[]): FilaResumen['detalle'] {
  const porPersona = new Map<string, { etiqueta: string; total: number }>()
  for (const c of cierres)
    for (const t of c.transferencias) {
      const actual = porPersona.get(t.perfil_id)
      porPersona.set(t.perfil_id, {
        etiqueta: actual?.etiqueta ?? t.nombre,
        total: (actual?.total ?? 0) + t.monto,
      })
    }
  return [...porPersona]
    .map(([id, v]) => ({ clave: `trf:${id}`, ...v }))
    .filter((d) => d.total !== 0)
    .sort((a, b) => b.total - a.total)
}

export interface FilaResumen {
  grupo: string
  total: number
  porcentaje: number
  detalle: { clave: string; etiqueta: string; total: number }[]
}

/**
 * Suma uno o varios cierres por grupo de medio (más una fila de Efectivo) y
 * calcula qué porcentaje del total cobrado aporta cada grupo. Los grupos sin
 * movimiento no aparecen; el resultado va de mayor a menor.
 */
export function resumirPorMedio(cierres: PlanillaCaja[]): {
  total: number
  filas: FilaResumen[]
} {
  const efectivo = cierres.reduce((acc, c) => acc + efectivoCobrado(c), 0)
  const filas: Omit<FilaResumen, 'porcentaje'>[] = [{ grupo: 'Efectivo', total: efectivo, detalle: [] }]
  for (const g of GRUPOS_MEDIOS) {
    const detalle = g.medios
      .map((m) => ({
        ...m,
        total: cierres.reduce((acc, c) => acc + (c.montos[m.clave] ?? 0), 0),
      }))
      .filter((d) => d.total !== 0)
    if (g.grupo === 'Transferencias') detalle.push(...transferenciasPorPersona(cierres))
    filas.push({
      grupo: g.grupo,
      total: detalle.reduce((acc, d) => acc + d.total, 0),
      detalle,
    })
  }
  const total = filas.reduce((acc, f) => acc + f.total, 0)
  return {
    total,
    filas: filas
      .filter((f) => f.total !== 0)
      .map((f) => ({ ...f, porcentaje: total ? (f.total / total) * 100 : 0 }))
      .sort((a, b) => b.total - a.total),
  }
}

import { describe, it, expect } from 'vitest'
import type { PlanillaCaja } from '@/lib/data/planillasCaja'
import { CLAVES_MEDIOS, efectivoCobrado, resumirPorMedio } from './medios'

// La planilla en papel del sábado 12/12/2026, turno mañana.
const planilla = {
  fecha: '2026-12-12',
  turno: 'manana',
  caja_inicial: 30500,
  sube: 260000,
  queda: 27000,
  egresos: 0,
  entregas: [{ persona: 'Jorgelina', monto: 18500 }],
  transferencias: [],
  montos: {
    cuenta_dni: 245100.9,
    mastercard_debito: 6500,
    mastercard_credito_1p: 24500,
    visa_debito: 85000,
    visa_credito_1p: 156700,
    mp_qr: 394500,
  },
} as unknown as PlanillaCaja

describe('cierre de caja', () => {
  it('deduce el efectivo cobrado sumando lo que salió de la caja', () => {
    // 260.000 + 27.000 + 18.500 entregado - 30.500 inicial
    expect(efectivoCobrado(planilla)).toBe(275000)
  })

  it('resume la planilla por medio, de mayor a menor, con porcentajes', () => {
    const { total, filas } = resumirPorMedio([planilla])
    expect(total).toBeCloseTo(1187300.9)
    expect(filas.map((f) => f.grupo)).toEqual(['Billeteras', 'Efectivo', 'Cuenta DNI', 'Visa', 'Mastercard'])
    expect(filas.find((f) => f.grupo === 'Visa')?.detalle.map((d) => d.total)).toEqual([85000, 156700])
    expect(filas.reduce((acc, f) => acc + f.porcentaje, 0)).toBeCloseTo(100)
  })

  it('suma varios turnos', () => {
    const { filas } = resumirPorMedio([planilla, planilla])
    expect(filas.find((f) => f.grupo === 'Efectivo')?.total).toBe(550000)
  })

  it('suma las transferencias por usuario dentro de Transferencias', () => {
    const conTrf = {
      ...planilla,
      montos: { trf_vete: 1000 },
      transferencias: [
        { perfil_id: 'a', nombre: 'Oriana', monto: 5000 },
        { perfil_id: 'b', nombre: 'Nico', monto: 2000 },
        { perfil_id: 'a', nombre: 'Oriana', monto: 1000 },
      ],
    } as PlanillaCaja
    const fila = resumirPorMedio([conTrf]).filas.find((f) => f.grupo === 'Transferencias')
    expect(fila?.total).toBe(9000)
    expect(fila?.detalle.map((d) => [d.etiqueta, d.total])).toEqual([
      ['A la veterinaria', 1000],
      ['Oriana', 6000],
      ['Nico', 2000],
    ])
  })

  it('no tiene claves repetidas', () => {
    expect(CLAVES_MEDIOS.size).toBe(20)
  })
})

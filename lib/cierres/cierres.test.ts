import { describe, expect, it } from 'vitest'
import { leerArchivoMyVete, leerImporte, resumirVentas } from './archivoMyVete'
import { cajasDelDia, diasDelMes, estadoDelDia, hoyEnArgentina, moverMes } from './calendario'

// Mismo formato que el archivo real de MyVete, con datos inventados.
const ARCHIVO = [
  '﻿"Comprobante";"Cliente";"Vendedor";"Fecha";"Importe";"Estado"',
  '"100";"Pérez, Ana";"Vendedor Uno";"12/12/2026";"30000.00";"EMITIDO"',
  '"101";"Venta al paso";"Vendedor Uno";"12/12/2026";"50000.70";"EMITIDO"',
  '"102";"Gómez; Luis";"Vendedor Dos";"12/12/2026";"1000.00";"ANULADO"',
  '',
].join('\r\n')

describe('archivo de MyVete', () => {
  it('lee las ventas con su formato real', () => {
    const { ventas, errores } = leerArchivoMyVete(ARCHIVO)
    expect(errores).toEqual([])
    expect(ventas).toHaveLength(3)
    expect(ventas[0]).toEqual({
      comprobante: '100',
      cliente: 'Pérez, Ana',
      vendedor: 'Vendedor Uno',
      fecha: '2026-12-12',
      importe: 30000,
      estado: 'EMITIDO',
    })
    expect(ventas[2].cliente).toBe('Gómez; Luis')
  })

  it('resume solo las emitidas', () => {
    const r = resumirVentas(leerArchivoMyVete(ARCHIVO).ventas)
    expect(r.total).toBe(80000.7)
    expect(r.cantidad).toBe(2)
    expect(r.anuladas).toBe(1)
    expect(r.alPaso).toBe(1)
    expect(r.porVendedor).toEqual([{ vendedor: 'Vendedor Uno', total: 80000.7, cantidad: 2 }])
  })

  it('rechaza un archivo que no es de ventas', () => {
    const { ventas, errores } = leerArchivoMyVete('"Nombre";"Precio"\n"x";"1"')
    expect(ventas).toEqual([])
    expect(errores[0]).toMatch(/faltan las columnas/)
  })

  it('avisa filas con datos raros y comprobantes repetidos', () => {
    const archivo = [
      'Comprobante;Cliente;Vendedor;Fecha;Importe;Estado',
      '1;a;b;31/02/2026;10;EMITIDO',
      '2;a;b;01/02/2026;diez;EMITIDO',
      '3;a;b;01/02/2026;10;EMITIDO',
      '3;a;b;01/02/2026;10;EMITIDO',
    ].join('\n')
    const { ventas, errores } = leerArchivoMyVete(archivo)
    expect(ventas).toHaveLength(1)
    expect(errores).toHaveLength(3)
  })

  it('entiende importes con punto o con coma', () => {
    expect(leerImporte('50000.70')).toBe(50000.7)
    expect(leerImporte('50.000,70')).toBe(50000.7)
    expect(leerImporte('')).toBeNull()
  })
})

describe('calendario de cajas', () => {
  it('sabe qué cajas tiene cada día', () => {
    expect(cajasDelDia('2026-12-14', null)).toEqual(['manana', 'tarde']) // lunes
    expect(cajasDelDia('2026-12-12', null)).toEqual(['unica']) // sábado
    expect(cajasDelDia('2026-12-13', null)).toEqual([]) // domingo
    expect(cajasDelDia('2026-12-14', 'feriado')).toEqual(['unica'])
    expect(cajasDelDia('2026-12-14', 'no_trabajado')).toEqual([])
  })

  it('calcula el estado de cada día', () => {
    const hoy = '2026-12-16'
    expect(estadoDelDia('2026-12-12', hoy, null, ['unica'])).toBe('cerrado')
    expect(estadoDelDia('2026-12-13', hoy, null, [])).toBe('no_trabajado')
    expect(estadoDelDia('2026-12-14', hoy, null, ['manana'])).toBe('falta')
    expect(estadoDelDia('2026-12-15', hoy, 'no_trabajado', [])).toBe('no_trabajado')
    expect(estadoDelDia('2026-12-16', hoy, null, [])).toBe('hoy')
    expect(estadoDelDia('2026-12-17', hoy, null, [])).toBe('futuro')
    expect(estadoDelDia('2026-12-01', hoy, null, [])).toBe('sin_datos')
  })

  it('arma los días del mes y cambia de mes', () => {
    expect(diasDelMes('2026-02')).toHaveLength(28)
    expect(diasDelMes('2026-12')[0]).toBe('2026-12-01')
    expect(moverMes('2026-12', 1)).toBe('2027-01')
    expect(moverMes('2026-01', -1)).toBe('2025-12')
  })

  it('usa la fecha de Argentina', () => {
    // 02:00 UTC del 13/12 todavía es 12/12 en Argentina.
    expect(hoyEnArgentina(new Date('2026-12-13T02:00:00Z'))).toBe('2026-12-12')
  })
})

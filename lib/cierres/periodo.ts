// Qué va a pasar con cada día al cargar una semana o un mes de una vez.
// Es la misma regla que aplica la base en registrar_cierres_periodo (migración 0042):
// se muestra antes de confirmar para que se vea qué se cierra y qué no.

import type { VentaArchivo } from './archivoMyVete'
import { diaDeSemana, sumarDias, type TipoDia, type Turno } from './calendario'

export type AccionDia =
  | 'dia_completo' // lunes a viernes con ventas: una caja que cubre mañana y tarde
  | 'caja_unica' // sábado, domingo o feriado con ventas
  | 'saltear' // ya tenía alguna caja cerrada: no se toca
  | 'no_trabajado' // lunes a sábado sin ventas en el archivo
  | 'domingo' // domingo sin ventas: no pasa nada

interface PlanDia {
  fecha: string
  accion: AccionDia
  feriado: boolean
  cantidad: number
  total: number
}

export interface PlanPeriodo {
  dias: PlanDia[]
  fueraDelPeriodo: number
}

export function planificarPeriodo(
  desde: string,
  hasta: string,
  ventas: VentaArchivo[],
  cerradas: (fecha: string) => Turno[],
  tipoGuardado: (fecha: string) => TipoDia | null,
  feriados: string[]
): PlanPeriodo {
  const dias: PlanDia[] = []
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    const delDia = ventas.filter((v) => v.fecha === f)
    const emitidas = delDia.filter((v) => v.estado === 'EMITIDO')
    const yaCerrado = cerradas(f).length > 0
    const feriado = tipoGuardado(f) === 'feriado' || (!yaCerrado && feriados.includes(f))
    const dow = diaDeSemana(f)
    let accion: AccionDia
    if (yaCerrado) accion = 'saltear'
    else if (delDia.length === 0) accion = dow === 7 ? 'domingo' : 'no_trabajado'
    else accion = feriado || dow >= 6 ? 'caja_unica' : 'dia_completo'
    dias.push({
      fecha: f,
      accion,
      feriado,
      cantidad: emitidas.length,
      total: Math.round(emitidas.reduce((s, v) => s + v.importe, 0) * 100) / 100,
    })
  }
  const fueraDelPeriodo = ventas.filter((v) => v.fecha < desde || v.fecha > hasta).length
  return { dias, fueraDelPeriodo }
}

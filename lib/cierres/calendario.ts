// Reglas de cajas por día (definidas por Nacho, dic 2026):
//   lunes a viernes: caja de la mañana (9 a 14) y de la tarde (14 a 19)
//   sábado: una caja (9 a 14)
//   feriado (marcado a mano): una caja (10 a 14)
//   domingo: no se trabaja
// Cuando se carga una semana o un mes de una vez, el archivo no trae la hora: los días
// de lunes a viernes quedan con una sola caja 'dia' (día completo) que cubre las dos.

export type Turno = 'manana' | 'tarde' | 'unica' | 'dia'
export type TipoDia = 'feriado' | 'no_trabajado'

export type EstadoDia =
  | 'cerrado' // todas sus cajas cargadas
  | 'falta' // día pasado con alguna caja sin cargar
  | 'hoy' // hoy, con cajas pendientes
  | 'no_trabajado' // marcado a mano, o domingo sin cajas
  | 'futuro'
  | 'sin_datos' // antes de que se empezara a usar el cierre de caja

// Primer día que se cerró la caja con el archivo de MyVete. Los días anteriores no se
// marcan como pendientes.
export const INICIO_CIERRES = '2026-12-01'

export function diaDeSemana(fecha: string): number {
  // 1 = lunes … 7 = domingo
  const d = new Date(`${fecha}T12:00:00Z`).getUTCDay()
  return d === 0 ? 7 : d
}

export function cajasDelDia(fecha: string, tipo: TipoDia | null): Turno[] {
  if (tipo === 'no_trabajado') return []
  if (tipo === 'feriado') return ['unica']
  const dow = diaDeSemana(fecha)
  if (dow === 7) return []
  if (dow === 6) return ['unica']
  return ['manana', 'tarde']
}

export function nombreCaja(turno: Turno, fecha: string, tipo: TipoDia | null): string {
  if (turno === 'manana') return 'Caja de la mañana (9 a 14)'
  if (turno === 'tarde') return 'Caja de la tarde (14 a 19)'
  if (turno === 'dia') return 'Día completo (mañana y tarde juntas)'
  if (tipo === 'feriado') return 'Caja del feriado (10 a 14)'
  return diaDeSemana(fecha) === 6 ? 'Caja del sábado (9 a 14)' : 'Caja única'
}

// Cajas del día que todavía no se cargaron. Un día completo cubre mañana y tarde.
export function cajasPendientes(fecha: string, tipo: TipoDia | null, cerradas: Turno[]): Turno[] {
  if (cerradas.includes('dia')) return []
  return cajasDelDia(fecha, tipo).filter((t) => !cerradas.includes(t))
}

export function estadoDelDia(
  fecha: string,
  hoy: string,
  tipo: TipoDia | null,
  turnosCerrados: Turno[]
): EstadoDia {
  if (tipo === 'no_trabajado') return 'no_trabajado'
  if (fecha > hoy) return 'futuro'
  const esperadas = cajasDelDia(fecha, tipo)
  const faltan = cajasPendientes(fecha, tipo, turnosCerrados)
  if (faltan.length === 0) {
    return turnosCerrados.length > 0 || esperadas.length > 0 ? 'cerrado' : 'no_trabajado'
  }
  if (fecha < INICIO_CIERRES) return 'sin_datos'
  return fecha === hoy ? 'hoy' : 'falta'
}

export function hoyEnArgentina(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(ahora)
}

// Todos los días del mes (aaaa-mm), en orden.
export function diasDelMes(mes: string): string[] {
  const [a, m] = mes.split('-').map(Number)
  const cantidad = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return Array.from({ length: cantidad }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`)
}

export function moverMes(mes: string, delta: number): string {
  const [a, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1 + delta, 1)).toISOString().slice(0, 7)
}

// Lunes de la semana de la fecha.
export function inicioDeSemana(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - (diaDeSemana(fecha) - 1))
  return d.toISOString().slice(0, 10)
}

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

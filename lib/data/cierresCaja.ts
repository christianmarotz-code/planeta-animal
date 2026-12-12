import { createClient } from '@/lib/supabase/client'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { VentaArchivo } from '@/lib/cierres/archivoMyVete'
import type { TipoDia, Turno } from '@/lib/cierres/calendario'
import type { CierreResumen } from '@/lib/reportes/mensual'

// Tablas de la migración 0041 (todavía no están en los tipos generados de Supabase).
export interface CierreCaja {
  id: string
  fecha: string
  turno: Turno
  total: number
  cantidad_ventas: number
  cantidad_anuladas: number
  archivo_nombre: string | null
}

export interface DiaCaja {
  fecha: string
  tipo: TipoDia
}

export interface VentaMyVete {
  id: string
  comprobante: string
  cliente: string | null
  vendedor: string | null
  importe: number
  estado: string
}

function cliente(): SupabaseClient {
  return createClient() as unknown as SupabaseClient
}

// Cierres y días marcados entre dos fechas (aaaa-mm-dd, inclusive).
export async function listarCajas(
  desde: string,
  hasta: string
): Promise<{ cierres: CierreCaja[]; dias: DiaCaja[] }> {
  const supabase = cliente()
  const [cierres, dias] = await Promise.all([
    supabase
      .from('cierres_caja')
      .select('id, fecha, turno, total, cantidad_ventas, cantidad_anuladas, archivo_nombre')
      .gte('fecha', desde)
      .lte('fecha', hasta),
    supabase.from('dias_caja').select('fecha, tipo').gte('fecha', desde).lte('fecha', hasta),
  ])
  if (cierres.error) throw cierres.error
  if (dias.error) throw dias.error
  return {
    cierres: (cierres.data ?? []).map((c) => ({ ...c, total: Number(c.total) })) as CierreCaja[],
    dias: (dias.data ?? []) as DiaCaja[],
  }
}

/** Lo que suma cada cierre (para Inicio y Reportes). Sin `desde`, trae todos. */
export async function listarTotalesCierres(desde?: string): Promise<CierreResumen[]> {
  let q = cliente().from('cierres_caja').select('fecha, total, cantidad_ventas')
  if (desde) q = q.gte('fecha', desde)
  const { data, error } = await q
  if (error) throw error
  return (data ?? []).map((c) => ({ fecha: c.fecha, total: Number(c.total), cantidad_ventas: Number(c.cantidad_ventas) }))
}

export async function listarVentasDeCierre(cierreId: string): Promise<VentaMyVete[]> {
  const { data, error } = await cliente()
    .from('ventas_myvete')
    .select('id, comprobante, cliente, vendedor, importe, estado')
    .eq('cierre_id', cierreId)
    .order('comprobante')
  if (error) throw error
  return (data ?? []).map((v) => ({ ...v, importe: Number(v.importe) })) as VentaMyVete[]
}

export async function registrarCierreCaja(input: {
  fecha: string
  turno: Turno
  feriado: boolean
  archivo_nombre: string
  ventas: VentaArchivo[]
}): Promise<string> {
  const { data, error } = await cliente().rpc('registrar_cierre_caja', { payload: input })
  if (error) throw error
  return data as string
}

export async function registrarCierresPeriodo(input: {
  desde: string
  hasta: string
  feriados: string[]
  archivo_nombre: string
  ventas: VentaArchivo[]
}): Promise<{ cerrados: string[]; salteados: string[]; no_trabajados: string[] }> {
  const { data, error } = await cliente().rpc('registrar_cierres_periodo', { payload: input })
  if (error) throw error
  return data as { cerrados: string[]; salteados: string[]; no_trabajados: string[] }
}

export async function marcarDiaCaja(fecha: string, tipo: TipoDia | null): Promise<void> {
  const { error } = await cliente().rpc('marcar_dia_caja', { p_fecha: fecha, p_tipo: tipo })
  if (error) throw error
}

export async function borrarCierreCaja(id: string): Promise<void> {
  const { error } = await cliente().rpc('borrar_cierre_caja', { p_cierre_id: id })
  if (error) throw error
}

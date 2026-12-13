import { createClient } from '@/lib/supabase/client'
import type { SupabaseClient } from '@supabase/supabase-js'

// Tabla de la migración 0043 (todavía no está en los tipos generados de Supabase).
export type TurnoPlanilla = 'manana' | 'tarde' | 'unica'

export interface EntregaPlanilla {
  persona: string
  monto: number
}

export interface TransferenciaPlanilla {
  perfil_id: string
  /** Nombre del usuario al momento de cargar la planilla. */
  nombre: string
  monto: number
}

export interface PersonaCaja {
  id: string
  nombre: string
}

export interface PlanillaCaja {
  id: string
  fecha: string
  turno: TurnoPlanilla
  caja_inicial: number
  sube: number
  queda: number
  egresos: number
  /** Lo cobrado por cada medio que no es efectivo; claves de lib/cierres/medios.ts. */
  montos: Record<string, number>
  /** Transferencias recibidas a nombre de cada usuario. */
  transferencias: TransferenciaPlanilla[]
  /** Observaciones de la planilla: efectivo entregado a cada persona. */
  entregas: EntregaPlanilla[]
  notas: string | null
  created_at: string
  created_by: string | null
}

export type NuevaPlanillaInput = Omit<PlanillaCaja, 'id' | 'created_at' | 'created_by'>

function cliente(): SupabaseClient {
  return createClient() as unknown as SupabaseClient
}

// numeric llega como número o como texto según el valor: se normaliza siempre.
function normalizar(p: Record<string, unknown>): PlanillaCaja {
  const montos = Object.fromEntries(
    Object.entries((p.montos ?? {}) as Record<string, unknown>).map(([k, v]) => [k, Number(v)]),
  )
  const entregas = ((p.entregas ?? []) as EntregaPlanilla[]).map((e) => ({
    persona: e.persona,
    monto: Number(e.monto),
  }))
  const transferencias = ((p.transferencias ?? []) as TransferenciaPlanilla[]).map((t) => ({
    perfil_id: t.perfil_id,
    nombre: t.nombre,
    monto: Number(t.monto),
  }))
  return {
    ...(p as unknown as PlanillaCaja),
    transferencias,
    caja_inicial: Number(p.caja_inicial),
    sube: Number(p.sube),
    queda: Number(p.queda),
    egresos: Number(p.egresos),
    montos,
    entregas,
  }
}

/** Planillas entre dos fechas (aaaa-mm-dd, inclusive), de la más nueva a la más vieja. */
export async function listarPlanillas(filtros?: { desde?: string; hasta?: string }): Promise<PlanillaCaja[]> {
  let q = cliente().from('planillas_caja').select('*').order('fecha', { ascending: false }).order('turno')
  if (filtros?.desde) q = q.gte('fecha', filtros.desde)
  if (filtros?.hasta) q = q.lte('fecha', filtros.hasta)
  const { data, error } = await q
  if (error) throw error
  return (data ?? []).map(normalizar)
}

export async function obtenerPlanilla(id: string): Promise<PlanillaCaja | null> {
  const { data, error } = await cliente().from('planillas_caja').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data ? normalizar(data) : null
}

export async function registrarPlanilla(input: NuevaPlanillaInput): Promise<PlanillaCaja> {
  const supabase = cliente()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data, error } = await supabase
    .from('planillas_caja')
    .insert({ ...input, created_by: user?.id ?? null })
    .select()
    .single()
  if (error) {
    if (error.code === '23505') throw new Error('Ya hay una planilla cargada para ese día y turno.')
    throw error
  }
  return normalizar(data)
}

export async function borrarPlanilla(id: string): Promise<void> {
  const { error } = await cliente().from('planillas_caja').delete().eq('id', id)
  if (error) throw error
}

/** Usuarios del sistema (solo id y nombre) para elegir a quién se le hizo una transferencia. */
export async function listarPersonasCaja(): Promise<PersonaCaja[]> {
  const { data, error } = await cliente().rpc('personas_caja')
  if (error) throw error
  return (data ?? []) as PersonaCaja[]
}

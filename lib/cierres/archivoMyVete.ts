// Lee el archivo de ventas que exporta MyVete al cerrar la caja.
//
// Formato real (ejemplo del 12/12/2026): CSV separado por ";", todo entre comillas,
// fin de línea CRLF, encabezados:
//   "Comprobante";"Cliente";"Vendedor";"Fecha";"Importe";"Estado"
// Fecha dd/mm/aaaa, importe con punto decimal ("50000.70"), estado "EMITIDO",
// "Venta al paso" cuando no hay cliente. No trae hora, forma de pago ni productos.

export interface VentaArchivo {
  comprobante: string
  cliente: string
  vendedor: string
  fecha: string // aaaa-mm-dd
  importe: number
  estado: string // en mayúsculas
}

export interface ResultadoArchivo {
  ventas: VentaArchivo[]
  errores: string[]
}

const COLUMNAS = ['comprobante', 'cliente', 'vendedor', 'fecha', 'importe', 'estado'] as const

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
}

function partirLinea(linea: string, sep: string): string[] {
  const campos: string[] = []
  let actual = ''
  let entreComillas = false
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i]
    if (entreComillas) {
      if (c === '"' && linea[i + 1] === '"') {
        actual += '"'
        i++
      } else if (c === '"') {
        entreComillas = false
      } else {
        actual += c
      }
    } else if (c === '"') {
      entreComillas = true
    } else if (c === sep) {
      campos.push(actual)
      actual = ''
    } else {
      actual += c
    }
  }
  campos.push(actual)
  return campos.map((c) => c.trim())
}

function esFechaValida(iso: string): boolean {
  const d = new Date(`${iso}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso
}

function leerFecha(texto: string): string | null {
  const t = texto.trim()
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t)
  if (m) {
    const [, d, mes, a] = m
    const iso = `${a}-${mes.padStart(2, '0')}-${d.padStart(2, '0')}`
    return esFechaValida(iso) ? iso : null
  }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t)
  if (m) return esFechaValida(t) ? t : null
  return null
}

export function leerImporte(texto: string): number | null {
  let t = texto.replace(/[$\s]/g, '')
  if (t === '') return null
  // "50.000,70" (formato argentino) → "50000.70"; "50000.70" queda igual.
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null
  return Number(t)
}

export function leerArchivoMyVete(contenido: string): ResultadoArchivo {
  const errores: string[] = []
  const lineas = contenido
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')

  if (lineas.length === 0) return { ventas: [], errores: ['El archivo está vacío.'] }

  const encabezado = lineas[0]
  const sep = [';', '\t', ','].find((s) => encabezado.includes(s)) ?? ';'
  const titulos = partirLinea(encabezado, sep).map(normalizar)
  const posicion = Object.fromEntries(COLUMNAS.map((c) => [c, titulos.indexOf(c)])) as Record<
    (typeof COLUMNAS)[number],
    number
  >
  const faltan = COLUMNAS.filter((c) => posicion[c] === -1)
  if (faltan.length > 0) {
    return {
      ventas: [],
      errores: [`No parece el archivo de ventas de MyVete: faltan las columnas ${faltan.join(', ')}.`],
    }
  }

  const ventas: VentaArchivo[] = []
  const vistos = new Set<string>()
  lineas.slice(1).forEach((linea, i) => {
    const fila = i + 2
    const campos = partirLinea(linea, sep)
    const comprobante = campos[posicion.comprobante] ?? ''
    const fecha = leerFecha(campos[posicion.fecha] ?? '')
    const importe = leerImporte(campos[posicion.importe] ?? '')
    if (!comprobante) return void errores.push(`Fila ${fila}: no tiene número de comprobante.`)
    if (!fecha) return void errores.push(`Fila ${fila}: la fecha no se entiende.`)
    if (importe === null) return void errores.push(`Fila ${fila}: el importe no se entiende.`)
    if (vistos.has(comprobante)) {
      return void errores.push(`Fila ${fila}: el comprobante ${comprobante} está repetido.`)
    }
    vistos.add(comprobante)
    ventas.push({
      comprobante,
      cliente: campos[posicion.cliente] ?? '',
      vendedor: campos[posicion.vendedor] ?? '',
      fecha,
      importe,
      estado: (campos[posicion.estado] ?? '').toUpperCase(),
    })
  })

  if (ventas.length === 0 && errores.length === 0) errores.push('El archivo no tiene ventas.')
  return { ventas, errores }
}

export interface ResumenArchivo {
  total: number
  cantidad: number
  anuladas: number
  alPaso: number
  porVendedor: { vendedor: string; total: number; cantidad: number }[]
}

const redondear = (n: number) => Math.round(n * 100) / 100

export function resumirVentas(ventas: VentaArchivo[]): ResumenArchivo {
  const validas = ventas.filter((v) => v.estado === 'EMITIDO')
  const porVendedor = new Map<string, { total: number; cantidad: number }>()
  for (const v of validas) {
    const clave = v.vendedor || 'Sin vendedor'
    const actual = porVendedor.get(clave) ?? { total: 0, cantidad: 0 }
    actual.total += v.importe
    actual.cantidad += 1
    porVendedor.set(clave, actual)
  }
  return {
    total: redondear(validas.reduce((s, v) => s + v.importe, 0)),
    cantidad: validas.length,
    anuladas: ventas.length - validas.length,
    alPaso: validas.filter((v) => normalizar(v.cliente) === 'venta al paso').length,
    porVendedor: [...porVendedor.entries()]
      .map(([vendedor, d]) => ({ vendedor, total: redondear(d.total), cantidad: d.cantidad }))
      .sort((a, b) => b.total - a.total),
  }
}

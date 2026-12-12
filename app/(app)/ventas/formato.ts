// $1.224.300,70 si tiene centavos; $30.000 si es redondo.
export function pesos(n: number): string {
  const centavos = Math.round(n * 100)
  const decimales = centavos % 100 === 0 ? 0 : 2
  const texto = (centavos / 100).toLocaleString('es-AR', {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  })
  return `$${texto}`
}

export function fechaCorta(fecha: string): string {
  const [a, m, d] = fecha.split('-')
  return `${d}/${m}/${a}`
}

export function fechaLarga(fecha: string): string {
  const texto = new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

export function nombreMes(mes: string): string {
  const texto = new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('es-AR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

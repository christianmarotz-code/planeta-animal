import { calcularCostoRealUnitario } from '@/lib/calc/costoReal'
import { formatearMonto } from '@/lib/calc/factura'
import type { FacturaCompra, ItemFactura, Producto, Proveedor } from '@/types/database'

const TH = 'px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint whitespace-nowrap'
const TH_NUM = `${TH} text-right`
const TD_NUM = 'mono whitespace-nowrap px-3 py-3 text-right'

export function TablaItemsFactura({
  factura,
  items,
  proveedor,
  productosPorId,
  esAdmin,
  tieneDetalleInteligente,
}: {
  factura: FacturaCompra
  items: ItemFactura[]
  proveedor: Proveedor | null
  productosPorId: Map<string, Producto>
  esAdmin: boolean
  tieneDetalleInteligente: boolean
}) {
  const filas = items.map((item) => {
    const costoReal = proveedor
      ? calcularCostoRealUnitario(item.costo_unitario, item.alicuota_iva, {
          aplicaIibb: proveedor.aplica_iibb,
          tasaIibb: proveedor.tasa_iibb,
          aplicaPercIva: proveedor.aplica_perc_iva,
          tasaPercIva: proveedor.tasa_perc_iva,
          descuentoProntoPago:
            factura.pronto_pago.length > 0 ? factura.pronto_pago_elegido : proveedor.descuento_pronto_pago,
        })
      : null
    const nombre = (item.producto_id && productosPorId.get(item.producto_id)?.nombre) || item.descripcion_original
    const bonif = item.bonificaciones?.length ? item.bonificaciones.map((b) => `${b}%`).join(' + ') : '—'
    return { item, costoReal, nombre, bonif }
  })

  const conDetalle = esAdmin && tieneDetalleInteligente

  return (
    <>
      {/* Celular: una tarjeta por producto, sin columnas cortadas */}
      <div className="flex flex-col gap-3 md:hidden">
        {filas.map(({ item, costoReal, nombre, bonif }) => (
          <div key={item.id} className="card rise p-4">
            <p className="font-semibold text-ink">
              {nombre}
              {item.es_regalo && <span className="chip ml-2">REGALO</span>}
            </p>
            {item.codigo_proveedor && (
              <p className="mono text-xs text-ink-faint">Cód. {item.codigo_proveedor}</p>
            )}
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <Dato etiqueta="Cantidad" valor={String(item.cantidad)} />
              {conDetalle && (
                <>
                  <Dato
                    etiqueta="Precio lista"
                    valor={item.precio_lista !== null ? formatearMonto(item.precio_lista) : '—'}
                  />
                  <Dato etiqueta="Bonificación" valor={bonif} />
                </>
              )}
              {esAdmin && (
                <>
                  <Dato etiqueta="Costo neto" valor={formatearMonto(item.costo_unitario)} />
                  <Dato
                    etiqueta="Costo real (con imp.)"
                    valor={costoReal !== null ? formatearMonto(costoReal) : '—'}
                    destacado
                  />
                  <Dato etiqueta="Subtotal" valor={formatearMonto(item.subtotal)} />
                  {tieneDetalleInteligente && (
                    <Dato
                      etiqueta="Total línea"
                      valor={item.total_linea !== null ? formatearMonto(item.total_linea) : '—'}
                      destacado
                    />
                  )}
                </>
              )}
            </dl>
          </div>
        ))}
      </div>

      {/* PC y tablet: tabla completa */}
      <div className="card rise hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b-2 border-line-strong text-left">
              <th className={TH}>Producto</th>
              <th className={TH_NUM}>Cant.</th>
              {conDetalle && (
                <>
                  <th className={TH_NUM}>Precio lista</th>
                  <th className={TH_NUM}>Bonif.</th>
                </>
              )}
              {esAdmin && (
                <>
                  <th className={TH_NUM}>Costo neto</th>
                  <th className={TH_NUM}>Costo real (con imp.)</th>
                  <th className={TH_NUM}>Subtotal</th>
                  {tieneDetalleInteligente && <th className={TH_NUM}>Total línea</th>}
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {filas.map(({ item, costoReal, nombre, bonif }) => (
              <tr key={item.id} className="border-b border-line last:border-0">
                <td className="min-w-[180px] px-3 py-3 text-ink">
                  {nombre}
                  {item.es_regalo && <span className="chip ml-2">REGALO</span>}
                  {item.codigo_proveedor && (
                    <span className="mono block text-xs text-ink-faint">Cód. {item.codigo_proveedor}</span>
                  )}
                </td>
                <td className={`${TD_NUM} text-ink`}>{item.cantidad}</td>
                {conDetalle && (
                  <>
                    <td className={`${TD_NUM} text-ink-soft`}>
                      {item.precio_lista !== null ? formatearMonto(item.precio_lista) : '—'}
                    </td>
                    <td className={`${TD_NUM} text-ink-soft`}>{bonif}</td>
                  </>
                )}
                {esAdmin && (
                  <>
                    <td className={`${TD_NUM} text-ink-soft`}>{formatearMonto(item.costo_unitario)}</td>
                    <td className={`${TD_NUM} font-semibold text-ink`}>
                      {costoReal !== null ? formatearMonto(costoReal) : '—'}
                    </td>
                    <td className={`${TD_NUM} text-ink`}>{formatearMonto(item.subtotal)}</td>
                    {tieneDetalleInteligente && (
                      <td className={`${TD_NUM} font-semibold text-ink`}>
                        {item.total_linea !== null ? formatearMonto(item.total_linea) : '—'}
                      </td>
                    )}
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {esAdmin &&
        proveedor &&
        (proveedor.aplica_iibb || proveedor.aplica_perc_iva || proveedor.descuento_pronto_pago > 0) && (
          <p className="text-xs text-ink-faint rise">
            Costo real = costo neto × (1 + IVA
            {proveedor.aplica_iibb && ` + II.BB. ${proveedor.tasa_iibb}%`}
            {proveedor.aplica_perc_iva && ` + Perc. IVA ${proveedor.tasa_perc_iva}%`}) ×{' '}
            {proveedor.descuento_pronto_pago > 0
              ? `(1 − ${proveedor.descuento_pronto_pago}% dto. pronto pago)`
              : '1'}{' '}
            — configurado en la ficha de {proveedor.nombre}.
          </p>
        )}
    </>
  )
}

function Dato({ etiqueta, valor, destacado }: { etiqueta: string; valor: string; destacado?: boolean }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-[0.08em] text-ink-faint">{etiqueta}</dt>
      <dd className={`mono ${destacado ? 'font-semibold text-ink' : 'text-ink-soft'}`}>{valor}</dd>
    </div>
  )
}

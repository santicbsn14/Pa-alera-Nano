// src/components/carrito/ModalCarrito.tsx
import { useEffect, useRef, useState } from 'react'
import { useCarrito } from '../../context/CarritoContext'
import { config, ES_MINORISTA, SIMULAR_PEDIDO } from '../../config/canal'
import './ModalCarrito.css'

const WHATSAPP = config.whatsapp
const WEB_URL = config.webUrl
const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? 'https://nano-server-avac.onrender.com'
const MINIMO_COMPRA = config.minimoCompra
const INTENTOS_MAX = 3
const ESPERAS_REINTENTO = [1000, 3000]
const TIMEOUT_INTENTO = 15000

// El server valida idPedido con /^[a-zA-Z0-9-]{8,64}$/
function generarIdPedido(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  // randomUUID no existe en contextos no seguros (ej. dev por IP de la red)
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

const esperar = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type ResultadoIntento =
  | { ok: true; pedidoId: string }
  | { ok: false; reintentable: boolean }

async function intentarEnvio(payload: Record<string, unknown>): Promise<ResultadoIntento> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_INTENTO)
  try {
    const response = await fetch(`${SERVER_URL}/pedido`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    // 4xx: el server rechazó el pedido, reintentar no lo va a cambiar
    if (response.status >= 400 && response.status < 500) {
      console.error('Pedido rechazado por el server:', response.status)
      return { ok: false, reintentable: false }
    }
    const data = await response.json()
    if (response.ok && data.ok && data.pedidoId) return { ok: true, pedidoId: data.pedidoId }
    return { ok: false, reintentable: true }
  } catch (err) {
    // timeout/abort, error de red o respuesta que no es JSON
    console.error('Error guardando pedido:', err)
    return { ok: false, reintentable: true }
  } finally {
    clearTimeout(timer)
  }
}

interface DatosEnvio {
  nombre: string
  telefono: string
  ciudad: string
  direccion: string
  fecha: string
  turno: 'mañana' | 'tarde' | ''
  envio: 'viacargo' | 'elsalvador' | 'davidromano' | 'personal' | 'uber' | ''
  aclaracion: string
}

// En minorista el envío es siempre por Uber y no hay fecha de retiro
const datosIniciales: DatosEnvio = {
  nombre: '',
  telefono: '',
  ciudad: '',
  direccion: '',
  fecha: '',
  turno: '',
  envio: ES_MINORISTA ? 'uber' : '',
  aclaracion: '',
}

const CLAVE_PEDIDO_DEMO = 'nanoya_pedido_demo'
const ESPERA_SIMULACION = 600

// numeroPedido de ejemplo: 8 caracteres en mayúscula
function generarNumeroDemo(): string {
  return Math.random().toString(36).slice(2, 10).toUpperCase().padEnd(8, '0')
}

const ENVIOS: { value: DatosEnvio['envio']; label: string }[] = [
  { value: 'viacargo', label: 'Via Cargo' },
  { value: 'elsalvador', label: 'Comisiones El Salvador' },
  { value: 'davidromano', label: 'David Romano Comisión' },
  { value: 'personal', label: 'Lo retiro personalmente' },
]

function armarMensaje(
  items: ReturnType<typeof useCarrito>['items'],
  datos: DatosEnvio,
  pedidoId: string | null
): string {
  const lineas = items.map((i) => {
    const talle = i.producto.talle && i.producto.talle !== 'unico' ? ` ${i.producto.talle}` : ''
    const tallesCombo = i.tallesCombo
      ? ` [${i.tallesCombo.map((t) => `${t.producto}: ${t.talle}`).join(' / ')}]`
      : ''
    const presentacion = i.producto.presentacion ? ` (${i.producto.presentacion})` : ''
    const codBarra = i.producto.descripcion ? ` | CB: ${i.producto.descripcion}` : ''
    const subtotal = (i.producto.precio * i.cantidad).toLocaleString('es-AR')
    return `• ${i.producto.nombre}${talle}${tallesCombo}${presentacion} x${i.cantidad} — $${subtotal}${codBarra}`
  })

  const total = items
    .reduce((acc, i) => acc + i.producto.precio * i.cantidad, 0)
    .toLocaleString('es-AR')

  if (ES_MINORISTA) {
    return [
      'Hola! Te hago el siguiente pedido en NanoYA:',
      '',
      `Nombre: ${datos.nombre}`,
      `Teléfono: ${datos.telefono}`,
      `Ciudad: ${datos.ciudad}`,
      `Dirección: ${datos.direccion}`,
      'Envío: Uber (costo a coordinar)',
      ...(datos.aclaracion ? [`Aclaración: ${datos.aclaracion}`] : []),
      '',
      SIMULAR_PEDIDO
        ? '🧪 PEDIDO DE PRUEBA (maqueta) — no despachar'
        : pedidoId
          ? `🔗 Ver comprobante: ${WEB_URL}/comprobante?id=${pedidoId}`
          : '⚠️ PEDIDO NO REGISTRADO EN EL SISTEMA — cargar manualmente',
      '',
      '——————————————',
      '',
      ...lineas,
      '',
      `Total estimado: $${total}`,
      '',
      'Quedo a la espera, gracias!',
    ].join('\n')
  }

  const envioLabel = ENVIOS.find((e) => e.value === datos.envio)?.label ?? datos.envio

  return [
    'Hola! Te hago el siguiente pedido:',
    '',
    `Nombre: ${datos.nombre}`,
    `Teléfono: ${datos.telefono}`,
    `Ciudad: ${datos.ciudad}`,
    `Dirección: ${datos.direccion}`,
    `Fecha de retiro: ${datos.fecha}`,
    `Turno: ${datos.turno === 'mañana' ? 'Mañana' : 'Tarde'}`,
    `Envío: ${envioLabel}`,
    ...(datos.aclaracion ? [`Aclaración: ${datos.aclaracion}`] : []),
    '',
    pedidoId
      ? `🔗 Ver comprobante: ${WEB_URL}/comprobante?id=${pedidoId}`
      : '⚠️ PEDIDO NO REGISTRADO EN EL SISTEMA — cargar manualmente',
    '',
    '——————————————',
    '',
    ...lineas,
    '',
    `Total estimado: $${total}`,
    '',
    'Quedo a la espera, gracias!',
  ].join('\n')
}

export default function ModalCarrito() {
  const { items, abierto, cerrarCarrito, quitar, cambiarCantidad, vaciar } = useCarrito()
  const [paso, setPaso] = useState<'carrito' | 'checkout' | 'listo' | 'error'>('carrito')
  const [datos, setDatos] = useState<DatosEnvio>(datosIniciales)
  const [errores, setErrores] = useState<Partial<Record<keyof DatosEnvio, string>>>({})
  const [enviando, setEnviando] = useState(false)
  const [intento, setIntento] = useState(1)
  const [urlWhatsapp, setUrlWhatsapp] = useState('')
  const [confirmandoVaciar, setConfirmandoVaciar] = useState(false)
  // Mismo idPedido en todos los reintentos del intento actual: el server no duplica
  const idPedidoRef = useRef<string | null>(null)
  // Solo SIMULAR_PEDIDO: identifica la simulación en curso para descartarla si se cierra el modal
  const simulacionRef = useRef<object | null>(null)

  const total = items.reduce((acc, i) => acc + i.producto.precio * i.cantidad, 0)
  const minimoAlcanzado = total >= MINIMO_COMPRA
  const faltaParaMinimo = MINIMO_COMPRA - total

  useEffect(() => {
    document.body.style.overflow = abierto ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [abierto])

  useEffect(() => {
    if (!abierto) {
      setPaso('carrito')
      setDatos(datosIniciales)
      setErrores({})
      setEnviando(false)
      setIntento(1)
      setUrlWhatsapp('')
      setConfirmandoVaciar(false)
      idPedidoRef.current = null
      simulacionRef.current = null
    }
  }, [abierto])

  useEffect(() => {
    if (!confirmandoVaciar) return
    const timer = setTimeout(() => setConfirmandoVaciar(false), 4000)
    return () => clearTimeout(timer)
  }, [confirmandoVaciar])

  if (!abierto) return null

  const actualizar = (key: keyof DatosEnvio, value: string) => {
    setDatos((prev) => ({ ...prev, [key]: value }))
    setErrores((prev) => ({ ...prev, [key]: '' }))
  }

  const validar = (): boolean => {
    const nuevosErrores: Partial<Record<keyof DatosEnvio, string>> = {}
    if (!datos.nombre.trim()) nuevosErrores.nombre = 'Ingresá tu nombre'
    if (!datos.telefono.trim()) nuevosErrores.telefono = 'Ingresá tu teléfono'
    if (ES_MINORISTA) {
      if (!config.zonasEnvio.includes(datos.ciudad)) nuevosErrores.ciudad = 'Elegí tu ciudad'
      if (!datos.direccion.trim()) nuevosErrores.direccion = 'Ingresá tu dirección'
      setErrores(nuevosErrores)
      return Object.keys(nuevosErrores).length === 0
    }
    if (!datos.ciudad.trim()) nuevosErrores.ciudad = 'Ingresá tu ciudad'
    if (!datos.direccion.trim()) nuevosErrores.direccion = 'Ingresá tu dirección'
    if (!datos.fecha) nuevosErrores.fecha = 'Seleccioná una fecha'
    if (!datos.envio) nuevosErrores.envio = 'Seleccioná cómo llega tu pedido'
    setErrores(nuevosErrores)
    return Object.keys(nuevosErrores).length === 0
  }

  // Devuelve el pedidoId si se registró, o null si falló tras los reintentos
  const enviarPedido = async (payload: { idPedido: string } & Record<string, unknown>): Promise<string | null> => {
    for (let n = 1; n <= INTENTOS_MAX; n++) {
      // Se cerró el modal mientras se enviaba: no seguir reintentando
      if (idPedidoRef.current !== payload.idPedido) return null
      setIntento(n)
      const resultado = await intentarEnvio(payload)
      if (resultado.ok) return resultado.pedidoId
      if (!resultado.reintentable || n === INTENTOS_MAX) return null
      await esperar(ESPERAS_REINTENTO[n - 1])
    }
    return null
  }

  // NanoYA sin VITE_PEDIDOS_REALES (SIMULAR_PEDIDO): no se llama a enviarPedido ni se hace ningún fetch.
  // Se arma un pedido de ejemplo con la forma de GET /pedido/:id para el comprobante demo.
  const simularPedido = async () => {
    const token = {}
    simulacionRef.current = token
    setEnviando(true)

    const pedidoDemo = {
      _id: 'demo',
      numeroPedido: generarNumeroDemo(),
      fecha: new Date().toISOString(),
      nombre: datos.nombre,
      telefono: datos.telefono,
      ciudad: datos.ciudad,
      direccion: datos.direccion,
      fecha_retiro: '',
      turno: '',
      envio: 'uber',
      aclaracion: datos.aclaracion,
      items: items.map((i) => ({
        nombre: i.producto.nombre,
        talle: i.producto.talle,
        presentacion: i.producto.presentacion,
        descripcion: i.producto.descripcion,
        precio: i.producto.precio,
        cantidad: i.cantidad,
      })),
      total,
    }
    try {
      sessionStorage.setItem(CLAVE_PEDIDO_DEMO, JSON.stringify(pedidoDemo))
    } catch (err) {
      console.error('No se pudo guardar el pedido de ejemplo:', err)
    }

    await esperar(ESPERA_SIMULACION)
    // Se cerró el modal mientras "procesaba": descartar
    if (simulacionRef.current !== token) return
    simulacionRef.current = null
    setEnviando(false)

    const mensaje = armarMensaje(items, datos, 'demo')
    setUrlWhatsapp(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje)}`)
    setPaso('listo')
  }

  const procesarPedido = async () => {
    if (!validar()) return
    if (SIMULAR_PEDIDO) return simularPedido()
    if (!idPedidoRef.current) idPedidoRef.current = generarIdPedido()
    const idPedido = idPedidoRef.current
    setEnviando(true)

    const pedidoId = await enviarPedido({
      idPedido,
      nombre: datos.nombre,
      telefono: datos.telefono,
      ciudad: datos.ciudad,
      direccion: datos.direccion,
      fecha_retiro: datos.fecha,
      turno: datos.turno,
      envio: datos.envio,
      aclaracion: datos.aclaracion,
      // Solo NanoYA manda canal; sin canal el server guarda 'mayorista' (payload mayorista intacto)
      ...(ES_MINORISTA ? { canal: 'minorista' } : {}),
      items: items.map((i) => ({
        nombre: i.producto.nombre,
        talle: i.producto.talle,
        tallesCombo: (i.tallesCombo ?? []).map((t) => ({
          _key: Math.random().toString(36).substring(2, 9),
          producto: t.producto,
          talle: t.talle,
        })),
        productosInternos: (i.producto.productosInternos ?? []).map((p) => ({
          _key: Math.random().toString(36).substring(2, 9),
          nombre: p.nombre,
          descripcionCorta: p.descripcionCorta ?? '',
        })),
        presentacion: i.producto.presentacion,
        descripcion: i.producto.descripcion,
        precio: i.producto.precio,
        cantidad: i.cantidad,
      })),
      total,
    })

    // Se cerró el modal mientras se enviaba: descartar la respuesta de este intento
    if (idPedidoRef.current !== idPedido) return
    setEnviando(false)

    if (pedidoId) {
      idPedidoRef.current = null
      const mensaje = armarMensaje(items, datos, pedidoId)
      setUrlWhatsapp(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje)}`)
      setPaso('listo')
    } else {
      // Nunca pasar a 'listo' sin pedidoId. El carrito no se vacía acá.
      const mensaje = armarMensaje(items, datos, null)
      setUrlWhatsapp(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje)}`)
      setPaso('error')
    }
  }

  const textoEnviando = intento > 1 ? `Reintentando (${intento}/${INTENTOS_MAX})...` : 'Procesando...'

  return (
    <div className="modal-overlay" onClick={cerrarCarrito}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>

        {/* Header */}
        <div className="modal__header">
          <div className="modal__titulo">
            {paso === 'checkout' && (
              <button className="modal__back" onClick={() => setPaso('carrito')} aria-label="Volver">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 12H5M12 5l-7 7 7 7" />
                </svg>
              </button>
            )}
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 001.99 1.61h9.72a2 2 0 001.99-1.61L23 6H6" />
            </svg>
            <h2>
              {paso === 'carrito' ? 'Tu pedido' : paso === 'checkout' ? 'Datos de envío' : paso === 'error' ? 'Algo salió mal' : '¡Pedido listo!'}
            </h2>
            {paso === 'carrito' && items.length > 0 && (
              <span className="modal__count">{items.reduce((a, i) => a + i.cantidad, 0)}</span>
            )}
          </div>
          <button className="modal__close" onClick={cerrarCarrito} aria-label="Cerrar">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* ── PASO 1: Carrito ── */}
        {paso === 'carrito' && (
          <>
            {items.length === 0 ? (
              <div className="modal__empty">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" />
                  <path d="M1 1h4l2.68 13.39a2 2 0 001.99 1.61h9.72a2 2 0 001.99-1.61L23 6H6" />
                </svg>
                <p>Tu pedido está vacío</p>
                <span>{ES_MINORISTA ? 'Agregá productos desde el catálogo' : 'Agregá productos desde Pedidos Nano'}</span>
                <button className="btn-primary modal__empty-btn" onClick={cerrarCarrito}>
                  {ES_MINORISTA ? 'Ver productos' : 'Ir a Pedidos Nano'}
                </button>
              </div>
            ) : (
              <>
                <div className="modal__items">
                  {items.map((item) => {
                    const talle = item.producto.talle && item.producto.talle !== 'unico' ? ` · ${item.producto.talle}` : ''
                    return (
                      <div key={item.itemId} className="modal__item">
                        <div className="modal__item-info">
                          <p className="modal__item-nombre">
                            {item.producto.nombre}{talle}
                            {item.producto.descuento && item.producto.descuento > 0 && (
                              <span className="modal__item-descuento">-{item.producto.descuento}%</span>
                            )}
                          </p>
                          {item.producto.presentacion && (
                            <p className="modal__item-presentacion">{item.producto.presentacion}</p>
                          )}
                          {item.tallesCombo && (
                            <p className="modal__item-presentacion">
                              {item.tallesCombo.map((t) => `${t.producto}: ${t.talle}`).join(' / ')}
                            </p>
                          )}
                          <p className="modal__item-precio">${item.producto.precio.toLocaleString('es-AR')} c/u</p>
                        </div>
                        <div className="modal__item-controles">
                          <div className="modal__cantidad">
                            <button onClick={() => cambiarCantidad(item.itemId, item.cantidad - 1)} disabled={item.cantidad === 1} aria-label="Restar">−</button>
                            <span>{item.cantidad}</span>
                            <button onClick={() => cambiarCantidad(item.itemId, item.cantidad + 1)} aria-label="Sumar">+</button>
                          </div>
                          <p className="modal__item-subtotal">${(item.producto.precio * item.cantidad).toLocaleString('es-AR')}</p>
                          <button className="modal__item-quitar" onClick={() => quitar(item.itemId)} aria-label="Quitar producto">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M18 6 6 18M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="modal__footer">
                  <div className="modal__total">
                    <span>Total estimado</span>
                    <span className="modal__total-valor">${total.toLocaleString('es-AR')}</span>
                  </div>
                  {!minimoAlcanzado && (
                    <div className="modal__minimo">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                      </svg>
                      <span>Te faltan <strong>${faltaParaMinimo.toLocaleString('es-AR')}</strong> para alcanzar el mínimo de compra de <strong>${MINIMO_COMPRA.toLocaleString('es-AR')}</strong></span>
                    </div>
                  )}
                  <button className="modal__pedido-btn" onClick={() => setPaso('checkout')} disabled={!minimoAlcanzado}>
                    Continuar con el pedido
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12h14M12 5l7 7-7 7" />
                    </svg>
                  </button>
                  {confirmandoVaciar ? (
                    <div className="modal__vaciar-confirm">
                      <span>¿Vaciar todo el pedido?</span>
                      <div className="modal__vaciar-acciones">
                        <button className="modal__vaciar-no" onClick={() => setConfirmandoVaciar(false)}>Cancelar</button>
                        <button className="modal__vaciar-si" onClick={() => { vaciar(); setConfirmandoVaciar(false) }}>Sí, vaciar</button>
                      </div>
                    </div>
                  ) : (
                    <button className="modal__vaciar" onClick={() => setConfirmandoVaciar(true)}>Vaciar pedido</button>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {/* ── PASO 2: Checkout (minorista) ── */}
        {paso === 'checkout' && ES_MINORISTA && (
          <>
            <div className="modal__form">
              <div className="modal__field">
                <label className="modal__label">Nombre y apellido *</label>
                <input type="text" className={`modal__input ${errores.nombre ? 'modal__input--error' : ''}`} placeholder="Ej: Juan Pérez" value={datos.nombre} onChange={(e) => actualizar('nombre', e.target.value)} />
                {errores.nombre && <span className="modal__error">{errores.nombre}</span>}
              </div>
              <div className="modal__field">
                <label className="modal__label">Teléfono *</label>
                <input type="tel" className={`modal__input ${errores.telefono ? 'modal__input--error' : ''}`} placeholder="Ej: 3412479055" value={datos.telefono} onChange={(e) => actualizar('telefono', e.target.value)} />
                {errores.telefono && <span className="modal__error">{errores.telefono}</span>}
              </div>
              <div className="modal__field">
                <label className="modal__label">Ciudad *</label>
                <select className={`modal__input modal__select ${errores.ciudad ? 'modal__input--error' : ''}`} value={datos.ciudad} onChange={(e) => actualizar('ciudad', e.target.value)}>
                  <option value="">Elegí tu ciudad</option>
                  {config.zonasEnvio.map((zona) => (
                    <option key={zona} value={zona}>{zona}</option>
                  ))}
                </select>
                {errores.ciudad && <span className="modal__error">{errores.ciudad}</span>}
              </div>
              <div className="modal__field">
                <label className="modal__label">Dirección *</label>
                <input type="text" className={`modal__input ${errores.direccion ? 'modal__input--error' : ''}`} placeholder="Ej: Mitre 1234, depto 2B" value={datos.direccion} onChange={(e) => actualizar('direccion', e.target.value)} />
                {errores.direccion && <span className="modal__error">{errores.direccion}</span>}
              </div>
              <div className="modal__envio-uber">
                <span className="modal__envio-uber-icono" aria-hidden="true">🛵</span>
                <div>
                  <p>
                    <strong>Envío por Uber</strong> a tu domicilio. El costo del envío se abona aparte: te lo pasamos por WhatsApp al confirmar. Despachamos de lunes a sábados en nuestro horario de atención.
                  </p>
                  <p className="modal__envio-uber-horario">{config.horarios}</p>
                </div>
              </div>
              <div className="modal__field">
                <label className="modal__label">Aclaración <span className="modal__opcional">(opcional)</span></label>
                <textarea className="modal__textarea" placeholder="Ej: timbre, entre calles, horario en que estás" value={datos.aclaracion} onChange={(e) => actualizar('aclaracion', e.target.value)} rows={3} />
              </div>
            </div>

            <div className="modal__footer">
              <div className="modal__total">
                <span>Total estimado</span>
                <span className="modal__total-valor">${total.toLocaleString('es-AR')}</span>
              </div>
              <button className="modal__pedido-btn" onClick={procesarPedido} disabled={enviando}>
                {enviando ? textoEnviando : 'Confirmar pedido'}
              </button>
            </div>
          </>
        )}

        {/* ── PASO 2: Checkout ── */}
        {paso === 'checkout' && !ES_MINORISTA && (
          <>
            <div className="modal__form">
              <div className="modal__field">
                <label className="modal__label">Nombre y apellido *</label>
                <input type="text" className={`modal__input ${errores.nombre ? 'modal__input--error' : ''}`} placeholder="Ej: Juan Pérez" value={datos.nombre} onChange={(e) => actualizar('nombre', e.target.value)} />
                {errores.nombre && <span className="modal__error">{errores.nombre}</span>}
              </div>
              <div className="modal__field">
                <label className="modal__label">Teléfono *</label>
                <input type="tel" className={`modal__input ${errores.telefono ? 'modal__input--error' : ''}`} placeholder="Ej: 3412479055" value={datos.telefono} onChange={(e) => actualizar('telefono', e.target.value)} />
                {errores.telefono && <span className="modal__error">{errores.telefono}</span>}
              </div>
              <div className="modal__field">
                <label className="modal__label">Ciudad *</label>
                <input type="text" className={`modal__input ${errores.ciudad ? 'modal__input--error' : ''}`} placeholder="Ej: Rosario, Santa Fe" value={datos.ciudad} onChange={(e) => actualizar('ciudad', e.target.value)} />
                {errores.ciudad && <span className="modal__error">{errores.ciudad}</span>}
              </div>
              <div className="modal__field">
                <label className="modal__label">Dirección *</label>
                <input type="text" className={`modal__input ${errores.direccion ? 'modal__input--error' : ''}`} placeholder="Ej: Mitre 1234" value={datos.direccion} onChange={(e) => actualizar('direccion', e.target.value)} />
                {errores.direccion && <span className="modal__error">{errores.direccion}</span>}
              </div>
              <div className="modal__field">
                <label className="modal__label">Fecha de pedido *</label>
                <input
                  type="date"
                  className={`modal__input ${errores.fecha ? 'modal__input--error' : ''}`}
                  value={datos.fecha}
                  onChange={(e) => actualizar('fecha', e.target.value)}
                  min={new Date().toISOString().split('T')[0]}
                />
                {errores.fecha && <span className="modal__error">{errores.fecha}</span>}
              </div>
              <div className="modal__field">
                <label className="modal__label">¿Cómo llega el pedido? *</label>
                <div className="modal__opciones modal__opciones--col">
                  {ENVIOS.map((e) => (
                    <button key={e.value} className={`modal__opcion ${datos.envio === e.value ? 'modal__opcion--active' : ''}`} onClick={() => actualizar('envio', e.value ?? '')}>
                      {e.label}
                    </button>
                  ))}
                </div>
                {errores.envio && <span className="modal__error">{errores.envio}</span>}
              </div>
              <div className="modal__field">
                <label className="modal__label">Aclaración <span className="modal__opcional">(opcional)</span></label>
                <textarea className="modal__textarea" placeholder="Ej: Embalarlo, lo retirá tal..." value={datos.aclaracion} onChange={(e) => actualizar('aclaracion', e.target.value)} rows={3} />
              </div>
            </div>

            <div className="modal__footer">
              <div className="modal__total">
                <span>Total estimado</span>
                <span className="modal__total-valor">${total.toLocaleString('es-AR')}</span>
              </div>
              <button className="modal__pedido-btn" onClick={procesarPedido} disabled={enviando}>
                {enviando ? textoEnviando : 'Confirmar pedido'}
              </button>
            </div>
          </>
        )}

        {/* ── PASO 3: Listo ── */}
        {paso === 'listo' && (
          <div className="modal__listo">
            <div className="modal__listo-icono">✅</div>
            <h3>¡Tu pedido está listo!</h3>
            <p>Apretá el botón para enviarlo por WhatsApp.</p>
            <a
              href={urlWhatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="modal__wsp-btn"
              onClick={() => { vaciar(); cerrarCarrito() }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                <path d="M12 0C5.373 0 0 5.373 0 12c0 2.124.556 4.118 1.528 5.845L.057 23.535a.75.75 0 00.916.919l5.764-1.463A11.945 11.945 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 22c-1.9 0-3.68-.513-5.208-1.408l-.372-.22-3.862.981.999-3.778-.242-.389A9.956 9.956 0 012 12C2 6.477 6.477 2 12 2s10 4.477 10 10-4.477 10-10 10z" />
              </svg>
              Enviar pedido por WhatsApp
            </a>
            {SIMULAR_PEDIDO && (
              // rel="opener" a propósito: sin opener, Chrome no copia el sessionStorage a la
              // pestaña nueva y el comprobante demo no encontraría el pedido
              <a
                href="/comprobante?id=demo"
                target="_blank"
                rel="opener"
                className="modal__wsp-btn modal__wsp-btn--secundario"
              >
                Ver comprobante de ejemplo
              </a>
            )}
          </div>
        )}

        {/* ── PASO 3b: Error al registrar ── */}
        {paso === 'error' && (
          <div className="modal__error-paso">
            <div className="modal__error-icono">⚠️</div>
            <h3>No pudimos registrar tu pedido</h3>
            <p>Revisá tu conexión e intentá de nuevo. Tu pedido sigue guardado en el carrito.</p>
            <button className="modal__reintentar-btn" onClick={procesarPedido} disabled={enviando}>
              {enviando ? textoEnviando : 'Reintentar'}
            </button>
            {/* Deshabilitado mientras reintenta: si el reintento se registra, el mensaje "no registrado" duplicaría el pedido */}
            <a
              href={urlWhatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="modal__wsp-btn modal__wsp-btn--secundario"
              aria-disabled={enviando}
              onClick={(e) => {
                if (enviando) { e.preventDefault(); return }
                vaciar(); cerrarCarrito()
              }}
            >
              Enviar igual por WhatsApp
            </a>
          </div>
        )}

      </div>
    </div>
  )
}
// src/pages/Admin.tsx
import { useState, useCallback, useEffect, useMemo } from 'react'
import './Admin.css'

const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? 'https://nano-server-avac.onrender.com'

const ENVIOS: Record<string, string> = {
  viacargo: 'Via Cargo',
  elsalvador: 'Comisiones El Salvador',
  davidromano: 'David Romano Comisión',
  personal: 'Lo retiro personalmente',
  uber: 'Uber',
}

// Web de origen del pedido. Los pedidos viejos (sin `canal`) son de la mayorista.
type CanalPedido = 'mayorista' | 'minorista'
type FiltroCanal = 'todos' | CanalPedido

const OPCIONES_CANAL: { valor: FiltroCanal; label: string }[] = [
  { valor: 'todos', label: 'Todas' },
  { valor: 'mayorista', label: 'Mayorista' },
  { valor: 'minorista', label: 'NanoYA' },
]

const canalDe = (p: { canal?: CanalPedido }): CanalPedido => p.canal ?? 'mayorista'
const nombreWeb = (p: { canal?: CanalPedido }) => canalDe(p) === 'minorista' ? 'NanoYA' : 'Mayorista'
const paramCanal = (canal: FiltroCanal) => canal === 'todos' ? '' : `&canal=${canal}`

interface ItemPedido {
  nombre: string
  talle?: string
  tallesCombo?: { producto: string; talle: string }[]
  productosInternos?: { nombre: string; descripcionCorta?: string }[]
  presentacion?: string
  descripcion?: string
  precio: number
  cantidad: number
}

interface Pedido {
  _id: string
  numeroPedido: string
  fecha: string
  nombre: string
  telefono?: string
  ciudad: string
  direccion: string
  fecha_retiro?: string
  turno: string
  envio: string
  aclaracion?: string
  items: ItemPedido[]
  total: number
  canal?: CanalPedido
}

interface ProductoStock {
  _id: string
  nombre: string
  descripcion?: string
  talle?: string
  categoria: string
  enStock: boolean
  precio: number
}

interface ProductoRanking {
  nombre: string
  talle: string
  unidades: number
  total: number
  apariciones: number
}

export default function Admin() {
  const [autenticado, setAutenticado] = useState(false)
  const [clave, setClave] = useState('')
  const [errorLogin, setErrorLogin] = useState('')
  const [loadingLogin, setLoadingLogin] = useState(false)
  const [mostrarClave, setMostrarClave] = useState(false)
  const [pestana, setPestana] = useState<'pedidos' | 'stock' | 'masVendidos'>('pedidos')

  // ── Pedidos ──
  const hoy = new Date().toISOString().split('T')[0]
  const [desde, setDesde] = useState(hoy)
  const [hasta, setHasta] = useState(hoy)
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [cargando, setCargando] = useState(false)
  const [buscado, setBuscado] = useState(false)
  const [pedidoDetalle, setPedidoDetalle] = useState<Pedido | null>(null)
  const [canalPedidos, setCanalPedidos] = useState<FiltroCanal>('todos')

  // ── Stock ──
  const [busquedaStock, setBusquedaStock] = useState('')
  const [productosStock, setProductosStock] = useState<ProductoStock[]>([])
  const [cargandoStock, setCargandoStock] = useState(false)
  const [buscadoStock, setBuscadoStock] = useState(false)
  const [actualizando, setActualizando] = useState<string | null>(null)
  const [offsetStock, setOffsetStock] = useState(0)
  const [hayMas, setHayMas] = useState(false)
  const [cargandoMas, setCargandoMas] = useState(false)

  // ── Más vendidos ──
  const [desdeRanking, setDesdeRanking] = useState(hoy)
  const [hastaRanking, setHastaRanking] = useState(hoy)
  const [ranking, setRanking] = useState<ProductoRanking[]>([])
  const [totalPedidosRanking, setTotalPedidosRanking] = useState(0)
  const [cargandoRanking, setCargandoRanking] = useState(false)
  const [buscadoRanking, setBuscadoRanking] = useState(false)
  const [ordenRanking, setOrdenRanking] = useState<'unidades' | 'total'>('unidades')
  const [desglosarTalle, setDesglosarTalle] = useState(false)
  const [canalRanking, setCanalRanking] = useState<FiltroCanal>('todos')

  // ── Ranking procesado según toggles ──
  const rankingProcesado = useMemo(() => {
    let datos = ranking

    // Si está en modo agrupado, colapsar por nombre sumando todo
    if (!desglosarTalle) {
      const mapa = new Map<string, ProductoRanking>()
      for (const item of datos) {
        if (mapa.has(item.nombre)) {
          const ex = mapa.get(item.nombre)!
          mapa.set(item.nombre, {
            ...ex,
            unidades: ex.unidades + item.unidades,
            total: ex.total + item.total,
            apariciones: ex.apariciones + item.apariciones,
          })
        } else {
          mapa.set(item.nombre, { ...item, talle: '' })
        }
      }
      datos = Array.from(mapa.values())
    }

    // Ordenar según el toggle
    return [...datos].sort((a, b) =>
      ordenRanking === 'unidades' ? b.unidades - a.unidades : b.total - a.total
    )
  }, [ranking, ordenRanking, desglosarTalle])

  const login = async () => {
    setLoadingLogin(true)
    setErrorLogin('')
    try {
      const res = await fetch(`${SERVER_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clave }),
      })
      const data = await res.json()
      if (data.ok) {
        setAutenticado(true)
        consultar()
      } else {
        setErrorLogin('Contraseña incorrecta')
      }
    } catch {
      setErrorLogin('No se pudo conectar con el servidor')
    } finally {
      setLoadingLogin(false)
    }
  }

  const consultar = async (c?: FiltroCanal) => {
    const canal = c ?? canalPedidos
    setCargando(true)
    setBuscado(false)
    setPedidoDetalle(null)
    try {
      const res = await fetch(`${SERVER_URL}/pedidos?desde=${desde}&hasta=${hasta}${paramCanal(canal)}`)
      // Un 400 (p. ej. server viejo que no conoce `canal`) cae al estado vacío de siempre
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      setPedidos(data.pedidos ?? [])
    } catch {
      setPedidos([])
    } finally {
      setCargando(false)
      setBuscado(true)
    }
  }

  const buscarProductos = useCallback(async (q?: string) => {
    const query = q !== undefined ? q : busquedaStock
    setCargandoStock(true)
    setBuscadoStock(false)
    setOffsetStock(0)
    try {
      const url = query.trim()
        ? `${SERVER_URL}/productos/buscar?q=${encodeURIComponent(query)}&offset=0`
        : `${SERVER_URL}/productos/buscar?offset=0`
      const res = await fetch(url)
      const data = await res.json()
      const productos = data.productos ?? []
      setProductosStock(productos)
      setHayMas(productos.length === 100)
    } catch {
      setProductosStock([])
      setHayMas(false)
    } finally {
      setCargandoStock(false)
      setBuscadoStock(true)
    }
  }, [busquedaStock])

  const cargarMasProductos = async () => {
    const nuevoOffset = offsetStock + 100
    setCargandoMas(true)
    try {
      const url = busquedaStock.trim()
        ? `${SERVER_URL}/productos/buscar?q=${encodeURIComponent(busquedaStock)}&offset=${nuevoOffset}`
        : `${SERVER_URL}/productos/buscar?offset=${nuevoOffset}`
      const res = await fetch(url)
      const data = await res.json()
      const nuevos = data.productos ?? []
      setProductosStock((prev) => [...prev, ...nuevos])
      setOffsetStock(nuevoOffset)
      setHayMas(nuevos.length === 100)
    } catch {
      // silencioso
    } finally {
      setCargandoMas(false)
    }
  }

  const consultarRanking = async (d?: string, h?: string, c?: FiltroCanal) => {
    const desde = d ?? desdeRanking
    const hasta = h ?? hastaRanking
    const canal = c ?? canalRanking
    setCargandoRanking(true)
    setBuscadoRanking(false)
    try {
      const res = await fetch(`${SERVER_URL}/productos/mas-vendidos?desde=${desde}&hasta=${hasta}${paramCanal(canal)}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      setRanking(data.ranking ?? [])
      setTotalPedidosRanking(data.totalPedidos ?? 0)
    } catch {
      setRanking([])
      setTotalPedidosRanking(0)
    } finally {
      setCargandoRanking(false)
      setBuscadoRanking(true)
    }
  }

  const setRangoRapido = (tipo: 'hoy' | 'semana' | 'mes') => {
    const ahora = new Date()
    let desdeDate = new Date()
    if (tipo === 'semana') {
      desdeDate.setDate(ahora.getDate() - ahora.getDay() + (ahora.getDay() === 0 ? -6 : 1))
    } else if (tipo === 'mes') {
      desdeDate = new Date(ahora.getFullYear(), ahora.getMonth(), 1)
    }
    const d = desdeDate.toISOString().split('T')[0]
    const h = ahora.toISOString().split('T')[0]
    setDesdeRanking(d)
    setHastaRanking(h)
    consultarRanking(d, h)
  }

  const cambiarCanalPedidos = (c: FiltroCanal) => {
    if (c === canalPedidos) return
    setCanalPedidos(c)
    if (buscado) consultar(c)
  }

  const cambiarCanalRanking = (c: FiltroCanal) => {
    if (c === canalRanking) return
    setCanalRanking(c)
    if (buscadoRanking) consultarRanking(undefined, undefined, c)
  }

  const selectorCanal = (valor: FiltroCanal, onCambiar: (c: FiltroCanal) => void, deshabilitado: boolean) => (
    <div className="admin__filtro-field">
      <label>Web</label>
      <div className="admin__segmento" role="group" aria-label="Web de origen">
        {OPCIONES_CANAL.map((o) => (
          <button
            key={o.valor}
            type="button"
            className={`admin__segmento-opt ${valor === o.valor ? 'admin__segmento-opt--active' : ''}`}
            aria-pressed={valor === o.valor}
            onClick={() => onCambiar(o.valor)}
            disabled={deshabilitado}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )

  const imprimirPedido = () => {
    if (!pedidoDetalle) return
    const ventana = window.open('', '_blank', 'width=800,height=600')
    if (!ventana) return

    const fecha = new Date(pedidoDetalle.fecha).toLocaleDateString('es-AR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })

    const agruparItems = (items: ItemPedido[]): ItemPedido[] => {
      const mapa = new Map()
      for (const item of items) {
        const tallesKey = item.tallesCombo && item.tallesCombo.length > 0
          ? item.tallesCombo.map((t: { producto: string; talle: string }) => `${t.producto}:${t.talle}`).join('|')
          : ''
        const key = `${item.nombre}__${item.talle ?? ''}__${tallesKey}`
        if (mapa.has(key)) {
          const existing = mapa.get(key)
          mapa.set(key, { ...existing, cantidad: existing.cantidad + item.cantidad })
        } else {
          mapa.set(key, { ...item })
        }
      }
      return Array.from(mapa.values())
    }

    const itemsAgrupados = agruparItems(pedidoDetalle.items)

    const itemsHtml = itemsAgrupados.map((item) => `
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px dashed #eee;gap:16px;">
        <div>
          <strong>${item.cantidad} x ${item.nombre}</strong>
          <div style="font-size:12px;color:#666">P/U: $${item.precio.toLocaleString('es-AR')}</div>
          ${item.talle && item.talle !== 'unico' ? `<div style="font-size:12px;color:#666">${item.talle}</div>` : ''}
          ${item.tallesCombo && item.tallesCombo.length > 0
            ? `<div style="font-size:12px;color:#666">${item.tallesCombo.map((t: { producto: string; talle: string }) => `${t.producto}: ${t.talle}`).join(' / ')}</div>`
            : ''}
          ${item.productosInternos && item.productosInternos.length > 0
            ? `<div style="font-size:12px;color:#666">${item.productosInternos.map((p) => `${p.nombre}${p.descripcionCorta ? ` - ${p.descripcionCorta}` : ''}`).join('<br>')}</div>`
            : ''}
          ${item.presentacion ? `<div style="font-size:12px;color:#666">${item.presentacion}</div>` : ''}
          ${item.descripcion ? `<div style="font-size:11px;color:#999">CB: ${item.descripcion}</div>` : ''}
        </div>
        <span style="font-weight:700;white-space:nowrap;">$${(item.precio * item.cantidad).toLocaleString('es-AR')}</span>
      </div>
    `).join('')

    ventana.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>Pedido #${pedidoDetalle.numeroPedido}</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: Arial, sans-serif; font-size: 13px; color: #222; padding: 40px; }
          .header { display: flex; justify-content: space-between; margin-bottom: 16px; }
          .marca strong { font-size: 15px; } .marca span { font-size: 12px; color: #666; display: block; }
          .meta { text-align: right; font-size: 12px; color: #666; }
          hr { border: none; border-top: 1px solid #ddd; margin: 16px 0; }
          h3 { font-size: 13px; font-weight: 700; text-transform: uppercase; color: #444; margin-bottom: 12px; }
          .fila { display: flex; flex-direction: column; margin-bottom: 8px; }
          .fila strong { font-weight: 700; font-size: 12px; }
          .total { display: flex; justify-content: space-between; font-size: 14px; padding: 4px 0; }
          .total strong { font-size: 16px; }
          .celeste { color: #4DC8E8; }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="marca">
            <strong>Pañalera Nano Mayorista</strong>
            <span>panaleranano.com</span>
          </div>
          <div class="meta">
            <div>${fecha}</div>
            <div>Pedido #${pedidoDetalle.numeroPedido}</div>
            <div>Web: ${nombreWeb(pedidoDetalle)}</div>
          </div>
        </div>
        <hr>
        <h3>Datos del cliente</h3>
        <div class="fila"><strong>Nombre</strong><span>${pedidoDetalle.nombre}</span></div>
        ${pedidoDetalle.telefono ? `<div class="fila"><strong>Teléfono</strong><span>${pedidoDetalle.telefono}</span></div>` : ''}
        <div class="fila"><strong>Ciudad</strong><span>${pedidoDetalle.ciudad}</span></div>
        <div class="fila"><strong>Dirección</strong><span>${pedidoDetalle.direccion}</span></div>
        ${pedidoDetalle.fecha_retiro ? `<div class="fila"><strong>Fecha retiro</strong><span>${pedidoDetalle.fecha_retiro}</span></div>` : ''}
        <div class="fila"><strong>Envío</strong><span>${ENVIOS[pedidoDetalle.envio] ?? pedidoDetalle.envio}</span></div>
        ${pedidoDetalle.aclaracion ? `<div class="fila"><strong>Aclaración</strong><span>${pedidoDetalle.aclaracion}</span></div>` : ''}
        <hr>
        <h3>Productos</h3>
        ${itemsHtml}
        <hr>
        <div class="total">
          <span>Total del pedido</span>
          <strong class="celeste">$${pedidoDetalle.total.toLocaleString('es-AR')}</strong>
        </div>
        <script>window.onload = () => { window.print(); }</script>
      </body>
      </html>
    `)
    ventana.document.close()
  }

  // Cargar productos automáticamente al entrar a la pestaña stock
  useEffect(() => {
    if (pestana === 'stock' && autenticado && !buscadoStock) {
      buscarProductos('')
    }
  }, [pestana, autenticado])

  const toggleStock = async (producto: ProductoStock) => {
    setActualizando(producto._id)
    try {
      const res = await fetch(`${SERVER_URL}/producto/${producto._id}/stock`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enStock: !producto.enStock }),
      })
      const data = await res.json()
      if (data.ok) {
        setProductosStock((prev) =>
          prev.map((p) => p._id === producto._id ? { ...p, enStock: !p.enStock } : p)
        )
      }
    } catch {
      // silencioso
    } finally {
      setActualizando(null)
    }
  }

  const totalVentas = pedidos.reduce((acc, p) => acc + p.total, 0)

  const formatFecha = (iso: string) => {
    const d = new Date(iso)
    return d.toLocaleDateString('es-AR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })
  }

  // ── Login ──
  if (!autenticado) {
    return (
      <div className="admin-login">
        <div className="admin-login__card">
          <div className="admin-login__logo">🛒</div>
          <h1>Panel Nano</h1>
          <p>Ingresá tu contraseña para acceder</p>
          <div className="admin-login__field">
            <input
              type={mostrarClave ? 'text' : 'password'}
              placeholder="Contraseña"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && login()}
              className="admin-login__input"
            />
            <button className="admin-login__toggle" onClick={() => setMostrarClave(!mostrarClave)}>
              {mostrarClave ? '🙈' : '👁'}
            </button>
          </div>
          {errorLogin && <p className="admin-login__error">{errorLogin}</p>}
          <button className="admin-login__btn" onClick={login} disabled={loadingLogin}>
            {loadingLogin ? 'Verificando...' : 'Ingresar'}
          </button>
        </div>
      </div>
    )
  }

  // ── Dashboard ──
  return (
    <div className="admin">

      {/* Header */}
      <div className="admin__header">
        <div className="admin__header-inner">
          <div className="admin__logo">
            <span>🛒</span>
            <div>
              <h1>Panel Nano</h1>
              <span>Pañalera Nano Mayorista</span>
            </div>
          </div>
          <div className="admin__tabs">
            <button
              className={`admin__tab ${pestana === 'pedidos' ? 'admin__tab--active' : ''}`}
              onClick={() => setPestana('pedidos')}
            >
              📋 Pedidos
            </button>
            <button
              className={`admin__tab ${pestana === 'stock' ? 'admin__tab--active' : ''}`}
              onClick={() => setPestana('stock')}
            >
              📦 Stock
            </button>
            <button
              className={`admin__tab ${pestana === 'masVendidos' ? 'admin__tab--active' : ''}`}
              onClick={() => setPestana('masVendidos')}
            >
              📊 Más vendidos
            </button>
          </div>
        </div>
      </div>

      <div className="admin__body">

        {/* ── PESTAÑA PEDIDOS ── */}
        {pestana === 'pedidos' && (
          <>
            <div className="admin__filtros">
              <h2>Consultar pedidos</h2>
              <div className="admin__filtros-row">
                <div className="admin__filtro-field">
                  <label>Desde</label>
                  <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="admin__input" />
                </div>
                <div className="admin__filtro-field">
                  <label>Hasta</label>
                  <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="admin__input" />
                </div>
                {selectorCanal(canalPedidos, cambiarCanalPedidos, cargando)}
                <button className="admin__btn-consultar" onClick={() => consultar()} disabled={cargando}>
                  {cargando ? 'Buscando...' : 'Consultar'}
                </button>
              </div>
            </div>

            {buscado && (
              <>
                <div className="admin__resumen">
                  <div className="admin__stat">
                    <span className="admin__stat-label">Pedidos</span>
                    <span className="admin__stat-valor">{pedidos.length}</span>
                  </div>
                  <div className="admin__stat">
                    <span className="admin__stat-label">Total ventas</span>
                    <span className="admin__stat-valor admin__stat-valor--celeste">${totalVentas.toLocaleString('es-AR')}</span>
                  </div>
                  <div className="admin__stat">
                    <span className="admin__stat-label">Ticket promedio</span>
                    <span className="admin__stat-valor">${pedidos.length > 0 ? Math.round(totalVentas / pedidos.length).toLocaleString('es-AR') : '0'}</span>
                  </div>
                </div>

                {pedidos.length === 0 ? (
                  <div className="admin__empty"><p>No hay pedidos en ese período.</p></div>
                ) : (
                  <div className="admin__tabla-wrap">
                    <table className="admin__tabla">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Web</th>
                          <th>Fecha</th>
                          <th>Cliente</th>
                          <th>Ciudad</th>
                          <th>Envío</th>
                          <th>Total</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {pedidos.map((p) => (
                          <tr key={p._id} onClick={() => setPedidoDetalle(p)} className="admin__tabla-row">
                            <td className="admin__num-pedido">#{p.numeroPedido}</td>
                            <td>
                              <span className={`admin__web-badge admin__web-badge--${canalDe(p)}`}>{nombreWeb(p)}</span>
                            </td>
                            <td>{formatFecha(p.fecha)}</td>
                            <td className="admin__cliente">{p.nombre}</td>
                            <td>{p.ciudad}</td>
                            <td>{ENVIOS[p.envio] ?? p.envio}</td>
                            <td className="admin__total">${p.total.toLocaleString('es-AR')}</td>
                            <td><button className="admin__ver-btn">Ver</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* ── PESTAÑA STOCK ── */}
        {pestana === 'stock' && (
          <div className="admin__stock">
            <div className="admin__filtros">
              <h2>Gestión de stock</h2>
              <div className="admin__filtros-row">
                <input
                  type="text"
                  className="admin__input admin__input--wide"
                  placeholder="Buscar por nombre o código de barra..."
                  value={busquedaStock}
                  onChange={(e) => setBusquedaStock(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && buscarProductos()}
                />
                <button className="admin__btn-consultar" onClick={() => buscarProductos()} disabled={cargandoStock}>
                  {cargandoStock ? 'Buscando...' : 'Buscar'}
                </button>
              </div>
            </div>

            {cargandoStock && (
              <div className="admin__empty"><p>Cargando productos...</p></div>
            )}

            {buscadoStock && !cargandoStock && (
              <>
                {productosStock.length === 0 ? (
                  <div className="admin__empty"><p>No se encontraron productos.</p></div>
                ) : (
                  <>
                    <div className="admin__tabla-wrap">
                      <table className="admin__tabla">
                        <thead>
                          <tr>
                            <th>Producto</th>
                            <th>Talle</th>
                            <th>Precio</th>
                            <th>Estado</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {productosStock.map((p) => (
                            <tr key={p._id} className="admin__tabla-row">
                              <td>
                                <div className="admin__cliente">{p.nombre}</div>
                                {p.descripcion && <div className="admin__codbar-tabla">CB: {p.descripcion}</div>}
                              </td>
                              <td>{p.talle && p.talle !== 'unico' ? p.talle : '—'}</td>
                              <td>${p.precio.toLocaleString('es-AR')}</td>
                              <td>
                                <span className={`admin__stock-badge ${p.enStock ? 'admin__stock-badge--ok' : 'admin__stock-badge--off'}`}>
                                  {p.enStock ? '✓ En stock' : '✗ Sin stock'}
                                </span>
                              </td>
                              <td>
                                <button
                                  className={`admin__toggle-btn ${p.enStock ? 'admin__toggle-btn--deshabilitar' : 'admin__toggle-btn--habilitar'}`}
                                  onClick={() => toggleStock(p)}
                                  disabled={actualizando === p._id}
                                >
                                  {actualizando === p._id ? '...' : p.enStock ? 'Deshabilitar' : 'Habilitar'}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {hayMas && (
                      <div style={{ textAlign: 'center', padding: '16px' }}>
                        <button
                          className="admin__btn-consultar"
                          onClick={cargarMasProductos}
                          disabled={cargandoMas}
                        >
                          {cargandoMas ? 'Cargando...' : 'Cargar más productos'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}

        {/* ── PESTAÑA MÁS VENDIDOS ── */}
        {pestana === 'masVendidos' && (
          <div className="admin__masvendidos">
            <div className="admin__filtros">
              <h2>Productos más vendidos</h2>

              {/* Botones rápidos */}
              <div className="admin__rangos-rapidos">
                <button className="admin__rango-btn" onClick={() => setRangoRapido('hoy')}>Hoy</button>
                <button className="admin__rango-btn" onClick={() => setRangoRapido('semana')}>Esta semana</button>
                <button className="admin__rango-btn" onClick={() => setRangoRapido('mes')}>Este mes</button>
              </div>

              <div className="admin__filtros-row">
                <div className="admin__filtro-field">
                  <label>Desde</label>
                  <input
                    type="date"
                    value={desdeRanking}
                    onChange={(e) => setDesdeRanking(e.target.value)}
                    className="admin__input"
                  />
                </div>
                <div className="admin__filtro-field">
                  <label>Hasta</label>
                  <input
                    type="date"
                    value={hastaRanking}
                    onChange={(e) => setHastaRanking(e.target.value)}
                    className="admin__input"
                  />
                </div>
                {selectorCanal(canalRanking, cambiarCanalRanking, cargandoRanking)}
                <button
                  className="admin__btn-consultar"
                  onClick={() => consultarRanking()}
                  disabled={cargandoRanking}
                >
                  {cargandoRanking ? 'Calculando...' : 'Consultar'}
                </button>
              </div>
            </div>

            {cargandoRanking && (
              <div className="admin__empty"><p>Calculando ranking...</p></div>
            )}

            {buscadoRanking && !cargandoRanking && (
              <>
                {/* Stat cards */}
                <div className="admin__resumen">
                  <div className="admin__stat">
                    <span className="admin__stat-label">Pedidos analizados</span>
                    <span className="admin__stat-valor">{totalPedidosRanking}</span>
                  </div>
                  <div className="admin__stat">
                    <span className="admin__stat-label">Productos distintos</span>
                    <span className="admin__stat-valor">{rankingProcesado.length}</span>
                  </div>
                  <div className="admin__stat">
                    <span className="admin__stat-label">Unidades vendidas</span>
                    <span className="admin__stat-valor">
                      {rankingProcesado.reduce((a, r) => a + r.unidades, 0).toLocaleString('es-AR')}
                    </span>
                  </div>
                  <div className="admin__stat">
                    <span className="admin__stat-label">Total facturado</span>
                    <span className="admin__stat-valor admin__stat-valor--celeste">
                      ${rankingProcesado.reduce((a, r) => a + r.total, 0).toLocaleString('es-AR')}
                    </span>
                  </div>
                </div>

                {rankingProcesado.length === 0 ? (
                  <div className="admin__empty"><p>No hay pedidos en ese período.</p></div>
                ) : (
                  <>
                    {/* Toggles */}
                    <div className="admin__ranking-controles">
                      <div className="admin__toggle-grupo">
                        <span>Ordenar por</span>
                        <button
                          className={`admin__toggle-opt ${ordenRanking === 'unidades' ? 'admin__toggle-opt--active' : ''}`}
                          onClick={() => setOrdenRanking('unidades')}
                        >
                          Unidades
                        </button>
                        <button
                          className={`admin__toggle-opt ${ordenRanking === 'total' ? 'admin__toggle-opt--active' : ''}`}
                          onClick={() => setOrdenRanking('total')}
                        >
                          Total generado
                        </button>
                      </div>

                      <div className="admin__toggle-grupo">
                        <span>Agrupar por</span>
                        <button
                          className={`admin__toggle-opt ${!desglosarTalle ? 'admin__toggle-opt--active' : ''}`}
                          onClick={() => setDesglosarTalle(false)}
                        >
                          Nombre
                        </button>
                        <button
                          className={`admin__toggle-opt ${desglosarTalle ? 'admin__toggle-opt--active' : ''}`}
                          onClick={() => setDesglosarTalle(true)}
                        >
                          Nombre + talle
                        </button>
                      </div>
                    </div>

                    {/* Tabla */}
                    <div className="admin__tabla-wrap">
                      <table className="admin__tabla">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Producto</th>
                            {desglosarTalle && <th>Talle</th>}
                            <th>Unidades</th>
                            <th>En pedidos</th>
                            <th>Total generado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rankingProcesado.map((item, i) => (
                            <tr key={`${item.nombre}__${item.talle}`} className="admin__tabla-row">
                              <td className="admin__num-pedido">{i + 1}</td>
                              <td className="admin__cliente">{item.nombre}</td>
                              {desglosarTalle && (
                                <td>{item.talle && item.talle !== 'unico' ? item.talle : '—'}</td>
                              )}
                              <td><strong>{item.unidades.toLocaleString('es-AR')}</strong></td>
                              <td>{item.apariciones}</td>
                              <td className="admin__total">${item.total.toLocaleString('es-AR')}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}

      </div>

      {/* Modal detalle pedido */}
      {pedidoDetalle && (
        <div className="admin__overlay" onClick={() => setPedidoDetalle(null)}>
          <div className="admin__detalle" onClick={(e) => e.stopPropagation()}>
            <div className="admin__detalle-header">
              <div>
                <h3>Pedido #{pedidoDetalle.numeroPedido}</h3>
                <span>{formatFecha(pedidoDetalle.fecha)}</span>
              </div>
              <button className="admin__detalle-close" onClick={() => setPedidoDetalle(null)}>✕</button>
            </div>
            <div className="admin__detalle-body">
              <div className="admin__detalle-seccion">
                <h4>Datos del cliente</h4>
                <div className="admin__detalle-grid">
                  <div><strong>Nombre</strong><span>{pedidoDetalle.nombre}</span></div>
                  {pedidoDetalle.telefono && (
                    <div><strong>Teléfono</strong><span>{pedidoDetalle.telefono}</span></div>
                  )}
                  <div><strong>Ciudad</strong><span>{pedidoDetalle.ciudad}</span></div>
                  <div><strong>Dirección</strong><span>{pedidoDetalle.direccion}</span></div>
                  {pedidoDetalle.fecha_retiro && (
                    <div><strong>Fecha retiro</strong><span>{pedidoDetalle.fecha_retiro}</span></div>
                  )}
                  <div><strong>Envío</strong><span>{ENVIOS[pedidoDetalle.envio] ?? pedidoDetalle.envio}</span></div>
                  <div><strong>Web</strong><span>{nombreWeb(pedidoDetalle)}</span></div>
                  {pedidoDetalle.aclaracion && (
                    <div><strong>Aclaración</strong><span>{pedidoDetalle.aclaracion}</span></div>
                  )}
                </div>
              </div>
              <div className="admin__detalle-seccion">
                <h4>Productos</h4>
                {pedidoDetalle.items.map((item, i) => (
                  <div key={i} className="admin__detalle-item">
                    <div className="admin__detalle-item-info">
                      <strong>{item.cantidad} x {item.nombre}</strong>
                      {item.talle && item.talle !== 'unico' && <span>{item.talle}</span>}
                      {item.presentacion && <span>{item.presentacion}</span>}
                      {item.descripcion && <span className="admin__codbar">CB: {item.descripcion}</span>}
                    </div>
                    <span className="admin__detalle-item-precio">${(item.precio * item.cantidad).toLocaleString('es-AR')}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="admin__detalle-footer">
              <strong>Total del pedido</strong>
              <span className="admin__detalle-total">${pedidoDetalle.total.toLocaleString('es-AR')}</span>
              <button className="admin__print-btn" onClick={imprimirPedido}>
                🖨️ Imprimir
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
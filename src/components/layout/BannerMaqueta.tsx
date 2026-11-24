// src/components/layout/BannerMaqueta.tsx
import { SIMULAR_PEDIDO } from '../../config/canal'
import './BannerMaqueta.css'

// Solo mientras NanoYA simula los pedidos (sin VITE_PEDIDOS_REALES). En la mayorista
// SIMULAR_PEDIDO es siempre false.
export default function BannerMaqueta() {
  if (!SIMULAR_PEDIDO) return null

  return (
    <div className="banner-maqueta" role="status">
      Versión de prueba de NanoYA — los pedidos todavía no se registran
    </div>
  )
}

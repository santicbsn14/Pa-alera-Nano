# NanoYA 06 — Datos reales (precio al público, promos y novedades por canal, pedidos con canal)

Rama `feature/nanoya`. Commit local, **sin push** (se pushea cuando Lean suba a production el Excel con los precios al público; hoy production tiene 0 productos con `precioMinorista`, así que el link de Vercel quedaría con el catálogo vacío).

## Qué se hizo

**Paso 0.** `git fetch`: `origin/develop` no tenía commits que faltaran en `feature/nanoya`. No hubo merge.

1. **`src/config/canal.ts`**
   - `SIMULAR_PEDIDO = ES_MINORISTA && import.meta.env.VITE_PEDIDOS_REALES !== 'true'`, con el comentario del brief.
   - Se sacó `MODO_MAQUETA` (y `VITE_MAQUETA` de `.env.nanoya`). Ya no aparecen en el código.
   - `webUrl` minorista = `window.location.origin` (comentado). La mayorista sigue con `'https://panaleranano.com'`.
   - Cabecera actualizada (habla de `VITE_PEDIDOS_REALES`).
   - `storageKeyCarrito` minorista: `nanoya_carrito_v1` → `nanoya_carrito_v2` (ver Desvíos).
2. **Queries minoristas (`src/lib/sanity.ts`)**: en `getProductosMinorista()`, `getBolsonPorSlugMinorista()` y `getCarruselDestacadosMinorista()`:
   - `"precio": precioMinorista`, `"descuento": coalesce(descuentoMinorista, 0)`.
   - Filtro `defined(precioMinorista) && precioMinorista > 0` (además del de combos).
   - Novedades lee `_id == "carruselDestacadosNanoya"` y filtra `productos[...]` por `@->precioMinorista > 0`. Si el doc no existe, está inactivo o no le quedan productos, devuelve `null` (igual que antes).
   - Las funciones mayoristas no cambiaron, salvo `getPromos()` (punto 3).
   - **Categorías vacías:** el listado mobile (`CatalogoCategorias`) ya las ocultaba (`.filter((cat) => cat.marcas.length > 0)`). La barra de filtros de desktop (`FiltrosCatalogo`, que recibe las categorías desde `GridProductos`) las mostraba todas. Cambio mínimo en `GridProductos.tsx`, **solo en minorista**: `setCategorias(ES_MINORISTA ? cats.filter(c => prods.some(p => p.categoria?.slug === c.slug)) : cats)`. En staging así desaparecen `tinturas_nantyr` y `bolsones`, que no tienen productos con precio al público.
   - `CLAUDE.md`: actualizada la regla del carrusel de destacados (en minorista lee `carruselDestacadosNanoya` con la proyección minorista real).
3. **Promos por canal**
   - `getPromos()` filtra con un mapa fijo `FILTRO_PROMOS_POR_CANAL: Record<Canal, string>`, indexado por `CANAL`:
     - mayorista: `(!defined(canal) || canal in ["mayorista", "ambas"])`
     - minorista: `canal in ["minorista", "ambas"]`
   - `PromosMini.tsx`: sin `import.meta.glob` ni `BANNERS_ESTATICOS`. Solo usa `getPromos()`. Sin promos no renderiza nada. Se borró `src/assets/nanoya/banners/` (`banner-nanoya-maqueta.png`, `banner-nanoya-uber.png`).
4. **Pedidos reales (`ModalCarrito.tsx`)**: con `SIMULAR_PEDIDO` en false se usa el flujo real de siempre (`idPedido`, reintentos, paso `'error'`, `POST /pedido`), sin cambios en esa lógica. El payload suma `...(ES_MINORISTA ? { canal: 'minorista' } : {})`, así que el payload mayorista queda idéntico. El mensaje de WhatsApp ya tenía el link `🔗 Ver comprobante: ${WEB_URL}/comprobante?id=…`; con `webUrl` dinámico sale bien (verificado). Con `SIMULAR_PEDIDO` en true todo sigue como antes. Solo se actualizó el comentario de `simularPedido`.
5. **`BannerMaqueta.tsx`**: se muestra solo con `SIMULAR_PEDIDO` y el texto "Versión de prueba de NanoYA — los pedidos todavía no se registran".

## Archivos

- Modificados: `src/config/canal.ts`, `.env.nanoya`, `src/lib/sanity.ts`, `src/components/catalogo/PromosMini.tsx`, `src/components/catalogo/GridProductos.tsx`, `src/components/carrito/ModalCarrito.tsx`, `src/components/layout/BannerMaqueta.tsx`, `CLAUDE.md`
- Borrados: `src/assets/nanoya/banners/banner-nanoya-maqueta.png`, `src/assets/nanoya/banners/banner-nanoya-uber.png`
- Nuevo: `docs/avances/nanoya-06-datos-reales.md`

## Decisiones

- El filtro de promos se arma interpolando un string de un mapa constante tipado por `Canal` (no viene de nada externo). No se usa un parámetro GROQ porque la diferencia entre canales es la forma del filtro (`!defined(canal) ||`), no solo una lista.
- Categorías vacías: se filtra en el cliente con los productos que ya vienen, y no en la query de `getCategorias()`, para no sumar una subquery por categoría ni tocar la query mayorista.
- `webUrl` se evalúa al cargar el módulo (`window.location.origin`). La app es solo cliente (Vite SPA, sin SSR), así que `window` siempre existe.

## Desvíos respecto al brief

- **`storageKeyCarrito` de NanoYA a `nanoya_carrito_v2`** (una línea en `canal.ts`, no se tocó `CarritoContext.tsx`). El carrito guarda el `Producto` completo con su precio. Quien haya armado un carrito en la maqueta (por ejemplo Lean, en el link de Vercel) lo tiene guardado con los precios de ejemplo, que eran mayoristas por el `coalesce(precioMinorista, precio)` de antes. Con pedidos reales, esos precios se mandarían en el pedido. Es el mismo criterio que se usó en la mayorista con `nano_carrito` → `nano_carrito_v2`. Si no lo querés, se revierte con esa sola línea.
- La prueba "sin `VITE_PEDIDOS_REALES`" se corrió con `VITE_SANITY_DATASET=staging npm run dev:nanoya`, no con `npm run dev:nanoya` solo: con el `.env` en production hoy hay 0 productos con precio al público y no se podía armar un pedido. El modo de pedido (simulado) no depende del dataset.

## Pendientes / problemas

- **Production todavía no está lista para NanoYA** (lectura del 24/11): 0 de 1205 productos con `precioMinorista` y no existe `carruselDestacadosNanoya`. Hasta que Lean suba el Excel con la columna `Final` (y el server de producción esté deployado con el brief 05), NanoYA en production muestra el catálogo vacío. Por eso no se pushea.
- Novedades en production: hay que crear el singleton `carruselDestacadosNanoya` desde el Studio. Si no existe, el carrusel simplemente no aparece.
- Promos de NanoYA en production: hoy hay 0 con `canal` minorista/ambas, así que el mini carrusel no se muestra hasta que Lean cargue alguna.
- En staging no hay productos con `descuentoMinorista`, así que no se pudo ver una oferta minorista en pantalla. La proyección se verificó por query (`coalesce(descuentoMinorista, 0)` → 0 badges de descuento).
- `npx eslint` da 2 errores `react-hooks/set-state-in-effect` en `GridProductos.tsx` y `ModalCarrito.tsx`. **Ya estaban antes de este brief** (verificado lintando la versión de `HEAD`). No se tocaron.
- Vercel: en el lanzamiento hay que agregar `VITE_PEDIDOS_REALES=true` a las variables del proyecto. Mientras no esté, el link sigue simulando.

## Cómo probarlo

Server local contra staging (en `nano-server`; `index.js` igual a `origin/main`):

```bash
SANITY_DATASET=staging node index.js
```

NanoYA contra staging con pedidos reales (Git Bash; el puerto tiene que ser 5173 por CORS de Sanity):

```bash
VITE_SANITY_DATASET=staging VITE_SERVER_URL=http://localhost:3001 VITE_PEDIDOS_REALES=true npx vite --mode nanoya --port 5173
```

En PowerShell: `$env:VITE_SANITY_DATASET='staging'; $env:VITE_SERVER_URL='http://localhost:3001'; $env:VITE_PEDIDOS_REALES='true'; npx vite --mode nanoya --port 5173`.

Resultados de la prueba (24/11, Chrome headless con playwright-core instalado en el scratchpad, sin dependencias nuevas en el repo):

| Prueba | Resultado |
|---|---|
| Catálogo NanoYA (staging) | Solo productos con precio al público (1086 de 1089). Precios = `precioMinorista` (ej.: TOA HUM NEW DAYS DOYPACK $720, mayorista $590; ALGODON DONNA 70GRS $850, mayorista $685). Sin combos, sin "Tinturas Nantyr" ni "Bolsones" en filtros, 0 badges de oferta. |
| Novedades | Título "Novedades", 6 productos (`carruselDestacadosNanoya` de staging). |
| Mini carrusel | Con 2 promos de prueba (`canal: "minorista"` y `"ambas"`) muestra exactamente esas dos. Sin ellas, staging tiene 0 promos de NanoYA y no se renderiza. |
| Filtro de promos en mayorista | Staging: las 12 promos activas sin canal + la de "ambas"; la de "minorista" no sale. Production (solo lectura): el filtro nuevo devuelve exactamente las mismas 13 promos que la query de hoy. |
| Pedido real | Paso "listo", un solo `POST http://localhost:3001/pedido`. Guardado en staging con `canal: "minorista"`, `envio: "uber"`, total $850. WhatsApp: `🔗 Ver comprobante: http://localhost:5173/comprobante?id=pedido-2a418ed0-…`. El comprobante real carga con título "Comprobante #2A418ED0 — NanoYA — Pañalera Nano" y la marca NanoYA. Sin botón de comprobante de ejemplo y sin banner de prueba. |
| Sin `VITE_PEDIDOS_REALES` | Banner "Versión de prueba de NanoYA — los pedidos todavía no se registran", línea `🧪 PEDIDO DE PRUEBA (maqueta) — no despachar`, botón "Ver comprobante de ejemplo", **0 requests al server**. |
| Mayorista (staging) | Sin banner, precios mayoristas, todas las categorías (combos y bolsones incluidos), "Productos destacados" del singleton mayorista, Hero con las promos de siempre. |
| Builds | `npm run build` y `npx vite build --mode nanoya` OK. |

**Borrado de staging al terminar** (verificado después con `count(...) == 0`):

- `pedido-2a418ed0-140a-45b5-a10f-351e0e4eae59` (pedido de prueba)
- `promo-prueba-b06-minorista`
- `promo-prueba-b06-ambas`

No se escribió nada en `production` (solo lecturas) y no se usó el server de producción.

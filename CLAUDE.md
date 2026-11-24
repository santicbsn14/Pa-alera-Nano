# Pañalera Nano Mayorista — nano-web (React/Vite)

## ⚠️ Reglas de trabajo — NO NEGOCIABLES

Sitio en producción con pedidos reales entrando todos los días. Seguí
esto siempre, en cualquier tarea:

- NUNCA toques `main` directo. Creá una rama nueva desde `develop`
  antes de tocar cualquier archivo.
- NUNCA hagas commit/push a `main` sin confirmación explícita humana,
  paso a paso.
- Los archivos `.tsx`/`.ts` se devuelven SIEMPRE completos, listos
  para pegar — nunca diffs ni snippets parciales. Un snippet parcial
  ya causó un bug real de carrito (un badge de descuento que se
  perdió al aplicar un cambio incompleto en `ModalCarrito.tsx`).
- No toques `.env` sin avisar antes de sacar cualquier variable del
  tracking de git — Hostinger depende de que esas variables estén
  configuradas en su panel, no solo en el repo.
- No asumas el contenido de un archivo — pedilo o leelo del repo real
  antes de generar un reemplazo.
- Alcance quirúrgico: tocá solo lo que pide el brief de la tarea. No
  refactorices ni reordenes imports sin que se te pida.
- No mergees ni deployes en horario de alto tráfico del cliente
  (jueves ~17hs Argentina).
- Si tenés dudas sobre si algo puede afectar producción, PARÁ Y
  PREGUNTÁ.

## Sobre este repo

- React + TypeScript + Vite, deploy en Hostinger vía auto-deploy
  desde GitHub (rama `main`)
- Sanity como CMS/DB — `VITE_SANITY_PROJECT_ID` / `VITE_SANITY_DATASET`
  en `.env`
- CSS custom, sin UI libraries

## Patrones establecidos (para no re-inventarlos)

- `ItemCarrito.producto` guarda el objeto `Producto` COMPLETO tal
  como llegó de Sanity al momento de `agregar()` — es la forma en
  que hoy se "congela" el precio, y por extensión, cualquier campo
  que el producto tenga en ese momento queda snapshoteado
  automáticamente dentro del carrito.
- Descuentos (Feature 03) son SOLO VISUALES: `producto.precio` es
  siempre el precio real que se cobra. `precioFinal()` NO descuenta
  (devuelve `precio`). El tachado es `precioTachado()` =
  `Math.round(precio * (1 + descuento/100))`. Que la diferencia real
  no coincida exacto con el badge `-X%` es intencional — no
  "corregir" la fórmula. Todo en `lib/precio.ts`.
- ⚠️ IMPORTANTE — invariante frágil: `getProductos()` (catálogo
  general) NO trae `productosInternos` por performance. Solo
  `getBolsonPorSlug()` (detalle de Pack) lo trae. El único lugar del
  código que llama `agregar()` para un Pack es `BolsonDetalle.tsx`,
  que usa el producto de `getBolsonPorSlug()` — por eso el snapshot
  de `productosInternos` funciona sin código adicional. Si se agrega
  en el futuro un botón "agregar rápido" para bolsones desde
  `CardProducto.tsx` (usando el producto de `getProductos()`), ROMPE
  este snapshot silenciosamente (queda `undefined`, sin error). Si
  se toca esto, hay que traer `productosInternos` en `getProductos()`
  también, o bloquear el agregado rápido para bolsones.
- Combos generan `_key` por elemento de `tallesCombo` con
  `Math.random().toString(36).substring(2, 9)` — mismo patrón que va
  a usar `productosInternos` cuando se arme en el POST `/pedido`
  (capa 3).
- El carrito persiste en `localStorage` bajo la key `nano_carrito_v2`
  (se subió de `nano_carrito` al cambiar a descuento visual, para
  descartar carritos viejos con precios rebajados guardados).
- Acciones destructivas sobre el carrito (vaciar) requieren
  confirmación en dos pasos; el vaciado post-WhatsApp no.
  (`ModalCarrito.tsx`: estado `confirmandoVaciar`, auto-reset a los
  4s. El link "Vaciar pedido" y el bloque de confirmación miden lo
  mismo para que el footer no se mueva y un segundo toque accidental
  caiga sobre el texto, no sobre "Sí, vaciar".)

- Envío del pedido (`ModalCarrito.tsx`): `POST /pedido` lleva un
  `idPedido` generado en el cliente (`crypto.randomUUID()` con
  fallback), guardado en `idPedidoRef` y REUSADO en todos los
  reintentos del mismo intento — el server lo usa para no duplicar
  (`createIfNotExists` sobre `pedido-<idPedido>`). Se limpia al cerrar
  el modal y tras un envío exitoso. Hasta 3 intentos (15s de timeout
  c/u, esperas de 1s y 3s); se reintenta ante timeout, error de red,
  5xx o JSON inválido, NO ante 4xx.
- NUNCA pasar a 'listo' sin `pedidoId` real. Si no se pudo registrar
  → paso 'error' (Reintentar con el mismo id / "Enviar igual por
  WhatsApp" con la línea `⚠️ PEDIDO NO REGISTRADO EN EL SISTEMA`). No
  existe más `'sin-id'`.
- `SERVER_URL` sale de `VITE_SERVER_URL`. Para probar el envío en
  local: `VITE_SERVER_URL=http://localhost:3001 npx vite` con
  nano-server corriendo con `SANITY_DATASET=staging`. Nunca contra el
  server de producción.

- ⚠️ Carrusel de destacados (`CarruselDestacados.tsx`): nada que cree
  containing block alrededor de las cards. El modal de talles de
  combos (`.combo-overlay`, `position: fixed`, z-index 400) se
  renderiza ADENTRO del DOM de `CardProducto`; si un ancestro tiene
  `transform`, `filter`, `backdrop-filter`, `mask`, `will-change`,
  `contain` o `perspective`, el modal queda atrapado o recortado. No
  van en `.destacados`, `__track`, `__slide`, `.destacados-sheet` ni
  `__panel` en reposo (el panel usa `transform` solo durante la
  animación de entrada, sin `fill-mode forwards`). `overflow-x: auto`
  no rompe nada. Probarlo abriendo un combo desde el carrusel en
  desktop y desde la ficha en mobile.
- ⚠️ `getCarruselDestacados()` usa EXACTAMENTE la misma proyección de
  producto que `getProductos()` mayorista (el carrito snapshotea el
  `Producto` completo). Si se suma un campo a `getProductos()`, hay
  que sumarlo también ahí.
- ⚠️ El carrusel de destacados se usa en los dos canales. En minorista
  los datos salen de `getCarruselDestacadosMinorista()`, que lee su
  propio singleton `_id == "carruselDestacadosNanoya"` (Novedades de
  NanoYA, mismo tipo `carruselDestacados`) con la proyección minorista
  real (`precio` = `precioMinorista`, `descuento` =
  `coalesce(descuentoMinorista, 0)`), sin combos y solo productos con
  `precioMinorista > 0`. Si se suma un campo a la proyección de
  productos, sumarlo en las cuatro funciones: `getProductos`,
  `getProductosMinorista`, `getCarruselDestacados` y
  `getCarruselDestacadosMinorista`.

## Qué NO hacer

- No re-decidir el shape de un campo si ya viene definido en el brief.
- No refactorizar `CardProducto.tsx` / `CarritoContext.tsx` sin que
  se pida explícitamente — son archivos sensibles con historial de
  bugs reales.
# NanoYA 07 — Panel admin con filtro Mayorista / NanoYA

Rama `feature/nanoya`. Este cambio **sí toca la mayorista a propósito** (es el panel `/admin` de Lean, compartido por las dos webs). Llega a producción con el brief 08.

## Qué se hizo

Todo en `src/pages/Admin.tsx` y `src/pages/Admin.css`:

1. **Tipo `Pedido`**: suma `canal?: 'mayorista' | 'minorista'`. Los helpers `canalDe()` / `nombreWeb()` tratan `undefined` como `'mayorista'`.
2. **Selector de web** (control segmentado **Todas · Mayorista · NanoYA**, valores `todos` / `mayorista` / `minorista`, label "Web"):
   - **Pedidos:** en la fila de filtros, después de las fechas. Estado propio `canalPedidos` (default `todos`). `consultar()` suma `&canal=<valor>` solo si no es `todos`. Si ya se había buscado, cambiar el selector vuelve a consultar con las mismas fechas.
   - **Más vendidos:** otro selector igual, estado propio `canalRanking` (default `todos`). `consultarRanking()` y los rangos rápidos (Hoy / Esta semana / Este mes) suman el `canal`. Igual que en Pedidos, si ya se había consultado, cambiar el selector vuelve a consultar.
   - Mientras carga, el selector queda deshabilitado (igual que el botón Consultar).
   - Las stats se siguen calculando sobre lo que devuelve el server, así que siguen al filtro.
3. **Tabla de pedidos:** columna **"Web"** después de "#", con badge "Mayorista" (gris) o "NanoYA" (celeste).
4. **Detalle del pedido:** línea "Web: Mayorista / NanoYA" después de "Envío".
5. **Impresión (`imprimirPedido`):** "Web: …" en el encabezado (bloque de la derecha, debajo del número de pedido).
6. **`ENVIOS`:** suma `uber: 'Uber'`.
7. **400 / errores:** `consultar()` y `consultarRanking()` ahora tiran si `!res.ok`, así que un 400 (server viejo o `canal` inválido) cae al `catch` de siempre → estado vacío ("No hay pedidos en ese período.", stats en 0), sin romper la pantalla.

## Archivos

- Modificados: `src/pages/Admin.tsx`, `src/pages/Admin.css`
- Nuevo: `docs/avances/nanoya-07-admin-canal.md`

## Decisiones

- `consultar(c?)` y `consultarRanking(d?, h?, c?)` reciben el canal opcional para poder re-consultar en el mismo click en que cambia el selector (el `setState` no está aplicado todavía en ese momento). Por eso el botón Consultar de Pedidos pasó de `onClick={consultar}` a `onClick={() => consultar()}` (si no, recibiría el evento como canal).
- El selector se arma con una función local `selectorCanal(valor, onCambiar, deshabilitado)` usada en las dos pestañas, en vez de un componente aparte, para no crear archivos nuevos.
- En mobile (≤ 768 px) la fila de filtros ya pasaba a columna; el segmentado ocupa todo el ancho con las 3 opciones repartidas. La tabla sigue con el `overflow-x: auto` que ya tenía (en 375 px: la tabla mide 719 px adentro de un contenedor de 327 px con scroll; la página no se desborda).
- Colores del badge: gris `#f1f5f9`/`#64748b` y celeste `#e6f8fd`/`#1a9fc4` (el celeste de la marca `#4DC8E8` sobre fondo claro no tenía contraste suficiente para texto de 11 px).

## Desvíos respecto al brief

- El selector también re-consulta en **Más vendidos** cuando ya se había consultado (el brief lo pide explícitamente solo para Pedidos; lo hice igual en las dos para que se comporten parecido). Si no lo querés, es sacar la línea `if (buscadoRanking) …` de `cambiarCanalRanking`.
- El server local se corrió desde la rama `feature/nanoya-server` de `nano-server` (no `main`), porque su `index.js` es idéntico a `origin/main` (`git diff origin/main -- index.js` vacío).

## Pendientes / problemas

- Nada en production todavía: llega con el brief 08.
- `npx eslint src/pages/Admin.tsx`: 1 warning `react-hooks/exhaustive-deps` en el `useEffect` de Stock. **Ya estaba antes** (verificado lintando `HEAD`). No se tocó.
- El server de producción tiene que estar deployado con el brief 05 para que el filtro funcione; si no, los filtros Mayorista/NanoYA devuelven 400 y el panel muestra vacío ("Todas" no manda `canal`, así que sigue andando igual que hoy).

## Cómo probarlo

Server local contra staging (en `nano-server`):

```bash
SANITY_DATASET=staging node index.js
```

Panel contra staging (Git Bash; puerto 5173 por CORS de Sanity):

```bash
VITE_SANITY_DATASET=staging VITE_SERVER_URL=http://localhost:3001 npx vite --port 5173
```

→ `http://localhost:5173/admin`.

Pedidos de prueba creados con curl a `localhost:3001/pedido`:

- `pedido-test-07-mayorista-a1` (#TEST07MA): sin `canal`, `envio: "viacargo"`, total $2.000.
- `pedido-test-07-nanoya-b2` (#TEST07NA): `canal: "minorista"`, `envio: "uber"`, total $850.

Resultados (30/11, Chrome headless con playwright-core en el scratchpad, sin dependencias nuevas en el repo), en 1440 px y en 375 px:

| Prueba | Resultado |
|---|---|
| Pedidos de hoy | Todas: 2 pedidos, $2.850, ticket $1.425, badges NanoYA + Mayorista. Mayorista: 1, $2.000. NanoYA: 1, $850. Cada cambio de selector re-consulta con las mismas fechas. |
| Rango 01/01/2025–30/11/2026 | Todas: 984 (982 viejos + 2 de prueba). Mayorista: 983 (los viejos sin `canal` cuentan como mayorista). NanoYA: 1. |
| Requests | `Todas` sin `canal`; `&canal=mayorista` / `&canal=minorista` en los otros dos. |
| Columna Web | `#, Web, Fecha, Cliente, Ciudad, Envío, Total`. En 375 px la tabla scrollea adentro de su contenedor, como antes. |
| Detalle | "Envío: Uber", "Web: NanoYA". |
| Impresión | Encabezado: "Pedido #TEST07NA · Web: NanoYA"; Envío "Uber". |
| Más vendidos (Hoy) | Todas: 2 pedidos, A + B, $2.850. Mayorista: solo A, $2.000. NanoYA: solo B, $850. "Este mes" con NanoYA manda `&canal=minorista`. |
| 400 simulado | Interceptando las requests con `canal=` para que respondan 400: Pedidos y Más vendidos muestran "No hay pedidos en ese período." con stats en 0. 0 errores JS. |
| Builds | `npm run build` y `npx vite build --mode nanoya` OK. |

**Borrado de staging al terminar:** `pedido-test-07-mayorista-a1` y `pedido-test-07-nanoya-b2` (verificado: la query por `numeroPedido` devuelve `[]` y el rango amplio vuelve a 982 pedidos).

No se escribió nada en `production` y no se usó el server de producción.

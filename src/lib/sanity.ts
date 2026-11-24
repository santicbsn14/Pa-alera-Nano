// src/lib/sanity.ts
import { createClient } from '@sanity/client'
import { createImageUrlBuilder } from '@sanity/image-url'
import type { Producto, Flete, PreguntaFrecuente, Promo, Categoria, CarruselDestacados } from '../types'
import type { SanityImageSource } from '@sanity/image-url'
import { CANAL, ES_MINORISTA, config } from '../config/canal'
import type { Canal } from '../config/canal'

export const client = createClient({
  projectId: import.meta.env.VITE_SANITY_PROJECT_ID,
  dataset: import.meta.env.VITE_SANITY_DATASET ?? 'production',
  useCdn: true,
  apiVersion: '2024-01-01',
})

// ── Optimizador de imágenes ────────────────────────────────────────
const builder = createImageUrlBuilder(client)

export function urlFor(source: SanityImageSource) {
  return builder.image(source)
}

// ── Queries ────────────────────────────────────────────────────────

export async function getCategorias(): Promise<Categoria[]> {
  if (ES_MINORISTA) {
    return client.fetch(
      `
    *[_type == "categoria" && activa == true && !coalesce(slug.current in $excluidas, false)] | order(orden asc, nombre asc) {
      _id,
      nombre,
      "slug": slug.current,
      orden,
      activa
    }
  `,
      { excluidas: config.categoriasExcluidas }
    )
  }

  return client.fetch(`
    *[_type == "categoria" && activa == true] | order(orden asc, nombre asc) {
      _id,
      nombre,
      "slug": slug.current,
      orden,
      activa
    }
  `)
}

export async function getProductos(): Promise<Producto[]> {
  if (ES_MINORISTA) return getProductosMinorista()

  return client.fetch(`
    *[_type == "producto"] | order(precio asc) {
      _id,
      idSistema,
      nombre,
      marca,
      descripcion,
      foto,
      precio,
      descuento,
      categoria->{
        _id,
        nombre,
        "slug": slug.current,
        orden,
        activa
      },
      talle,
      tallesCombo,
      presentacion,
      enStock,
      vendePorCaja,
      "slug": slug.current
    }
  `)
}

// Trae un bolsón puntual por su slug — para la página de detalle.
// Incluye productosInternos (que NO se traen en el catálogo general por performance).
export async function getBolsonPorSlug(slug: string): Promise<Producto | null> {
  if (ES_MINORISTA) return getBolsonPorSlugMinorista(slug)

  const bolson = await client.fetch(
    `
    *[_type == "producto" && slug.current == $slug][0]{
      _id,
      idSistema,
      nombre,
      marca,
      descripcion,
      foto,
      precio,
      descuento,
      categoria->{
        _id,
        nombre,
        "slug": slug.current,
        orden,
        activa
      },
      talle,
      tallesCombo,
      presentacion,
      enStock,
      vendePorCaja,
      "slug": slug.current,
      productosInternos[]{
        _key,
        nombre,
        descripcionCorta,
        imagen
      }
    }
  `,
    { slug }
  )
  return bolson ?? null
}

// ── Canal minorista (NanoYA) ───────────────────────────────────────
// Mismas proyecciones que las queries mayoristas, con estas diferencias:
//   - precio = precioMinorista; descuento = descuentoMinorista o 0 (las ofertas de
//     NanoYA son propias: sin descuento minorista cargado, no hay oferta).
//   - solo productos con precio al público (precioMinorista > 0): nunca uno a $0.
//   - se excluyen los productos de config.categoriasExcluidas.
//   - el orden es por el precio proyectado.
// coalesce(... in $excluidas, false): un producto sin categoría NO se excluye.

async function getProductosMinorista(): Promise<Producto[]> {
  return client.fetch(
    `
    *[_type == "producto" && defined(precioMinorista) && precioMinorista > 0 && !coalesce(categoria->slug.current in $excluidas, false)] {
      _id,
      idSistema,
      nombre,
      marca,
      descripcion,
      foto,
      "precio": precioMinorista,
      "descuento": coalesce(descuentoMinorista, 0),
      categoria->{
        _id,
        nombre,
        "slug": slug.current,
        orden,
        activa
      },
      talle,
      tallesCombo,
      presentacion,
      enStock,
      vendePorCaja,
      "slug": slug.current
    } | order(precio asc)
  `,
    { excluidas: config.categoriasExcluidas }
  )
}

async function getBolsonPorSlugMinorista(slug: string): Promise<Producto | null> {
  const bolson = await client.fetch(
    `
    *[_type == "producto" && slug.current == $slug && defined(precioMinorista) && precioMinorista > 0 && !coalesce(categoria->slug.current in $excluidas, false)][0]{
      _id,
      idSistema,
      nombre,
      marca,
      descripcion,
      foto,
      "precio": precioMinorista,
      "descuento": coalesce(descuentoMinorista, 0),
      categoria->{
        _id,
        nombre,
        "slug": slug.current,
        orden,
        activa
      },
      talle,
      tallesCombo,
      presentacion,
      enStock,
      vendePorCaja,
      "slug": slug.current,
      productosInternos[]{
        _key,
        nombre,
        descripcionCorta,
        imagen
      }
    }
  `,
    { slug, excluidas: config.categoriasExcluidas }
  )
  return bolson ?? null
}

export async function getFletes(): Promise<Flete[]> {
  return client.fetch(`
    *[_type == "flete" && activo == true] | order(nombre asc) {
      _id,
      nombre,
      logo,
      descripcion,
      whatsapp,
      activo
    }
  `)
}

export async function getPreguntas(): Promise<PreguntaFrecuente[]> {
  return client.fetch(`
    *[_type == "preguntaFrecuente"] | order(orden asc) {
      _id,
      pregunta,
      respuesta,
      orden
    }
  `)
}

// Promos por canal (promo.canal: 'mayorista' | 'minorista' | 'ambas'; vacío = mayorista).
// Mapa fijo de strings: el filtro nunca se arma con valores de afuera.
const FILTRO_PROMOS_POR_CANAL: Record<Canal, string> = {
  mayorista: '(!defined(canal) || canal in ["mayorista", "ambas"])',
  minorista: 'canal in ["minorista", "ambas"]',
}

export async function getPromos(): Promise<Promo[]> {
  return client.fetch(`
    *[_type == "promo" && activa == true && ${FILTRO_PROMOS_POR_CANAL[CANAL]}] | order(orden asc) {
      _id,
      alt,
      imagen,
      orden,
      activa
    }
  `)
}

// Carrusel de destacados (singleton _id "carruselDestacados").
// ⚠️ La proyección de cada producto es la MISMA que getProductos(): el carrito
// snapshotea el Producto completo, así que si se suma un campo allá, va acá también.
// Las referencias son weak: un producto borrado vuelve null y se descarta.
export async function getCarruselDestacados(): Promise<CarruselDestacados | null> {
  if (ES_MINORISTA) return getCarruselDestacadosMinorista()

  const doc = await client.fetch<{ titulo?: string; productos?: (Producto | null)[] } | null>(`
    *[_id == "carruselDestacados" && activo == true][0]{
      titulo,
      "productos": productos[]->{
        _id,
        idSistema,
        nombre,
        marca,
        descripcion,
        foto,
        precio,
        descuento,
        categoria->{
          _id,
          nombre,
          "slug": slug.current,
          orden,
          activa
        },
        talle,
        tallesCombo,
        presentacion,
        enStock,
        vendePorCaja,
        "slug": slug.current
      }
    }
  `)
  if (!doc) return null
  const productos = (doc.productos ?? []).filter((p): p is Producto => !!p && p.enStock)
  if (productos.length === 0) return null
  return { titulo: doc.titulo ?? '', productos }
}


// Novedades de NanoYA: singleton propio _id "carruselDestacadosNanoya" (mismo tipo
// carruselDestacados), con la proyección minorista de getProductosMinorista(), sin los
// productos de config.categoriasExcluidas (combos) ni los que no tienen precio al público.
// Mismo post-filtro que la mayorista: doc inexistente, inactivo o sin productos → null.
async function getCarruselDestacadosMinorista(): Promise<CarruselDestacados | null> {
  const doc = await client.fetch<{ titulo?: string; productos?: (Producto | null)[] } | null>(
    `
    *[_id == "carruselDestacadosNanoya" && activo == true][0]{
      titulo,
      "productos": productos[defined(@->precioMinorista) && @->precioMinorista > 0 && !coalesce(@->categoria->slug.current in $excluidas, false)]->{
        _id,
        idSistema,
        nombre,
        marca,
        descripcion,
        foto,
        "precio": precioMinorista,
        "descuento": coalesce(descuentoMinorista, 0),
        categoria->{
          _id,
          nombre,
          "slug": slug.current,
          orden,
          activa
        },
        talle,
        tallesCombo,
        presentacion,
        enStock,
        vendePorCaja,
        "slug": slug.current
      }
    }
  `,
    { excluidas: config.categoriasExcluidas }
  )
  if (!doc) return null
  const productos = (doc.productos ?? []).filter((p): p is Producto => !!p && p.enStock)
  if (productos.length === 0) return null
  return { titulo: doc.titulo ?? '', productos }
}

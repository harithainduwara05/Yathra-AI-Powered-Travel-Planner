import PHOTOS from '../../data/photos.json'

/**
 * One of our own photos (/images/name.jpg). The browser gets small WebP copies to choose from and loads only the
 * one that fits; scripts/make_photos.py makes them. Any other address is shown as it is.
 *
 * sizes: how wide the photo is on the page. BLURRED is for photos behind a blur, where the smallest is enough.
 */
export default function Photo({ src, sizes = '100vw', alt = '', ...props }) {
  const name = src?.match(/^\/images\/([\w-]+)\.jpg$/)?.[1]
  const srcSet = PHOTOS[name]?.map((w) => `/images/webp/${name}-${w}.webp ${w}w`).join(', ')
  // loading and srcSet come before src, or some browsers start on the JPG first
  return <img {...props} alt={alt} sizes={srcSet && sizes} srcSet={srcSet} src={src} />
}

// eslint-disable-next-line react-refresh/only-export-components
export const BLURRED = '1px'

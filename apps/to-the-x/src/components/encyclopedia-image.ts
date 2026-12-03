const IMAGE_ORIGIN = 'https://encyclopedia.invalid'
const images = import.meta.glob<string>('../content/encyclopedia/images/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
})
/** Only images bundled with the encyclopedia can be loaded by Markdown. */
export const encyclopediaImage = (source: string, url: string): string | undefined => {
  try {
    const target = new URL(url, `${IMAGE_ORIGIN}/${source}`)
    return target.origin === IMAGE_ORIGIN
      ? images[`../content/encyclopedia${target.pathname}`]
      : undefined
  } catch {
    return undefined
  }
}

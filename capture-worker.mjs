import { imageData, loadTemplates, bestMatch, readLayout } from './capture-match.mjs'
import { locateBoard, readGround, readTier } from './capture-board.mjs'
import { readTrays } from './capture-trays.mjs'

async function decode(blob) {
  const bitmap = await createImageBitmap(blob)
  try {
    const scale = Math.min(1, 2400 / bitmap.height, 5400 / bitmap.width)
    const w = Math.round(bitmap.width * scale),
      h = Math.round(bitmap.height * scale)
    const surface = new OffscreenCanvas(w, h)
    const context = surface.getContext('2d', { willReadFrequently: true })
    context.drawImage(bitmap, 0, 0, w, h)
    return imageData(context.getImageData(0, 0, w, h))
  } finally {
    bitmap.close()
  }
}

self.onmessage = async ({ data: file }) => {
  try {
    const [image, templates] = await Promise.all([
      decode(file),
      loadTemplates(async (path) => {
        const response = await fetch(path)
        if (!response.ok) throw new Error()
        return decode(await response.blob())
      }),
    ])
    const geometry = locateBoard(image, templates, bestMatch)
    const layout = readLayout(image, geometry, templates, readGround, readTier)
    const trays = readTrays(image, geometry, templates, bestMatch)
    self.postMessage({ ...layout, ...trays, geometry, width: image.w, height: image.h })
  } catch {
    self.postMessage({ error: true })
  }
}

const MAX_SIDE = 1200

/** A smaller copy of a photo, so big phone pictures upload fast. The original when the browser cannot read it. */
export async function shrinkPhoto(file) {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff' // see-through parts would turn black
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return (await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.9))) ?? file
  } catch {
    return file // the server says what is wrong with it
  }
}

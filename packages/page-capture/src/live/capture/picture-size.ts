export async function pictureSize(dataUrl: string): Promise<{ width: number; height: number }> {
  const image = new Image()
  image.src = dataUrl
  try {
    await image.decode()
    return { width: image.naturalWidth, height: image.naturalHeight }
  } catch {
    return { width: 0, height: 0 }
  }
}

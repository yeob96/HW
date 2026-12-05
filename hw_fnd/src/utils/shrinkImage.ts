/** 올리기 전에 사진을 줄인다 — 긴 변 1600px, JPEG 85%. 휴대폰 사진(수 MB)을 수백 KB 로 */
const MAX_SIDE = 1600

export async function shrinkImage(file: File): Promise<Blob> {
  // 움직이는 GIF 는 캔버스로 그리면 첫 장만 남으므로 그대로 둔다
  if (file.type === 'image/gif') return file
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return file // 브라우저가 못 읽는 형식이면 서버가 판단하게
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  // 이미 작고 가벼우면 손대지 않는다
  if (scale === 1 && file.size < 500_000) {
    bitmap.close()
    return file
  }
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    return file
  }
  // PNG 투명 부분이 검게 나오지 않게 흰 바탕
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob) return file
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
}

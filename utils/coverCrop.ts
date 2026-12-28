export type CoverCrop = {
  /** Source rectangle to draw, in source pixels */
  sx: number
  sy: number
  sw: number
  sh: number
  /** Output size */
  width: number
  height: number
}

/**
 * Crops a `srcWidth`×`srcHeight` image to the target aspect ratio around its centre (like
 * object-fit: cover) and sizes the output to the target, never larger than the source allows.
 */
export const coverCrop = (srcWidth: number, srcHeight: number, targetWidth: number, targetHeight: number): CoverCrop => {
  const scale = Math.max(targetWidth / srcWidth, targetHeight / srcHeight)
  const sw = targetWidth / scale
  const sh = targetHeight / scale
  // Scaling up adds bytes, not detail: a small photo keeps its own resolution
  const outputScale = Math.min(scale, 1)
  return {
    sx: Math.round((srcWidth - sw) / 2),
    sy: Math.round((srcHeight - sh) / 2),
    sw: Math.round(sw),
    sh: Math.round(sh),
    width: Math.round(sw * outputScale),
    height: Math.round(sh * outputScale),
  }
}

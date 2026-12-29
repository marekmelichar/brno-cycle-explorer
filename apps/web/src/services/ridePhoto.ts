import type { RidePhoto } from './rideDb';

const COVER = 1600;
const THUMB = 192;

function toCanvas(img: HTMLImageElement, w: number, h: number, crop: boolean): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.imageSmoothingQuality = 'high';
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  if (crop) ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, w, h);
  else ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}

/**
 * The chosen picture as a cover: drawn again in a smaller size, so nothing of the original file stays,
 * neither its megabytes nor the place where it was taken. Throws when the browser cannot read it.
 */
export async function makeCover(file: Blob): Promise<{ photo: RidePhoto; thumb: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); // turns the picture by its orientation, and reads HEIC where the system can
    img.src = url;
    await img.decode();
    const k = Math.min(1, COVER / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = toCanvas(img, Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)), false);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (!blob) throw new Error('not encoded');
    return { photo: { type: blob.type, bytes: await blob.arrayBuffer() }, thumb: toCanvas(img, THUMB, THUMB, true).toDataURL('image/jpeg', 0.75) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

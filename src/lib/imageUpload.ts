const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function isAllowedImageSrc(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed)) return true;
  return SAFE_DATA_IMAGE_RE.test(trimmed);
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = objectUrl;
  });
}

function encodeCanvas(canvas: HTMLCanvasElement, mime: string, quality: number): string {
  return canvas.toDataURL(mime, quality);
}

/**
 * Compresses a user-selected image file directly in the browser to a compact
 * WebP or JPEG data URL so icons and screenshots can be uploaded from any
 * device without requiring external file storage buckets.
 */
export async function compressImageFileToDataUrl(
  file: File,
  options: { maxWidth: number; maxHeight: number; maxChars: number }
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a PNG, JPG, or WebP image file.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Selected image is too large (max 12 MB).');
  }

  const img = await loadImageFromFile(file);
  const ratio = Math.min(1, options.maxWidth / img.width, options.maxHeight / img.height);
  let targetWidth = Math.max(1, Math.round(img.width * ratio));
  let targetHeight = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image processing.');
  }

  const qualities = [0.85, 0.72, 0.58, 0.45];
  const mimes = ['image/webp', 'image/jpeg'];

  for (let pass = 0; pass < 3; pass += 1) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    for (const mime of mimes) {
      for (const quality of qualities) {
        const result = encodeCanvas(canvas, mime, quality);
        if (SAFE_DATA_IMAGE_RE.test(result) && result.length <= options.maxChars) {
          return result;
        }
      }
    }

    targetWidth = Math.max(64, Math.round(targetWidth * 0.72));
    targetHeight = Math.max(64, Math.round(targetHeight * 0.72));
  }

  throw new Error('Could not compress this image small enough for storage. Try a smaller image.');
}

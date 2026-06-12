import type { CropRect, UploadedImage } from './types';

export function fileToUploadedImage(file: File): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const src = String(reader.result);
      const image = new Image();

      image.onload = () => {
        resolve({
          id: crypto.randomUUID(),
          name: file.name,
          src,
          width: image.naturalWidth,
          height: image.naturalHeight,
        });
      };
      image.onerror = () => reject(new Error(`Could not read image dimensions for ${file.name}`));
      image.src = src;
    };

    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function cropImage(source: UploadedImage, crop: CropRect): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.onload = () => {
      const sourceX = Math.round((crop.x / 100) * image.naturalWidth);
      const sourceY = Math.round((crop.y / 100) * image.naturalHeight);
      const sourceWidth = Math.max(1, Math.round((crop.width / 100) * image.naturalWidth));
      const sourceHeight = Math.max(1, Math.round((crop.height / 100) * image.naturalHeight));
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');

      if (!context) {
        reject(new Error('Canvas is not available in this browser.'));
        return;
      }

      canvas.width = sourceWidth;
      canvas.height = sourceHeight;
      context.drawImage(
        image,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        0,
        0,
        sourceWidth,
        sourceHeight,
      );
      resolve(canvas.toDataURL('image/png'));
    };

    image.onerror = () => reject(new Error(`Could not crop ${source.name}`));
    image.src = source.src;
  });
}

export function clampCrop(crop: CropRect): CropRect {
  const x = clamp(crop.x, 0, 99);
  const y = clamp(crop.y, 0, 99);
  const width = clamp(crop.width, 1, 100 - x);
  const height = clamp(crop.height, 1, 100 - y);

  return { x, y, width, height };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

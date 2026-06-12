import type { CropRect, OrientationAnalysis, ProjectionKind, UploadedImage, ViewKind } from './types';

const ANALYSIS_MAX_EDGE = 320;
const CROP_PADDING_RATIO = 0.02;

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

export async function processUploadedImage(image: UploadedImage): Promise<{
  analysis: OrientationAnalysis;
  croppedSrc: string;
}> {
  const raster = await loadImageRaster(image);
  const crop = detectContentCrop(raster);
  const analysis = analyzeOrientation(raster, image.name, crop);
  const croppedSrc = await cropImage(image, crop);

  return { analysis, croppedSrc };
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

type ImageRaster = {
  data: Uint8ClampedArray;
  width: number;
  height: number;
};

async function loadImageRaster(image: UploadedImage): Promise<ImageRaster> {
  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      const scale = Math.min(1, ANALYSIS_MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');

      if (!context) {
        reject(new Error('Canvas is not available in this browser.'));
        return;
      }

      canvas.width = width;
      canvas.height = height;
      context.drawImage(img, 0, 0, width, height);
      const imageData = context.getImageData(0, 0, width, height);
      resolve({ data: imageData.data, width, height });
    };

    img.onerror = () => reject(new Error(`Could not analyze ${image.name}`));
    img.src = image.src;
  });
}

function detectContentCrop(raster: ImageRaster): CropRect {
  const { data, width, height } = raster;
  const background = estimateBackgroundColor(data, width, height);
  const threshold = 28;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const distance = colorDistance(
        data[index],
        data[index + 1],
        data[index + 2],
        background.r,
        background.g,
        background.b,
      );

      if (distance > threshold) {
        found = true;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }

  if (!found) {
    return { x: 0, y: 0, width: 100, height: 100 };
  }

  const padX = Math.round((maxX - minX + 1) * CROP_PADDING_RATIO);
  const padY = Math.round((maxY - minY + 1) * CROP_PADDING_RATIO);
  minX = clamp(minX - padX, 0, width - 1);
  minY = clamp(minY - padY, 0, height - 1);
  maxX = clamp(maxX + padX, 0, width - 1);
  maxY = clamp(maxY + padY, 0, height - 1);

  return {
    x: (minX / width) * 100,
    y: (minY / height) * 100,
    width: ((maxX - minX + 1) / width) * 100,
    height: ((maxY - minY + 1) / height) * 100,
  };
}

function analyzeOrientation(raster: ImageRaster, fileName: string, crop: CropRect): OrientationAnalysis {
  const filenameHint = orientationFromFileName(fileName);
  const metrics = computeImageMetrics(raster, crop);

  if (metrics.schematicScore > 0.62) {
    return buildAnalysis('schematic', 'schematic', crop);
  }

  if (filenameHint) {
    const projection = projectionForViewKind(filenameHint, metrics);
    return buildAnalysis(filenameHint, projection, crop);
  }

  if (metrics.orthographicScore > 0.58) {
    const orientation = metrics.horizontalDominance > metrics.verticalDominance ? 'front' : 'side';
    return buildAnalysis(orientation, 'orthographic', crop);
  }

  if (metrics.isometricScore > metrics.perspectiveScore + 0.08) {
    return buildAnalysis('isometric', 'isometric', crop);
  }

  if (metrics.topViewScore > 0.55) {
    return buildAnalysis('top', 'orthographic', crop);
  }

  if (metrics.perspectiveScore > metrics.isometricScore) {
    const orientation = metrics.centerOfMassX < -0.08 ? 'side' : metrics.centerOfMassX > 0.08 ? 'perspective' : 'front';
    const resolvedOrientation = orientation === 'front' ? 'perspective' : orientation;
    return buildAnalysis(resolvedOrientation, 'perspective', crop);
  }

  return buildAnalysis('isometric', 'isometric', crop);
}

function buildAnalysis(orientation: ViewKind, projection: ProjectionKind, crop: CropRect): OrientationAnalysis {
  return {
    orientation,
    projection,
    orientationLabel: orientationLabelFor(orientation),
    projectionLabel: projectionLabelFor(projection),
    crop,
  };
}

function orientationFromFileName(fileName: string): ViewKind | null {
  const normalized = fileName.toLowerCase();
  if (normalized.includes('iso')) return 'isometric';
  if (normalized.includes('front')) return 'front';
  if (normalized.includes('side') || normalized.includes('right') || normalized.includes('left')) return 'side';
  if (normalized.includes('top') || normalized.includes('plan')) return 'top';
  if (normalized.includes('schem') || normalized.includes('drawing') || normalized.includes('dim')) return 'schematic';
  if (normalized.includes('persp') || normalized.includes('angle') || normalized.includes('photo')) return 'perspective';
  return null;
}

function projectionForViewKind(kind: ViewKind, metrics: ImageMetrics): ProjectionKind {
  if (kind === 'schematic') return 'schematic';
  if (kind === 'isometric') return 'isometric';
  if (kind === 'perspective') return 'perspective';
  if (kind === 'front' || kind === 'side' || kind === 'top') {
    return metrics.isometricScore > metrics.perspectiveScore + 0.12 ? 'isometric' : 'orthographic';
  }
  return 'perspective';
}

function orientationLabelFor(orientation: ViewKind): string {
  const labels: Record<ViewKind, string> = {
    isometric: 'Isometric',
    perspective: 'Angled / 3-4 view',
    front: 'Front',
    side: 'Side',
    top: 'Top / plan',
    schematic: 'Schematic',
  };
  return labels[orientation];
}

function projectionLabelFor(projection: ProjectionKind): string {
  const labels: Record<ProjectionKind, string> = {
    isometric: 'Isometric',
    perspective: 'Perspective',
    orthographic: 'Orthographic',
    schematic: 'Technical drawing',
  };
  return labels[projection];
}

type ImageMetrics = {
  schematicScore: number;
  isometricScore: number;
  perspectiveScore: number;
  orthographicScore: number;
  topViewScore: number;
  horizontalDominance: number;
  verticalDominance: number;
  centerOfMassX: number;
};

function computeImageMetrics(raster: ImageRaster, crop: CropRect): ImageMetrics {
  const { data, width, height } = raster;
  const background = estimateBackgroundColor(data, width, height);
  const cropX = Math.floor((crop.x / 100) * width);
  const cropY = Math.floor((crop.y / 100) * height);
  const cropW = Math.max(1, Math.ceil((crop.width / 100) * width));
  const cropH = Math.max(1, Math.ceil((crop.height / 100) * height));
  const angleBuckets = new Array(18).fill(0);
  let edgeCount = 0;
  let foregroundCount = 0;
  let massX = 0;
  let horizontalEdges = 0;
  let verticalEdges = 0;
  let nearWhiteCount = 0;

  for (let y = cropY + 1; y < cropY + cropH - 1; y += 1) {
    for (let x = cropX + 1; x < cropX + cropW - 1; x += 1) {
      const index = (y * width + x) * 4;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      const distance = colorDistance(r, g, b, background.r, background.g, background.b);

      if (distance > 24) {
        foregroundCount += 1;
        massX += x;
      }

      if (luminance(r, g, b) > 235) {
        nearWhiteCount += 1;
      }

      const gx = luminance(data[index + 4], data[index + 5], data[index + 6]) - luminance(data[index - 4], data[index - 3], data[index - 2]);
      const gy =
        luminance(data[(y + 1) * width * 4 + x * 4], data[(y + 1) * width * 4 + x * 4 + 1], data[(y + 1) * width * 4 + x * 4 + 2]) -
        luminance(data[(y - 1) * width * 4 + x * 4], data[(y - 1) * width * 4 + x * 4 + 1], data[(y - 1) * width * 4 + x * 4 + 2]);
      const magnitude = Math.hypot(gx, gy);

      if (magnitude < 18) {
        continue;
      }

      edgeCount += 1;
      const angle = ((Math.atan2(gy, gx) * 180) / Math.PI + 180) % 180;
      angleBuckets[Math.min(17, Math.floor(angle / 10))] += magnitude;

      if (Math.abs(gy) < Math.abs(gx) * 0.45) {
        horizontalEdges += magnitude;
      }
      if (Math.abs(gx) < Math.abs(gy) * 0.45) {
        verticalEdges += magnitude;
      }
    }
  }

  const regionPixels = cropW * cropH;
  const schematicScore = nearWhiteCount / Math.max(1, regionPixels) * 0.55 + (edgeCount / Math.max(1, regionPixels)) * 8;
  const isometricScore = bucketTrioScore(angleBuckets, [3, 9, 15]);
  const perspectiveScore = bucketPairScore(angleBuckets, [2, 11]) + bucketPairScore(angleBuckets, [5, 14]) * 0.7;
  const orthographicScore = (horizontalEdges + verticalEdges) / Math.max(1, edgeCount);
  const topViewScore =
    foregroundCount > 0
      ? clamp((cropW / Math.max(1, cropH) - 0.9) * 0.35 + orthographicScore * 0.35, 0, 1)
      : 0;
  const centerOfMassX =
    foregroundCount > 0 ? massX / foregroundCount / Math.max(1, width - 1) - 0.5 : 0;

  return {
    schematicScore: clamp(schematicScore, 0, 1),
    isometricScore: clamp(isometricScore / Math.max(1, edgeCount / 40), 0, 1),
    perspectiveScore: clamp(perspectiveScore / Math.max(1, edgeCount / 40), 0, 1),
    orthographicScore: clamp(orthographicScore, 0, 1),
    topViewScore: clamp(topViewScore, 0, 1),
    horizontalDominance: horizontalEdges,
    verticalDominance: verticalEdges,
    centerOfMassX,
  };
}

function bucketTrioScore(buckets: number[], centers: number[]) {
  return centers.reduce((sum, center) => sum + buckets[center] + buckets[(center + 1) % 18] + buckets[(center + 17) % 18], 0);
}

function bucketPairScore(buckets: number[], centers: number[]) {
  return centers.reduce((sum, center) => sum + buckets[center] + buckets[(center + 1) % 18], 0);
}

function estimateBackgroundColor(data: Uint8ClampedArray, width: number, height: number) {
  const samples: Array<{ r: number; g: number; b: number }> = [];
  const samplePoints = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
    [Math.floor(width / 2), 0],
    [Math.floor(width / 2), height - 1],
    [0, Math.floor(height / 2)],
    [width - 1, Math.floor(height / 2)],
  ];

  for (const [x, y] of samplePoints) {
    const index = (y * width + x) * 4;
    samples.push({ r: data[index], g: data[index + 1], b: data[index + 2] });
  }

  return {
    r: median(samples.map((sample) => sample.r)),
    g: median(samples.map((sample) => sample.g)),
    b: median(samples.map((sample) => sample.b)),
  };
}

function luminance(r: number, g: number, b: number) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function colorDistance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number) {
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

function median(values: number[]) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

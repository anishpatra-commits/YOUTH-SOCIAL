const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

export interface ProcessedStudyFile {
  fileName: string;
  mimeType: 'image/jpeg' | 'application/pdf';
  base64: string;
  previewUrl?: string;
  exifStripped: boolean;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

function stripImageExifViaCanvas(dataUrl: string): Promise<{ base64: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1600;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not process image canvas.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const strippedUrl = canvas.toDataURL('image/jpeg', 0.88);
      const base64 = strippedUrl.split(',')[1] ?? '';
      resolve({ base64, previewUrl: strippedUrl });
    };
    img.onerror = () => reject(new Error('Could not decode uploaded image.'));
    img.src = dataUrl;
  });
}

export async function processStudyUpload(file: File): Promise<ProcessedStudyFile> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('File must be 6 MB or smaller.');
  }

  if (file.type === 'application/pdf') {
    const dataUrl = await readFileAsDataUrl(file);
    const base64 = dataUrl.split(',')[1] ?? '';
    return {
      fileName: file.name,
      mimeType: 'application/pdf',
      base64,
      exifStripped: false,
    };
  }

  if (ALLOWED_IMAGE_TYPES.has(file.type)) {
    const dataUrl = await readFileAsDataUrl(file);
    const { base64, previewUrl } = await stripImageExifViaCanvas(dataUrl);
    return {
      fileName: file.name,
      mimeType: 'image/jpeg',
      base64,
      previewUrl,
      exifStripped: true,
    };
  }

  throw new Error('Unsupported file type. Please upload a JPG, PNG, WebP photo, or PDF.');
}

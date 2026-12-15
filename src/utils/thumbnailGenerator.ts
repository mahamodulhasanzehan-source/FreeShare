const MAX_THUMB_DIM = 480;
const JPEG_QUALITY = 0.76;

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv', 'avi']);

function drawScaledToJpeg(
  source: HTMLImageElement | HTMLVideoElement,
  srcWidth: number,
  srcHeight: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (!srcWidth || !srcHeight) {
      resolve(null);
      return;
    }

    const scale = Math.min(1, MAX_THUMB_DIM / Math.max(srcWidth, srcHeight));
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve(null);
      return;
    }

    ctx.drawImage(source, 0, 0, width, height);
    canvas.toBlob(
      (blob) => resolve(blob || null),
      'image/jpeg',
      JPEG_QUALITY
    );
  });
}

function generateImageThumbnail(file: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    }, 5000);

    img.onload = async () => {
      clearTimeout(timer);
      try {
        const blob = await drawScaledToJpeg(img, img.naturalWidth, img.naturalHeight);
        resolve(blob);
      } catch {
        resolve(null);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };

    img.src = objectUrl;
  });
}

function generateVideoThumbnail(file: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    let settled = false;
    let seekTimer: number | null = null;
    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (seekTimer !== null) clearTimeout(seekTimer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(blob);
    };

    const timer = window.setTimeout(() => finish(null), 8000);

    const captureFrame = async () => {
      try {
        const blob = await drawScaledToJpeg(video, video.videoWidth, video.videoHeight);
        finish(blob);
      } catch {
        finish(null);
      }
    };

    video.onloadeddata = () => {
      const targetTime =
        Number.isFinite(video.duration) && video.duration > 0.4
          ? Math.min(0.6, video.duration * 0.15)
          : 0;
      if (targetTime > 0) {
        seekTimer = window.setTimeout(() => captureFrame(), 1500);
        try {
          video.currentTime = targetTime;
        } catch {
          captureFrame();
        }
      } else {
        captureFrame();
      }
    };

    video.onseeked = () => {
      captureFrame();
    };

    video.onerror = () => {
      finish(null);
    };

    video.src = objectUrl;
    video.load();
  });
}

export async function generateClientThumbnail(file: File): Promise<Blob | null> {
  try {
    const ext = (file.name.match(/\.([a-zA-Z0-9]+)$/)?.[1] || '').toLowerCase();
    const mime = (file.type || '').toLowerCase();

    if (ext === 'svg' || mime === 'image/svg+xml') {
      return null;
    }

    if (mime.startsWith('image/') || IMAGE_EXTS.has(ext)) {
      if (file.size <= 35 * 1024) return null;
      return await generateImageThumbnail(file);
    }

    if (mime.startsWith('video/') || VIDEO_EXTS.has(ext)) {
      return await generateVideoThumbnail(file);
    }

    return null;
  } catch {
    return null;
  }
}

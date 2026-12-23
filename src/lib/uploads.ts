import { auth } from './firebase';

export interface UploadResult {
  url: string;
  filename: string;
  storedName: string;
  sizeBytes: number;
  mimeType: string;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadFileAuthenticated(file: File): Promise<UploadResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Connectez-vous pour téléverser un fichier.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('La taille maximale autorisée est de 12 Mo.');
  }
  const token = await user.getIdToken();
  const dataBase64 = await fileToBase64(file);

  const response = await fetch('/api/uploads', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      filename: file.name,
      dataBase64,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<UploadResult> & {
    error?: string;
  };
  if (!response.ok || !payload.url) {
    throw new Error(payload.error || 'Échec du téléversement.');
  }
  return {
    url: payload.url,
    filename: payload.filename || file.name,
    storedName: payload.storedName || '',
    sizeBytes: payload.sizeBytes || file.size,
    mimeType: payload.mimeType || file.type,
  };
}

export function isSafeResourceUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/api/uploads/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getMediaKind(url: string | undefined): 'video' | 'audio' | 'image' | 'link' | null {
  if (!url || !isSafeResourceUrl(url)) return null;
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.mp4') || clean.endsWith('.webm')) return 'video';
  if (clean.endsWith('.mp3') || clean.endsWith('.wav')) return 'audio';
  if (
    clean.endsWith('.png') ||
    clean.endsWith('.jpg') ||
    clean.endsWith('.jpeg') ||
    clean.endsWith('.webp')
  ) {
    return 'image';
  }
  return 'link';
}

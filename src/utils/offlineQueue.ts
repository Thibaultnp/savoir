export type OfflineAction =
  | {
      id: string;
      kind: 'note';
      uid: string;
      courseId: string;
      content: string;
      createdAt: string;
    }
  | {
      id: string;
      kind: 'chat';
      classId: string;
      senderId: string;
      senderName: string;
      senderRole: 'student' | 'teacher' | 'admin';
      text: string;
      createdAt: string;
    };

const STORAGE_KEY = 'savoir_offline_sync_queue';

export function readOfflineQueue(): OfflineAction[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineAction(action: OfflineAction): void {
  const queue = readOfflineQueue();
  const next =
    action.kind === 'note'
      ? [...queue.filter((q) => !(q.kind === 'note' && q.courseId === action.courseId)), action]
      : [...queue, action];
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(-50)));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearOfflineQueue(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

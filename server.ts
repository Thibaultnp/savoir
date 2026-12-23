import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import { createServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPLOAD_DIR = path.resolve(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Read public Firebase web config apiKey to verify Auth ID tokens server-side
let firebaseApiKey = '';
try {
  const rawConfig = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
  const parsed = JSON.parse(rawConfig) as { apiKey?: string };
  firebaseApiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
} catch {
  firebaseApiKey = '';
}

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MB
const ALLOWED_UPLOAD_TYPES = new Map<string, { mime: string; inline: boolean }>([
  ['.pdf', { mime: 'application/pdf', inline: true }],
  ['.png', { mime: 'image/png', inline: true }],
  ['.jpg', { mime: 'image/jpeg', inline: true }],
  ['.jpeg', { mime: 'image/jpeg', inline: true }],
  ['.webp', { mime: 'image/webp', inline: true }],
  ['.mp3', { mime: 'audio/mpeg', inline: true }],
  ['.wav', { mime: 'audio/wav', inline: true }],
  ['.mp4', { mime: 'video/mp4', inline: true }],
  ['.webm', { mime: 'video/webm', inline: true }],
  ['.txt', { mime: 'text/plain; charset=utf-8', inline: false }],
  ['.md', { mime: 'text/plain; charset=utf-8', inline: false }],
  ['.py', { mime: 'text/plain; charset=utf-8', inline: false }],
  ['.js', { mime: 'text/plain; charset=utf-8', inline: false }],
  ['.ts', { mime: 'text/plain; charset=utf-8', inline: false }],
  ['.sql', { mime: 'text/plain; charset=utf-8', inline: false }],
  ['.zip', { mime: 'application/zip', inline: false }],
]);

async function verifyFirebaseBearerToken(req: express.Request): Promise<{ uid: string; email: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || !firebaseApiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: { localId?: string; email?: string }[];
    };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    return { uid: user.localId, email: user.email || '' };
  } catch {
    return null;
  }
}

type UserRole = 'student' | 'teacher' | 'admin';

interface RoomUser {
  id: string;
  name: string;
  role: UserRole;
  avatar: string;
  micOn: boolean;
  camOn: boolean;
  handRaised: boolean;
  joinedAt: string;
}

interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  sentAt: string;
}

interface BoardStroke {
  id: string;
  color: string;
  width: number;
  tool: 'pen' | 'highlighter' | 'eraser';
  points: { x: number; y: number }[];
  authorId: string;
}

interface RoomState {
  users: Map<string, { info: RoomUser; ws: WebSocket }>;
  messages: ChatMessage[];
  messageIds: Set<string>;
  strokes: BoardStroke[];
  strokeIds: Set<string>;
}

const rooms = new Map<string, RoomState>();

function getOrCreateRoom(roomId: string): RoomState {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      users: new Map(),
      messages: [],
      messageIds: new Set(),
      strokes: [],
      strokeIds: new Set(),
    };
    rooms.set(roomId, room);
  }
  return room;
}

function normalizeRole(value: unknown): UserRole {
  if (value === 'admin') return 'admin';
  if (value === 'teacher') return 'teacher';
  return 'student';
}

function broadcast(room: RoomState, payload: unknown, excludeId?: string) {
  const encoded = JSON.stringify(payload);
  for (const [uid, entry] of room.users.entries()) {
    if (excludeId && uid === excludeId) continue;
    if (entry.ws.readyState === WebSocket.OPEN) {
      entry.ws.send(encoded);
    }
  }
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function removeUserFromRoom(roomId: string | null, userId: string | null) {
  if (!roomId || !userId) return;
  const room = rooms.get(roomId);
  if (!room) return;
  if (room.users.delete(userId)) {
    broadcast(room, {
      type: 'room:users',
      users: Array.from(room.users.values()).map((u) => u.info),
    });
    broadcast(room, {
      type: 'rtc:peer_left',
      peerId: userId,
    });
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', rooms: rooms.size });
  });

  // WebRTC ICE/TURN server configuration (TURN credentials stay strictly server-side)
  app.get('/api/rtc-config', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }

    const iceServers: { urls: string | string[]; username?: string; credential?: string }[] = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];

    const turnUrl = (process.env.TURN_URL || '').trim();
    const turnUser = (process.env.TURN_USERNAME || '').trim();
    const turnCred = (process.env.TURN_CREDENTIAL || '').trim();
    const turnConfigured = Boolean(turnUrl);

    if (turnConfigured) {
      iceServers.push({
        urls: turnUrl,
        ...(turnUser ? { username: turnUser } : {}),
        ...(turnCred ? { credential: turnCred } : {}),
      });
    }

    res.json({ iceServers, turnConfigured });
  });

  // Secure authenticated file upload (PDF, images, audio, video, code)
  app.post('/api/uploads', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentification requise pour téléverser un fichier.' });
      return;
    }

    const originalName = sanitizeString(req.body?.filename, 140);
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    if (!originalName || !dataBase64) {
      res.status(400).json({ error: 'Fichier invalide ou manquant.' });
      return;
    }

    const ext = path.extname(originalName).toLowerCase();
    const allowed = ALLOWED_UPLOAD_TYPES.get(ext);
    if (!allowed) {
      res.status(400).json({
        error:
          'Format non autorisé. Formats acceptés : PDF, PNG, JPG, WEBP, MP3, WAV, MP4, WEBM, TXT, MD, PY, JS, TS, SQL, ZIP.',
      });
      return;
    }

    let buffer: Buffer;
    try {
      const cleaned = dataBase64.includes(',') ? dataBase64.split(',').pop() || '' : dataBase64;
      buffer = Buffer.from(cleaned, 'base64');
    } catch {
      res.status(400).json({ error: 'Encodage de fichier invalide.' });
      return;
    }

    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'Taille maximale autorisée : 12 Mo.' });
      return;
    }

    const storedName = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`;
    const resolved = path.resolve(UPLOAD_DIR, storedName);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(400).json({ error: 'Chemin de fichier invalide.' });
      return;
    }

    try {
      await fs.promises.writeFile(resolved, buffer);
      res.status(201).json({
        url: `/api/uploads/${storedName}`,
        filename: originalName,
        storedName,
        sizeBytes: buffer.length,
        mimeType: allowed.mime,
      });
    } catch {
      res.status(500).json({ error: 'Erreur lors de la sauvegarde du fichier.' });
    }
  });

  // Safe uploaded file download/stream with strict path confinement
  app.get('/api/uploads/:storedName', (req, res) => {
    const rawName = sanitizeString(req.params.storedName, 120);
    if (!/^[0-9]+-[a-f0-9]+\.[a-z0-9]+$/.test(rawName)) {
      res.status(400).json({ error: 'Nom de fichier invalide.' });
      return;
    }

    const ext = path.extname(rawName).toLowerCase();
    const allowed = ALLOWED_UPLOAD_TYPES.get(ext);
    if (!allowed) {
      res.status(404).json({ error: 'Fichier introuvable.' });
      return;
    }

    const resolved = path.resolve(UPLOAD_DIR, rawName);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Fichier introuvable.' });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', allowed.mime);
    res.setHeader(
      'Content-Disposition',
      `${allowed.inline ? 'inline' : 'attachment'}; filename="${rawName}"`
    );
    res.sendFile(resolved);
  });

  const summaryHandler = (req: express.Request, res: express.Response) => {
    const roomId = sanitizeString(req.params.roomId, 128);
    if (!roomId) {
      res.status(400).json({ error: 'Identifiant de salle requis.' });
      return;
    }
    const room = rooms.get(roomId);
    res.json({
      roomId,
      activeCount: room ? room.users.size : 0,
      messageCount: room ? room.messages.length : 0,
    });
  };

  app.get('/api/rooms/:roomId/summary', summaryHandler);
  app.get('/api/classes/:roomId/summary', summaryHandler);

  const server = createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let currentRoomId: string | null = null;
    let currentUserId: string | null = null;

    ws.on('message', (raw) => {
      let event: Record<string, unknown>;
      try {
        event = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = typeof event.type === 'string' ? event.type : '';

      if (type === 'room:join') {
        const roomId = sanitizeString(event.roomId, 128);
        const userId = sanitizeString(event.userId, 128);
        if (!roomId || !userId) return;

        if (currentRoomId && currentUserId && (currentRoomId !== roomId || currentUserId !== userId)) {
          removeUserFromRoom(currentRoomId, currentUserId);
        }

        currentRoomId = roomId;
        currentUserId = userId;

        const room = getOrCreateRoom(roomId);
        const userInfo: RoomUser = {
          id: userId,
          name: sanitizeString(event.name, 80) || 'Participant',
          role: normalizeRole(event.role),
          avatar: sanitizeString(event.avatar, 400),
          micOn: Boolean(event.micOn),
          camOn: Boolean(event.camOn),
          handRaised: Boolean(event.handRaised),
          joinedAt: new Date().toISOString(),
        };

        const existingPeerIds = Array.from(room.users.keys()).filter((id) => id !== userId);
        room.users.set(userId, { info: userInfo, ws });

        sendJson(ws, {
          type: 'room:init',
          roomId,
          users: Array.from(room.users.values()).map((u) => u.info),
          peerIds: existingPeerIds,
          messages: room.messages,
          strokes: room.strokes,
        });

        broadcast(
          room,
          {
            type: 'room:users',
            users: Array.from(room.users.values()).map((u) => u.info),
          },
          userId
        );
        return;
      }

      if (type === 'room:leave') {
        removeUserFromRoom(currentRoomId, currentUserId);
        currentRoomId = null;
        currentUserId = null;
        return;
      }

      if (!currentRoomId || !currentUserId) return;
      const room = getOrCreateRoom(currentRoomId);

      if (type === 'room:update_media') {
        const entry = room.users.get(currentUserId);
        if (!entry) return;
        if (typeof event.micOn === 'boolean') entry.info.micOn = event.micOn;
        if (typeof event.camOn === 'boolean') entry.info.camOn = event.camOn;
        if (typeof event.handRaised === 'boolean') entry.info.handRaised = event.handRaised;

        broadcast(room, {
          type: 'room:users',
          users: Array.from(room.users.values()).map((u) => u.info),
        });
        return;
      }

      if (type === 'chat:send') {
        const text = sanitizeString(event.text, 1000);
        if (!text) return;
        const id =
          sanitizeString(event.id, 128) ||
          `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        if (room.messageIds.has(id)) return;

        const entry = room.users.get(currentUserId);
        if (!entry) return;

        const msg: ChatMessage = {
          id,
          roomId: currentRoomId,
          senderId: entry.info.id,
          senderName: entry.info.name,
          senderRole: entry.info.role,
          text,
          sentAt: new Date().toISOString(),
        };
        room.messageIds.add(id);
        room.messages.push(msg);
        if (room.messages.length > 250) {
          const removed = room.messages.shift();
          if (removed) room.messageIds.delete(removed.id);
        }
        broadcast(room, { type: 'chat:message', message: msg });
        return;
      }

      if (type === 'chat:delete') {
        const id = sanitizeString(event.id, 128);
        if (!id) return;
        room.messages = room.messages.filter((m) => m.id !== id);
        room.messageIds.delete(id);
        broadcast(room, { type: 'chat:deleted', id });
        return;
      }

      if (type === 'board:stroke') {
        const stroke = event.stroke as Partial<BoardStroke> | undefined;
        if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;
        const id = sanitizeString(stroke.id, 128);
        if (!id || room.strokeIds.has(id)) return;

        const validTool =
          stroke.tool === 'highlighter' || stroke.tool === 'eraser' ? stroke.tool : 'pen';
        const sanitizedStroke: BoardStroke = {
          id,
          color: sanitizeString(stroke.color, 32) || '#0F172A',
          width: typeof stroke.width === 'number' ? Math.max(1, Math.min(40, stroke.width)) : 3,
          tool: validTool,
          points: stroke.points
            .slice(0, 600)
            .filter(
              (pt): pt is { x: number; y: number } =>
                typeof pt?.x === 'number' && typeof pt?.y === 'number'
            )
            .map((pt) => ({ x: pt.x, y: pt.y })),
          authorId: currentUserId,
        };

        room.strokeIds.add(id);
        room.strokes.push(sanitizedStroke);
        if (room.strokes.length > 800) {
          const removed = room.strokes.shift();
          if (removed) room.strokeIds.delete(removed.id);
        }
        broadcast(room, { type: 'board:stroke', stroke: sanitizedStroke }, currentUserId);
        return;
      }

      if (type === 'board:clear') {
        room.strokes = [];
        room.strokeIds.clear();
        broadcast(room, { type: 'board:clear' });
        return;
      }

      if (type === 'rtc:signal') {
        const targetId = sanitizeString(event.targetId, 128);
        if (!targetId) return;
        const target = room.users.get(targetId);
        if (!target) return;
        sendJson(target.ws, {
          type: 'rtc:signal',
          fromId: currentUserId,
          signal: event.signal,
        });
      }
    });

    ws.on('close', () => {
      removeUserFromRoom(currentRoomId, currentUserId);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: ['.run.app', 'localhost', '127.0.0.1'],
        ws: {
          server,
          path: '/__vite_hmr',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Savoir server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

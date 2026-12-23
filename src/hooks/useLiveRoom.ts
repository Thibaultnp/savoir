import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BoardStroke,
  ChatMessage,
  LiveHomeworkState,
  LiveQuestion,
  RoomUser,
  UserRole,
} from '../types/edu';

export type RtcSignalHandler = (fromId: string, signal: unknown) => void;
export type PeerLeftHandler = (peerId: string) => void;

interface UseLiveRoomOptions {
  roomId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  userAvatar: string;
  micOn: boolean;
  camOn: boolean;
  handRaised: boolean;
  enabled: boolean;
  onRtcSignal?: RtcSignalHandler;
  onPeerLeft?: PeerLeftHandler;
}

export function useLiveRoom({
  roomId,
  userId,
  userName,
  userRole,
  userAvatar,
  micOn,
  camOn,
  handRaised,
  enabled,
  onRtcSignal,
  onPeerLeft,
}: UseLiveRoomOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const onRtcSignalRef = useRef<RtcSignalHandler | undefined>(onRtcSignal);
  const onPeerLeftRef = useRef<PeerLeftHandler | undefined>(onPeerLeft);
  onRtcSignalRef.current = onRtcSignal;
  onPeerLeftRef.current = onPeerLeft;

  const [connected, setConnected] = useState(false);
  const [users, setUsers] = useState<RoomUser[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [strokes, setStrokes] = useState<BoardStroke[]>([]);
  const [liveHomework, setLiveHomework] = useState<LiveHomeworkState | null>(null);

  const joinRef = useRef({
    roomId,
    userId,
    userName,
    userRole,
    userAvatar,
    micOn,
    camOn,
    handRaised,
  });
  joinRef.current = { roomId, userId, userName, userRole, userAvatar, micOn, camOn, handRaised };

  useEffect(() => {
    setUsers([]);
    setMessages([]);
    setStrokes([]);
    setLiveHomework(null);
    setConnected(false);

    if (!enabled || !roomId || !userId) return;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        if (disposed) return;
        setConnected(true);
        const cur = joinRef.current;
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomId: cur.roomId,
            userId: cur.userId,
            name: cur.userName,
            role: cur.userRole,
            avatar: cur.userAvatar,
            micOn: cur.micOn,
            camOn: cur.camOn,
            handRaised: cur.handRaised,
          })
        );
      });

      ws.addEventListener('message', (event) => {
        try {
          const data = JSON.parse(String(event.data));
          if (data.type === 'room:init') {
            if (Array.isArray(data.users)) setUsers(data.users);
            if (Array.isArray(data.messages)) setMessages(data.messages);
            if (Array.isArray(data.strokes)) setStrokes(data.strokes);
            setLiveHomework(data.liveHomework ?? null);
          } else if (data.type === 'room:users' && Array.isArray(data.users)) {
            setUsers(data.users);
          } else if (data.type === 'chat:message' && data.message) {
            setMessages((prev) =>
              prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
            );
          } else if (data.type === 'board:stroke' && data.stroke) {
            setStrokes((prev) =>
              prev.some((s) => s.id === data.stroke.id) ? prev : [...prev, data.stroke]
            );
          } else if (data.type === 'board:clear') {
            setStrokes([]);
          } else if (data.type === 'live:state') {
            setLiveHomework(data.liveHomework ?? null);
          } else if (data.type === 'rtc:signal' && data.fromId) {
            onRtcSignalRef.current?.(String(data.fromId), data.signal);
          } else if (data.type === 'rtc:peer_left' && data.peerId) {
            onPeerLeftRef.current?.(String(data.peerId));
          }
        } catch {
          // Ignore malformed packets
        }
      });

      ws.addEventListener('close', () => {
        setConnected(false);
        if (!disposed) {
          reconnectTimerRef.current = window.setTimeout(connect, 2000);
        }
      });
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'room:leave' }));
      }
      ws?.close();
      wsRef.current = null;
    };
  }, [enabled, roomId, userId, userRole]);

  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'room:update_media',
        micOn,
        camOn,
        handRaised,
      })
    );
  }, [micOn, camOn, handRaised]);

  const sendMessage = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'chat:send', id, text: trimmed }));
    }
  }, []);

  const sendStroke = useCallback((stroke: BoardStroke) => {
    setStrokes((prev) => (prev.some((s) => s.id === stroke.id) ? prev : [...prev, stroke]));
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'board:stroke', stroke }));
    }
  }, []);

  const clearBoard = useCallback(() => {
    setStrokes([]);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'board:clear' }));
    }
  }, []);

  const startLiveHomework = useCallback(
    (payload: {
      id: string;
      title: string;
      subject: string;
      instructions: string;
      questions: LiveQuestion[];
      durationMinutes: number;
    }) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'live:start',
            durationMinutes: payload.durationMinutes,
            liveHomework: payload,
          })
        );
      }
    },
    []
  );

  const submitLiveAnswer = useCallback((answers: Record<string, string>, studentName: string) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'live:answer',
          answers,
          studentName,
        })
      );
    }
  }, []);

  const endLiveHomework = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'live:end' }));
    }
  }, []);

  const sendRtcSignal = useCallback((targetId: string, signal: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'rtc:signal', targetId, signal }));
    }
  }, []);

  return {
    connected,
    users,
    messages,
    strokes,
    liveHomework,
    sendMessage,
    sendStroke,
    clearBoard,
    startLiveHomework,
    submitLiveAnswer,
    endLiveHomework,
    sendRtcSignal,
  };
}

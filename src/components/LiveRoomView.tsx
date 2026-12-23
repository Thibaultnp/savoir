import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  ClipboardList,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  Hand,
  Link2,
  MessageCircle,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Send,
  Trash2,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { useLiveRoom } from '../hooks/useLiveRoom';
import { useWebRTC } from '../hooks/useWebRTC';
import { db } from '../lib/firebase';
import {
  deleteClassChatMessage,
  loadClassMembers,
  recordClassAttendance,
  saveClassChatMessage,
  tsToIso,
  updateClassMeetUrl,
  updateClassStatus,
} from '../lib/firestoreSync';
import { createGoogleMeetSpace, isValidGoogleMeetUrl } from '../lib/googleMeet';
import type {
  AttendanceRecord,
  BoardStroke,
  ClassGroup,
  ClassMember,
  PersistentChatMessage,
  UserProfile,
} from '../types/edu';
import { enqueueOfflineAction } from '../utils/offlineQueue';
import { buildCsvContent, formatDateTimeFr, getRoleLabel } from '../utils/savoir';

interface LiveRoomViewProps {
  profile: UserProfile;
  classes: ClassGroup[];
  selectedClassId: string;
  onSelectClass: (classId: string) => void;
  onOpenDirectMessage?: (peerId: string) => void;
}

function StreamVideo({
  stream,
  muted,
  label,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  label: string;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      aria-label={label}
      className="h-full w-full rounded-xl bg-slate-900 object-cover"
    />
  );
}

export function LiveRoomView({
  profile,
  classes,
  selectedClassId,
  onSelectClass,
  onOpenDirectMessage,
}: LiveRoomViewProps) {
  const activeClass = classes.find((c) => c.id === selectedClassId) || classes[0] || null;
  const roomId = activeClass?.id || '';
  const isTeacherOrAdmin = profile.role === 'teacher' || profile.role === 'admin';

  const [handRaised, setHandRaised] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [panelTab, setPanelTab] = useState<'chat' | 'members' | 'attendance' | 'board'>('chat');
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [persistedMessages, setPersistedMessages] = useState<PersistentChatMessage[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedMeet, setCopiedMeet] = useState(false);
  const [meetBusy, setMeetBusy] = useState(false);
  const [meetFeedback, setMeetFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [manualMeetInput, setManualMeetInput] = useState('');
  const [showManualMeet, setShowManualMeet] = useState(false);

  const rtcSignalCallbackRef = useRef<((fromId: string, signal: unknown) => void) | null>(null);
  const peerLeftCallbackRef = useRef<((peerId: string) => void) | null>(null);
  const sendRtcSignalRef = useRef<(targetId: string, signal: unknown) => void>(() => {});

  const live = useLiveRoom({
    roomId,
    userId: profile.uid,
    userName: profile.displayName,
    userRole: profile.role,
    userAvatar: profile.photoUrl || '',
    micOn: false,
    camOn: false,
    handRaised,
    enabled: Boolean(roomId),
    onRtcSignal: (fromId, signal) => rtcSignalCallbackRef.current?.(fromId, signal),
    onPeerLeft: (peerId) => peerLeftCallbackRef.current?.(peerId),
  });

  sendRtcSignalRef.current = live.sendRtcSignal;

  const rtc = useWebRTC({
    roomId,
    selfId: profile.uid,
    peers: live.users,
    sendSignal: useCallback((targetId, signal) => {
      sendRtcSignalRef.current(targetId, signal);
    }, []),
  });

  rtcSignalCallbackRef.current = rtc.handleSignal;
  peerLeftCallbackRef.current = rtc.handlePeerLeft;

  // Load members + persistent chat + attendance from Firestore
  useEffect(() => {
    if (!roomId) {
      setMembers([]);
      setPersistedMessages([]);
      setAttendance([]);
      return;
    }

    loadClassMembers(roomId)
      .then(setMembers)
      .catch(() => setMembers([]));

    const unsubMsgs = onSnapshot(
      query(collection(db, 'classes', roomId, 'messages'), limit(150)),
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              classId: String(data.classId || roomId),
              senderId: String(data.senderId || ''),
              senderName: String(data.senderName || 'Participant'),
              senderRole: (data.senderRole === 'admin' || data.senderRole === 'teacher'
                ? data.senderRole
                : 'student') as UserProfile['role'],
              text: String(data.text || ''),
              sentAt: tsToIso(data.sentAt),
            };
          })
          .sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime());
        setPersistedMessages(list);
      },
      () => {}
    );

    const attQuery = isTeacherOrAdmin
      ? query(collection(db, 'classes', roomId, 'attendance'), limit(150))
      : query(
          collection(db, 'classes', roomId, 'attendance'),
          where('uid', '==', profile.uid),
          limit(50)
        );

    const unsubAtt = onSnapshot(
      attQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              classId: String(data.classId || roomId),
              uid: String(data.uid || ''),
              displayName: String(data.displayName || 'Participant'),
              role: (data.role === 'admin' || data.role === 'teacher'
                ? data.role
                : 'student') as UserProfile['role'],
              format: data.format === 'audio' ? ('audio' as const) : ('video' as const),
              joinedAt: tsToIso(data.joinedAt),
            };
          })
          .sort((a, b) => new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime());
        setAttendance(list);
      },
      () => {}
    );

    return () => {
      unsubMsgs();
      unsubAtt();
    };
  }, [isTeacherOrAdmin, profile.uid, roomId]);

  const handleJoinCall = async (withVideo: boolean) => {
    await rtc.joinCall(withVideo);
    if (roomId) {
      recordClassAttendance(roomId, profile, withVideo ? 'video' : 'audio').catch(() => {});
    }
  };

  // Whiteboard drawing
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<{ active: boolean; points: { x: number; y: number }[] }>({
    active: false,
    points: [],
  });

  useEffect(() => {
    if (panelTab !== 'board') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of live.strokes) {
      if (stroke.points.length < 2) continue;
      ctx.beginPath();
      ctx.strokeStyle = stroke.tool === 'eraser' ? '#FFFFFF' : stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.moveTo(stroke.points[0].x * canvas.width, stroke.points[0].y * canvas.height);
      for (let i = 1; i < stroke.points.length; i += 1) {
        ctx.lineTo(stroke.points[i].x * canvas.width, stroke.points[i].y * canvas.height);
      }
      ctx.stroke();
    }
  }, [live.strokes, panelTab]);

  const startDraw = (x: number, y: number) => {
    drawingRef.current = { active: true, points: [{ x, y }] };
  };
  const moveDraw = (x: number, y: number) => {
    if (!drawingRef.current.active) return;
    drawingRef.current.points.push({ x, y });
  };
  const endDraw = () => {
    if (!drawingRef.current.active) return;
    const pts = drawingRef.current.points;
    drawingRef.current = { active: false, points: [] };
    if (pts.length < 2) return;
    const stroke: BoardStroke = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      color: '#0369A1',
      width: 3,
      tool: 'pen',
      points: pts,
      authorId: profile.uid,
    };
    live.sendStroke(stroke);
  };

  const handleChatSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !roomId) return;
    const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setChatInput('');

    if (!navigator.onLine) {
      enqueueOfflineAction({
        id,
        kind: 'chat',
        classId: roomId,
        senderId: profile.uid,
        senderName: profile.displayName,
        senderRole: profile.role,
        text,
        createdAt: new Date().toISOString(),
      });
      return;
    }

    try {
      await saveClassChatMessage(roomId, {
        id,
        senderId: profile.uid,
        senderName: profile.displayName,
        senderRole: profile.role,
        text,
      });
    } catch {
      live.sendMessage(text);
    }
  };

  const handleModerateDelete = async (messageId: string) => {
    if (!roomId) return;
    await deleteClassChatMessage(roomId, messageId).catch(() => {});
  };

  const handleExportAttendanceCsv = () => {
    if (!activeClass) return;
    const csv = buildCsvContent(
      ['Participant', 'Rôle', 'Format', 'Date d’entrée'],
      attendance.map((a) => [
        a.displayName,
        getRoleLabel(a.role),
        a.format === 'video' ? 'Vidéo' : 'Audio',
        formatDateTimeFr(a.joinedAt),
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `presences-${activeClass.accessCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyCode = () => {
    if (!activeClass) return;
    navigator.clipboard?.writeText(activeClass.accessCode).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleStatusChange = async (status: 'scheduled' | 'live' | 'closed') => {
    if (!activeClass) return;
    await updateClassStatus(activeClass.id, status).catch(() => {});
  };

  const handleCreateGoogleMeet = async () => {
    if (!activeClass) return;
    setMeetBusy(true);
    setMeetFeedback(null);
    try {
      const space = await createGoogleMeetSpace();
      await updateClassMeetUrl(activeClass.id, space.meetingUri);
      setMeetFeedback({
        ok: true,
        text: 'Salle Google Meet créée et liée à cette classe pour tous les participants.',
      });
    } catch (err) {
      setMeetFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Impossible de créer la salle Google Meet.',
      });
    } finally {
      setMeetBusy(false);
    }
  };

  const handleSaveManualMeet = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeClass) return;
    const url = manualMeetInput.trim();
    if (!isValidGoogleMeetUrl(url)) {
      setMeetFeedback({
        ok: false,
        text: 'Saisissez un lien Google Meet valide commençant par https://meet.google.com/.',
      });
      return;
    }
    setMeetBusy(true);
    setMeetFeedback(null);
    try {
      await updateClassMeetUrl(activeClass.id, url);
      setManualMeetInput('');
      setShowManualMeet(false);
      setMeetFeedback({ ok: true, text: 'Lien Google Meet enregistré pour cette classe.' });
    } catch {
      setMeetFeedback({ ok: false, text: 'Impossible d’enregistrer ce lien Google Meet.' });
    } finally {
      setMeetBusy(false);
    }
  };

  const handleCopyMeetLink = () => {
    if (!activeClass?.meetUrl) return;
    navigator.clipboard?.writeText(activeClass.meetUrl).catch(() => {});
    setCopiedMeet(true);
    window.setTimeout(() => setCopiedMeet(false), 1800);
  };

  if (!activeClass) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
        <Video className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
        <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
          Aucune salle disponible
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Créez ou rejoignez une classe dans l’onglet Cours pour démarrer une visioconférence WebRTC en temps réel.
        </p>
      </div>
    );
  }

  const isHost = activeClass.creatorId === profile.uid || profile.role === 'admin';
  const remotePeers = live.users.filter((u) => u.id !== profile.uid);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activeClass.id}
            onChange={(e) => {
              if (rtc.inCall) rtc.leaveCall();
              onSelectClass(e.target.value);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCopyCode}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            {copiedCode ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-500" />
            )}
            Code : {activeClass.accessCode}
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <Users className="h-3.5 w-3.5" />
            {live.users.length} connecté(s)
          </span>
        </div>

        {isHost ? (
          <div className="flex items-center gap-2">
            {activeClass.status !== 'live' ? (
              <button
                type="button"
                onClick={() => handleStatusChange('live')}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Ouvrir la session
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleStatusChange('closed')}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Clore la session
              </button>
            )}
          </div>
        ) : null}
      </div>

      {rtc.mediaError ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
          {rtc.mediaError}
        </div>
      ) : null}

      {/* Google Meet Integration Bar */}
      <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/25">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Video className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Visioconférence Google Meet
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {activeClass.meetUrl && isValidGoogleMeetUrl(activeClass.meetUrl)
                  ? 'Une salle Google Meet est prête pour cette classe.'
                  : 'Créez une salle Google Meet officielle ou liez un lien existant.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeClass.meetUrl && isValidGoogleMeetUrl(activeClass.meetUrl) ? (
              <>
                <a
                  href={activeClass.meetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Rejoindre Google Meet
                </a>
                <button
                  type="button"
                  onClick={handleCopyMeetLink}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
                >
                  {copiedMeet ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedMeet ? 'Copié' : 'Copier'}
                </button>
              </>
            ) : null}

            {isHost ? (
              <>
                <button
                  type="button"
                  onClick={handleCreateGoogleMeet}
                  disabled={meetBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#0369A1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0369A1] hover:bg-sky-50 disabled:opacity-60 dark:bg-slate-900 dark:text-sky-300"
                >
                  <Video className="h-3.5 w-3.5" />
                  {meetBusy
                    ? 'Création...'
                    : activeClass.meetUrl
                    ? 'Nouveau Meet'
                    : 'Créer une salle Google Meet'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualMeet((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Lier un lien
                </button>
              </>
            ) : null}
          </div>
        </div>

        {showManualMeet && isHost ? (
          <form onSubmit={handleSaveManualMeet} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              required
              value={manualMeetInput}
              onChange={(e) => setManualMeetInput(e.target.value)}
              placeholder="https://meet.google.com/abc-defg-hij"
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="submit"
              disabled={meetBusy}
              className="rounded-xl bg-[#0369A1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#075985] disabled:opacity-60"
            >
              Enregistrer
            </button>
          </form>
        ) : null}

        {meetFeedback ? (
          <p
            className={`mt-2.5 text-xs font-medium ${
              meetFeedback.ok
                ? 'text-emerald-800 dark:text-emerald-300'
                : 'text-rose-700 dark:text-rose-300'
            }`}
          >
            {meetFeedback.text}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-950 p-4 shadow-sm dark:border-slate-800">
            {!rtc.inCall ? (
              <div className="flex min-h-80 flex-col items-center justify-center gap-4 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0369A1]/20 text-sky-400">
                  {activeClass.format === 'video' ? (
                    <Video className="h-8 w-8" />
                  ) : (
                    <Mic className="h-8 w-8" />
                  )}
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-white">
                    Conférence WebRTC native — {activeClass.title}
                  </h2>
                  <p className="mt-1 max-w-md text-xs text-slate-400">
                    Connexion audio et vidéo directe pair-à-pair intégrée à Savoir
                    {rtc.turnConfigured ? ' (relais TURN actif).' : '.'}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleJoinCall(true)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0369A1] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0284C7]"
                  >
                    <Video className="h-4 w-4" />
                    Rejoindre en vidéo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJoinCall(false)}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                  >
                    <Mic className="h-4 w-4" />
                    Rejoindre en audio seul
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div
                  className={`grid gap-3 ${
                    remotePeers.length === 0
                      ? 'grid-cols-1'
                      : remotePeers.length === 1
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                  }`}
                >
                  <div className="relative aspect-video overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
                    {rtc.localStream && (rtc.camOn || rtc.screenSharing) ? (
                      <StreamVideo stream={rtc.localStream} muted label="Votre flux vidéo" />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-300">
                        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#0369A1] text-xl font-bold text-white">
                          {profile.displayName.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="text-xs text-slate-400">
                          {rtc.micOn ? 'Audio actif' : 'Micro coupé'}
                        </span>
                      </div>
                    )}
                    <div className="absolute bottom-2 left-2 rounded-md bg-slate-950/75 px-2 py-1 text-xs font-medium text-white">
                      Vous ({profile.displayName})
                    </div>
                  </div>

                  {remotePeers.map((peer) => {
                    const stream = rtc.remoteStreams[peer.id] || null;
                    return (
                      <div
                        key={peer.id}
                        className="relative aspect-video overflow-hidden rounded-xl border border-slate-800 bg-slate-900"
                      >
                        {stream ? (
                          <StreamVideo stream={stream} label={`Flux de ${peer.name}`} />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-300">
                            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-700 text-xl font-bold text-white">
                              {peer.name.slice(0, 1).toUpperCase()}
                            </span>
                            <span className="text-xs text-slate-400">En attente de flux...</span>
                          </div>
                        )}
                        <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-md bg-slate-950/75 px-2 py-1 text-xs font-medium text-white">
                          <span>{peer.name}</span>
                          {peer.handRaised ? <Hand className="h-3.5 w-3.5 text-amber-400" /> : null}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 border-t border-slate-800 pt-3">
                  <button
                    type="button"
                    onClick={rtc.toggleMic}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                      rtc.micOn
                        ? 'bg-slate-800 text-white hover:bg-slate-700'
                        : 'bg-rose-600 text-white hover:bg-rose-700'
                    }`}
                  >
                    {rtc.micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                    {rtc.micOn ? 'Micro actif' : 'Micro coupé'}
                  </button>
                  <button
                    type="button"
                    onClick={rtc.toggleCam}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                      rtc.camOn
                        ? 'bg-slate-800 text-white hover:bg-slate-700'
                        : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                    }`}
                  >
                    {rtc.camOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                    {rtc.camOn ? 'Caméra active' : 'Caméra coupée'}
                  </button>
                  <button
                    type="button"
                    onClick={rtc.toggleScreenShare}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                      rtc.screenSharing
                        ? 'bg-[#0369A1] text-white'
                        : 'bg-slate-800 text-white hover:bg-slate-700'
                    }`}
                  >
                    <MonitorUp className="h-4 w-4" />
                    {rtc.screenSharing ? 'Arrêter le partage' : 'Partager écran'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setHandRaised((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                      handRaised
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-white hover:bg-slate-700'
                    }`}
                  >
                    <Hand className="h-4 w-4" />
                    {handRaised ? 'Main levée' : 'Lever la main'}
                  </button>
                  <button
                    type="button"
                    onClick={rtc.leaveCall}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <PhoneOff className="h-4 w-4" />
                    Quitter
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Side Panel: Persistent Chat + Moderation / Members / Attendance / Whiteboard */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-4 border-b border-slate-200 p-1.5 dark:border-slate-800">
            {(
              [
                { id: 'chat', label: 'Chat', icon: MessageSquare },
                { id: 'members', label: 'Membres', icon: Users },
                { id: 'attendance', label: 'Prés.', icon: ClipboardList },
                { id: 'board', label: 'Tableau', icon: Eraser },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setPanelTab(id)}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-semibold transition-colors ${
                  panelTab === id
                    ? 'bg-[#0369A1] text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          {panelTab === 'chat' ? (
            <div className="flex h-96 flex-col">
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {persistedMessages.length === 0 ? (
                  <p className="py-12 text-center text-xs text-slate-400">
                    Aucun message sauvegardé dans cette classe. Démarrez la discussion.
                  </p>
                ) : (
                  persistedMessages.map((msg) => {
                    const isMine = msg.senderId === profile.uid;
                    const canDelete = isMine || isTeacherOrAdmin;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div className="mb-0.5 flex items-center gap-1.5 text-[10px] font-medium text-slate-400">
                          <span>
                            {msg.senderName} ({getRoleLabel(msg.senderRole)})
                          </span>
                          {canDelete ? (
                            <button
                              type="button"
                              onClick={() => handleModerateDelete(msg.id)}
                              title="Supprimer ce message"
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                            isMine
                              ? 'bg-[#0369A1] text-white'
                              : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <form
                onSubmit={handleChatSubmit}
                className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-800"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Écrire un message..."
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <button
                  type="submit"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0369A1] text-white hover:bg-[#075985]"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          ) : panelTab === 'members' ? (
            <div className="h-96 space-y-2 overflow-y-auto p-4">
              {members.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-400">
                  Aucun membre enregistré dans cette classe.
                </p>
              ) : (
                members.map((m) => (
                  <div
                    key={m.uid}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {m.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500">{getRoleLabel(m.role)}</p>
                    </div>
                    {onOpenDirectMessage && m.uid !== profile.uid ? (
                      <button
                        type="button"
                        onClick={() => onOpenDirectMessage(m.uid)}
                        title="Envoyer un message direct"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#0369A1] hover:bg-sky-50 dark:border-slate-700 dark:text-sky-300 dark:hover:bg-sky-950/30"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Écrire
                      </button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          ) : panelTab === 'attendance' ? (
            <div className="flex h-96 flex-col p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Présences enregistrées ({attendance.length})
                </span>
                {isTeacherOrAdmin && attendance.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleExportAttendanceCsv}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Download className="h-3 w-3" />
                    CSV
                  </button>
                ) : null}
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto">
                {attendance.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    Les présences s’enregistrent automatiquement dès l’entrée dans un appel.
                  </p>
                ) : (
                  attendance.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-800"
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {rec.displayName} ({rec.format === 'video' ? 'Vidéo' : 'Audio'})
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatDateTimeFr(rec.joinedAt)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="flex h-96 flex-col gap-2 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Tableau blanc partagé</span>
                <button
                  type="button"
                  onClick={live.clearBoard}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Effacer
                </button>
              </div>
              <canvas
                ref={canvasRef}
                width={520}
                height={320}
                onPointerDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  startDraw(
                    (e.clientX - rect.left) / rect.width,
                    (e.clientY - rect.top) / rect.height
                  );
                }}
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  moveDraw(
                    (e.clientX - rect.left) / rect.width,
                    (e.clientY - rect.top) / rect.height
                  );
                }}
                onPointerUp={endDraw}
                onPointerLeave={endDraw}
                className="flex-1 touch-none rounded-xl border border-slate-200 bg-white dark:border-slate-700"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

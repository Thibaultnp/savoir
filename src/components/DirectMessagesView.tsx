import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  MessageCircle,
  Paperclip,
  Search,
  Send,
  Trash2,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import {
  deleteDirectMessage,
  ensureDirectConversation,
  sendDirectMessage,
  tsToIso,
  updateConversationMeetUrl,
} from '../lib/firestoreSync';
import { createGoogleMeetSpace, isValidGoogleMeetUrl } from '../lib/googleMeet';
import { isSafeResourceUrl, uploadFileAuthenticated } from '../lib/uploads';
import type {
  DirectConversation,
  DirectMessage,
  DirectoryUser,
  UserProfile,
} from '../types/edu';
import { formatDateTimeFr, getRoleLabel } from '../utils/savoir';

interface DirectMessagesViewProps {
  profile: UserProfile;
  initialPeerId?: string | null;
  onClearInitialPeer?: () => void;
}

export function DirectMessagesView({
  profile,
  initialPeerId,
  onClearInitialPeer,
}: DirectMessagesViewProps) {
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [conversations, setConversations] = useState<DirectConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>('');
  const [messages, setMessages] = useState<DirectMessage[]>([]);

  const [searchTerm, setSearchTerm] = useState('');
  const [showDirectoryPicker, setShowDirectoryPicker] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [draftAttach, setDraftAttach] = useState<{ url: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [creatingMeet, setCreatingMeet] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);

  // Real-time minimal public directory (zero PII)
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'directory'), limit(100)),
      (snap) => {
        const list: DirectoryUser[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              uid: String(data.uid || d.id),
              displayName: String(data.displayName || 'Utilisateur'),
              role: (data.role === 'admin' || data.role === 'teacher'
                ? data.role
                : 'student') as UserProfile['role'],
              photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : undefined,
              updatedAt: tsToIso(data.updatedAt),
            };
          })
          .filter((u) => u.uid !== profile.uid)
          .sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
        setDirectory(list);
      },
      () => {}
    );
    return () => unsub();
  }, [profile.uid]);

  // Real-time user's own conversations
  useEffect(() => {
    const unsub = onSnapshot(
      query(
        collection(db, 'conversations'),
        where('participantIds', 'array-contains', profile.uid),
        limit(60)
      ),
      (snap) => {
        const list: DirectConversation[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              participantIds: Array.isArray(data.participantIds) ? data.participantIds : [],
              participantAId: String(data.participantAId || ''),
              participantAName: String(data.participantAName || 'Utilisateur'),
              participantARole: (data.participantARole === 'admin' || data.participantARole === 'teacher'
                ? data.participantARole
                : 'student') as UserProfile['role'],
              participantBId: String(data.participantBId || ''),
              participantBName: String(data.participantBName || 'Utilisateur'),
              participantBRole: (data.participantBRole === 'admin' || data.participantBRole === 'teacher'
                ? data.participantBRole
                : 'student') as UserProfile['role'],
              meetUrl: typeof data.meetUrl === 'string' && data.meetUrl ? data.meetUrl : undefined,
              lastMessageText: String(data.lastMessageText || ''),
              lastSenderId: String(data.lastSenderId || ''),
              updatedAt: tsToIso(data.updatedAt),
            };
          })
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        setConversations(list);
      },
      () => {}
    );
    return () => unsub();
  }, [profile.uid]);

  // Auto-open conversation if navigated from a class member card
  useEffect(() => {
    if (!initialPeerId || directory.length === 0) return;
    const peer = directory.find((u) => u.uid === initialPeerId);
    if (!peer) return;
    ensureDirectConversation(profile, peer)
      .then((conv) => {
        setActiveConvId(conv.id);
        setMobileShowThread(true);
        setShowDirectoryPicker(false);
        onClearInitialPeer?.();
      })
      .catch(() => {
        onClearInitialPeer?.();
      });
  }, [directory, initialPeerId, onClearInitialPeer, profile]);

  // Real-time messages for active conversation
  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'conversations', activeConvId, 'messages'), limit(150)),
      (snap) => {
        const list: DirectMessage[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              conversationId: String(data.conversationId || activeConvId),
              senderId: String(data.senderId || ''),
              senderName: String(data.senderName || 'Utilisateur'),
              senderRole: (data.senderRole === 'admin' || data.senderRole === 'teacher'
                ? data.senderRole
                : 'student') as UserProfile['role'],
              text: String(data.text || ''),
              attachmentUrl: typeof data.attachmentUrl === 'string' ? data.attachmentUrl : undefined,
              attachmentName: typeof data.attachmentName === 'string' ? data.attachmentName : undefined,
              sentAt: tsToIso(data.sentAt),
            };
          })
          .sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime());
        setMessages(list);
      },
      () => {}
    );
    return () => unsub();
  }, [activeConvId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConvId]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  const getOtherParticipant = (conv: DirectConversation) => {
    const isA = conv.participantAId === profile.uid;
    return {
      uid: isA ? conv.participantBId : conv.participantAId,
      name: isA ? conv.participantBName : conv.participantAName,
      role: isA ? conv.participantBRole : conv.participantARole,
    };
  };

  const filteredDirectory = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return directory;
    return directory.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        getRoleLabel(u.role).toLowerCase().includes(q)
    );
  }, [directory, searchTerm]);

  const handleStartConversation = async (peer: DirectoryUser) => {
    setFeedback(null);
    try {
      const conv = await ensureDirectConversation(profile, peer);
      setActiveConvId(conv.id);
      setShowDirectoryPicker(false);
      setMobileShowThread(true);
    } catch {
      setFeedback({ ok: false, text: 'Impossible d’ouvrir cette conversation privée.' });
    }
  };

  const handleUploadAttachment = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const uploaded = await uploadFileAuthenticated(file);
      setDraftAttach({ url: uploaded.url, name: uploaded.filename });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Échec du téléversement.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeConvId) return;
    if (!draftText.trim() && !draftAttach) return;
    setSending(true);
    setFeedback(null);
    try {
      await sendDirectMessage(activeConvId, profile, draftText, draftAttach || undefined);
      setDraftText('');
      setDraftAttach(null);
    } catch {
      setFeedback({ ok: false, text: 'Impossible d’envoyer ce message pour le moment.' });
    } finally {
      setSending(false);
    }
  };

  const handleCreateMeetCall = async () => {
    if (!activeConversation) return;
    setCreatingMeet(true);
    setFeedback(null);
    try {
      const space = await createGoogleMeetSpace();
      await updateConversationMeetUrl(activeConversation.id, space.meetingUri);
      await sendDirectMessage(
        activeConversation.id,
        profile,
        `J’ai créé une salle Google Meet pour notre échange : ${space.meetingUri}`
      );
      setFeedback({ ok: true, text: 'Salle Google Meet créée et partagée dans la conversation.' });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Impossible de créer la salle Google Meet.',
      });
    } finally {
      setCreatingMeet(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Conversations directes
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Échanges privés 1-à-1 avec vos enseignants et camarades, partage de fichiers et appels Google Meet.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowDirectoryPicker((v) => !v);
            setMobileShowThread(false);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#0369A1] px-4 py-2 text-sm font-semibold text-white hover:bg-[#075985]"
        >
          <UserPlus className="h-4 w-4" />
          Nouvelle conversation
        </button>
      </div>

      {feedback ? (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="grid min-h-[540px] grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-3">
        {/* Sidebar: conversations & directory picker */}
        <aside
          className={`flex flex-col border-b border-slate-200 dark:border-slate-800 lg:border-b-0 lg:border-r ${
            mobileShowThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="border-b border-slate-200 p-3 dark:border-slate-800">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={
                  showDirectoryPicker ? 'Rechercher un membre...' : 'Filtrer les discussions...'
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2">
            {showDirectoryPicker ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between px-2 py-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Annuaire Savoir ({filteredDirectory.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowDirectoryPicker(false)}
                    className="text-[11px] font-semibold text-[#0369A1] hover:underline dark:text-sky-400"
                  >
                    Fermer
                  </button>
                </div>
                {filteredDirectory.length === 0 ? (
                  <p className="px-3 py-8 text-center text-xs text-slate-400">
                    Aucun autre membre trouvé pour le moment.
                  </p>
                ) : (
                  filteredDirectory.map((user) => (
                    <button
                      key={user.uid}
                      type="button"
                      onClick={() => handleStartConversation(user)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {user.photoUrl ? (
                        <img
                          src={user.photoUrl}
                          alt={user.displayName}
                          className="h-9 w-9 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0369A1]/15 text-xs font-bold text-[#0369A1] dark:text-sky-300">
                          {user.displayName.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {user.displayName}
                        </p>
                        <p className="text-[11px] text-slate-500">{getRoleLabel(user.role)}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            ) : conversations.length === 0 ? (
              <div className="px-4 py-12 text-center">
                <MessageCircle className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Aucune conversation directe.
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Cliquez sur « Nouvelle conversation » pour écrire à un enseignant ou un camarade.
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                {conversations
                  .filter((c) => {
                    const q = searchTerm.trim().toLowerCase();
                    if (!q) return true;
                    return getOtherParticipant(c).name.toLowerCase().includes(q);
                  })
                  .map((conv) => {
                    const other = getOtherParticipant(conv);
                    const active = conv.id === activeConvId;
                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => {
                          setActiveConvId(conv.id);
                          setMobileShowThread(true);
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors ${
                          active
                            ? 'bg-[#0369A1]/10 text-[#0369A1] dark:bg-sky-950/50 dark:text-sky-200'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0369A1] text-sm font-bold text-white">
                          {other.name.slice(0, 1).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                              {other.name}
                            </p>
                            <span className="shrink-0 text-[10px] text-slate-400">
                              {getRoleLabel(other.role)}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                            {conv.lastMessageText || 'Conversation ouverte'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
        </aside>

        {/* Thread view */}
        <section
          className={`flex flex-col lg:col-span-2 ${
            !mobileShowThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {!activeConversation ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
              <MessageCircle className="h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Sélectionnez une conversation privée
              </p>
              <p className="max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Vos échanges directs sont strictement confidentiels et visibles uniquement par les deux participants.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
                    aria-label="Retour aux conversations"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0369A1] text-xs font-bold text-white">
                    {getOtherParticipant(activeConversation).name.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {getOtherParticipant(activeConversation).name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {getRoleLabel(getOtherParticipant(activeConversation).role)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeConversation.meetUrl && isValidGoogleMeetUrl(activeConversation.meetUrl) ? (
                    <a
                      href={activeConversation.meetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Video className="h-3.5 w-3.5" />
                      Rejoindre Meet
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleCreateMeetCall}
                    disabled={creatingMeet}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#0369A1] px-3 py-1.5 text-xs font-semibold text-[#0369A1] hover:bg-sky-50 disabled:opacity-60 dark:text-sky-300 dark:hover:bg-sky-950/30"
                  >
                    <Video className="h-3.5 w-3.5" />
                    {creatingMeet ? 'Création...' : 'Créer un Google Meet'}
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/60 p-4 dark:bg-slate-950/40">
                {messages.length === 0 ? (
                  <p className="py-12 text-center text-xs text-slate-400">
                    Aucun message pour le moment. Écrivez votre premier message ci-dessous.
                  </p>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.senderId === profile.uid;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span>{isMine ? 'Vous' : msg.senderName}</span>
                          <span>· {formatDateTimeFr(msg.sentAt)}</span>
                          {isMine || profile.role === 'admin' ? (
                            <button
                              type="button"
                              onClick={() => deleteDirectMessage(activeConversation.id, msg.id)}
                              title="Supprimer ce message"
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                        <div
                          className={`max-w-[85%] space-y-1.5 rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                            isMine
                              ? 'bg-[#0369A1] text-white'
                              : 'border border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {msg.text ? <p className="whitespace-pre-wrap break-words">{msg.text}</p> : null}
                          {msg.attachmentUrl && isSafeResourceUrl(msg.attachmentUrl) ? (
                            <a
                              href={msg.attachmentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold underline ${
                                isMine ? 'text-sky-100' : 'text-[#0369A1] dark:text-sky-300'
                              }`}
                            >
                              <Paperclip className="h-3.5 w-3.5" />
                              {msg.attachmentName || 'Pièce jointe'}
                            </a>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="space-y-2 border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
              >
                {draftAttach ? (
                  <div className="flex items-center justify-between rounded-lg bg-sky-50 px-3 py-1.5 text-xs text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                    <span className="truncate font-medium">Pièce jointe : {draftAttach.name}</span>
                    <button
                      type="button"
                      onClick={() => setDraftAttach(null)}
                      className="text-sky-600 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : null}
                <div className="flex items-center gap-2">
                  <label className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                    <Paperclip className="h-4 w-4" />
                    <input
                      type="file"
                      className="hidden"
                      disabled={uploading}
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.mp3,.wav,.mp4,.webm,.txt,.md,.py,.js,.ts,.sql,.zip"
                      onChange={(e) => handleUploadAttachment(e.target.files?.[0] || null)}
                    />
                  </label>
                  <input
                    type="text"
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    placeholder={
                      uploading ? 'Téléversement en cours...' : 'Écrire un message privé...'
                    }
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={sending || uploading || (!draftText.trim() && !draftAttach)}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0369A1] text-white hover:bg-[#075985] disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

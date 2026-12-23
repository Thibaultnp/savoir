import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from '../lib/firebase';
import type { RoomUser } from '../types/edu';

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

interface RtcSignalPayload {
  kind: 'offer' | 'answer' | 'candidate' | 'renegotiate';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

interface UseWebRTCOptions {
  roomId: string;
  selfId: string;
  peers: RoomUser[];
  sendSignal: (targetId: string, signal: RtcSignalPayload) => void;
}

export function useWebRTC({ roomId, selfId, peers, sendSignal }: UseWebRTCOptions) {
  const [inCall, setInCall] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [turnConfigured, setTurnConfigured] = useState(false);

  const iceConfigRef = useRef<RTCConfiguration>({ iceServers: DEFAULT_ICE_SERVERS });
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const sendSignalRef = useRef(sendSignal);
  sendSignalRef.current = sendSignal;
  const selfIdRef = useRef(selfId);
  selfIdRef.current = selfId;
  const inCallRef = useRef(inCall);
  inCallRef.current = inCall;

  // Fetch server-managed ICE/TURN config (TURN secrets stay strictly on backend)
  useEffect(() => {
    let active = true;
    const loadIceConfig = async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        const resp = await fetch('/api/rtc-config', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          iceServers?: RTCIceServer[];
          turnConfigured?: boolean;
        };
        if (!active) return;
        if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          iceConfigRef.current = { iceServers: data.iceServers };
        }
        setTurnConfigured(Boolean(data.turnConfigured));
      } catch {
        // Fallback to public STUN servers
      }
    };
    loadIceConfig();
    return () => {
      active = false;
    };
  }, [roomId, selfId]);

  const closePeer = useCallback((peerId: string) => {
    const pc = pcsRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      pcsRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    setRemoteStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const stopAllMedia = useCallback(() => {
    if (screenTrackRef.current) {
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    pcsRef.current.forEach((pc) => {
      pc.close();
    });
    pcsRef.current.clear();
    pendingIceRef.current.clear();
    setLocalStream(null);
    setRemoteStreams({});
    setMicOn(false);
    setCamOn(false);
    setScreenSharing(false);
    setInCall(false);
  }, []);

  const attachLocalTracks = useCallback((pc: RTCPeerConnection) => {
    const stream = localStreamRef.current;
    if (!stream) return;
    stream.getTracks().forEach((track) => {
      const existing = pc.getSenders().find((s) => s.track?.kind === track.kind);
      if (existing) {
        existing.replaceTrack(track).catch(() => {});
      } else {
        pc.addTrack(track, stream);
      }
    });
  }, []);

  const createPeerConnection = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = pcsRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(iceConfigRef.current);
      pcsRef.current.set(peerId, pc);

      attachLocalTracks(pc);

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignalRef.current(peerId, {
            kind: 'candidate',
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0];
        if (!stream) return;
        setRemoteStreams((prev) => ({ ...prev, [peerId]: stream }));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(peerId);
        }
      };

      return pc;
    },
    [attachLocalTracks, closePeer]
  );

  const flushPendingCandidates = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(peerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidate
      }
    }
  }, []);

  const handleSignal = useCallback(
    async (fromId: string, rawSignal: unknown) => {
      if (!inCallRef.current || !rawSignal || typeof rawSignal !== 'object') return;
      const signal = rawSignal as RtcSignalPayload;
      const pc = createPeerConnection(fromId);

      try {
        if (signal.kind === 'offer' && signal.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          await flushPendingCandidates(fromId, pc);
          attachLocalTracks(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignalRef.current(fromId, { kind: 'answer', sdp: answer });
        } else if (signal.kind === 'answer' && signal.sdp) {
          if (pc.signalingState !== 'stable') {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            await flushPendingCandidates(fromId, pc);
          }
        } else if (signal.kind === 'candidate' && signal.candidate) {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } else {
            const list = pendingIceRef.current.get(fromId) ?? [];
            list.push(signal.candidate);
            pendingIceRef.current.set(fromId, list);
          }
        } else if (signal.kind === 'renegotiate') {
          if (selfIdRef.current < fromId) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendSignalRef.current(fromId, { kind: 'offer', sdp: offer });
          }
        }
      } catch {
        // Ignore transient negotiation race
      }
    },
    [attachLocalTracks, createPeerConnection, flushPendingCandidates]
  );

  const negotiateWithPeer = useCallback(
    async (peerId: string) => {
      const pc = createPeerConnection(peerId);
      if (selfIdRef.current < peerId) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignalRef.current(peerId, { kind: 'offer', sdp: offer });
        } catch {
          // Will retry on next peer sync
        }
      }
    },
    [createPeerConnection]
  );

  const joinCall = useCallback(async (withVideo: boolean) => {
    setMediaError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError(
        'Votre navigateur ne prend pas en charge l’accès audio/vidéo WebRTC. Mode écoute uniquement.'
      );
      setInCall(true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: withVideo,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMicOn(stream.getAudioTracks().some((t) => t.enabled));
      setCamOn(withVideo && stream.getVideoTracks().some((t) => t.enabled));
      setInCall(true);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Autorisation micro/caméra refusée. Vous restez connecté en mode écoute.'
          : 'Aucun micro ou caméra détecté sur cet appareil. Mode écoute activé.';
      setMediaError(msg);
      setInCall(true);
    }
  }, []);

  const toggleMic = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream || stream.getAudioTracks().length === 0) {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const track = audioStream.getAudioTracks()[0];
        if (!localStreamRef.current) {
          localStreamRef.current = new MediaStream([track]);
        } else {
          localStreamRef.current.addTrack(track);
        }
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        setMicOn(true);
        pcsRef.current.forEach((pc, peerId) => {
          attachLocalTracks(pc);
          if (selfIdRef.current < peerId) {
            negotiateWithPeer(peerId);
          } else {
            sendSignalRef.current(peerId, { kind: 'renegotiate' });
          }
        });
      } catch {
        setMediaError('Impossible d’activer le microphone sur cet appareil.');
      }
      return;
    }

    const next = !micOn;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicOn(next);
  }, [attachLocalTracks, micOn, negotiateWithPeer]);

  const toggleCam = useCallback(async () => {
    const stream = localStreamRef.current;
    const videoTracks = stream?.getVideoTracks() ?? [];
    if (videoTracks.length === 0) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const track = camStream.getVideoTracks()[0];
        if (!localStreamRef.current) {
          localStreamRef.current = new MediaStream([track]);
        } else {
          localStreamRef.current.addTrack(track);
        }
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        setCamOn(true);
        pcsRef.current.forEach((pc, peerId) => {
          attachLocalTracks(pc);
          if (selfIdRef.current < peerId) {
            negotiateWithPeer(peerId);
          } else {
            sendSignalRef.current(peerId, { kind: 'renegotiate' });
          }
        });
      } catch {
        setMediaError('Impossible d’activer la caméra sur cet appareil.');
      }
      return;
    }

    const next = !camOn;
    videoTracks.forEach((t) => {
      t.enabled = next;
    });
    setCamOn(next);
  }, [attachLocalTracks, camOn, negotiateWithPeer]);

  const stopScreenShare = useCallback(() => {
    const screenTrack = screenTrackRef.current;
    if (!screenTrack) return;
    screenTrack.stop();
    screenTrackRef.current = null;
    setScreenSharing(false);

    const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
    pcsRef.current.forEach((pc) => {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        sender.replaceTrack(camTrack).catch(() => {});
      }
    });
  }, []);

  const toggleScreenShare = useCallback(async () => {
    if (screenSharing) {
      stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaError('Le partage d’écran n’est pas disponible sur ce navigateur.');
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = displayStream.getVideoTracks()[0];
      screenTrackRef.current = screenTrack;
      setScreenSharing(true);

      screenTrack.onended = () => {
        stopScreenShare();
      };

      pcsRef.current.forEach((pc, peerId) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(screenTrack).catch(() => {});
        } else {
          pc.addTrack(screenTrack, displayStream);
          if (selfIdRef.current < peerId) {
            negotiateWithPeer(peerId);
          } else {
            sendSignalRef.current(peerId, { kind: 'renegotiate' });
          }
        }
      });
    } catch {
      setMediaError('Partage d’écran annulé.');
    }
  }, [negotiateWithPeer, screenSharing, stopScreenShare]);

  useEffect(() => {
    if (!inCall) return;
    const remoteIds = new Set(peers.filter((p) => p.id !== selfId).map((p) => p.id));

    for (const peerId of remoteIds) {
      if (!pcsRef.current.has(peerId)) {
        negotiateWithPeer(peerId);
      }
    }

    for (const existingPeerId of Array.from(pcsRef.current.keys())) {
      if (!remoteIds.has(existingPeerId)) {
        closePeer(existingPeerId);
      }
    }
  }, [closePeer, inCall, negotiateWithPeer, peers, selfId]);

  useEffect(() => {
    return () => {
      stopAllMedia();
    };
  }, [roomId, stopAllMedia]);

  return {
    inCall,
    micOn,
    camOn,
    screenSharing,
    mediaError,
    turnConfigured,
    localStream,
    remoteStreams,
    joinCall,
    leaveCall: stopAllMedia,
    toggleMic,
    toggleCam,
    toggleScreenShare,
    handleSignal,
    handlePeerLeft: closePeer,
  };
}

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import { socketService } from '../services/socket.ts';
import { WebRTCManager, createMockPeerStream } from '../services/webrtc.ts';
import { mediaBridge } from '../services/mediaBridge.ts';
import { sounds } from '../services/audio.ts';
import { localDb } from '../services/localDatabase.ts';
import { resolveAvatarUrl } from '../services/avatar.ts';
import { TeacherAgendaSlot } from '../types/index.ts';
import { TeacherAgendaModal, AgendaTeacherInfo } from './TeacherAgendaModal.tsx';
import {
  getPackageConfig,
  getLocalizedTeachSubject,
  TEACH_SUBJECT_LABELS,
  TeachSubject,
} from '../constants/packages.ts';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Delete,
  Users,
  Flag,
  MessageSquare,
  Send,
  AlertCircle,
  BellRing,
  Volume2,
  UserPlus,
  X,
  ArrowLeftRight,
  Maximize2,
  Minimize2,
  Crown,
  Wifi,
  CheckCircle2,
  Headphones,
  Mail,
  Calendar,
  ArrowUpRight,
  QrCode,
  Upload,
  Eye,
  EyeOff,
  Trash2,
  Landmark,
  Copy,
  Check,
  Search,
  GraduationCap,
  CalendarClock,
} from 'lucide-react';

interface DirectCallViewProps {
  onReportUser: (code: string, name: string) => void;
  activeIncomingCallSession?: any;
  onClearIncomingSession?: () => void;
  onTriggerTestIncomingCall?: () => void;
  onOpenMyAgenda?: () => void;
  agendaDialRequest?: { code: string; ts: number } | null;
  onClearAgendaDialRequest?: () => void;
}

interface TargetUserPreview {
  id: string;
  unique_code: string;
  username: string;
  avatar?: string;
  country?: string;
  bio?: string;
  status: 'online' | 'busy' | 'offline' | 'banned';
}

interface RemotePeer {
  socketId: string;
  id: string;
  username: string;
  unique_code: string;
  avatar?: string;
  country?: string;
  stream: MediaStream | null;
  isHost?: boolean;
  isGuest?: boolean;
  isMicMuted?: boolean;
  isVideoDisabled?: boolean;
  isReconnecting?: boolean;
  connectionState?: string;
}

interface InCallMessage {
  id: string;
  sender_name: string;
  sender_code?: string;
  text: string;
  timestamp: string;
  isSelf: boolean;
  isSystem?: boolean;
}

interface Plan4Teacher {
  id: string;
  unique_code: string;
  username: string;
  avatar?: string;
  country?: string;
  teach_subjects?: TeachSubject[];
  teach_description?: string;
  bio?: string;
  agenda_slots?: TeacherAgendaSlot[];
  status: 'online' | 'offline';
}

// Resilient video element binder that reliably attaches MediaStream across DOM transitions
const VideoStreamPlayer: React.FC<{
  stream: MediaStream | null;
  muted?: boolean;
  mirrored?: boolean;
  className?: string;
}> = ({ stream, muted = false, mirrored = false, className = '' }) => {
  const { tr } = useLanguage();
  const videoRef = useRef<HTMLVideoElement>(null);
  const isAutoplayMutedRef = useRef(false);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (!stream) {
      el.srcObject = null;
      isAutoplayMutedRef.current = false;
      setNeedsAudioUnlock(false);
      return;
    }

    let cancelled = false;
    isAutoplayMutedRef.current = false;
    el.srcObject = stream;
    el.muted = muted;

    const attemptPlay = () => {
      if (cancelled || el.srcObject !== stream) return;
      el.muted = muted || isAutoplayMutedRef.current;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (!cancelled && el.srcObject === stream && !isAutoplayMutedRef.current) {
              setNeedsAudioUnlock(false);
            }
          })
          .catch((err: any) => {
            if (cancelled || el.srcObject !== stream) return;
            // Ignore play() interrupted by rapid srcObject track update
            if (err?.name === 'AbortError') return;
            if (!muted) {
              // Ensure remote video always renders visually even if browser blocks unmuted autoplay
              isAutoplayMutedRef.current = true;
              el.muted = true;
              el.play().catch(() => {});
              setNeedsAudioUnlock(true);
            }
          });
      }
    };

    const attachedTracks = new Set<MediaStreamTrack>();
    const bindTrackListeners = () => {
      stream.getTracks().forEach((t) => {
        if (!attachedTracks.has(t)) {
          attachedTracks.add(t);
          t.addEventListener('unmute', attemptPlay);
        }
      });
    };

    const onTrackChange = () => {
      if (cancelled) return;
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      bindTrackListeners();
      attemptPlay();
    };

    el.onloadedmetadata = attemptPlay;
    el.oncanplay = attemptPlay;
    bindTrackListeners();
    attemptPlay();
    stream.addEventListener('addtrack', onTrackChange);
    stream.addEventListener('removetrack', onTrackChange);

    return () => {
      cancelled = true;
      el.onloadedmetadata = null;
      el.oncanplay = null;
      attachedTracks.forEach((t) => t.removeEventListener('unmute', attemptPlay));
      stream.removeEventListener('addtrack', onTrackChange);
      stream.removeEventListener('removetrack', onTrackChange);
    };
  }, [stream, muted]);

  return (
    <div className="absolute inset-0 w-full h-full">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className={`w-full h-full ${className} ${mirrored ? 'transform scale-x-[-1]' : ''}`}
      />
      {needsAudioUnlock && !muted && stream && (
        <button
          type="button"
          onClick={() => {
            const el = videoRef.current;
            if (el) {
              isAutoplayMutedRef.current = false;
              el.muted = false;
              el.volume = 1.0;
              el.play().then(() => setNeedsAudioUnlock(false)).catch(() => {});
            }
          }}
          className="absolute bottom-3 right-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[11px] font-extrabold shadow-lg cursor-pointer"
        >
          <Volume2 className="w-3.5 h-3.5" />
          <span>{tr('Ativar Som', 'Enable Sound', 'Activar Sonido', 'Activer le Son')}</span>
        </button>
      )}
    </div>
  );
};

// Dedicated non-hidden audio element with autoplay-block unlock button for audio-only attendance calls
const AudioStreamPlayer: React.FC<{ stream: MediaStream | null }> = ({ stream }) => {
  const { tr } = useLanguage();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [needsUnlock, setNeedsUnlock] = useState(false);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (!stream) {
      el.srcObject = null;
      setNeedsUnlock(false);
      return;
    }

    el.srcObject = stream;
    el.muted = false;
    el.volume = 1.0;
    const attemptPlay = () => {
      el.play()
        .then(() => setNeedsUnlock(false))
        .catch(() => setNeedsUnlock(true));
    };
    attemptPlay();

    const onTrackChange = () => {
      if (el.srcObject !== stream) el.srcObject = stream;
      attemptPlay();
    };
    const tracks = stream.getTracks();
    tracks.forEach((t) => t.addEventListener('unmute', attemptPlay));
    stream.addEventListener('addtrack', onTrackChange);
    return () => {
      tracks.forEach((t) => t.removeEventListener('unmute', attemptPlay));
      stream.removeEventListener('addtrack', onTrackChange);
    };
  }, [stream]);

  return (
    <>
      <audio ref={audioRef} autoPlay playsInline className="sr-only" />
      {needsUnlock && stream && (
        <div className="bg-emerald-600/95 text-white px-4 py-2 text-xs font-bold flex items-center justify-center gap-3 z-30">
          <span>
            {tr(
              'O navegador bloqueou o som automático da chamada.',
              'Browser blocked automatic call audio.',
              'El navegador bloqueó el audio automático de la llamada.',
              "Le navigateur a bloqué l'audio automatique de l'appel."
            )}
          </span>
          <button
            type="button"
            onClick={() => {
              const el = audioRef.current;
              if (el) {
                el.muted = false;
                el.volume = 1.0;
                el.play().then(() => setNeedsUnlock(false)).catch(() => {});
              }
            }}
            className="px-3 py-1 bg-white text-emerald-900 rounded-lg font-extrabold cursor-pointer"
          >
            {tr('Ativar Áudio Agora', 'Enable Audio Now', 'Activar Audio Ahora', "Activer l'Audio Maintenant")}
          </button>
        </div>
      )}
    </>
  );
};

export const DirectCallView: React.FC<DirectCallViewProps> = ({
  onReportUser,
  activeIncomingCallSession,
  onClearIncomingSession,
  onTriggerTestIncomingCall,
  onOpenMyAgenda,
  agendaDialRequest,
  onClearAgendaDialRequest,
}) => {
  const { user, saveTeacherPaymentInfo } = useAuth();
  const { tr, languageInfo } = useLanguage();
  const socket = socketService.getSocket();

  const activePkg = getPackageConfig(user?.access_package);
  const canReceivePixOnVideo = user?.role === 'admin' || activePkg.canReceivePixOnVideo;

  // Dial input state
  const [dialCode, setDialCode] = useState('');
  const [targetPreview, setTargetPreview] = useState<TargetUserPreview | null>(null);
  const [dialError, setDialError] = useState<string | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<
    { id: string; username: string; unique_code: string; country?: string; avatar?: string }[]
  >([]);

  // Plan 4 Teachers Free-Text Search Directory & Agenda Modals
  const [teacherSearchQuery, setTeacherSearchQuery] = useState('');
  const [teachersList, setTeachersList] = useState<Plan4Teacher[]>([]);
  const [isLoadingTeachers, setIsLoadingTeachers] = useState(false);
  const [bookingAgendaTeacher, setBookingAgendaTeacher] = useState<AgendaTeacherInfo | null>(null);
  const [isLocalManageAgendaOpen, setIsLocalManageAgendaOpen] = useState(false);

  // Package 04 Teacher Pix QR Code Overlay & Bank Details (same features as Roleta Global)
  const [isTeacherPanelOpen, setIsTeacherPanelOpen] = useState(false);
  const [teacherQrImage, setTeacherQrImage] = useState<string>(user?.pix_qr_image || '');
  const [showTeacherQrOverlay, setShowTeacherQrOverlay] = useState<boolean>(false);
  const [bankDetailsInput, setBankDetailsInput] = useState<string>(user?.bank_details || '');
  const [teacherSaveFeedback, setTeacherSaveFeedback] = useState<string | null>(null);
  const [remotePixOverlay, setRemotePixOverlay] = useState<{
    visible: boolean;
    qrImage: string;
    teacherName: string;
  } | null>(null);
  const [remoteBankDetails, setRemoteBankDetails] = useState<{
    bankDetails: string;
    teacherName: string;
  } | null>(null);
  const [copiedBank, setCopiedBank] = useState(false);

  // Call status: 'idle' | 'calling' | 'connected'
  const [callStatus, setCallStatus] = useState<'idle' | 'calling' | 'connected'>('idle');
  const [isTargetOffline, setIsTargetOffline] = useState(false);
  const [currentCallId, setCurrentCallId] = useState<string | null>(null);
  const [currentRoomId, setCurrentRoomId] = useState<string | null>(null);
  const [isCallHost, setIsCallHost] = useState(false);
  const [activeCallPartner, setActiveCallPartner] = useState<{
    id: string;
    username: string;
    unique_code: string;
    avatar?: string;
    country?: string;
  } | null>(null);

  // Multi-party peers in the active call
  const [remotePeers, setRemotePeers] = useState<RemotePeer[]>([]);
  const [pinnedPeerSocketId, setPinnedPeerSocketId] = useState<string | null>(null);
  const [isOverlayExpanded, setIsOverlayExpanded] = useState(false);

  // Invite guest modal state (for the host who initiated the direct call)
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [inviteFeedback, setInviteFeedback] = useState<{ type: 'info' | 'success' | 'error'; text: string } | null>(null);
  const [pendingInvitesList, setPendingInvitesList] = useState<string[]>([]);

  // Duration timer
  const [callDuration, setCallDuration] = useState(0);

  // Call mode & optional Web Client Widget metadata
  const [callMode, setCallMode] = useState<'video' | 'audio'>('video');
  const [activeClientMeta, setActiveClientMeta] = useState<{
    leadId?: string;
    clientLabel: string;
    name: string;
    whatsapp: string;
    email: string;
    message: string;
    call_date?: string;
  } | null>(null);

  // Media
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [hasRealMic, setHasRealMic] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isVideoDisabled, setIsVideoDisabled] = useState(false);
  const [clientLeftNotice, setClientLeftNotice] = useState<string | null>(null);

  // In-call chat & reactions
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [messages, setMessages] = useState<InCallMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [floatingEmojis, setFloatingEmojis] = useState<{ id: string; emoji: string; x: number; sender?: string }[]>([]);

  // Refs for fresh closures inside socket listeners
  const peerConnectionsRef = useRef<Map<string, WebRTCManager>>(new Map());
  const inFlightPeerSetupRef = useRef<Map<string, Promise<WebRTCManager>>>(new Map());
  const earlyIceCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const inFlightMediaRef = useRef<Promise<MediaStream> | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const hasRealMicRef = useRef(false);
  const clientLeftNoticeRef = useRef<string | null>(null);
  const onClearIncomingSessionRef = useRef(onClearIncomingSession);
  const userRef = useRef(user);
  const currentRoomIdRef = useRef<string | null>(null);
  const callStatusRef = useRef(callStatus);
  const callModeRef = useRef(callMode);
  const isChatOpenRef = useRef(isChatOpen);
  const targetPreviewRef = useRef(targetPreview);
  const remotePeersRef = useRef<RemotePeer[]>([]);
  const showTeacherQrOverlayRef = useRef<boolean>(false);
  const teacherQrImageRef = useRef<string>('');
  const canReceivePixOnVideoRef = useRef<boolean>(canReceivePixOnVideo);
  const timerRef = useRef<any>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const lastHandledSessionRef = useRef<number | null>(null);

  useEffect(() => {
    onClearIncomingSessionRef.current = onClearIncomingSession;
  }, [onClearIncomingSession]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    remotePeersRef.current = remotePeers;
  }, [remotePeers]);

  useEffect(() => {
    showTeacherQrOverlayRef.current = showTeacherQrOverlay;
  }, [showTeacherQrOverlay]);

  useEffect(() => {
    teacherQrImageRef.current = teacherQrImage;
  }, [teacherQrImage]);

  useEffect(() => {
    canReceivePixOnVideoRef.current = canReceivePixOnVideo;
  }, [canReceivePixOnVideo]);

  useEffect(() => {
    setTeacherQrImage(user?.pix_qr_image || '');
    setBankDetailsInput(user?.bank_details || '');
    if (!canReceivePixOnVideo) {
      setShowTeacherQrOverlay(false);
      setIsTeacherPanelOpen(false);
    }
  }, [user?.id, user?.access_package, user?.pix_qr_image, user?.bank_details, canReceivePixOnVideo]);

  useEffect(() => {
    currentRoomIdRef.current = currentRoomId;
    socketService.setActiveRoomId(currentRoomId);
  }, [currentRoomId]);

  useEffect(() => {
    callStatusRef.current = callStatus;
  }, [callStatus]);

  useEffect(() => {
    callModeRef.current = callMode;
  }, [callMode]);

  useEffect(() => {
    isChatOpenRef.current = isChatOpen;
    if (isChatOpen) setUnreadCount(0);
  }, [isChatOpen]);

  useEffect(() => {
    targetPreviewRef.current = targetPreview;
  }, [targetPreview]);

  useEffect(() => {
    clientLeftNoticeRef.current = clientLeftNotice;
  }, [clientLeftNotice]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isChatOpen]);

  // Directory of contacts for quick dialing
  const quickDirectory = [
    { code: '#CR-849201', name: 'Lucas Silva', country: 'Brasil 🇧🇷', role: 'Dev & Games' },
    { code: '#CR-193852', name: 'Sofia Martinez', country: 'Portugal 🇵🇹', role: 'Design & Foto' },
    { code: '#CR-552910', name: 'Clara Costa', country: 'Espanha 🇪🇸', role: 'Idiomas' },
    { code: '#CR-648291', name: 'Alex Morgan', country: 'EUA 🇺🇸', role: 'Música' },
    { code: '#CR-000001', name: 'Admin Master', country: 'Brasil 🇧🇷', role: 'Administrador' },
  ];

  // Helper: create silent WebAudio stream fallback when microphone is unavailable
  const createAudioOnlyFallback = (): MediaStream => {
    const stream = new MediaStream();
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0.0001;
        osc.connect(gain);
        const dest = ctx.createMediaStreamDestination();
        gain.connect(dest);
        osc.start();
        const track = dest.stream.getAudioTracks()[0];
        if (track) stream.addTrack(track);
      }
    } catch {
      // ignore
    }
    return stream;
  };

  // Upgrade existing stream & active RTCPeerConnections with a newly captured real microphone track
  const applyRealMicTrack = useCallback((micTrack: MediaStreamTrack) => {
    hasRealMicRef.current = true;
    setHasRealMic(true);
    setIsMicMuted(false);

    const existing = localStreamRef.current;
    const nextTracks: MediaStreamTrack[] = [];
    if (existing) {
      existing.getVideoTracks().forEach((vt) => {
        if (vt.readyState === 'live') nextTracks.push(vt);
      });
      existing.getAudioTracks().forEach((oldAudio) => {
        if (oldAudio !== micTrack) {
          try {
            oldAudio.stop();
          } catch {
            // ignore
          }
        }
      });
    }
    nextTracks.push(micTrack);

    const updatedStream = new MediaStream(nextTracks);
    localStreamRef.current = updatedStream;
    setLocalStream(updatedStream);
    mediaBridge.setStream(updatedStream);

    peerConnectionsRef.current.forEach((rtc) => {
      rtc.replaceAudioTrack(micTrack);
    });
  }, []);

  const activateMicrophoneNow = useCallback(async () => {
    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const micTrack = micStream.getAudioTracks()[0];
      if (micTrack) {
        applyRealMicTrack(micTrack);
        return true;
      }
    } catch {
      // Permission denied or microphone unavailable
    }
    return false;
  }, [applyRealMicTrack]);

  // Initialize camera & mic safely (always prioritizes real mic even when camera is missing)
  const ensureLocalMedia = useCallback(async (audioOnly: boolean = false): Promise<MediaStream> => {
    const current = localStreamRef.current;
    const hasLiveTracks = Boolean(current && current.getTracks().some((t) => t.readyState === 'live'));

    // If current stream only had a silent fallback oscillator, upgrade to real mic before starting/accepting audio call
    if (hasLiveTracks && current && !hasRealMicRef.current) {
      try {
        const micOnly = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        const micTrack = micOnly.getAudioTracks()[0];
        if (micTrack) {
          applyRealMicTrack(micTrack);
          if (
            !audioOnly &&
            localStreamRef.current &&
            !localStreamRef.current.getVideoTracks().some((t) => t.readyState === 'live')
          ) {
            localStreamRef.current.getVideoTracks().forEach((dead) => {
              localStreamRef.current?.removeTrack(dead);
            });
            try {
              const camStream = await navigator.mediaDevices.getUserMedia({
                video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
              });
              const vTrack = camStream.getVideoTracks()[0];
              if (vTrack) {
                localStreamRef.current.addTrack(vTrack);
                const refreshed = new MediaStream(localStreamRef.current.getTracks());
                localStreamRef.current = refreshed;
                setLocalStream(refreshed);
                mediaBridge.setStream(refreshed);
                peerConnectionsRef.current.forEach((rtc) => {
                  rtc.replaceVideoTrack(vTrack);
                });
              }
            } catch {
              const fallbackCam = createMockPeerStream(userRef.current?.username || 'Você');
              const vTrack = fallbackCam.getVideoTracks()[0];
              fallbackCam.getAudioTracks().forEach((a) => a.stop());
              if (vTrack && localStreamRef.current) {
                localStreamRef.current.addTrack(vTrack);
                const refreshed = new MediaStream(localStreamRef.current.getTracks());
                localStreamRef.current = refreshed;
                setLocalStream(refreshed);
                mediaBridge.setStream(refreshed);
                peerConnectionsRef.current.forEach((rtc) => {
                  rtc.replaceVideoTrack(vTrack);
                });
              }
            }
          }
          return localStreamRef.current!;
        }
      } catch {
        // Continue with existing stream
      }
    }

    if (hasLiveTracks && current) {
      if (!audioOnly && !current.getVideoTracks().some((t) => t.readyState === 'live')) {
        current.getVideoTracks().forEach((dead) => current.removeTrack(dead));
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          });
          const vTrack = camStream.getVideoTracks()[0];
          if (vTrack) {
            current.addTrack(vTrack);
            const refreshed = new MediaStream(current.getTracks());
            localStreamRef.current = refreshed;
            setLocalStream(refreshed);
            mediaBridge.setStream(refreshed);
            peerConnectionsRef.current.forEach((rtc) => {
              rtc.replaceVideoTrack(vTrack);
            });
          }
        } catch {
          const fallbackCam = createMockPeerStream(userRef.current?.username || 'Você');
          const vTrack = fallbackCam.getVideoTracks()[0];
          fallbackCam.getAudioTracks().forEach((a) => a.stop());
          if (vTrack) {
            current.addTrack(vTrack);
            const refreshed = new MediaStream(current.getTracks());
            localStreamRef.current = refreshed;
            setLocalStream(refreshed);
            mediaBridge.setStream(refreshed);
            peerConnectionsRef.current.forEach((rtc) => {
              rtc.replaceVideoTrack(vTrack);
            });
          }
        }
      }
      return localStreamRef.current || current;
    }

    if (inFlightMediaRef.current) {
      return inFlightMediaRef.current;
    }

    const mediaPromise = (async () => {
      if (audioOnly) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          hasRealMicRef.current = true;
          setHasRealMic(true);
          localStreamRef.current = stream;
          setLocalStream(stream);
          mediaBridge.setStream(stream);
          return stream;
        } catch {
          console.warn('Microphone unavailable, using virtual audio stream');
          hasRealMicRef.current = false;
          setHasRealMic(false);
          const fallback = createAudioOnlyFallback();
          localStreamRef.current = fallback;
          setLocalStream(fallback);
          mediaBridge.setStream(fallback);
          return fallback;
        } finally {
          inFlightMediaRef.current = null;
        }
      }

      const acquireCameraAndMic = async (): Promise<MediaStream> => {
        return new Promise<MediaStream>((resolve, reject) => {
          let settled = false;
          const guard = setTimeout(() => {
            if (!settled) {
              settled = true;
              reject(new Error('Camera acquisition timed out'));
            }
          }, 4000);
          navigator.mediaDevices
            .getUserMedia({
              video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            })
            .then((s) => {
              clearTimeout(guard);
              if (settled) {
                s.getTracks().forEach((t) => t.stop());
                return;
              }
              settled = true;
              resolve(s);
            })
            .catch((err) => {
              clearTimeout(guard);
              if (!settled) {
                settled = true;
                reject(err);
              }
            });
        });
      };

      try {
        let stream: MediaStream;
        try {
          stream = await acquireCameraAndMic();
        } catch (firstErr: any) {
          // Retry briefly once when camera hardware lock is still releasing (e.g. switching from Roulette)
          if (firstErr?.name === 'NotReadableError' || firstErr?.name === 'AbortError') {
            await new Promise((r) => setTimeout(r, 300));
            stream = await acquireCameraAndMic();
          } else {
            throw firstErr;
          }
        }
        hasRealMicRef.current = stream.getAudioTracks().length > 0;
        setHasRealMic(stream.getAudioTracks().length > 0);
        localStreamRef.current = stream;
        setLocalStream(stream);
        mediaBridge.setStream(stream);
        return stream;
      } catch {
        console.warn('Physical camera unavailable, using virtual test stream');
        const mockStream = createMockPeerStream(userRef.current?.username || 'Você');
        // Still try capturing the real microphone when only the physical camera is missing
        try {
          const micOnly = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          const realMicTrack = micOnly.getAudioTracks()[0];
          if (realMicTrack) {
            mockStream.getAudioTracks().forEach((t) => {
              mockStream.removeTrack(t);
              t.stop();
            });
            mockStream.addTrack(realMicTrack);
            hasRealMicRef.current = true;
            setHasRealMic(true);
          } else {
            hasRealMicRef.current = false;
            setHasRealMic(false);
          }
        } catch {
          hasRealMicRef.current = false;
          setHasRealMic(false);
        }
        localStreamRef.current = mockStream;
        setLocalStream(mockStream);
        mediaBridge.setStream(mockStream);
        return mockStream;
      } finally {
        inFlightMediaRef.current = null;
      }
    })();

    inFlightMediaRef.current = mediaPromise;
    return mediaPromise;
  }, [applyRealMicTrack]);

  useEffect(() => {
    const activity =
      callStatus === 'connected'
        ? 'Em Chamada Direta'
        : callStatus === 'calling'
        ? 'Discando Chamada'
        : 'Chamada Direta';
    mediaBridge.setActivity(activity);
    socket.emit('user:activity', { activity });
  }, [callStatus, socket]);

  useEffect(() => {
    const startAudioOnly = activeIncomingCallSession?.callType === 'audio';
    ensureLocalMedia(startAudioOnly);
    return () => {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      peerConnectionsRef.current.forEach((rtc) => rtc.close());
      peerConnectionsRef.current.clear();
      socketService.setActiveRoomId(null);
      sounds.stopOutgoingRing();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [ensureLocalMedia]);

  // Trigger floating emoji
  const triggerFloatingEmoji = useCallback((emoji: string, sender?: string) => {
    const id = `emoji_${Date.now()}_${Math.random()}`;
    const x = Math.floor(15 + Math.random() * 70);
    setFloatingEmojis((prev) => [...prev, { id, emoji, x, sender }]);
    setTimeout(() => {
      setFloatingEmojis((prev) => prev.filter((item) => item.id !== id));
    }, 2200);
  }, []);

  // Create or reuse a WebRTC connection for a specific remote peerSocketId (concurrency-safe)
  const setupPeerRTC = useCallback(
    async (
      peerSocketId: string,
      roomId: string,
      isInitiator: boolean,
      audioOnly: boolean = false
    ): Promise<WebRTCManager> => {
      // HTTP fallback widget has no live Socket.IO peer yet; wait for widget:attach_call -> room:peer_reconnected
      if (peerSocketId === 'http_widget') {
        return new WebRTCManager({ isInitiator: false });
      }

      const pending = inFlightPeerSetupRef.current.get(peerSocketId);
      if (pending) {
        return pending;
      }

      const setupPromise = (async () => {
        const existing = peerConnectionsRef.current.get(peerSocketId);
        if (existing) {
          if (!isInitiator && existing.peerConnection) {
            return existing;
          }
          existing.close();
          peerConnectionsRef.current.delete(peerSocketId);
        }

        const activeStream = await ensureLocalMedia(audioOnly);
        let streamForPeer = audioOnly
          ? new MediaStream(activeStream.getAudioTracks())
          : activeStream;
        if (audioOnly && streamForPeer.getAudioTracks().length === 0) {
          streamForPeer = createAudioOnlyFallback();
        }

        const rtc = new WebRTCManager({
          isInitiator,
          onRemoteStream: (stream) => {
            console.log('[DirectCall] Got remote stream from', peerSocketId, 'tracks:', stream.getTracks().length);
            remoteStreamsRef.current.set(peerSocketId, stream);
            setRemotePeers((prev) => {
              const exists = prev.some((p) => p.socketId === peerSocketId);
              if (exists) {
                return prev.map((p) =>
                  p.socketId === peerSocketId
                    ? { ...p, stream, isReconnecting: false, connectionState: 'connected' }
                    : p
                );
              }
              return [
                ...prev,
                {
                  socketId: peerSocketId,
                  id: peerSocketId,
                  username: 'Participante',
                  unique_code: '',
                  stream,
                  isReconnecting: false,
                  connectionState: 'connected',
                },
              ];
            });
          },
          onIceCandidate: (candidate) => {
            socket.emit('webrtc:ice_candidate', {
              toSocketId: peerSocketId,
              candidate,
              roomId,
            });
          },
          onConnectionStateChange: (state) => {
            setRemotePeers((prev) =>
              prev.map((p) =>
                p.socketId === peerSocketId
                  ? {
                      ...p,
                      connectionState: state,
                      isReconnecting: state === 'disconnected' || state === 'failed',
                    }
                  : p
              )
            );
          },
          onIceRestartNeeded: (offer) => {
            console.log('[DirectCall] Sending ICE restart offer to:', peerSocketId);
            socket.emit('webrtc:offer', {
              toSocketId: peerSocketId,
              sdp: offer,
              roomId,
            });
          },
        });

        peerConnectionsRef.current.set(peerSocketId, rtc);
        rtc.initConnection(streamForPeer);

        // Flush any ICE candidates that arrived while media/peer setup was still initializing
        const earlyCandidates = earlyIceCandidatesRef.current.get(peerSocketId);
        if (earlyCandidates && earlyCandidates.length > 0) {
          earlyIceCandidatesRef.current.delete(peerSocketId);
          for (const cand of earlyCandidates) {
            await rtc.addIceCandidate(cand);
          }
        }

        if (isInitiator) {
          try {
            const offer = await rtc.createOffer();
            socket.emit('webrtc:offer', {
              toSocketId: peerSocketId,
              sdp: offer,
              roomId,
            });
          } catch (err) {
            console.error('[DirectCall] Error creating offer for', peerSocketId, err);
          }

          // Initiator safety re-send: if guest was still mounting/switching tabs when first offer fired
          setTimeout(async () => {
            const currentRtc = peerConnectionsRef.current.get(peerSocketId);
            const pc = currentRtc?.peerConnection;
            if (
              currentRtc &&
              pc &&
              !pc.remoteDescription &&
              callStatusRef.current === 'connected'
            ) {
              try {
                const offerToResend =
                  pc.localDescription && pc.localDescription.type === 'offer'
                    ? pc.localDescription
                    : await currentRtc.createOffer();
                console.log('[DirectCall] Re-sending WebRTC offer to:', peerSocketId);
                socket.emit('webrtc:offer', {
                  toSocketId: peerSocketId,
                  sdp: offerToResend,
                  roomId,
                });
              } catch {
                // ignore
              }
            }
          }, 2800);
        } else {
          // Handshake safety fallback: if initiator's offer was delayed/missed, send offer after 4.5s
          setTimeout(async () => {
            const currentRtc = peerConnectionsRef.current.get(peerSocketId);
            const pc = currentRtc?.peerConnection;
            if (
              currentRtc &&
              pc &&
              !pc.remoteDescription &&
              pc.signalingState === 'stable' &&
              callStatusRef.current === 'connected'
            ) {
              try {
                console.log('[DirectCall] Fallback initiating WebRTC offer to:', peerSocketId);
                const fallbackOffer = await currentRtc.createOffer();
                socket.emit('webrtc:offer', {
                  toSocketId: peerSocketId,
                  sdp: fallbackOffer,
                  roomId,
                });
              } catch {
                // ignore
              }
            }
          }, 4500);
        }

        return rtc;
      })().finally(() => {
        inFlightPeerSetupRef.current.delete(peerSocketId);
      });

      inFlightPeerSetupRef.current.set(peerSocketId, setupPromise);
      return setupPromise;
    },
    [ensureLocalMedia, socket]
  );

  // Cleanup all active call state
  const cleanupCall = useCallback(() => {
    sounds.stopAll();
    peerConnectionsRef.current.forEach((rtc) => rtc.close());
    peerConnectionsRef.current.clear();
    inFlightPeerSetupRef.current.clear();
    earlyIceCandidatesRef.current.clear();
    remoteStreamsRef.current.clear();
    socketService.setActiveRoomId(null);
    setRemotePeers([]);
    setPinnedPeerSocketId(null);
    setCallStatus('idle');
    setIsTargetOffline(false);
    setCurrentCallId(null);
    setCurrentRoomId(null);
    setIsCallHost(false);
    setActiveCallPartner(null);
    setMessages([]);
    setUnreadCount(0);
    setIsInviteOpen(false);
    setInviteFeedback(null);
    setPendingInvitesList([]);
    setCallMode('video');
    setActiveClientMeta(null);
    setClientLeftNotice(null);
    setIsVideoDisabled(false);
    setRemotePixOverlay(null);
    setRemoteBankDetails(null);
    if (onClearIncomingSessionRef.current) onClearIncomingSessionRef.current();
  }, []);

  // Handle active incoming call accepted from IncomingCallModal
  useEffect(() => {
    if (!activeIncomingCallSession) return;
    if (lastHandledSessionRef.current === activeIncomingCallSession.acceptedAt) return;
    lastHandledSessionRef.current = activeIncomingCallSession.acceptedAt || Date.now();

    console.log('[DirectCall] Accepted incoming session:', activeIncomingCallSession);
    sounds.stopAll();
    sounds.playConnectedChime();

    const isAudioInitial = activeIncomingCallSession.callType === 'audio';
    const clientMeta = activeIncomingCallSession.clientMeta || null;

    setClientLeftNotice(null);
    setCallStatus('connected');
    setCallMode(isAudioInitial ? 'audio' : 'video');
    setIsVideoDisabled(isAudioInitial);
    setActiveClientMeta(clientMeta);
    setCurrentCallId(activeIncomingCallSession.callId);
    setActiveCallPartner(activeIncomingCallSession.caller);
    setIsCallHost(false);

    if (clientMeta) {
      setIsChatOpen(true);
    }

    if (activeIncomingCallSession.isMock || activeIncomingCallSession.callerSocketId === 'mock_caller') {
      const mockStream = isAudioInitial
        ? createAudioOnlyFallback()
        : createMockPeerStream(activeIncomingCallSession.caller.username);
      setRemotePeers([
        {
          socketId: 'mock_caller',
          id: activeIncomingCallSession.caller.id,
          username: activeIncomingCallSession.caller.username,
          unique_code: activeIncomingCallSession.caller.unique_code,
          avatar: activeIncomingCallSession.caller.avatar,
          country: activeIncomingCallSession.caller.country,
          stream: mockStream,
          isHost: true,
          isVideoDisabled: isAudioInitial,
          connectionState: 'connected',
        },
      ]);

      const initialMsgs: InCallMessage[] = [];
      if (clientMeta) {
        initialMsgs.push({
          id: `client_sys_${Date.now()}`,
          sender_name: 'Sistema',
          text: `${clientMeta.clientLabel} conectou por chamada de áudio via widget web.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isSelf: false,
          isSystem: true,
        });
        if (clientMeta.message) {
          initialMsgs.push({
            id: `client_msg_${Date.now() + 1}`,
            sender_name: `${clientMeta.clientLabel} (${clientMeta.name})`,
            text: clientMeta.message,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isSelf: false,
          });
        }
      } else {
        initialMsgs.push({
          id: 'mock_welcome',
          sender_name: activeIncomingCallSession.caller.username,
          text: 'Olá! Que bom que atendeu a chamada. O áudio e vídeo estão funcionando perfeitamente!',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isSelf: false,
        });
      }
      setMessages(initialMsgs);
      return;
    }

    // For real 1:1 or group calls, server emits `call:accepted` or `call:joined_group` to configure peers & WebRTC
    if (!activeIncomingCallSession.isGroupInvite) {
      const roomId = `direct_room_${activeIncomingCallSession.callId}`;
      setCurrentRoomId(roomId);
      setRemotePeers([
        {
          socketId: activeIncomingCallSession.callerSocketId,
          id: activeIncomingCallSession.caller.id,
          username: activeIncomingCallSession.caller.username,
          unique_code: activeIncomingCallSession.caller.unique_code,
          avatar: activeIncomingCallSession.caller.avatar,
          country: activeIncomingCallSession.caller.country,
          stream: remoteStreamsRef.current.get(activeIncomingCallSession.callerSocketId) || null,
          isHost: true,
          isVideoDisabled: isAudioInitial,
          connectionState: 'connecting',
        },
      ]);
      if (clientMeta) {
        const seeded: InCallMessage[] = [
          {
            id: `client_sys_${Date.now()}`,
            sender_name: 'Sistema',
            text: `Atendimento iniciado com ${clientMeta.clientLabel} (${clientMeta.name}) via widget web.`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isSelf: false,
            isSystem: true,
          },
        ];
        if (clientMeta.message) {
          seeded.push({
            id: `client_msg_${Date.now() + 1}`,
            sender_name: `${clientMeta.clientLabel} (${clientMeta.name})`,
            text: clientMeta.message,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isSelf: false,
          });
        }
        setMessages(seeded);
      }
      setupPeerRTC(activeIncomingCallSession.callerSocketId, roomId, false, isAudioInitial);
    }
  }, [activeIncomingCallSession, setupPeerRTC]);

  // Duration timer when connected
  useEffect(() => {
    if (callStatus === 'connected') {
      setCallDuration(0);
      timerRef.current = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      setCallDuration(0);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [callStatus]);

  // Main Socket Event Listeners (stable single registration using refs)
  useEffect(() => {
    const onCallRinging = (data: { callId: string; isOffline?: boolean; targetUser: any }) => {
      console.log('[DirectCall] Ringing (Outgoing):', data);
      sounds.unlockAudio();
      sounds.startOutgoingRing();
      setIsTargetOffline(Boolean(data.isOffline));
      setCallStatus('calling');
      setCurrentCallId(data.callId);
      setActiveCallPartner(data.targetUser);
      setIsCallHost(true);
    };

    const onCallAccepted = async (data: {
      callId: string;
      roomId: string;
      peerSocketId: string;
      isInitiator: boolean;
      isHost?: boolean;
      isAutoAttendant?: boolean;
      callType?: 'video' | 'audio';
      isClientWidget?: boolean;
      clientMeta?: any;
      peer?: any;
    }) => {
      console.log('[DirectCall] Call Accepted:', data);
      sounds.stopAll();
      sounds.playConnectedChime();
      const isAudioOnly = data.callType === 'audio';
      setClientLeftNotice(null);
      setCallStatus('connected');
      setCallMode(isAudioOnly ? 'audio' : 'video');
      setIsVideoDisabled(isAudioOnly);
      if (data.clientMeta) {
        setActiveClientMeta(data.clientMeta);
        setIsChatOpen(true);
      }
      setCurrentCallId(data.callId);
      setCurrentRoomId(data.roomId);
      socketService.setActiveRoomId(data.roomId);
      if (typeof data.isHost === 'boolean') {
        setIsCallHost(data.isHost);
      }

      if (data.peer) {
        setActiveCallPartner(data.peer);
      }

      if (data.isAutoAttendant && data.peer) {
        const mockStream = createMockPeerStream(data.peer.username);
        setRemotePeers([
          {
            socketId: 'virtual_peer',
            id: data.peer.id,
            username: data.peer.username,
            unique_code: data.peer.unique_code,
            avatar: data.peer.avatar,
            country: data.peer.country,
            stream: mockStream,
            isHost: false,
            connectionState: 'connected',
          },
        ]);
        setMessages((prev) => [
          ...prev,
          {
            id: `auto_msg_${Date.now()}`,
            sender_name: data.peer.username,
            text: 'Olá! Conexão estabelecida. Você também pode clicar em "Convidar" para adicionar outro usuário real na chamada!',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isSelf: false,
          },
        ]);
        return;
      }

      const peerProfile = data.peer || targetPreviewRef.current || {
        id: data.peerSocketId,
        username: 'Participante',
        unique_code: '#CR-000000',
      };

      setRemotePeers((prev) => {
        const knownStream = remoteStreamsRef.current.get(data.peerSocketId) || null;
        const cleaned = prev.filter(
          (p) =>
            p.socketId !== 'http_widget' &&
            p.socketId !== 'cross_tab' &&
            (p.socketId === data.peerSocketId ||
              ((!peerProfile.unique_code || p.unique_code !== peerProfile.unique_code) &&
                (!peerProfile.id || p.id !== peerProfile.id)))
        );
        const existingIdx = cleaned.findIndex((p) => p.socketId === data.peerSocketId);
        if (existingIdx !== -1) {
          const next = [...cleaned];
          next[existingIdx] = {
            ...next[existingIdx],
            username: peerProfile.username || next[existingIdx].username,
            unique_code: peerProfile.unique_code || next[existingIdx].unique_code,
            avatar: peerProfile.avatar || next[existingIdx].avatar,
            country: peerProfile.country || next[existingIdx].country,
            stream: next[existingIdx].stream || knownStream,
            isHost: !data.isHost,
            isVideoDisabled: isAudioOnly,
          };
          return next;
        }
        return [
          ...cleaned,
          {
            socketId: data.peerSocketId,
            id: peerProfile.id || data.peerSocketId,
            username: peerProfile.username || 'Participante',
            unique_code: peerProfile.unique_code || '',
            avatar: peerProfile.avatar,
            country: peerProfile.country,
            stream: knownStream,
            isHost: !data.isHost,
            isVideoDisabled: isAudioOnly,
            connectionState: knownStream ? 'connected' : 'connecting',
          },
        ];
      });

      if (
        data.isInitiator ||
        (!peerConnectionsRef.current.has(data.peerSocketId) &&
          !inFlightPeerSetupRef.current.has(data.peerSocketId))
      ) {
        await setupPeerRTC(data.peerSocketId, data.roomId, data.isInitiator, isAudioOnly);
      }

      if (
        canReceivePixOnVideoRef.current &&
        showTeacherQrOverlayRef.current &&
        teacherQrImageRef.current
      ) {
        socket.emit('call:teacher_payment_overlay', {
          roomId: data.roomId,
          toSocketId: data.peerSocketId,
          visible: true,
          qrImage: teacherQrImageRef.current,
          teacherName: userRef.current?.username || 'Professor',
        });
      }
    };

    // Guest joins an active group call
    const onJoinedGroup = async (data: {
      callId: string;
      roomId: string;
      hostSocketId: string;
      peers: any[];
    }) => {
      console.log('[DirectCall] Joined Group Call as Guest:', data);
      sounds.stopAll();
      sounds.playConnectedChime();
      setCallStatus('connected');
      setCurrentCallId(data.callId);
      setCurrentRoomId(data.roomId);
      socketService.setActiveRoomId(data.roomId);
      setIsCallHost(false);

      const initialPeers: RemotePeer[] = (data.peers || [])
        .map((p) => ({
          socketId: p.socketId,
          id: p.id,
          username: p.username,
          unique_code: p.unique_code,
          avatar: p.avatar,
          country: p.country,
          stream: remoteStreamsRef.current.get(p.socketId) || null,
          isHost: p.isHost || p.socketId === data.hostSocketId,
          isGuest: p.isGuest,
          connectionState: 'connecting',
        }))
        .sort((a, b) => (a.isHost === b.isHost ? 0 : a.isHost ? -1 : 1));

      setRemotePeers(initialPeers);
      if (initialPeers[0]) {
        setActiveCallPartner(initialPeers[0]);
      }

      // Initialize WebRTC receiver connections for every existing member in the room
      for (const p of initialPeers) {
        await setupPeerRTC(p.socketId, data.roomId, false);
      }
    };

    // Existing members notified when an invited guest joins
    const onPeerJoined = async (data: {
      roomId: string;
      peerSocketId: string;
      shouldInitiateOffer: boolean;
      peer: any;
    }) => {
      console.log('[DirectCall] New guest joined room:', data);
      sounds.playConnectedChime();
      setInviteFeedback({
        type: 'success',
        text: `${data.peer.username} entrou na chamada!`,
      });
      setPendingInvitesList((prev) => prev.filter((c) => c !== data.peer.unique_code));
      setTimeout(() => setIsInviteOpen(false), 1200);

      setRemotePeers((prev) => {
        if (prev.some((p) => p.socketId === data.peerSocketId)) return prev;
        return [
          ...prev,
          {
            socketId: data.peerSocketId,
            id: data.peer.id,
            username: data.peer.username,
            unique_code: data.peer.unique_code,
            avatar: data.peer.avatar,
            country: data.peer.country,
            stream: remoteStreamsRef.current.get(data.peerSocketId) || null,
            isHost: false,
            isGuest: true,
            connectionState: 'connecting',
          },
        ];
      });

      await setupPeerRTC(data.peerSocketId, data.roomId, data.shouldInitiateOffer);

      if (
        canReceivePixOnVideoRef.current &&
        showTeacherQrOverlayRef.current &&
        teacherQrImageRef.current
      ) {
        socket.emit('call:teacher_payment_overlay', {
          roomId: data.roomId,
          toSocketId: data.peerSocketId,
          visible: true,
          qrImage: teacherQrImageRef.current,
          teacherName: userRef.current?.username || 'Professor',
        });
      }
    };

    // Individual peer leaves a 3+ person call (remaining participants stay connected)
    const onPeerLeft = (data: { roomId: string; socketId: string; username: string; reason?: string }) => {
      console.log('[DirectCall] Peer left multi-party room:', data);
      const rtc = peerConnectionsRef.current.get(data.socketId);
      if (rtc) {
        rtc.close();
        peerConnectionsRef.current.delete(data.socketId);
      }
      remoteStreamsRef.current.delete(data.socketId);
      setRemotePeers((prev) => prev.filter((p) => p.socketId !== data.socketId));
      setPinnedPeerSocketId((curr) => (curr === data.socketId ? null : curr));
    };

    // Peer momentarily lost signal — keep call alive during 12s grace window
    const onPeerReconnecting = (data: { socketId: string }) => {
      setRemotePeers((prev) =>
        prev.map((p) => (p.socketId === data.socketId ? { ...p, isReconnecting: true } : p))
      );
    };

    // Peer reconnected within grace window — remap socketId & trigger ICE restart
    const onPeerReconnected = async (data: {
      roomId: string;
      oldSocketId: string;
      newSocketId: string;
      peer: any;
    }) => {
      console.log('[DirectCall] Peer reconnected seamlessly:', data.oldSocketId, '->', data.newSocketId);
      const oldRtc = peerConnectionsRef.current.get(data.oldSocketId);
      if (oldRtc) {
        oldRtc.close();
        peerConnectionsRef.current.delete(data.oldSocketId);
      }

      setRemotePeers((prev) => {
        const matched = prev.some((p) => p.socketId === data.oldSocketId || p.socketId === 'http_widget');
        if (matched) {
          return prev.map((p) =>
            p.socketId === data.oldSocketId || p.socketId === 'http_widget'
              ? { ...p, socketId: data.newSocketId, isReconnecting: false, connectionState: 'connecting' }
              : p
          );
        }
        return [
          ...prev,
          {
            socketId: data.newSocketId,
            id: data.peer?.id || data.newSocketId,
            username: data.peer?.username || 'Cliente Web',
            unique_code: data.peer?.unique_code || 'ATENDIMENTO WEB',
            stream: null,
            isHost: false,
            isVideoDisabled: callModeRef.current === 'audio',
            connectionState: 'connecting',
          },
        ];
      });
      setPinnedPeerSocketId((curr) => (curr === data.oldSocketId ? data.newSocketId : curr));

      // Wait for widget's offer via room:peer_reconnected (or 2.5s safety fallback initiates)
      await setupPeerRTC(data.newSocketId, data.roomId, false, callModeRef.current === 'audio');
    };

    // WebRTC Signaling Handlers (Keyed by fromSocketId for multi-peer mesh!)
    const handleWebRTCOffer = async (payload: { fromSocketId: string; sdp: any; roomId?: string }) => {
      console.log('[DirectCall] Received WebRTC offer from:', payload.fromSocketId);
      const roomId = payload.roomId || currentRoomIdRef.current || `direct_room_${Date.now()}`;
      const pendingSetup = inFlightPeerSetupRef.current.get(payload.fromSocketId);
      if (pendingSetup) {
        await pendingSetup.catch(() => {});
      }
      let rtc = peerConnectionsRef.current.get(payload.fromSocketId);
      if (!rtc) {
        rtc = await setupPeerRTC(payload.fromSocketId, roomId, false, callModeRef.current === 'audio');
      }
      try {
        const answer = await rtc.handleOffer(payload.sdp);
        socket.emit('webrtc:answer', {
          toSocketId: payload.fromSocketId,
          sdp: answer,
          roomId,
        });
      } catch (err) {
        console.error('[DirectCall] Error handling offer:', err);
      }
    };

    const handleWebRTCAnswer = async (payload: { fromSocketId: string; sdp: any }) => {
      console.log('[DirectCall] Received WebRTC answer from:', payload.fromSocketId);
      const pendingSetup = inFlightPeerSetupRef.current.get(payload.fromSocketId);
      if (pendingSetup) {
        await pendingSetup.catch(() => {});
      }
      const rtc = peerConnectionsRef.current.get(payload.fromSocketId);
      if (rtc) {
        try {
          await rtc.handleAnswer(payload.sdp);
        } catch (err) {
          console.error('[DirectCall] Error handling answer:', err);
        }
      }
    };

    const handleWebRTCIceCandidate = async (payload: { fromSocketId: string; candidate: any }) => {
      if (!payload?.candidate) return;
      const rtc = peerConnectionsRef.current.get(payload.fromSocketId);
      if (rtc) {
        try {
          await rtc.addIceCandidate(payload.candidate);
        } catch (err) {
          console.warn('[DirectCall] Error adding candidate:', err);
        }
      } else {
        const queued = earlyIceCandidatesRef.current.get(payload.fromSocketId) || [];
        queued.push(payload.candidate);
        earlyIceCandidatesRef.current.set(payload.fromSocketId, queued);
      }
    };

    const onMediaState = (data: { socketId: string; isMicMuted: boolean; isVideoDisabled: boolean }) => {
      setRemotePeers((prev) =>
        prev.map((p) =>
          p.socketId === data.socketId
            ? { ...p, isMicMuted: data.isMicMuted, isVideoDisabled: data.isVideoDisabled }
            : p
        )
      );
    };

    const onChatMessage = (msg: {
      id: string;
      sender_id: string;
      sender_name: string;
      sender_code?: string;
      text: string;
      timestamp: string;
      is_system?: boolean;
    }) => {
      const isSelf = msg.sender_id === socket.id;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [
          ...prev,
          {
            id: msg.id,
            sender_name: msg.sender_name,
            sender_code: msg.sender_code,
            text: msg.text,
            timestamp: msg.timestamp,
            isSelf,
            isSystem: msg.is_system,
          },
        ];
      });
      if (!isSelf && !isChatOpenRef.current) {
        setUnreadCount((c) => c + 1);
      }
    };

    const onReaction = (payload: { emoji: string; senderName?: string }) => {
      triggerFloatingEmoji(payload.emoji, payload.senderName);
    };

    const onInviteSent = (data: { inviteId: string; targetUser: any }) => {
      setPendingInvitesList((prev) => [...prev, data.targetUser.unique_code]);
      setInviteFeedback({
        type: 'info',
        text: `Convite enviado para ${data.targetUser.username} (${data.targetUser.unique_code}). Tocando no dispositivo dele...`,
      });
    };

    const onInviteRejected = (data: { targetName: string; targetCode: string; reason: string }) => {
      setPendingInvitesList((prev) => prev.filter((c) => c !== data.targetCode));
      setInviteFeedback({
        type: 'error',
        text: `${data.targetName}: ${data.reason}`,
      });
    };

    const onInviteError = (data: { message: string }) => {
      setInviteFeedback({
        type: 'error',
        text: data.message,
      });
    };

    const onOnlineList = (list: any[]) => {
      if (Array.isArray(list)) {
        setOnlineUsers(list.filter((u) => u.unique_code !== userRef.current?.unique_code));
      }
    };

    const onCallRejected = (data: { callId: string; reason: string }) => {
      console.log('[DirectCall] Rejected:', data);
      sounds.stopAll();
      sounds.playHangupTone();
      setDialError(`Chamada recusada: ${data.reason || 'O usuário não atendeu.'}`);
      cleanupCall();
    };

    const onCallEnded = (data: { reason?: string }) => {
      console.log('[DirectCall] Ended:', data);
      if (clientLeftNoticeRef.current) return;
      sounds.stopAll();
      sounds.playHangupTone();
      cleanupCall();
    };

    const onWidgetClientLeft = (data: {
      callId?: string;
      roomId?: string;
      clientLabel?: string;
      clientName?: string;
      message?: string;
    }) => {
      const notice = data?.message || 'Cliente Saiu do Chat';
      sounds.stopAll();
      sounds.playHangupTone();
      peerConnectionsRef.current.forEach((rtc) => rtc.close());
      peerConnectionsRef.current.clear();
      inFlightPeerSetupRef.current.clear();
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setClientLeftNotice(notice);
      setMessages((prev) => {
        if (prev.some((m) => m.isSystem && m.text === notice)) return prev;
        return [
          ...prev,
          {
            id: `sys_left_${Date.now()}`,
            sender_name: 'Sistema',
            text: notice,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isSelf: false,
            isSystem: true,
          },
        ];
      });
    };

    const onCallError = (data: { message: string }) => {
      sounds.stopAll();
      setDialError(data.message);
      cleanupCall();
    };

    // Offline cross-tab broadcast responses (only if Socket.IO server unreachable)
    const onBroadcastAccepted = () => {
      if (socketService.isConnected) return;
      sounds.stopAll();
      sounds.playConnectedChime();
      setCallStatus('connected');
      setIsCallHost(true);
      const mockStream = createMockPeerStream(targetPreviewRef.current?.username || 'Usuário Remoto');
      setRemotePeers([
        {
          socketId: 'local_tab_peer',
          id: targetPreviewRef.current?.id || 'local_peer',
          username: targetPreviewRef.current?.username || 'Usuário Remoto',
          unique_code: targetPreviewRef.current?.unique_code || '#CR-000000',
          stream: mockStream,
          connectionState: 'connected',
        },
      ]);
    };

    const onBroadcastRejected = () => {
      if (socketService.isConnected) return;
      sounds.stopAll();
      sounds.playHangupTone();
      setDialError('Chamada recusada na outra aba.');
      cleanupCall();
    };

    const handleTeacherPixOverlay = (payload: { visible: boolean; qrImage: string; teacherName: string }) => {
      if (payload?.visible && payload?.qrImage) {
        setRemotePixOverlay({
          visible: true,
          qrImage: payload.qrImage,
          teacherName: payload.teacherName || 'Professor',
        });
      } else {
        setRemotePixOverlay(null);
      }
    };

    const handleTeacherBankDetails = (payload: { bankDetails: string; teacherName: string }) => {
      if (payload?.bankDetails) {
        setRemoteBankDetails({
          bankDetails: payload.bankDetails,
          teacherName: payload.teacherName || 'Professor',
        });
      }
    };

    socket.on('call:ringing', onCallRinging);
    socket.on('call:accepted', onCallAccepted);
    socket.on('call:joined_group', onJoinedGroup);
    socket.on('room:peer_joined', onPeerJoined);
    socket.on('room:peer_left', onPeerLeft);
    socket.on('room:peer_reconnecting', onPeerReconnecting);
    socket.on('room:peer_reconnected', onPeerReconnected);
    socket.on('room:media_state', onMediaState);
    socket.on('call:rejected', onCallRejected);
    socket.on('call:ended', onCallEnded);
    socket.on('widget:client_left', onWidgetClientLeft);
    socket.on('call:error', onCallError);
    socket.on('call:invite_sent', onInviteSent);
    socket.on('call:invite_rejected', onInviteRejected);
    socket.on('call:invite_error', onInviteError);
    socket.on('webrtc:offer', handleWebRTCOffer);
    socket.on('webrtc:answer', handleWebRTCAnswer);
    socket.on('webrtc:ice_candidate', handleWebRTCIceCandidate);
    socket.on('chat:message', onChatMessage);
    socket.on('call:reaction', onReaction);
    socket.on('presence:online_list', onOnlineList);
    socket.on('call:teacher_payment_overlay', handleTeacherPixOverlay);
    socket.on('call:teacher_bank_details', handleTeacherBankDetails);

    socketService.onLocal('call:accepted_broadcast', onBroadcastAccepted);
    socketService.onLocal('call:rejected_broadcast', onBroadcastRejected);

    socketService.setDirectCallMounted(true);
    const buffered = socketService.drainEarlyEvents();
    if (buffered.length > 0) {
      void (async () => {
        for (const item of buffered) {
          if (item.event === 'call:accepted') await onCallAccepted(item.payload);
          else if (item.event === 'call:joined_group') await onJoinedGroup(item.payload);
          else if (item.event === 'room:peer_joined') await onPeerJoined(item.payload);
          else if (item.event === 'webrtc:offer') await handleWebRTCOffer(item.payload);
          else if (item.event === 'webrtc:answer') await handleWebRTCAnswer(item.payload);
          else if (item.event === 'webrtc:ice_candidate') await handleWebRTCIceCandidate(item.payload);
          else if (item.event === 'chat:message') onChatMessage(item.payload);
          else if (item.event === 'call:teacher_payment_overlay') handleTeacherPixOverlay(item.payload);
          else if (item.event === 'call:teacher_bank_details') handleTeacherBankDetails(item.payload);
        }
      })();
    }

    socket.emit('presence:request_online_list');

    return () => {
      socketService.setDirectCallMounted(false);
      socket.off('call:ringing', onCallRinging);
      socket.off('call:accepted', onCallAccepted);
      socket.off('call:joined_group', onJoinedGroup);
      socket.off('room:peer_joined', onPeerJoined);
      socket.off('room:peer_left', onPeerLeft);
      socket.off('room:peer_reconnecting', onPeerReconnecting);
      socket.off('room:peer_reconnected', onPeerReconnected);
      socket.off('room:media_state', onMediaState);
      socket.off('call:rejected', onCallRejected);
      socket.off('call:ended', onCallEnded);
      socket.off('widget:client_left', onWidgetClientLeft);
      socket.off('call:error', onCallError);
      socket.off('call:invite_sent', onInviteSent);
      socket.off('call:invite_rejected', onInviteRejected);
      socket.off('call:invite_error', onInviteError);
      socket.off('webrtc:offer', handleWebRTCOffer);
      socket.off('webrtc:answer', handleWebRTCAnswer);
      socket.off('webrtc:ice_candidate', handleWebRTCIceCandidate);
      socket.off('chat:message', onChatMessage);
      socket.off('call:reaction', onReaction);
      socket.off('presence:online_list', onOnlineList);
      socket.off('call:teacher_payment_overlay', handleTeacherPixOverlay);
      socket.off('call:teacher_bank_details', handleTeacherBankDetails);

      socketService.offLocal('call:accepted_broadcast', onBroadcastAccepted);
      socketService.offLocal('call:rejected_broadcast', onBroadcastRejected);
    };
  }, [socket, cleanupCall, setupPeerRTC, triggerFloatingEmoji]);

  // Load Plan 4 Teachers / Professionals for Direct Call free-text search
  const loadPlan4Teachers = useCallback(async () => {
    setIsLoadingTeachers(true);
    const localTeachers: Plan4Teacher[] = localDb
      .getUsers()
      .filter(
        (u) =>
          u.access_package === 'pacote_04_professor' &&
          u.status !== 'banned' &&
          u.role !== 'admin'
      )
      .map((u) => ({
        id: u.id,
        unique_code: u.unique_code,
        username: u.username,
        avatar: u.avatar,
        country: u.country,
        teach_subjects: Array.isArray(u.teach_subjects) ? u.teach_subjects : [],
        teach_description: u.teach_description || '',
        bio: u.bio || '',
        agenda_slots: Array.isArray(u.agenda_slots) ? u.agenda_slots : [],
        status: u.status === 'online' ? 'online' : 'offline',
      }));

    if (!socketService.isApiAvailable()) {
      setTeachersList(localTeachers);
      setIsLoadingTeachers(false);
      return;
    }

    try {
      const res = await fetch(socketService.apiUrl('/api/users/teachers'));
      const contentType = res.headers.get('content-type');
      if (res.ok && contentType && contentType.includes('application/json')) {
        const data = await res.json();
        const serverTeachers: Plan4Teacher[] = Array.isArray(data?.teachers) ? data.teachers : [];
        const merged = [...serverTeachers];
        for (const lt of localTeachers) {
          if (!merged.some((st) => st.unique_code === lt.unique_code || st.id === lt.id)) {
            merged.push(lt);
          }
        }
        setTeachersList(merged);
      } else {
        if (res.status === 404 && (!contentType || !contentType.includes('application/json'))) {
          socketService.setApiAvailable(false);
        }
        setTeachersList(localTeachers);
      }
    } catch {
      setTeachersList(localTeachers);
    } finally {
      setIsLoadingTeachers(false);
    }
  }, []);

  useEffect(() => {
    loadPlan4Teachers();
  }, [loadPlan4Teachers, onlineUsers.length]);

  useEffect(() => {
    const onAgendaUpdated = (data: {
      teacherCode?: string;
      agenda_slots?: TeacherAgendaSlot[];
    }) => {
      if (!data?.teacherCode || !Array.isArray(data.agenda_slots)) return;
      const targetUpper = data.teacherCode.toUpperCase();
      setTeachersList((prev) =>
        prev.map((t) =>
          t.unique_code.toUpperCase() === targetUpper
            ? { ...t, agenda_slots: data.agenda_slots }
            : t
        )
      );
    };
    socket.on('teacher:agenda_updated', onAgendaUpdated);
    socket.on('teacher:reservation_received', onAgendaUpdated);
    socketService.onLocal('teacher:agenda_local_update', onAgendaUpdated);
    return () => {
      socket.off('teacher:agenda_updated', onAgendaUpdated);
      socket.off('teacher:reservation_received', onAgendaUpdated);
      socketService.offLocal('teacher:agenda_local_update', onAgendaUpdated);
    };
  }, [socket]);

  const enrichedTeachers = useMemo(() => {
    const onlineCodes = new Set(onlineUsers.map((u) => u.unique_code.toUpperCase()));
    return teachersList.map((t) => ({
      ...t,
      status:
        t.status === 'online' ||
        onlineCodes.has(t.unique_code.toUpperCase()) ||
        t.unique_code.toUpperCase() === user?.unique_code?.toUpperCase()
          ? ('online' as const)
          : ('offline' as const),
    }));
  }, [teachersList, onlineUsers, user?.unique_code]);

  const filteredTeachers = useMemo(() => {
    const normalizeText = (val: string) =>
      val
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    const stopWords = new Set(['de', 'da', 'do', 'dos', 'das', 'em', 'e', 'a', 'o', 'para', 'com', 'por']);
    const rawTokens = normalizeText(teacherSearchQuery)
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0 && !stopWords.has(t));

    if (rawTokens.length === 0) return enrichedTeachers;

    return enrichedTeachers.filter((teacher) => {
      const subjectWords = (teacher.teach_subjects || [])
        .map((s) => `${TEACH_SUBJECT_LABELS[s] || s} ${getLocalizedTeachSubject(s, tr)}`)
        .join(' ');
      const haystack = normalizeText(
        [
          teacher.username,
          teacher.unique_code,
          teacher.country || '',
          subjectWords,
          teacher.teach_description || '',
          teacher.bio || '',
          'professor professora profissional aula aulas plano 4 pacote 4 teacher tutor class',
        ].join(' ')
      );
      return rawTokens.every((tok) => haystack.includes(tok));
    });
  }, [enrichedTeachers, teacherSearchQuery, tr]);

  const getTeacherSkillsSummary = (teacher: Plan4Teacher): string => {
    if (teacher.teach_description && teacher.teach_description.trim()) {
      return teacher.teach_description.trim();
    }
    if (teacher.bio && teacher.bio.trim()) {
      return teacher.bio.trim();
    }
    if (teacher.teach_subjects && teacher.teach_subjects.length > 0) {
      const labels = teacher.teach_subjects.map((s) => getLocalizedTeachSubject(s, tr)).join(', ');
      return tr(`Aulas de ${labels}.`, `Classes in ${labels}.`, `Clases de ${labels}.`, `Cours de ${labels}.`);
    }
    return tr(
      'Profissional habilitado no Pacote 04 para aulas e atendimentos por vídeo.',
      'Verified Package 04 professional for video classes and sessions.',
      'Profesional habilitado en el Paquete 04 para clases y sesiones por video.',
      'Professionnel certifié du Forfait 04 pour des cours et séances vidéo.'
    );
  };

  const normalizeDialCode = (raw: string): string => {
    const clean = raw.trim().toUpperCase();
    if (!clean) return '';
    if (/^\d{4,}$/.test(clean)) return `#CR-${clean}`;
    if (clean.startsWith('CR-')) return `#${clean}`;
    return clean.startsWith('#') ? clean : `#${clean}`;
  };

  // Lookup target user by unique code
  useEffect(() => {
    const normalized = normalizeDialCode(dialCode);
    if (normalized.length >= 7) {
      if (!socketService.isApiAvailable()) {
        const localUser = localDb.getUserByCode(normalized);
        if (localUser) {
          setTargetPreview({ ...localUser, status: 'online' });
          setDialError(null);
        } else {
          setTargetPreview(null);
        }
        return;
      }

      fetch(socketService.apiUrl(`/api/users/by-code/${encodeURIComponent(normalized)}`))
        .then((res) => {
          const contentType = res.headers.get('content-type');
          if (res.ok && contentType && contentType.includes('application/json')) {
            return res.json();
          }
          if (res.status === 404 && (!contentType || !contentType.includes('application/json'))) {
            socketService.setApiAvailable(false);
          }
          return null;
        })
        .then((data) => {
          if (data?.user) {
            setTargetPreview(data.user);
            setDialError(null);
          } else {
            const localUser = localDb.getUserByCode(normalized);
            if (localUser) {
              setTargetPreview({ ...localUser, status: 'online' });
              setDialError(null);
            } else {
              setTargetPreview(null);
            }
          }
        })
        .catch(() => {
          const localUser = localDb.getUserByCode(normalized);
          if (localUser) {
            setTargetPreview({ ...localUser, status: 'online' });
            setDialError(null);
          } else {
            setTargetPreview(null);
          }
        });
    } else {
      setTargetPreview(null);
    }
  }, [dialCode]);

  // Initiate direct call
  const handleDial = (type: 'video' | 'audio' = 'video', overrideCode?: string) => {
    setDialError(null);
    if (!user) {
      setDialError('Faça login ou selecione uma conta de acesso rápido no topo para fazer chamadas diretas.');
      return;
    }

    const codeToDial = overrideCode || dialCode;
    const cleanCode = normalizeDialCode(codeToDial);
    if (!cleanCode) {
      setDialError('Digite um código de usuário válido (ex: #CR-849201).');
      return;
    }

    if (user.unique_code.toUpperCase() === cleanCode) {
      setDialError('Você não pode ligar para o seu próprio código.');
      return;
    }

    socketService.identify(user);
    setDialCode(cleanCode);
    setIsTargetOffline(false);
    setCallStatus('calling');
    setCallMode(type);
    setIsVideoDisabled(type === 'audio');
    setActiveClientMeta(null);
    setIsCallHost(true);
    sounds.unlockAudio();
    sounds.startOutgoingRing();

    socket.emit('call:dial', {
      targetCode: cleanCode,
      callType: type,
      callerInfo: {
        id: user.id,
        username: user.username,
        unique_code: user.unique_code,
        avatar: user.avatar,
        country: user.country,
      },
    });

    if (!socketService.isConnected && !socketService.isP2PFallbackMode()) {
      socketService.broadcastLocal('call:incoming_broadcast', {
        targetCode: cleanCode,
        callId: `call_${Date.now()}_local`,
        callerSocketId: socket.id || 'local_tab',
        caller: {
          id: user.id,
          username: user.username,
          unique_code: user.unique_code,
          avatar: user.avatar,
          country: user.country,
        },
        callType: type,
      });
    }
  };

  useEffect(() => {
    if (agendaDialRequest?.code) {
      handleDial('video', agendaDialRequest.code);
      onClearAgendaDialRequest?.();
    }
  }, [agendaDialRequest?.ts]);

  // Send invite to add another user to the active call (Host only)
  const handleSendInvite = (targetCode: string) => {
    const clean = targetCode.trim().toUpperCase();
    if (!clean) return;
    const formatted = clean.startsWith('#') ? clean : `#${clean}`;

    setInviteFeedback(null);
    socket.emit('call:invite', {
      roomId: currentRoomId || `direct_room_${currentCallId || Date.now()}`,
      callId: currentCallId || `call_${Date.now()}`,
      targetCode: formatted,
      callerInfo: user
        ? {
            id: user.id,
            username: user.username,
            unique_code: user.unique_code,
            avatar: user.avatar,
            country: user.country,
          }
        : undefined,
    });
  };

  // Hangup call (explicit user action)
  const handleHangup = () => {
    sounds.playHangupTone();
    const firstPeerSocketId = remotePeers[0]?.socketId;
    socket.emit('call:hangup', {
      callId: currentCallId || undefined,
      roomId: currentRoomId || undefined,
      targetSocketId: firstPeerSocketId || undefined,
    });
    cleanupCall();
  };

  // Dial pad button press
  const handlePadPress = (val: string) => {
    setDialError(null);
    if (val === 'DEL') {
      setDialCode((prev) => prev.slice(0, -1));
    } else if (val === 'CLR') {
      setDialCode('');
    } else {
      setDialCode((prev) => {
        let next = prev + val;
        if (!next.startsWith('#')) {
          if (next.startsWith('CR')) {
            next = '#' + next;
          } else if (/^\d/.test(next)) {
            next = '#CR-' + next;
          }
        }
        return next;
      });
    }
  };

  // Toggle Mute & sync to room
  const toggleMic = () => {
    const stream = localStreamRef.current;
    if (stream) {
      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        const muted = !audioTrack.enabled;
        setIsMicMuted(muted);
        if (currentRoomId) {
          socket.emit('room:media_state', {
            roomId: currentRoomId,
            isMicMuted: muted,
            isVideoDisabled,
          });
        }
      }
    }
  };

  // Toggle Video & sync to room (also upgrades audio-only attendance calls to video on demand)
  const toggleVideo = async () => {
    const stream = localStreamRef.current;
    if (stream) {
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        const disabled = !videoTrack.enabled;
        setIsVideoDisabled(disabled);
        if (!disabled && callMode === 'audio') {
          setCallMode('video');
        }
        if (currentRoomId) {
          socket.emit('room:media_state', {
            roomId: currentRoomId,
            isMicMuted,
            isVideoDisabled: disabled,
          });
        }
        return;
      }
    }

    // No video track yet (started as audio-only call) -> upgrade camera on demand
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      });
      const newVideoTrack = camStream.getVideoTracks()[0];
      if (newVideoTrack) {
        const targetStream = localStreamRef.current || new MediaStream();
        targetStream.addTrack(newVideoTrack);
        localStreamRef.current = targetStream;
        setLocalStream(new MediaStream(targetStream.getTracks()));
        mediaBridge.setStream(targetStream);

        peerConnectionsRef.current.forEach((rtc) => {
          const pc = rtc.peerConnection;
          if (!pc) return;
          const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (videoSender) {
            videoSender.replaceTrack(newVideoTrack).catch(() => {});
          } else {
            try {
              pc.addTrack(newVideoTrack, targetStream);
            } catch {
              // ignore
            }
          }
        });

        setCallMode('video');
        setIsVideoDisabled(false);
        if (currentRoomId) {
          socket.emit('room:media_state', {
            roomId: currentRoomId,
            isMicMuted,
            isVideoDisabled: false,
          });
        }
      }
    } catch {
      // Camera unavailable on device
    }
  };

  // Send room-wide message
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const text = inputText.trim();
    setInputText('');

    const targetSocket = remotePeers[0]?.socketId;
    if (currentRoomId && targetSocket !== 'virtual_peer' && targetSocket !== 'mock_caller') {
      socket.emit('chat:message', {
        roomId: currentRoomId,
        callId: currentCallId || undefined,
        toSocketId: targetSocket,
        text,
        senderName: user?.username || 'Usuário',
      });
    } else {
      // Virtual / Offline fallback local echo
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_${Date.now()}`,
          sender_name: user?.username || 'Você',
          sender_code: user?.unique_code,
          text,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isSelf: true,
        },
      ]);
    }
  };

  // Send room-wide reaction
  const sendReaction = (emoji: string) => {
    triggerFloatingEmoji(emoji, 'Você');
    const targetSocket = remotePeers[0]?.socketId;
    if (currentRoomId || (targetSocket && targetSocket !== 'virtual_peer' && targetSocket !== 'mock_caller')) {
      socket.emit('call:reaction', {
        roomId: currentRoomId || undefined,
        toSocketId: targetSocket || undefined,
        emoji,
        senderName: user?.username,
      });
    }
  };

  // Package 04 Teacher Pix QR Code Overlay & Bank Details handlers (same as Roleta Global)
  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setTeacherSaveFeedback('Selecione uma imagem PNG/JPG válida do QR Code.');
      setTimeout(() => setTeacherSaveFeedback(null), 3000);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const maxDim = 420;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(120, Math.round(img.width * scale));
        canvas.height = Math.max(120, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        setTeacherQrImage(dataUrl);
        const res = await saveTeacherPaymentInfo({
          pix_qr_image: dataUrl,
          bank_details: bankDetailsInput,
        });
        if (res.success) {
          setTeacherSaveFeedback('QR Code do Pix salvo com sucesso!');
          const targetSock = remotePeersRef.current[0]?.socketId;
          if (showTeacherQrOverlayRef.current && (currentRoomIdRef.current || targetSock)) {
            socket.emit('call:teacher_payment_overlay', {
              roomId: currentRoomIdRef.current || undefined,
              toSocketId: targetSock || undefined,
              visible: true,
              qrImage: dataUrl,
              teacherName: user?.username || 'Professor',
            });
          }
        } else {
          setTeacherSaveFeedback(res.error || 'Erro ao salvar QR Code.');
        }
        setTimeout(() => setTeacherSaveFeedback(null), 3500);
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleToggleTeacherQrOverlay = () => {
    if (!teacherQrImage) {
      setTeacherSaveFeedback('Envie primeiro a imagem do QR Code do Pix abaixo.');
      setTimeout(() => setTeacherSaveFeedback(null), 3000);
      return;
    }
    const next = !showTeacherQrOverlay;
    setShowTeacherQrOverlay(next);
    const targetSock = remotePeersRef.current[0]?.socketId;
    if (
      (currentRoomId || (targetSock && targetSock !== 'virtual_peer' && targetSock !== 'mock_caller'))
    ) {
      socket.emit('call:teacher_payment_overlay', {
        roomId: currentRoomId || undefined,
        toSocketId: targetSock || undefined,
        visible: next,
        qrImage: next ? teacherQrImage : '',
        teacherName: user?.username || 'Professor',
      });
    }
  };

  const handleSaveBankDetails = async () => {
    const res = await saveTeacherPaymentInfo({
      pix_qr_image: teacherQrImage,
      bank_details: bankDetailsInput.trim(),
    });
    setTeacherSaveFeedback(res.success ? 'Dados bancários salvos!' : res.error || 'Erro ao salvar.');
    setTimeout(() => setTeacherSaveFeedback(null), 3000);
  };

  const handleSendBankDetailsToStudent = async () => {
    const clean = bankDetailsInput.trim();
    if (!clean) {
      setTeacherSaveFeedback('Informe seus dados bancários ou chave Pix antes de enviar.');
      setTimeout(() => setTeacherSaveFeedback(null), 3000);
      return;
    }

    await saveTeacherPaymentInfo({
      pix_qr_image: teacherQrImage,
      bank_details: clean,
    });

    const formatted = `💳 Dados Bancários / Pix do Professor (${user?.username || 'Professor'}): ${clean}`;
    const targetSocket = remotePeersRef.current[0]?.socketId;

    if (
      callStatus === 'connected' &&
      (currentRoomId || (targetSocket && targetSocket !== 'virtual_peer' && targetSocket !== 'mock_caller'))
    ) {
      socket.emit('chat:message', {
        roomId: currentRoomId || undefined,
        callId: currentCallId || undefined,
        toSocketId: targetSocket || undefined,
        text: formatted,
        senderName: user?.username || 'Professor',
      });
      socket.emit('call:teacher_bank_details', {
        roomId: currentRoomId || undefined,
        toSocketId: targetSocket || undefined,
        bankDetails: clean,
        teacherName: user?.username || 'Professor',
      });
      setTeacherSaveFeedback('Dados bancários enviados ao aluno!');
    } else if (callStatus === 'connected') {
      setMessages((prev) => [
        ...prev,
        {
          id: `bank_${Date.now()}`,
          sender_name: `${user?.username || 'Professor'} (Pagamento)`,
          text: formatted,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isSelf: true,
        },
      ]);
      setTeacherSaveFeedback('Dados enviados no chat da chamada!');
    } else {
      setTeacherSaveFeedback('Dados salvos! Inicie ou atenda uma chamada para enviar.');
    }
    setTimeout(() => setTeacherSaveFeedback(null), 3000);
  };

  const handleRemoveQrImage = async () => {
    setTeacherQrImage('');
    setShowTeacherQrOverlay(false);
    await saveTeacherPaymentInfo({ pix_qr_image: '', bank_details: bankDetailsInput });
    const targetSocket = remotePeersRef.current[0]?.socketId;
    if (currentRoomId || (targetSocket && targetSocket !== 'virtual_peer' && targetSocket !== 'mock_caller')) {
      socket.emit('call:teacher_payment_overlay', {
        roomId: currentRoomId || undefined,
        toSocketId: targetSocket || undefined,
        visible: false,
        qrImage: '',
        teacherName: user?.username || 'Professor',
      });
    }
    setTeacherSaveFeedback('QR Code removido.');
    setTimeout(() => setTeacherSaveFeedback(null), 2500);
  };

  const renderTeacherPaymentDrawer = () => {
    if (!canReceivePixOnVideo || !isTeacherPanelOpen) return null;
    return (
      <div className="bg-zinc-900/95 border-b border-emerald-500/30 px-4 py-3 text-xs shrink-0 z-20">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-emerald-300 font-bold">
              <QrCode className="w-4 h-4" />
              <span>
                {tr(
                  'Pacote 04 • Receber pela Aula (Pix / Banco):',
                  'Plan 04 • Receive Class Payment (Pix / Bank):',
                  'Plan 04 • Cobrar por Clase (Pix / Banco):',
                  'Forfait 04 • Recevoir pour le Cours (Pix / Banque) :'
                )}
              </span>
            </div>

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-xl border border-zinc-700 cursor-pointer font-semibold">
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {teacherQrImage
                  ? tr('Trocar QR Code Pix', 'Change Pix QR Code', 'Cambiar Código QR Pix', 'Changer QR Code Pix')
                  : tr('Anexar QR Code Pix', 'Attach Pix QR Code', 'Adjuntar Código QR Pix', 'Joindre QR Code Pix')}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleQrImageUpload}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={handleToggleTeacherQrOverlay}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold border transition cursor-pointer ${
                showTeacherQrOverlay
                  ? 'bg-emerald-600 text-white border-emerald-400'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
              }`}
            >
              {showTeacherQrOverlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>
                {showTeacherQrOverlay
                  ? tr('QR Code Visível no Vídeo', 'QR Code Visible on Video', 'Código QR Visible en Video', 'QR Code Visible sur la Vidéo')
                  : tr('Exibir QR Code no Vídeo', 'Show QR Code on Video', 'Mostrar Código QR en Video', 'Afficher QR Code sur la Vidéo')}
              </span>
            </button>

            {teacherQrImage && (
              <button
                type="button"
                onClick={handleRemoveQrImage}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-950/50 hover:bg-red-900/60 text-red-300 rounded-xl border border-red-500/30 cursor-pointer"
                title={tr('Remover imagem do QR Code', 'Remove QR Code image', 'Eliminar imagen del Código QR', "Supprimer l'image du QR Code")}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-80">
              <Landmark className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={bankDetailsInput}
                onChange={(e) => setBankDetailsInput(e.target.value)}
                placeholder={tr(
                  'Chave Pix, Banco, Agência, Conta e Titular...',
                  'Pix Key, Bank, Branch, Account & Holder...',
                  'Clave Pix, Banco, Sucursal, Cuenta y Titular...',
                  'Clé Pix, Banque, Agence, Compte et Titulaire...'
                )}
                className="w-full pl-8 pr-3 py-1.5 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-xs placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveBankDetails}
              className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold rounded-xl border border-zinc-700 cursor-pointer shrink-0"
            >
              {tr('Salvar', 'Save', 'Guardar', 'Enregistrer')}
            </button>
            <button
              type="button"
              onClick={handleSendBankDetailsToStudent}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{tr('Enviar ao Aluno', 'Send to Student', 'Enviar al Alumno', "Envoyer à l'Élève")}</span>
            </button>
          </div>
        </div>
        {teacherSaveFeedback && (
          <div className="max-w-7xl mx-auto mt-2 text-[11px] font-semibold text-emerald-300">
            {teacherSaveFeedback}
          </div>
        )}
      </div>
    );
  };

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Primary right-hand peer + any overlaid guest peer(s)
  const primaryPeer =
    remotePeers.find((p) => p.socketId === pinnedPeerSocketId) || remotePeers[0] || null;
  const overlayPeers = primaryPeer
    ? remotePeers.filter((p) => p.socketId !== primaryPeer.socketId)
    : [];

  // Available online users not already in the call
  const invitableOnlineUsers = onlineUsers.filter(
    (u) => !remotePeers.some((rp) => rp.id === u.id || rp.unique_code === u.unique_code)
  );

  // CONNECTED STATE: Audio-First Attendance View OR Side-by-Side Dual Video Arena
  if (callStatus === 'connected') {
    const totalParticipants = 1 + remotePeers.length;

    // AUDIO ATTENDANCE & MODERN CHAT ARENA (for Client Web Widget calls & audio-only calls)
    if (callMode === 'audio') {
      const waDigits = activeClientMeta?.whatsapp
        ? activeClientMeta.whatsapp.replace(/\D/g, '')
        : '';
      const waNormalized =
        waDigits && waDigits.length <= 11 && !waDigits.startsWith('55') ? `55${waDigits}` : waDigits;

      return (
        <div className="relative flex flex-col flex-1 min-h-0 bg-zinc-950 overflow-hidden">
          {/* Dedicated audio player with autoplay fallback button */}
          <AudioStreamPlayer stream={primaryPeer?.stream || null} />

          {/* Audio Call Header */}
          <div className="flex items-center justify-between px-4 sm:px-6 py-2.5 bg-zinc-900/90 border-b border-zinc-800 text-xs z-20">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className={`h-2.5 w-2.5 rounded-full ${clientLeftNotice ? 'bg-amber-400' : 'bg-emerald-400'}`} />
              <span className="font-extrabold text-white text-sm">
                {activeClientMeta
                  ? `${tr('Atendimento por Áudio', 'Audio Support', 'Atención por Audio', 'Support Audio')} • ${activeClientMeta.clientLabel}`
                  : `${tr('Chamada de Áudio', 'Audio Call', 'Llamada de Audio', 'Appel Audio')} • ${primaryPeer?.username || activeCallPartner?.username || tr('Participante', 'Participant', 'Participante', 'Participant')}`}
              </span>
              {clientLeftNotice ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-500/15 text-amber-300 border border-amber-500/30 rounded-md text-[11px] font-bold">
                  {clientLeftNotice}
                </span>
              ) : (
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-md font-mono text-[11px] font-bold">
                  <Wifi className="w-3 h-3" />{' '}
                  {primaryPeer?.connectionState === 'connected'
                    ? tr('Voz Ativa P2P', 'P2P Voice Active', 'Voz P2P Activa', 'Voix P2P Active')
                    : tr('Sincronizando Voz P2P', 'Syncing P2P Voice', 'Sincronizando Voz P2P', 'Synchronisation Voix P2P')}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {canReceivePixOnVideo && (
                <button
                  type="button"
                  onClick={() => setIsTeacherPanelOpen((prev) => !prev)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition border cursor-pointer ${
                    isTeacherPanelOpen || showTeacherQrOverlay
                      ? 'bg-emerald-600/25 text-emerald-300 border-emerald-500/50'
                      : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
                  }`}
                  title={tr('Pacote 04: Configurar QR Code Pix no vídeo e dados bancários', 'Plan 04: Configure Pix QR Code and bank details', 'Plan 04: Configurar QR Pix y datos bancarios', 'Forfait 04 : Configurer QR Code Pix et coordonnées bancaires')}
                >
                  <QrCode className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{tr('Pix / Aula', 'Pix / Class', 'Pix / Clase', 'Pix / Cours')}</span>
                </button>
              )}

              <span className="font-mono font-bold text-zinc-200 text-xs sm:text-sm bg-zinc-800 px-3 py-1 rounded-full border border-zinc-700 tabular-nums">
                {formatTimer(callDuration)}
              </span>
              {!clientLeftNotice && (
                <button
                  onClick={() => toggleVideo()}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-800 hover:bg-indigo-600 text-zinc-100 rounded-lg text-xs font-semibold border border-zinc-700 transition cursor-pointer"
                  title={tr('Ativar vídeo na chamada', 'Enable video in call', 'Activar video en la llamada', "Activer la vidéo dans l'appel")}
                >
                  <Video className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{tr('Ligar Câmera', 'Turn On Camera', 'Encender Cámara', 'Allumer Caméra')}</span>
                </button>
              )}
            </div>
          </div>

          {renderTeacherPaymentDrawer()}

          {clientLeftNotice && (
            <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs z-20">
              <div className="flex items-center gap-2 text-amber-200 font-bold">
                <PhoneOff className="w-4 h-4 text-amber-400" />
                <span>
                  {clientLeftNotice} — {tr('A conversa foi encerrada pelo visitante.', 'The conversation was ended by the visitor.', 'La conversación fue cerrada por el visitante.', 'La conversation a été terminée par le visiteur.')}
                </span>
              </div>
              <button
                type="button"
                onClick={cleanupCall}
                className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-extrabold rounded-lg transition cursor-pointer"
              >
                {tr('Fechar Atendimento', 'Close Session', 'Cerrar Atención', 'Fermer le Support')}
              </button>
            </div>
          )}

          {/* Main Audio + Client Info + Live Chat Workspace */}
          <div className="flex-1 min-h-0 p-4 sm:p-6 overflow-y-auto lg:overflow-hidden">
            <div className="max-w-6xl mx-auto h-full grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Left Column: Audio Presence & Client Lead Card */}
              <div className="lg:col-span-5 bg-zinc-900/90 border border-zinc-800 rounded-3xl p-6 flex flex-col justify-between shadow-2xl">
                <div>
                  <div className="flex items-center gap-4 mb-5">
                    <div className="relative">
                      <img
                        src={resolveAvatarUrl(
                          primaryPeer?.avatar || activeCallPartner?.avatar,
                          activeClientMeta?.name || primaryPeer?.username || tr('Cliente', 'Client', 'Cliente', 'Client')
                        )}
                        alt={activeClientMeta?.name || primaryPeer?.username || tr('Cliente', 'Client', 'Cliente', 'Client')}
                        className="w-16 h-16 rounded-2xl object-cover border-2 border-emerald-500/60"
                      />
                      <div className={`absolute -bottom-1 -right-1 p-1.5 rounded-lg text-white ${clientLeftNotice ? 'bg-amber-600' : 'bg-emerald-600'}`}>
                        <Headphones className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 mb-1">
                        {activeClientMeta?.clientLabel || tr('Chamada de Áudio', 'Audio Call', 'Llamada de Audio', 'Appel Audio')}
                      </span>
                      <h3 className="text-lg font-extrabold text-white truncate">
                        {activeClientMeta?.name || primaryPeer?.username || tr('Participante', 'Participant', 'Participante', 'Participant')}
                      </h3>
                      <p className={`text-xs ${clientLeftNotice ? 'text-amber-300 font-semibold' : 'text-zinc-400'}`}>
                        {clientLeftNotice
                          ? clientLeftNotice
                          : primaryPeer?.connectionState === 'connected'
                          ? tr('Áudio P2P conectado em tempo real', 'P2P audio connected in real time', 'Audio P2P conectado en tiempo real', 'Audio P2P connecté en temps réel')
                          : tr('Sincronizando áudio P2P...', 'Syncing P2P audio...', 'Sincronizando audio P2P...', 'Synchronisation audio P2P...')}
                      </p>
                    </div>
                  </div>

                  {/* Subtle Audio Level Visualizer + Real Microphone Activation */}
                  <div className="mb-5 p-4 bg-zinc-950 border border-zinc-800 rounded-2xl space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5 text-xs">
                        {clientLeftNotice ? (
                          <>
                            <PhoneOff className="w-4 h-4 text-amber-400" />
                            <span className="font-semibold text-amber-300">{clientLeftNotice}</span>
                          </>
                        ) : !hasRealMic ? (
                          <>
                            <MicOff className="w-4 h-4 text-amber-400" />
                            <span className="font-semibold text-amber-300">
                              {tr('Microfone não liberado no navegador', 'Microphone not enabled in browser', 'Micrófono no habilitado en el navegador', 'Microphone non autorisé dans le navigateur')}
                            </span>
                          </>
                        ) : isMicMuted ? (
                          <>
                            <MicOff className="w-4 h-4 text-rose-400" />
                            <span className="font-semibold text-rose-300">
                              {tr('Seu microfone está mutado', 'Your microphone is muted', 'Tu micrófono está silenciado', 'Votre microphone est coupé')}
                            </span>
                          </>
                        ) : (
                          <>
                            <Mic className="w-4 h-4 text-emerald-400" />
                            <span className="font-semibold text-emerald-300">
                              {tr('Seu áudio está ativo', 'Your audio is active', 'Tu audio está activo', 'Votre audio est actif')}
                            </span>
                          </>
                        )}
                      </div>
                      {!clientLeftNotice && (
                        <div className="flex items-end gap-1 h-4" aria-hidden="true">
                          <span className={`w-1 rounded-full ${isMicMuted || !hasRealMic ? 'h-1 bg-zinc-700' : 'h-3 bg-emerald-400 animate-pulse'}`} />
                          <span className={`w-1 rounded-full ${isMicMuted || !hasRealMic ? 'h-1 bg-zinc-700' : 'h-4 bg-emerald-500 animate-pulse'}`} />
                          <span className={`w-1 rounded-full ${isMicMuted || !hasRealMic ? 'h-1 bg-zinc-700' : 'h-2.5 bg-emerald-400 animate-pulse'}`} />
                          <span className={`w-1 rounded-full ${isMicMuted || !hasRealMic ? 'h-1 bg-zinc-700' : 'h-3.5 bg-emerald-500 animate-pulse'}`} />
                        </div>
                      )}
                    </div>
                    {!hasRealMic && !clientLeftNotice && (
                      <button
                        type="button"
                        onClick={() => activateMicrophoneNow()}
                        className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition cursor-pointer"
                      >
                        {tr('Ativar Microfone Agora', 'Activate Microphone Now', 'Activar Micrófono Ahora', 'Activer le Microphone Maintenant')}
                      </button>
                    )}
                  </div>

                  {/* Client Lead Details */}
                  {activeClientMeta && (
                    <div className="space-y-3 bg-zinc-950/90 border border-zinc-800 rounded-2xl p-4 text-xs">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                        {tr('Ficha do Cliente', 'Client Profile', 'Ficha del Cliente', 'Fiche du Client')}
                      </div>
                      <div className="flex items-center justify-between gap-2 py-1 border-b border-zinc-800/80">
                        <span className="text-zinc-400 flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-emerald-400" /> WhatsApp
                        </span>
                        {waNormalized ? (
                          <a
                            href={`https://wa.me/${waNormalized}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono font-semibold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1"
                          >
                            <span>{activeClientMeta.whatsapp}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-zinc-300">{activeClientMeta.whatsapp}</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 py-1 border-b border-zinc-800/80">
                        <span className="text-zinc-400 flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-indigo-400" /> {tr('E-mail', 'Email', 'Correo', 'E-mail')}
                        </span>
                        <span className="text-zinc-200 truncate">{activeClientMeta.email}</span>
                      </div>
                      {activeClientMeta.call_date && (
                        <div className="flex items-center justify-between gap-2 py-1 border-b border-zinc-800/80">
                          <span className="text-zinc-400 flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-zinc-400" /> {tr('Data', 'Date', 'Fecha', 'Date')}
                          </span>
                          <span className="text-zinc-300 font-mono tabular-nums">
                            {new Date(activeClientMeta.call_date).toLocaleString(languageInfo.locale)}
                          </span>
                        </div>
                      )}
                      {activeClientMeta.message && (
                        <div className="pt-1">
                          <span className="text-zinc-400 block mb-1">
                            {tr('Mensagem inicial:', 'Initial message:', 'Mensaje inicial:', 'Message initial :')}
                          </span>
                          <p className="text-zinc-200 bg-zinc-900 border border-zinc-800 rounded-xl p-2.5 leading-relaxed">
                            {activeClientMeta.message}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-5 pt-4 border-t border-zinc-800 flex items-center justify-between gap-2">
                  {!clientLeftNotice && (
                    <button
                      onClick={toggleMic}
                      className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                        isMicMuted
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : 'bg-zinc-800 hover:bg-zinc-700 text-white'
                      }`}
                    >
                      {isMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      <span>
                        {isMicMuted
                          ? tr('Desmutar', 'Unmute', 'Activar Voz', 'Réactiver')
                          : tr('Mutar Áudio', 'Mute Audio', 'Silenciar Audio', 'Couper Audio')}
                      </span>
                    </button>
                  )}
                  <button
                    onClick={clientLeftNotice ? cleanupCall : handleHangup}
                    className="flex-1 py-2.5 px-3 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-500 text-white flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <PhoneOff className="w-4 h-4" />
                    <span>
                      {clientLeftNotice
                        ? tr('Fechar Atendimento', 'Close Session', 'Cerrar Atención', 'Fermer le Support')
                        : tr('Encerrar', 'End Call', 'Finalizar', 'Terminer')}
                    </span>
                  </button>
                </div>
              </div>

              {/* Right Column: Live Customer Chat Panel */}
              <div className="lg:col-span-7 bg-zinc-900/90 border border-zinc-800 rounded-3xl flex flex-col min-h-[360px] overflow-hidden shadow-2xl">
                <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-white font-bold text-xs">
                    <MessageSquare className="w-4 h-4 text-emerald-400" />
                    <span>
                      {tr('Chat em Tempo Real', 'Real-Time Chat', 'Chat en Tiempo Real', 'Chat en Temps Réel')} •{' '}
                      {activeClientMeta?.clientLabel || tr('Atendimento', 'Support', 'Atención', 'Support')}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400">
                    {tr('Mensagens sincronizadas com o visitante', 'Messages synced with the visitor', 'Mensajes sincronizados con el visitante', 'Messages synchronisés avec le visiteur')}
                  </span>
                </div>

                <div className="flex-1 p-4 overflow-y-auto space-y-3 text-xs">
                  {messages.length === 0 ? (
                    <div className="text-center py-12 text-zinc-500 text-xs">
                      {tr(
                        'Nenhuma mensagem ainda. Converse por voz ou envie uma mensagem de texto abaixo.',
                        'No messages yet. Talk via voice or send a text message below.',
                        'No hay mensajes aún. Habla por voz o envía un mensaje de texto abajo.',
                        'Aucun message pour le moment. Parlez ou envoyez un message ci-dessous.'
                      )}
                    </div>
                  ) : (
                    messages.map((m) =>
                      m.isSystem ? (
                        <div key={m.id} className="text-center py-1">
                          <span
                            className={`px-3 py-1 rounded-full text-[11px] font-bold border ${
                              m.text.toLowerCase().includes('saiu')
                                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                            }`}
                          >
                            {m.text}
                          </span>
                        </div>
                      ) : (
                        <div
                          key={m.id}
                          className={`flex flex-col ${m.isSelf ? 'items-end' : 'items-start'}`}
                        >
                          <span className="text-[10px] text-zinc-400 mb-0.5">
                            {m.sender_name} • {m.timestamp}
                          </span>
                          <div
                            className={`px-3.5 py-2.5 rounded-2xl max-w-[85%] break-words ${
                              m.isSelf
                                ? 'bg-emerald-600 text-white rounded-tr-none'
                                : 'bg-zinc-800 text-zinc-100 rounded-tl-none border border-zinc-700/60'
                            }`}
                          >
                            {m.text}
                          </div>
                        </div>
                      )
                    )
                  )}
                  <div ref={chatBottomRef} />
                </div>

                <form onSubmit={handleSendMessage} className="p-3.5 border-t border-zinc-800 flex gap-2 bg-zinc-950/60">
                  <input
                    type="text"
                    value={inputText}
                    disabled={Boolean(clientLeftNotice)}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={
                      clientLeftNotice
                        ? tr(
                            'Cliente Saiu do Chat — clique em Fechar Atendimento quando terminar.',
                            'Client Left Chat — click Close Session when finished.',
                            'El cliente salió del chat — haz clic en Cerrar Atención al terminar.',
                            'Le client a quitté le chat — cliquez sur Fermer le Support.'
                          )
                        : tr(
                            'Escreva uma resposta para o cliente...',
                            'Write a reply to the client...',
                            'Escribe una respuesta para el cliente...',
                            'Écrivez une réponse au client...'
                          )
                    }
                    className="flex-1 px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs placeholder-zinc-500 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(clientLeftNotice)}
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">{tr('Enviar', 'Send', 'Enviar', 'Envoyer')}</span>
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="relative flex flex-col flex-1 min-h-0 bg-zinc-950 overflow-hidden">
        {/* Call Header */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-2.5 bg-zinc-900/90 border-b border-zinc-800 text-xs z-20">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-extrabold text-white text-sm">
              {totalParticipants > 2
                ? `${tr('Chamada em Grupo', 'Group Call', 'Llamada en Grupo', 'Appel de Groupe')} (${totalParticipants} ${tr('participantes', 'participants', 'participantes', 'participants')})`
                : tr('Chamada Direta • Vídeos Lado a Lado', 'Direct Call • Side-by-Side Video', 'Llamada Directa • Videos Lado a Lado', 'Appel Direct • Vidéos Côte à Côte')}
            </span>
            {isCallHost && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-500/15 text-amber-300 border border-amber-500/30 rounded-md text-[10px] font-bold">
                <Crown className="w-3 h-3" /> {tr('Anfitrião', 'Host', 'Anfitrión', 'Hôte')}
              </span>
            )}
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-md font-mono text-[11px] font-bold">
              <Wifi className="w-3 h-3" /> {tr('Ligação Estável', 'Stable Connection', 'Conexión Estable', 'Connexion Stable')}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {canReceivePixOnVideo && (
              <button
                type="button"
                onClick={() => setIsTeacherPanelOpen((prev) => !prev)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition border cursor-pointer ${
                  isTeacherPanelOpen || showTeacherQrOverlay
                    ? 'bg-emerald-600/25 text-emerald-300 border-emerald-500/50'
                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
                }`}
                title={tr('Pacote 04: Configurar QR Code Pix no vídeo e dados bancários', 'Plan 04: Configure Pix QR Code and bank details', 'Plan 04: Configurar QR Pix y datos bancarios', 'Forfait 04 : Configurer QR Code Pix et coordonnées bancaires')}
              >
                <QrCode className="w-3.5 h-3.5 text-emerald-400" />
                <span>{tr('Pix / Aula', 'Pix / Class', 'Pix / Clase', 'Pix / Cours')}</span>
              </button>
            )}

            {isCallHost && (
              <button
                onClick={() => {
                  socket.emit('presence:request_online_list');
                  setIsInviteOpen(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold shadow-md shadow-indigo-600/30 transition cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{tr('Convidar', 'Invite', 'Invitar', 'Inviter')}</span>
              </button>
            )}

            <span className="font-mono font-bold text-zinc-300 text-xs sm:text-sm bg-zinc-800 px-3 py-1 rounded-full flex items-center gap-1.5 border border-zinc-700">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              {formatTimer(callDuration)}
            </span>

            {primaryPeer && (
              <button
                onClick={() => onReportUser(primaryPeer.unique_code, primaryPeer.username)}
                className="flex items-center gap-1 px-2.5 py-1 bg-red-950/40 hover:bg-red-900/50 text-red-300 rounded-lg text-xs font-semibold border border-red-500/30 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{tr('Denunciar', 'Report', 'Denunciar', 'Signaler')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Package 04 Teacher Payment Drawer (QR Code Pix Overlay + Bank Details) */}
        {renderTeacherPaymentDrawer()}

        {/* Video Canvas Arena (SIDE-BY-SIDE DUAL PANELS + OVERLAID GUEST VIDEO) */}
        <div className="relative flex-1 min-h-0 bg-zinc-950 p-2 sm:p-4 flex flex-col overflow-y-auto">
          <div className="w-full flex-1 min-h-[260px] sm:min-h-[360px] max-w-7xl mx-auto grid grid-cols-2 gap-2 sm:gap-4 items-stretch">
            {/* LEFT PANEL: Você (Anfitrião ou Convidado Local) */}
            <div className="relative bg-zinc-900 border-2 border-zinc-800 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col min-h-[240px] sm:min-h-[340px] h-full">
              <div className="relative flex-1 min-h-[220px] bg-black overflow-hidden">
                {!isVideoDisabled ? (
                  <VideoStreamPlayer
                    stream={localStream}
                    muted={true}
                    mirrored={true}
                    className="object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 w-full h-full flex flex-col items-center justify-center bg-zinc-900 text-zinc-500 p-4">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-zinc-800 flex items-center justify-center mb-2">
                      <VideoOff className="w-7 h-7 sm:w-8 sm:h-8 text-zinc-400" />
                    </div>
                    <span className="text-xs font-semibold text-zinc-400">
                      {tr('Sua câmera está desativada', 'Your camera is off', 'Tu cámara está desactivada', 'Votre caméra est désactivée')}
                    </span>
                  </div>
                )}

                {/* Local Header Badge */}
                <div className="absolute top-2 left-2 sm:top-3 sm:left-3 z-20 flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 sm:py-1.5 bg-black/75 backdrop-blur-md rounded-xl text-[10px] sm:text-xs font-bold text-white border border-white/10 shadow-lg max-w-[70%] truncate">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <span className="truncate">
                    {tr('Você', 'You', 'Tú', 'Vous')} ({user?.username || tr('Usuário', 'User', 'Usuario', 'Utilisateur')})
                  </span>
                  <span className="hidden sm:inline font-mono text-emerald-400 text-[11px] font-semibold">
                    {user?.unique_code}
                  </span>
                  {isCallHost && (
                    <span className="text-[9px] sm:text-[10px] px-1.5 py-0.5 bg-amber-500/20 text-amber-300 rounded font-bold shrink-0">
                      {tr('Anfitrião', 'Host', 'Anfitrión', 'Hôte')}
                    </span>
                  )}
                </div>

                {/* Local Mic Badge */}
                <div className="absolute top-2 right-2 sm:top-3 sm:right-3 z-20 flex items-center gap-1 px-2 py-1 bg-black/75 backdrop-blur-md rounded-xl text-xs border border-white/10">
                  {isMicMuted ? (
                    <span className="flex items-center gap-1 text-red-400 font-semibold text-[10px] sm:text-[11px]">
                      <MicOff className="w-3 h-3 sm:w-3.5 sm:h-3.5" />{' '}
                      <span className="hidden sm:inline">{tr('Mutado', 'Muted', 'Silenciado', 'Muet')}</span>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-emerald-400 font-semibold text-[10px] sm:text-[11px]">
                      <Mic className="w-3 h-3 sm:w-3.5 sm:h-3.5 animate-pulse" />{' '}
                      <span className="hidden sm:inline">{tr('Áudio Ativo', 'Audio Active', 'Audio Activo', 'Audio Actif')}</span>
                    </span>
                  )}
                </div>

                {/* Package 04 Teacher Own Pix QR Code Overlay Preview on Local Video */}
                {canReceivePixOnVideo && showTeacherQrOverlay && teacherQrImage && (
                  <div className="qr-pix-card absolute bottom-3 right-3 bg-white text-zinc-900 p-2 rounded-2xl shadow-2xl border-2 border-emerald-500 flex flex-col items-center gap-1 z-20 max-w-[125px]">
                    <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-700">
                      {tr('Pix da Aula', 'Class Pix', 'Pix de la Clase', 'Pix du Cours')}
                    </span>
                    <img
                      src={teacherQrImage}
                      alt="QR Code Pix"
                      className="w-24 h-24 object-contain rounded-lg border border-zinc-200"
                    />
                    <span className="text-[9px] font-semibold text-zinc-600 truncate w-full text-center">
                      {user?.username || tr('Professor', 'Teacher', 'Profesor', 'Professeur')}
                    </span>
                  </div>
                )}

                <div className="hidden sm:block absolute bottom-3 left-3 z-20 px-2.5 py-1 bg-black/60 backdrop-blur-sm rounded-lg text-[10px] text-zinc-300 font-medium">
                  {tr('Feed Local • Transmissão Direta', 'Local Feed • Direct Stream', 'Señal Local • Transmisión Directa', 'Flux Local • Diffusion Directe')}
                </div>
              </div>
            </div>

            {/* RIGHT PANEL: Usuário Chamado / Anfitrião ao lado do Convidado */}
            <div className="relative bg-zinc-900 border-2 border-indigo-500/40 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col min-h-[240px] sm:min-h-[340px] h-full">
              <div className="relative flex-1 min-h-[220px] bg-black overflow-hidden">
                {primaryPeer?.stream && (
                  <VideoStreamPlayer
                    stream={primaryPeer.stream}
                    muted={false}
                    className="object-cover"
                  />
                )}
                {(!primaryPeer?.stream ||
                  primaryPeer.isVideoDisabled ||
                  primaryPeer.stream.getVideoTracks().every((t) => t.readyState === 'ended')) && (
                  <div className="absolute inset-0 z-10 w-full h-full flex flex-col items-center justify-center bg-zinc-900 text-zinc-400 p-4 sm:p-6 text-center">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 bg-zinc-800 rounded-full flex items-center justify-center mb-3 animate-pulse">
                      {primaryPeer?.isVideoDisabled ? (
                        <VideoOff className="w-7 h-7 sm:w-8 sm:h-8 text-zinc-400" />
                      ) : (
                        <Video className="w-7 h-7 sm:w-8 sm:h-8 text-emerald-400" />
                      )}
                    </div>
                    <p className="font-bold text-white text-xs sm:text-sm">
                      {primaryPeer?.isReconnecting
                        ? tr('Reconectando sinal do participante...', 'Reconnecting participant signal...', 'Reconectando señal del participante...', 'Reconnexion du signal du participant...')
                        : primaryPeer?.isVideoDisabled
                        ? tr('Câmera pausada pelo participante', 'Camera paused by participant', 'Cámara pausada por el participante', 'Caméra mise en pause par le participant')
                        : tr('Conexão Direta Ativa', 'Direct Connection Active', 'Conexión Directa Activa', 'Connexion Directe Active')}
                    </p>
                    <p className="text-[11px] sm:text-xs text-zinc-500 mt-1">
                      {primaryPeer?.isReconnecting
                        ? tr('A chamada permanecerá estável enquanto o sinal retorna', 'Call will stay stable while signal returns', 'La llamada permanecerá estable mientras vuelve la señal', "L'appel restera stable pendant le retour du signal")
                        : primaryPeer?.isVideoDisabled
                        ? tr('Áudio ativo em tempo real', 'Real-time audio active', 'Audio activo en tiempo real', 'Audio actif en temps réel')
                        : tr('Sincronizando áudio e vídeo...', 'Syncing audio and video...', 'Sincronizando audio y video...', 'Synchronisation audio et vidéo...')}
                    </p>
                  </div>
                )}

                {/* Incoming Teacher Pix QR Code Overlay received by Student */}
                {remotePixOverlay?.visible && remotePixOverlay.qrImage && (
                  <div className="qr-pix-card absolute top-12 right-2 sm:top-14 sm:right-3 bg-white text-zinc-900 p-2 sm:p-2.5 rounded-2xl shadow-2xl border-2 border-emerald-500 flex flex-col items-center gap-1 z-20 max-w-[125px] sm:max-w-[140px]">
                    <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-700">
                      {tr('Pix da Aula', 'Class Pix', 'Pix de la Clase', 'Pix du Cours')}
                    </span>
                    <img
                      src={remotePixOverlay.qrImage}
                      alt="QR Code Pix"
                      className="w-20 h-20 sm:w-28 sm:h-28 object-contain rounded-lg border border-zinc-200"
                    />
                    <span className="text-[10px] font-bold text-zinc-900 truncate w-full text-center">
                      {remotePixOverlay.teacherName}
                    </span>
                  </div>
                )}

                {/* Incoming Teacher Bank Details Banner for Student */}
                {remoteBankDetails && (
                  <div className="qr-pix-card absolute top-12 left-2 sm:top-14 sm:left-3 bg-white text-zinc-900 p-2.5 sm:p-3 rounded-2xl shadow-2xl border-2 border-indigo-500 z-20 max-w-[230px] sm:max-w-xs text-xs">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-extrabold text-[11px] text-indigo-700 flex items-center gap-1 truncate">
                        <Landmark className="w-3.5 h-3.5 shrink-0" /> {tr('Dados Bancários', 'Bank Details', 'Datos Bancarios', 'Coordonnées Bancaires')} • {remoteBankDetails.teacherName}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRemoteBankDetails(null)}
                        className="text-zinc-500 hover:text-zinc-900 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-800 break-words font-mono bg-zinc-100 p-2 rounded-lg border border-zinc-200 mb-2">
                      {remoteBankDetails.bankDetails}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(remoteBankDetails.bankDetails);
                        setCopiedBank(true);
                        setTimeout(() => setCopiedBank(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-600 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                    >
                      {copiedBank ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>
                        {copiedBank
                          ? tr('Copiado!', 'Copied!', '¡Copiado!', 'Copié !')
                          : tr('Copiar Dados', 'Copy Details', 'Copiar Datos', 'Copier les Données')}
                      </span>
                    </button>
                  </div>
                )}

                {/* Remote Header Badge */}
                <div className="absolute top-2 left-2 sm:top-3 sm:left-3 z-20 flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 sm:py-1.5 bg-black/75 backdrop-blur-md rounded-xl text-[10px] sm:text-xs font-bold text-white border border-white/10 shadow-lg max-w-[68%] truncate">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <span className="truncate">
                    {primaryPeer?.username || activeCallPartner?.username || targetPreview?.username || tr('Participante', 'Participant', 'Participante', 'Participant')}
                  </span>
                  {primaryPeer?.country && <span className="hidden md:inline">{primaryPeer.country}</span>}
                  <span className="hidden sm:inline font-mono text-emerald-400 text-[11px] font-bold">
                    {primaryPeer?.unique_code || activeCallPartner?.unique_code || dialCode}
                  </span>
                  <span
                    className={`text-[9px] sm:text-[10px] px-1.5 py-0.5 rounded font-bold border shrink-0 ${
                      primaryPeer?.isHost
                        ? 'bg-amber-500/20 text-amber-300 border-amber-400/30'
                        : primaryPeer?.isGuest
                        ? 'bg-indigo-500/30 text-indigo-200 border-indigo-400/30'
                        : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
                    }`}
                  >
                    {primaryPeer?.isHost
                      ? tr('Anfitrião', 'Host', 'Anfitrión', 'Hôte')
                      : primaryPeer?.isGuest
                      ? tr('Convidado', 'Guest', 'Invitado', 'Invité')
                      : tr('Chamada Recebida', 'Incoming Call', 'Llamada Recibida', 'Appel Reçu')}
                  </span>
                </div>

                {/* Remote Mic / Connection State */}
                <div className="absolute top-2 right-2 sm:top-3 sm:right-3 flex items-center gap-1.5 sm:gap-2">
                  {primaryPeer?.isMicMuted && (
                    <span className="flex items-center gap-1 px-2 py-1 bg-red-950/80 text-red-300 rounded-xl text-[10px] sm:text-[11px] font-bold border border-red-500/40">
                      <MicOff className="w-3 h-3" /> <span className="hidden sm:inline">{tr('Mutado', 'Muted', 'Silenciado', 'Muet')}</span>
                    </span>
                  )}
                  <div
                    className={`flex items-center gap-1 px-2 sm:px-3 py-1 backdrop-blur-md rounded-xl text-[10px] sm:text-xs font-bold border ${
                      primaryPeer?.isReconnecting || primaryPeer?.connectionState !== 'connected'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full animate-ping ${
                        primaryPeer?.isReconnecting || primaryPeer?.connectionState !== 'connected'
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                      }`}
                    />
                    <span className="hidden sm:inline">
                      {primaryPeer?.isReconnecting
                        ? tr('Reconectando...', 'Reconnecting...', 'Reconectando...', 'Reconnexion...')
                        : primaryPeer?.connectionState === 'connected'
                        ? tr('P2P Conectado', 'P2P Connected', 'P2P Conectado', 'P2P Connecté')
                        : tr('Conectando P2P...', 'Connecting P2P...', 'Conectando P2P...', 'Connexion P2P...')}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* OVERLAID INVITED GUEST VIDEO PANEL(S) — Sobreposto ao painel de conversa */}
          {overlayPeers.length > 0 && (
            <div className="absolute bottom-4 right-4 sm:bottom-6 sm:right-6 z-20 flex flex-col gap-3 items-end pointer-events-auto">
              {overlayPeers.map((guest) => (
                <div
                  key={guest.socketId}
                  className={`relative bg-zinc-900/95 border-2 border-indigo-500/80 rounded-2xl overflow-hidden shadow-2xl shadow-black/80 transition-all duration-200 ${
                    isOverlayExpanded
                      ? 'w-64 sm:w-80 md:w-96 aspect-video'
                      : 'w-44 sm:w-60 md:w-72 aspect-video'
                  }`}
                >
                  {guest.stream && (
                    <VideoStreamPlayer
                      stream={guest.stream}
                      muted={false}
                      className={`w-full h-full object-cover ${guest.isVideoDisabled ? 'hidden' : ''}`}
                    />
                  )}
                  {(!guest.stream || guest.isVideoDisabled) && (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-zinc-900 text-zinc-400 p-3 text-center">
                      <Video className="w-6 h-6 text-indigo-400 animate-pulse mb-1" />
                      <span className="text-[11px] font-semibold text-white">{guest.username}</span>
                      <span className="text-[10px] text-zinc-400">
                        {guest.isReconnecting
                          ? tr('Reconectando...', 'Reconnecting...', 'Reconectando...', 'Reconnexion...')
                          : guest.isVideoDisabled
                          ? tr('Câmera desligada', 'Camera off', 'Cámara apagada', 'Caméra désactivée')
                          : tr('Conectando vídeo...', 'Connecting video...', 'Conectando video...', 'Connexion vidéo...')}
                      </span>
                    </div>
                  )}

                  {/* Guest Overlay Header Badge */}
                  <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 px-2 py-1 bg-black/80 backdrop-blur-md rounded-lg text-[11px] font-bold text-white border border-indigo-400/30 truncate">
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse shrink-0" />
                      <span className="truncate">{guest.username}</span>
                      <span className="text-[9px] px-1 py-0.2 bg-indigo-500/30 text-indigo-200 rounded font-bold shrink-0">
                        {guest.isHost ? tr('Anfitrião', 'Host', 'Anfitrión', 'Hôte') : tr('Convidado', 'Guest', 'Invitado', 'Invité')}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => setPinnedPeerSocketId(guest.socketId)}
                        className="p-1.5 bg-black/75 hover:bg-indigo-600 text-white rounded-lg border border-white/10 transition cursor-pointer"
                        title={tr('Trocar com painel principal', 'Swap with main panel', 'Intercambiar con el panel principal', 'Échanger avec le panneau principal')}
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => setIsOverlayExpanded((v) => !v)}
                        className="p-1.5 bg-black/75 hover:bg-zinc-700 text-white rounded-lg border border-white/10 transition cursor-pointer"
                        title={isOverlayExpanded ? tr('Compactar', 'Minimize', 'Compactar', 'Réduire') : tr('Expandir', 'Expand', 'Expandir', 'Agrandir')}
                      >
                        {isOverlayExpanded ? (
                          <Minimize2 className="w-3 h-3" />
                        ) : (
                          <Maximize2 className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Guest Bottom Status */}
                  <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold text-emerald-400 bg-black/70 px-2 py-0.5 rounded-md">
                      {guest.unique_code}
                    </span>
                    {guest.isMicMuted ? (
                      <span className="flex items-center gap-1 px-1.5 py-0.5 bg-red-950/90 text-red-300 rounded text-[10px] font-bold">
                        <MicOff className="w-2.5 h-2.5" /> {tr('Mutado', 'Muted', 'Silenciado', 'Muet')}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 px-1.5 py-0.5 bg-emerald-950/80 text-emerald-300 rounded text-[10px] font-bold">
                        <Mic className="w-2.5 h-2.5" /> {tr('Ao Vivo', 'Live', 'En Vivo', 'En Direct')}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Floating Emoji Reactions */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden z-30">
            {floatingEmojis.map((item) => (
              <div
                key={item.id}
                style={{ left: `${item.x}%` }}
                className="absolute bottom-8 text-3xl sm:text-4xl animate-bounce flex flex-col items-center drop-shadow-2xl"
              >
                <span>{item.emoji}</span>
                {item.sender && (
                  <span className="text-[10px] font-bold bg-black/70 text-white px-2 py-0.5 rounded-full mt-0.5">
                    {item.sender}
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Invite User Modal (Host only) */}
          {isInviteOpen && isCallHost && (
            <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
              <div className="w-full max-w-md bg-zinc-900 border border-indigo-500/40 rounded-3xl p-6 shadow-2xl animate-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-indigo-500/20 text-indigo-400 rounded-xl">
                      <UserPlus className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-white">
                        {tr('Convidar Usuário para Chamada', 'Invite User to Call', 'Invitar Usuario a la Llamada', "Inviter un Utilisateur à l'Appel")}
                      </h3>
                      <p className="text-[11px] text-zinc-400">
                        {tr(
                          'O convidado entra com vídeo sobreposto ao painel e interage com todos',
                          'The guest joins with an overlay video and interacts with everyone',
                          'El invitado entra con video superpuesto e interactúa con todos',
                          "L'invité rejoint en vidéo superposée et interagit avec tous"
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsInviteOpen(false)}
                    className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {inviteFeedback && (
                  <div
                    className={`mb-4 p-3 rounded-2xl text-xs flex items-center gap-2 border ${
                      inviteFeedback.type === 'success'
                        ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                        : inviteFeedback.type === 'error'
                        ? 'bg-red-950/40 border-red-500/40 text-red-300'
                        : 'bg-indigo-950/40 border-indigo-500/40 text-indigo-200'
                    }`}
                  >
                    {inviteFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{inviteFeedback.text}</span>
                  </div>
                )}

                {/* Invite by Code */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendInvite(inviteCodeInput);
                  }}
                  className="flex gap-2 mb-5"
                >
                  <input
                    type="text"
                    value={inviteCodeInput}
                    onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                    placeholder={tr('Digite o código ex: #CR-193852', 'Enter code e.g. #CR-193852', 'Ingresa el código ej: #CR-193852', 'Entrez le code ex : #CR-193852')}
                    className="flex-1 px-3.5 py-2.5 bg-zinc-950 border border-zinc-700 rounded-xl text-white font-mono text-xs focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs transition cursor-pointer shrink-0"
                  >
                    {tr('Convidar', 'Invite', 'Invitar', 'Inviter')}
                  </button>
                </form>

                {/* Online Users Quick Invite */}
                <div>
                  <div className="flex items-center justify-between text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-2">
                    <span>{tr('Usuários Online Disponíveis', 'Available Online Users', 'Usuarios en Línea Disponibles', 'Utilisateurs en Ligne Disponibles')}</span>
                    <span className="text-emerald-400">{invitableOnlineUsers.length} online</span>
                  </div>

                  {invitableOnlineUsers.length === 0 ? (
                    <div className="p-4 bg-zinc-950/70 border border-zinc-800 rounded-2xl text-center text-xs text-zinc-400">
                      {tr(
                        'Nenhum outro usuário conectado no momento. Você pode digitar um código acima ou abrir outra aba para testar.',
                        'No other user connected right now. Enter a code above or open another tab to test.',
                        'No hay otros usuarios conectados ahora. Ingresa un código arriba o abre otra pestaña.',
                        "Aucun autre utilisateur connecté pour l'instant. Saisissez un code ou ouvrez un autre onglet."
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                      {invitableOnlineUsers.map((u) => {
                        const isPending = pendingInvitesList.includes(u.unique_code);
                        return (
                          <div
                            key={u.id}
                            className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-2xl flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5">
                              <img
                                src={resolveAvatarUrl(u.avatar, u.username)}
                                alt={u.username}
                                className="w-8 h-8 rounded-xl object-cover border border-emerald-500/40"
                              />
                              <div>
                                <div className="text-xs font-bold text-white">{u.username}</div>
                                <div className="font-mono text-[11px] text-emerald-400">{u.unique_code}</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleSendInvite(u.unique_code)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                                isPending
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 cursor-wait'
                                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              }`}
                            >
                              {isPending
                                ? tr('Chamando...', 'Calling...', 'Llamando...', 'Appel...')
                                : tr('Convidar', 'Invite', 'Invitar', 'Inviter')}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* In-Call Group Text Chat Drawer */}
          {isChatOpen && (
            <div className="absolute right-3 top-3 bottom-3 w-80 max-w-[calc(100%-24px)] bg-zinc-900/95 backdrop-blur-md border border-zinc-800 rounded-2xl z-30 flex flex-col shadow-2xl animate-in slide-in-from-right duration-200">
              <div className="p-3 border-b border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-2 text-white font-bold text-xs">
                  <MessageSquare className="w-4 h-4 text-indigo-400" />
                  <span>
                    {tr('Chat da Chamada', 'Call Chat', 'Chat de Llamada', "Chat de l'Appel")} ({totalParticipants} {tr('membros', 'members', 'miembros', 'membres')})
                  </span>
                </div>
                <button
                  onClick={() => setIsChatOpen(false)}
                  className="text-zinc-400 hover:text-white text-xs px-2 py-1 rounded hover:bg-zinc-800 cursor-pointer"
                >
                  {tr('Fechar', 'Close', 'Cerrar', 'Fermer')}
                </button>
              </div>

              {/* Messages List */}
              <div className="flex-1 p-3 overflow-y-auto space-y-2.5 text-xs">
                {messages.length === 0 ? (
                  <div className="text-center py-8 text-zinc-500 italic text-[11px]">
                    {tr(
                      'Nenhuma mensagem ainda. Converse com os membros da chamada!',
                      'No messages yet. Chat with call members!',
                      'Sin mensajes aún. ¡Chatea con los miembros de la llamada!',
                      "Aucun message pour l'instant. Discutez avec les membres !"
                    )}
                  </div>
                ) : (
                  messages.map((m) =>
                    m.isSystem ? (
                      <div key={m.id} className="text-center py-1">
                        <span className="px-2.5 py-1 bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 rounded-full text-[10px] font-semibold">
                          {m.text}
                        </span>
                      </div>
                    ) : (
                      <div
                        key={m.id}
                        className={`flex flex-col ${m.isSelf ? 'items-end' : 'items-start'}`}
                      >
                        <span className="text-[10px] text-zinc-400 mb-0.5">
                          {m.sender_name} {m.sender_code ? `(${m.sender_code})` : ''} • {m.timestamp}
                        </span>
                        <div
                          className={`px-3 py-2 rounded-2xl max-w-[85%] break-words ${
                            m.isSelf
                              ? 'bg-indigo-600 text-white rounded-tr-none'
                              : 'bg-zinc-800 text-zinc-100 rounded-tl-none border border-zinc-700/60'
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    )
                  )
                )}
                <div ref={chatBottomRef} />
              </div>

              {/* Chat Input */}
              <form onSubmit={handleSendMessage} className="p-3 border-t border-zinc-800 flex gap-2">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={tr('Mensagem para todos...', 'Message everyone...', 'Mensaje para todos...', 'Message pour tous...')}
                  className="flex-1 px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="p-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl transition cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}
        </div>

        {/* In-Call Controls Bottom Bar */}
        <div className="shrink-0 bg-zinc-950/95 backdrop-blur-md border-t border-zinc-800 py-3 px-4 sm:px-6 z-20">
          <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5">
            <button
              onClick={toggleMic}
              className={`p-3 rounded-full transition cursor-pointer ${
                isMicMuted
                  ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                  : 'bg-zinc-800 text-white hover:bg-zinc-700'
              }`}
              title={isMicMuted ? tr('Desmutar Microfone', 'Unmute Microphone', 'Activar Micrófono', 'Réactiver Micro') : tr('Mutar Microfone', 'Mute Microphone', 'Silenciar Micrófono', 'Couper Micro')}
            >
              {isMicMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            <button
              onClick={toggleVideo}
              className={`p-3 rounded-full transition cursor-pointer ${
                isVideoDisabled
                  ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                  : 'bg-zinc-800 text-white hover:bg-zinc-700'
              }`}
              title={isVideoDisabled ? tr('Ligar Câmera', 'Turn On Camera', 'Encender Cámara', 'Allumer Caméra') : tr('Desligar Câmera', 'Turn Off Camera', 'Apagar Cámara', 'Éteindre Caméra')}
            >
              {isVideoDisabled ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </button>

            {isCallHost && (
              <button
                onClick={() => {
                  socket.emit('presence:request_online_list');
                  setIsInviteOpen(true);
                }}
                className="px-4 py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-full shadow-lg shadow-indigo-600/30 transition flex items-center gap-2 cursor-pointer text-xs"
                title={tr('Convidar outro usuário para participar da chamada', 'Invite another user to join the call', 'Invitar a otro usuario a la llamada', "Inviter un autre utilisateur à l'appel")}
              >
                <UserPlus className="w-4 h-4" />
                <span className="hidden sm:inline">{tr('Convidar Usuário', 'Invite User', 'Invitar Usuario', 'Inviter Utilisateur')}</span>
              </button>
            )}

            <button
              onClick={handleHangup}
              className="px-6 sm:px-8 py-3 bg-red-600 hover:bg-red-500 active:bg-red-700 text-white font-bold rounded-full shadow-lg shadow-red-600/30 transition flex items-center gap-2 transform hover:scale-105 active:scale-95 cursor-pointer text-xs sm:text-sm"
            >
              <PhoneOff className="w-4 h-4 sm:w-5 sm:h-5" />
              <span>
                {totalParticipants > 2
                  ? tr('Sair da Chamada', 'Leave Call', 'Salir de la Llamada', "Quitter l'Appel")
                  : tr('Desligar Chamada', 'End Call', 'Colgar Llamada', "Raccrocher l'Appel")}
              </span>
            </button>

            <button
              onClick={() => setIsChatOpen(!isChatOpen)}
              className={`relative p-3 rounded-full transition cursor-pointer ${
                isChatOpen
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-800 text-white hover:bg-zinc-700'
              }`}
              title={tr('Abrir Chat da Chamada', 'Open Call Chat', 'Abrir Chat de Llamada', "Ouvrir le Chat de l'Appel")}
            >
              <MessageSquare className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 bg-emerald-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Quick Reaction Bar */}
            <div className="hidden md:flex items-center gap-1 pl-2 border-l border-zinc-800">
              {['👍', '❤️', '😂', '🔥', '👏'].map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => sendReaction(emoji)}
                  className="p-1.5 hover:bg-zinc-800 rounded-full text-base transition transform hover:scale-125 cursor-pointer"
                  title={`${tr('Reagir com', 'React with', 'Reaccionar con', 'Réagir avec')} ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // OUTGOING CALL RINGING STATE: Show Dual Calling Screen (SIDE-BY-SIDE)
  if (callStatus === 'calling') {
    return (
      <div className="relative flex flex-col flex-1 min-h-0 bg-zinc-950 overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-6 py-2.5 bg-zinc-900/90 border-b border-zinc-800 text-xs">
          <div className="flex items-center gap-3">
            <span className="flex h-2.5 w-2.5 rounded-full bg-amber-400 animate-ping" />
            <span className="font-bold text-white text-sm">
              {tr('Discando Chamada', 'Dialing Call', 'Marcando Llamada', 'Appel en Cours')} • {targetPreview?.username || activeCallPartner?.username || dialCode}
            </span>
          </div>
          <span className="text-zinc-400 text-xs flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
            {tr('Tocando tom telefônico...', 'Ringing phone tone...', 'Sonando tono telefónico...', 'Sonnerie en cours...')}
          </span>
        </div>

        <div className="relative flex-1 min-h-0 bg-zinc-950 p-2 sm:p-4 flex items-center justify-center overflow-y-auto">
          <div className="w-full h-full min-h-0 max-w-7xl mx-auto grid grid-cols-2 gap-2 sm:gap-4 items-stretch">
            {/* Left: Your Camera */}
            <div className="relative bg-zinc-900 border-2 border-zinc-800 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col min-h-[190px] sm:min-h-[260px] h-full">
              <div className="relative flex-1 min-h-0 bg-black flex items-center justify-center overflow-hidden">
                <VideoStreamPlayer
                  stream={localStream}
                  muted={true}
                  mirrored={true}
                  className={`w-full h-full object-cover ${isVideoDisabled ? 'hidden' : ''}`}
                />
                <div className="absolute top-2 left-2 sm:top-3 sm:left-3 px-2 sm:px-3 py-1 sm:py-1.5 bg-black/70 backdrop-blur-md rounded-xl text-[10px] sm:text-xs font-bold text-white border border-white/10">
                  {tr('Você', 'You', 'Tú', 'Vous')} ({user?.username}) • {tr('Anfitrião', 'Host', 'Anfitrión', 'Hôte')}
                </div>
              </div>
            </div>

            {/* Right: Target Ringing */}
            <div className="relative bg-zinc-900 border-2 border-indigo-500/40 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col items-center justify-center p-4 sm:p-6 text-center min-h-[190px] sm:min-h-[260px] h-full">
              <div className="relative w-24 h-24 mx-auto mb-4">
                <div className="absolute inset-0 rounded-full border-4 border-emerald-500/30 animate-ping" />
                <div className="absolute inset-2 rounded-full border-2 border-indigo-500 animate-pulse" />
                <img
                  src={resolveAvatarUrl(
                    targetPreview?.avatar || activeCallPartner?.avatar,
                    targetPreview?.username || activeCallPartner?.username || dialCode
                  )}
                  alt="Calling avatar"
                  className="w-full h-full rounded-full object-cover border-4 border-indigo-500 shadow-2xl relative z-10"
                />
              </div>

              <h3 className="text-xl font-extrabold text-white mb-1">
                {targetPreview?.username || activeCallPartner?.username || tr('Destinatário', 'Recipient', 'Destinatario', 'Destinataire')}
              </h3>
              <p className="font-mono text-base font-black text-emerald-400 mb-2">
                {targetPreview?.unique_code || activeCallPartner?.unique_code || dialCode}
              </p>
              <p className={`text-xs mb-6 flex items-center justify-center gap-1.5 ${isTargetOffline ? 'text-amber-300 font-semibold' : 'text-zinc-400'}`}>
                <Volume2 className={`w-3.5 h-3.5 animate-pulse ${isTargetOffline ? 'text-amber-400' : 'text-emerald-400'}`} />
                <span>
                  {isTargetOffline
                    ? tr(
                        'Destinatário sem aba conectada no momento. Aguardando conexão para tocar...',
                        'Recipient is not currently connected. Waiting for connection to ring...',
                        'El destinatario no tiene una pestaña conectada ahora. Esperando conexión...',
                        'Le destinataire n’est pas connecté pour le moment. En attente...'
                      )
                    : tr(
                        'Tocando no dispositivo do usuário. Aguardando atendimento...',
                        'Ringing on user device. Waiting for answer...',
                        'Sonando en el dispositivo del usuario. Esperando respuesta...',
                        "Sonnerie sur l'appareil de l'utilisateur. En attente de réponse..."
                      )}
                </span>
              </p>

              <button
                onClick={handleHangup}
                className="px-8 py-3.5 bg-red-600 hover:bg-red-500 text-white font-bold rounded-full shadow-xl shadow-red-600/30 transition flex items-center gap-2 transform hover:scale-105 active:scale-95 cursor-pointer text-xs sm:text-sm"
              >
                <PhoneOff className="w-4 h-4" />
                <span>{tr('Cancelar Chamada', 'Cancel Call', 'Cancelar Llamada', "Annuler l'Appel")}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // IDLE STATE: Show Plan 4 Pix/Aula Bar (when Plan 4), Free-Text Plan 4 Teacher Search, Phone Keypad & Directory
  return (
    <div className="flex-1 overflow-y-auto bg-zinc-950 p-4 md:p-8">
      {/* Package 04 Pix / Aula & Agenda Bar & Drawer */}
      {canReceivePixOnVideo && (() => {
        const myReservedSlots = (user?.agenda_slots || []).filter((s) => s.status === 'reserved');
        return (
          <div className="max-w-5xl mx-auto mb-6 bg-zinc-900 border border-emerald-500/30 rounded-2xl overflow-hidden shadow-lg">
            <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <QrCode className="w-4 h-4 text-emerald-400" />
                <span>
                  {tr(
                    'Pacote 04 • Receber pela Aula na Chamada Direta (Pix / Dados Bancários)',
                    'Plan 04 • Receive Class Payment on Direct Call (Pix / Bank Details)',
                    'Plan 04 • Cobrar por Clase en Llamada Directa (Pix / Datos Bancarios)',
                    'Forfait 04 • Recevoir pour le Cours en Appel Direct (Pix / Coordonnées)'
                  )}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenMyAgenda) {
                      onOpenMyAgenda();
                    } else {
                      setIsLocalManageAgendaOpen(true);
                    }
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition border bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border-indigo-500/40 cursor-pointer"
                  title={tr(
                    'Abrir calendário para cadastrar horários disponíveis e ver reservas',
                    'Open calendar to add available slots and view bookings',
                    'Abrir calendario para agregar horarios disponibles y ver reservas',
                    'Ouvrir le calendrier pour gérer les créneaux et voir les réservations'
                  )}
                >
                  <CalendarClock className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{tr('Minha Agenda', 'My Agenda', 'Mi Agenda', 'Mon Agenda')}</span>
                  {myReservedSlots.length > 0 && (
                    <span className="px-1.5 py-0.2 bg-amber-500/25 text-amber-300 border border-amber-500/40 rounded font-mono text-[10px] font-extrabold">
                      {myReservedSlots.length} {tr('reserva(s)', 'booking(s)', 'reserva(s)', 'réservation(s)')}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setIsTeacherPanelOpen((prev) => !prev)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition border cursor-pointer ${
                    isTeacherPanelOpen || showTeacherQrOverlay
                      ? 'bg-emerald-600/25 text-emerald-300 border-emerald-500/50'
                      : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
                  }`}
                  title={tr('Pacote 04: Configurar QR Code Pix no vídeo e dados bancários', 'Plan 04: Configure Pix QR Code and bank details', 'Plan 04: Configurar QR Pix y datos bancarios', 'Forfait 04 : Configurer QR Code Pix et coordonnées bancaires')}
                >
                  <QrCode className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{tr('Pix / Aula', 'Pix / Class', 'Pix / Clase', 'Pix / Cours')}</span>
                </button>
              </div>
            </div>

            {myReservedSlots.length > 0 && (
              <div className="px-4 py-2 bg-amber-950/20 border-t border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2 text-amber-200">
                  <span className="font-bold text-amber-300 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {tr('Reservas na Agenda:', 'Agenda Bookings:', 'Reservas en la Agenda:', "Réservations à l'Agenda :")}
                  </span>
                  {myReservedSlots.slice(0, 3).map((slot) => (
                    <span
                      key={slot.id}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-zinc-950/80 border border-amber-500/30 rounded-lg"
                    >
                      <span className="font-semibold text-white">
                        {slot.date.split('-').reverse().join('/')} {slot.time}
                      </span>
                      {slot.booked_by_code && (
                        <span className="font-mono font-extrabold text-emerald-400">
                          {slot.booked_by_code}
                        </span>
                      )}
                    </span>
                  ))}
                  {myReservedSlots.length > 3 && (
                    <span className="text-zinc-400">+{myReservedSlots.length - 3}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenMyAgenda) {
                      onOpenMyAgenda();
                    } else {
                      setIsLocalManageAgendaOpen(true);
                    }
                  }}
                  className="text-indigo-300 hover:text-white underline font-bold cursor-pointer"
                >
                  {tr('Gerenciar Calendário', 'Manage Calendar', 'Gestionar Calendario', 'Gérer le Calendrier')}
                </button>
              </div>
            )}

            {renderTeacherPaymentDrawer()}
          </div>
        );
      })()}

      {/* Free-Text Search for Plan 4 Teachers / Professionals */}
      <div className="max-w-5xl mx-auto mb-6 bg-zinc-900 border border-indigo-500/30 rounded-3xl p-5 sm:p-6 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-white">
                {tr(
                  'Buscar Professores e Profissionais (Plano 4)',
                  'Search Teachers & Professionals (Plan 4)',
                  'Buscar Profesores y Profesionales (Plan 4)',
                  'Rechercher Professeurs et Professionnels (Forfait 4)'
                )}
              </h3>
              <p className="text-xs text-zinc-400">
                {tr(
                  'Pesquise livremente por área ou habilidade e clique no profissional para iniciar a chamada direta.',
                  'Search freely by subject or skill and click a professional to start a direct call.',
                  'Busca libremente por área o habilidad y haz clic en el profesional para iniciar la llamada directa.',
                  'Recherchez par domaine ou compétence et cliquez sur le professionnel pour appeler.'
                )}
              </p>
            </div>
          </div>
          <span className="self-start sm:self-auto text-[11px] font-mono px-2.5 py-1 bg-indigo-500/15 text-indigo-300 rounded-lg font-bold border border-indigo-500/30">
            {filteredTeachers.length} {tr('encontrado(s)', 'found', 'encontrado(s)', 'trouvé(s)')}
          </span>
        </div>

        <div className="relative mb-4">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={teacherSearchQuery}
            onChange={(e) => setTeacherSearchQuery(e.target.value)}
            placeholder={tr(
              'Ex: "Professor de Inglês", "Violão", "Música", "Idiomas"...',
              'E.g. "English Teacher", "Guitar", "Music", "Languages"...',
              'Ej: "Profesor de Inglés", "Guitarra", "Música", "Idiomas"...',
              'Ex : "Professeur d\'Anglais", "Guitare", "Musique", "Langues"...'
            )}
            className="w-full pl-10 pr-10 py-3 bg-zinc-950 border border-zinc-700 rounded-2xl text-white text-xs sm:text-sm placeholder-zinc-500 focus:outline-none focus:border-indigo-500 transition"
          />
          {teacherSearchQuery && (
            <button
              type="button"
              onClick={() => setTeacherSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 cursor-pointer"
              aria-label={tr('Limpar busca', 'Clear search', 'Limpiar búsqueda', 'Effacer la recherche')}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {isLoadingTeachers && enrichedTeachers.length === 0 ? (
          <div className="p-4 bg-zinc-950/70 border border-zinc-800 rounded-2xl text-center text-xs text-zinc-400">
            {tr(
              'Carregando profissionais cadastrados no Plano 4...',
              'Loading professionals registered on Plan 4...',
              'Cargando profesionales registrados en el Plan 4...',
              'Chargement des professionnels inscrits au Forfait 4...'
            )}
          </div>
        ) : filteredTeachers.length === 0 ? (
          <div className="p-4 bg-zinc-950/70 border border-zinc-800 rounded-2xl text-center text-xs text-zinc-400">
            {tr(
              'Nenhum professor ou profissional do Plano 4 encontrado para',
              'No Plan 4 teacher or professional found for',
              'Ningún profesor o profesional del Plan 4 encontrado para',
              'Aucun professeur ou professionnel du Forfait 4 trouvé pour'
            )}{' '}
            &ldquo;{teacherSearchQuery}&rdquo;.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-72 overflow-y-auto pr-1">
            {filteredTeachers.map((teacher) => {
              const isSelf =
                Boolean(user?.unique_code) &&
                teacher.unique_code.toUpperCase() === user!.unique_code.toUpperCase();
              const summary = getTeacherSkillsSummary(teacher);
              const availableCount = (teacher.agenda_slots || []).filter(
                (s) => s.status === 'available'
              ).length;

              return (
                <div
                  key={teacher.id}
                  className={`w-full text-left p-3.5 bg-zinc-950/80 border rounded-2xl transition flex items-start justify-between gap-3 ${
                    isSelf
                      ? 'border-zinc-800 opacity-80'
                      : 'border-zinc-800 hover:border-emerald-500/60 hover:bg-zinc-950 group'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <img
                      src={resolveAvatarUrl(teacher.avatar, teacher.username)}
                      alt={teacher.username}
                      className="w-11 h-11 rounded-xl object-cover border border-emerald-500/40 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-white text-xs sm:text-sm group-hover:text-emerald-300 transition truncate">
                          {teacher.username}
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                            teacher.status === 'online'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {teacher.status === 'online'
                            ? `● ${tr('Online', 'Online', 'En Línea', 'En Ligne')}`
                            : `● ${tr('Offline', 'Offline', 'Desconectado', 'Hors Ligne')}`}
                        </span>
                        {isSelf && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-indigo-500/20 text-indigo-300 rounded font-bold">
                            {tr('Você', 'You', 'Tú', 'Vous')}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="font-mono text-[11px] font-bold text-emerald-400">
                          {teacher.unique_code}
                        </span>
                        {teacher.country && (
                          <span className="text-[10px] text-zinc-400">{teacher.country}</span>
                        )}
                      </div>

                      {teacher.teach_subjects && teacher.teach_subjects.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {teacher.teach_subjects.map((subj) => (
                            <span
                              key={subj}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-semibold"
                            >
                              {getLocalizedTeachSubject(subj, tr)}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="text-[11px] text-zinc-300 mt-1.5 line-clamp-2 leading-snug">
                        {summary}
                      </p>

                      <div className="mt-2 flex items-center gap-3 flex-wrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isSelf) {
                              if (onOpenMyAgenda) {
                                onOpenMyAgenda();
                              } else {
                                setIsLocalManageAgendaOpen(true);
                              }
                            } else {
                              setBookingAgendaTeacher(teacher);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-300 hover:text-indigo-200 underline underline-offset-2 decoration-indigo-400/60 cursor-pointer"
                        >
                          <CalendarClock className="w-3.5 h-3.5 text-indigo-400" />
                          <span>{tr('Agenda', 'Schedule', 'Agenda', 'Agenda')}</span>
                          {availableCount > 0 && (
                            <span className="no-underline ml-0.5 px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-mono">
                              {availableCount} {tr('livre(s)', 'open', 'libre(s)', 'libre(s)')}
                            </span>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() => {
                        setDialCode(teacher.unique_code);
                        setDialError(null);
                        handleDial('video', teacher.unique_code);
                      }}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-md shadow-emerald-600/25 shrink-0 self-center cursor-pointer transition"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{tr('Chamar', 'Call', 'Llamar', 'Appeler')}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Phone Dial Pad & Simulator */}
        <div className="lg:col-span-7 bg-zinc-900 border border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-2xl">
          {/* Direct Incoming Call Test Banner */}
          <div className="mb-6 p-4 bg-gradient-to-r from-emerald-950/60 via-zinc-900 to-indigo-950/60 border border-emerald-500/40 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 shadow-lg">
            <div className="flex items-center gap-3 text-left">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5 animate-bounce" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span>{tr('Testar Toque de Chamada', 'Test Call Ringtone', 'Probar Tono de Llamada', 'Tester la Sonnerie')}</span>
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-mono px-1.5 py-0.2 rounded border border-emerald-500/30">
                    {tr('Atender / Recusar', 'Answer / Decline', 'Contestar / Rechazar', 'Répondre / Refuser')}
                  </span>
                </h4>
                <p className="text-[11px] text-zinc-400">
                  {tr(
                    'Dispara o toque sonoro no seu navegador para testar a tela de chamada recebida.',
                    'Plays a ringtone in your browser to test the incoming call screen.',
                    'Reproduce el tono en tu navegador para probar la pantalla de llamada entrante.',
                    'Lance une sonnerie dans le navigateur pour tester l’écran d’appel entrant.'
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onTriggerTestIncomingCall}
              className="w-full sm:w-auto px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/30 transition transform hover:scale-105 active:scale-95 shrink-0 cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>{tr('Receber Chamada Teste', 'Receive Test Call', 'Recibir Llamada de Prueba', 'Recevoir un Appel Test')}</span>
            </button>
          </div>

          <div className="text-center mb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 rounded-full text-xs font-semibold uppercase tracking-wider mb-2">
              <Phone className="w-3.5 h-3.5" /> {tr('Discador Estilo Telefone', 'Phone-Style Dialer', 'Marcador Estilo Teléfono', 'Composeur Téléphonique')}
            </div>
            <h2 className="text-xl font-bold text-white">
              {tr('Discar Código Único', 'Dial Unique Code', 'Marcar Código Único', 'Composer le Code Unique')}
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              {tr(
                'Digite o código (#CR-XXXXXX) para ligar e depois convidar outros membros para a chamada',
                'Enter the code (#CR-XXXXXX) to call and optionally invite other members',
                'Ingresa el código (#CR-XXXXXX) para llamar y luego invitar a otros miembros',
                'Saisissez le code (#CR-XXXXXX) pour appeler puis inviter d’autres membres'
              )}
            </p>
          </div>

          {dialError && (
            <div className="mb-4 p-3 bg-red-950/40 border border-red-500/40 rounded-2xl text-xs text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{dialError}</span>
            </div>
          )}

          {/* Code Input Display */}
          <div className="relative mb-6">
            <input
              type="text"
              value={dialCode}
              onChange={(e) => setDialCode(e.target.value.toUpperCase())}
              placeholder="#CR-849201"
              className="w-full text-center font-mono text-2xl sm:text-3xl font-extrabold tracking-wider px-4 py-4 bg-zinc-950 border-2 border-zinc-700 rounded-2xl text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition shadow-inner"
            />
            {dialCode && (
              <button
                onClick={() => setDialCode('')}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition cursor-pointer"
              >
                <Delete className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* User Preview Card if Code matches */}
          {targetPreview && (
            <div className="mb-6 p-4 bg-zinc-950 border border-emerald-500/30 rounded-2xl flex items-center justify-between gap-3 animate-in fade-in duration-200">
              <div className="flex items-center gap-3">
                <img
                  src={resolveAvatarUrl(targetPreview.avatar, targetPreview.username)}
                  alt={targetPreview.username}
                  className="w-12 h-12 rounded-xl object-cover border border-zinc-700"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-white text-sm">{targetPreview.username}</h4>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                        targetPreview.status === 'online'
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : targetPreview.status === 'busy'
                          ? 'bg-amber-500/20 text-amber-400'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {targetPreview.status === 'online'
                        ? `● ${tr('Online', 'Online', 'En Línea', 'En Ligne')}`
                        : targetPreview.status === 'busy'
                        ? `● ${tr('Ocupado', 'Busy', 'Ocupado', 'Occupé')}`
                        : `● ${tr('Offline', 'Offline', 'Desconectado', 'Hors Ligne')}`}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-emerald-400">{targetPreview.unique_code}</p>
                  {targetPreview.country && (
                    <p className="text-[11px] text-zinc-400">{targetPreview.country}</p>
                  )}
                </div>
              </div>

              <button
                onClick={() => handleDial('video')}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-lg shadow-emerald-600/30 transition transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{tr('Chamar', 'Call', 'Llamar', 'Appeler')}</span>
              </button>
            </div>
          )}

          {/* Keypad Grid */}
          <div className="grid grid-cols-3 gap-3 max-w-sm mx-auto mb-6">
            {[
              { label: '1', sub: '' },
              { label: '2', sub: 'ABC' },
              { label: '3', sub: 'DEF' },
              { label: '4', sub: 'GHI' },
              { label: '5', sub: 'JKL' },
              { label: '6', sub: 'MNO' },
              { label: '7', sub: 'PQRS' },
              { label: '8', sub: 'TUV' },
              { label: '9', sub: 'WXYZ' },
              { label: '#', sub: tr('CÓD', 'CODE', 'CÓD', 'CODE') },
              { label: '0', sub: '+' },
              { label: 'DEL', sub: tr('APAGAR', 'CLEAR', 'BORRAR', 'EFFACER') },
            ].map((btn) => (
              <button
                key={btn.label}
                onClick={() => handlePadPress(btn.label)}
                className="py-3.5 sm:py-4 bg-zinc-950/80 hover:bg-zinc-800 border border-zinc-800 hover:border-indigo-500/40 rounded-2xl text-white font-bold transition flex flex-col items-center justify-center shadow-sm active:scale-95 cursor-pointer"
              >
                <span className="text-xl font-mono">{btn.label}</span>
                {btn.sub && <span className="text-[9px] text-zinc-500 tracking-wider font-sans">{btn.sub}</span>}
              </button>
            ))}
          </div>

          {/* Call Action Buttons */}
          <div className="flex gap-3 max-w-sm mx-auto">
            <button
              onClick={() => handleDial('video')}
              className="flex-1 py-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold rounded-2xl shadow-xl shadow-emerald-600/30 transition flex items-center justify-center gap-2 text-sm transform hover:scale-[1.02] active:scale-95 cursor-pointer"
            >
              <Video className="w-4 h-4" />
              <span>{tr('Ligar com Vídeo', 'Video Call', 'Llamar con Video', 'Appel Vidéo')}</span>
            </button>

            <button
              onClick={() => handleDial('audio')}
              className="px-5 py-4 bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 text-white font-bold rounded-2xl border border-zinc-700 transition flex items-center justify-center gap-2 text-sm cursor-pointer"
              title={tr('Chamada apenas de áudio', 'Audio-only call', 'Llamada solo de audio', 'Appel audio uniquement')}
            >
              <Phone className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right Column: Online Users & Quick Directory */}
        <div className="lg:col-span-5 space-y-6">
          {/* Active Online Users (Live in Real-Time) */}
          <div className="bg-zinc-900 border border-emerald-500/30 rounded-3xl p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>{tr('Usuários Conectados Agora', 'Users Connected Now', 'Usuarios Conectados Ahora', 'Utilisateurs Connectés')}</span>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 bg-emerald-500/10 text-emerald-400 rounded-md font-bold border border-emerald-500/20">
                {onlineUsers.length} online
              </span>
            </div>

            {onlineUsers.length === 0 ? (
              <div className="p-4 bg-zinc-950/60 rounded-2xl border border-zinc-800 text-center">
                <p className="text-xs text-zinc-400 mb-2">
                  {tr(
                    'Nenhum outro usuário online no mesmo servidor neste segundo.',
                    'No other user online on the server right now.',
                    'Ningún otro usuario conectado en el servidor ahora.',
                    "Aucun autre utilisateur en ligne sur le serveur pour l'instant."
                  )}
                </p>
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block px-3 py-1.5 bg-indigo-600/30 hover:bg-indigo-600/40 text-indigo-300 text-xs font-semibold rounded-xl border border-indigo-500/30 transition cursor-pointer"
                >
                  {tr('Abrir Segunda Aba para Chamar', 'Open Second Tab to Call', 'Abrir Segunda Pestaña para Llamar', 'Ouvrir un Deuxième Onglet pour Appeler')}
                </a>
              </div>
            ) : (
              <div className="space-y-2 mb-3">
                {onlineUsers.map((u) => (
                  <div
                    key={u.id}
                    className="p-3 bg-zinc-950/80 hover:bg-zinc-950 border border-emerald-500/30 rounded-2xl transition flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <img
                        src={resolveAvatarUrl(u.avatar, u.username)}
                        alt={u.username}
                        className="w-9 h-9 rounded-xl object-cover border border-emerald-500/40"
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-white text-xs">{u.username}</span>
                          {u.country && <span className="text-[10px] text-zinc-400">{u.country}</span>}
                        </div>
                        <div className="font-mono text-xs font-bold text-emerald-400">{u.unique_code}</div>
                      </div>
                    </div>
                    <button
                      onClick={() => handleDial('video', u.unique_code)}
                      className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-md shadow-emerald-600/30 cursor-pointer"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{tr('Ligar', 'Call', 'Llamar', 'Appeler')}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Contact Directory */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl">
            <div className="flex items-center gap-2 text-white font-bold text-sm mb-4">
              <Users className="w-4 h-4 text-indigo-400" />
              <span>{tr('Contatos da Plataforma para Chamar', 'Platform Contacts to Call', 'Contactos de la Plataforma para Llamar', 'Contacts de la Plateforme à Appeler')}</span>
            </div>
            <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
              {tr(
                'Clique em qualquer contato abaixo para discar e testar o toque de chamada:',
                'Click any contact below to dial and test the call ring:',
                'Haz clic en cualquier contacto abajo para marcar y probar la llamada:',
                "Cliquez sur n'importe quel contact ci-dessous pour appeler :"
              )}
            </p>

            <div className="space-y-2.5">
              {quickDirectory.map((contact) => (
                <div
                  key={contact.code}
                  className="p-3 bg-zinc-950/70 hover:bg-zinc-950 border border-zinc-800/80 hover:border-indigo-500/50 rounded-2xl transition flex items-center justify-between gap-3 group"
                >
                  <div className="flex items-center gap-2.5">
                    <img
                      src={resolveAvatarUrl(undefined, contact.name)}
                      alt={contact.name}
                      className="w-9 h-9 rounded-xl object-cover border border-zinc-700"
                    />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-white text-xs group-hover:text-indigo-300 transition">
                          {contact.name}
                        </span>
                        <span className="text-[10px] text-zinc-400">{contact.country}</span>
                      </div>
                      <div className="font-mono text-xs font-bold text-emerald-400">
                        {contact.code}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setDialCode(contact.code);
                      setDialError(null);
                      handleDial('video', contact.code);
                    }}
                    className="px-3 py-1.5 bg-zinc-800 hover:bg-emerald-600 text-zinc-300 hover:text-white rounded-xl text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                  >
                    <Phone className="w-3 h-3" />
                    <span>{tr('Ligar', 'Call', 'Llamar', 'Appeler')}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* User's own phone card */}
          {user && (
            <div className="bg-gradient-to-br from-indigo-950/40 to-zinc-900 border border-indigo-500/30 rounded-3xl p-6 shadow-xl">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                  {tr('Seu Código Pessoal para Receber Chamadas', 'Your Personal Code to Receive Calls', 'Tu Código Personal para Recibir Llamadas', 'Votre Code Personnel pour Recevoir des Appels')}
                </span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              </div>
              <div className="font-mono text-2xl font-black text-white mt-1 tracking-wider flex items-center justify-between">
                <span>{user.unique_code}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(user.unique_code);
                  }}
                  className="text-xs px-2.5 py-1 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 rounded-lg border border-indigo-500/30 transition cursor-pointer"
                >
                  {tr('Copiar', 'Copy', 'Copiar', 'Copier')}
                </button>
              </div>
              <p className="text-xs text-zinc-400 mt-2">
                {tr(
                  'Qualquer outro usuário ou janela pode discar este código no discador para fazer tocar o seu telefone com opções de Atender e Recusar!',
                  'Any user or window can dial this code to ring your phone with Answer and Decline options!',
                  'Cualquier otro usuario o ventana puede marcar este código para hacer sonar tu teléfono con Contestar y Rechazar.',
                  'Tout utilisateur ou fenêtre peut composer ce code pour faire sonner votre téléphone avec Répondre et Refuser !'
                )}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Professional Calendar Agenda Modal (Student Booking from Search Card) */}
      <TeacherAgendaModal
        isOpen={Boolean(bookingAgendaTeacher)}
        mode="book"
        teacher={bookingAgendaTeacher}
        onClose={() => setBookingAgendaTeacher(null)}
        onAgendaUpdated={(teacherCode, updatedSlots) => {
          setTeachersList((prev) =>
            prev.map((t) =>
              t.unique_code.toUpperCase() === teacherCode.toUpperCase()
                ? { ...t, agenda_slots: updatedSlots }
                : t
            )
          );
        }}
        onDialCode={(code) => {
          setDialCode(code);
          setDialError(null);
          handleDial('video', code);
        }}
      />

      {/* Fallback Local Manage Agenda Modal if rendered standalone */}
      <TeacherAgendaModal
        isOpen={isLocalManageAgendaOpen}
        mode="manage"
        onClose={() => setIsLocalManageAgendaOpen(false)}
        onAgendaUpdated={(teacherCode, updatedSlots) => {
          setTeachersList((prev) =>
            prev.map((t) =>
              t.unique_code.toUpperCase() === teacherCode.toUpperCase()
                ? { ...t, agenda_slots: updatedSlots }
                : t
            )
          );
        }}
        onDialCode={(code) => {
          setDialCode(code);
          setDialError(null);
          handleDial('video', code);
        }}
      />
    </div>
  );
};

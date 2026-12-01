import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import { socketService } from '../services/socket.ts';
import { WebRTCManager, createMockPeerStream } from '../services/webrtc.ts';
import { mediaBridge } from '../services/mediaBridge.ts';
import { sounds } from '../services/audio.ts';
import { resolveAvatarUrl } from '../services/avatar.ts';
import {
  WORLD_REGIONS,
  WorldRegionId,
  getPackageConfig,
  getLocalizedPackage,
  getLocalizedRegionLabel,
  formatCountdownMMSS,
} from '../constants/packages.ts';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  Play,
  SkipForward,
  Square,
  MessageSquare,
  Send,
  Flag,
  Sparkles,
  Compass,
  Radio,
  Volume2,
  VolumeX,
  CheckCircle2,
  RefreshCw,
  Loader2,
  Clock,
  Globe,
  Lock,
  QrCode,
  Landmark,
  Upload,
  Eye,
  EyeOff,
  Copy,
  Check,
  X,
  SlidersHorizontal,
  Users,
  Trash2,
  AlertTriangle,
} from 'lucide-react';

interface RouletteViewProps {
  onReportUser: (code: string, name: string) => void;
  onOpenAuth?: () => void;
}

interface PeerInfo {
  id: string;
  username: string;
  unique_code: string;
  country?: string;
  region?: WorldRegionId;
  gender?: string;
  access_package?: string;
  avatar?: string;
}

interface ChatMessage {
  id: string;
  sender_name: string;
  text: string;
  timestamp: string;
  isSelf: boolean;
}

interface OnlineDirectoryUser {
  id: string;
  username: string;
  unique_code: string;
  country?: string;
  region?: WorldRegionId;
  gender?: string;
  access_package?: string;
}

interface MockPersona {
  name: string;
  code: string;
  country: string;
  region: WorldRegionId;
  gender: 'female' | 'male';
  voiceName: string;
}

const SIM_PERSONAS: MockPersona[] = [
  { name: 'Camila Oliveira', code: '#CR-810412', country: 'Brasil 🇧🇷', region: 'america_sul', gender: 'female', voiceName: 'Zephyr' },
  { name: 'Mateo Rojas', code: '#CR-663209', country: 'Argentina 🇦🇷', region: 'america_sul', gender: 'male', voiceName: 'Puck' },
  { name: 'Emily Carter', code: '#CR-491820', country: 'Estados Unidos 🇺🇸', region: 'america_norte', gender: 'female', voiceName: 'Kore' },
  { name: 'Liam Brooks', code: '#CR-552918', country: 'Canadá 🇨🇦', region: 'america_norte', gender: 'male', voiceName: 'Puck' },
  { name: 'Elena Rostova', code: '#CR-771923', country: 'Alemanha 🇩🇪', region: 'europa', gender: 'female', voiceName: 'Kore' },
  { name: 'Lucas Moreau', code: '#CR-904311', country: 'França 🇫🇷', region: 'europa', gender: 'male', voiceName: 'Puck' },
  { name: 'Amara Diallo', code: '#CR-318940', country: 'Angola 🇦🇴', region: 'africa', gender: 'female', voiceName: 'Zephyr' },
  { name: 'Kwame Mensah', code: '#CR-284110', country: 'Gana 🇬🇭', region: 'africa', gender: 'male', voiceName: 'Puck' },
  { name: 'Yuki Tanaka', code: '#CR-394821', country: 'Japão 🇯🇵', region: 'asia', gender: 'female', voiceName: 'Kore' },
  { name: 'Kenji Sato', code: '#CR-394822', country: 'Japão 🇯🇵', region: 'asia', gender: 'male', voiceName: 'Puck' },
  { name: 'Chloe Bennett', code: '#CR-114780', country: 'Austrália 🇦🇺', region: 'oceania', gender: 'female', voiceName: 'Zephyr' },
  { name: 'Noah Bennett', code: '#CR-114789', country: 'Nova Zelândia 🇳🇿', region: 'oceania', gender: 'male', voiceName: 'Puck' },
];

export const RouletteView: React.FC<RouletteViewProps> = ({ onReportUser, onOpenAuth }) => {
  const { user, saveTeacherPaymentInfo } = useAuth();
  const { tr } = useLanguage();
  const socket = socketService.getSocket();

  // Active Access Package & Permissions
  const activePkg = useMemo(() => getPackageConfig(user?.access_package), [user?.access_package]);
  const locActivePkg = useMemo(() => getLocalizedPackage(activePkg, tr), [activePkg, tr]);
  const canChooseFilters =
    user?.role === 'admin' || (activePkg.canChooseRegion && activePkg.canChooseGender);
  const canReceivePixOnVideo =
    user?.role === 'admin' || activePkg.canReceivePixOnVideo;

  // Media state
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isVideoDisabled, setIsVideoDisabled] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [connectionQuality, setConnectionQuality] = useState<'connecting' | 'connected' | 'reconnecting' | 'idle'>('idle');

  // Roulette status: 'idle' | 'searching' | 'connected'
  const [rouletteState, setRouletteState] = useState<'idle' | 'searching' | 'connected'>('idle');
  const [currentPeer, setCurrentPeer] = useState<PeerInfo | null>(null);
  const [currentRoomId, setCurrentRoomId] = useState<string | null>(null);
  const [peerSocketId, setPeerSocketId] = useState<string | null>(null);

  // Planisfério World Map & Region/Gender Filters (Requirements 02 & 04)
  const [regionFilter, setRegionFilter] = useState<'all' | WorldRegionId>('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'female' | 'male'>('all');
  const [isMapOpen, setIsMapOpen] = useState<boolean>(true);
  const [filterLockNotice, setFilterLockNotice] = useState<string | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<OnlineDirectoryUser[]>([]);

  // Per-Package Countdown Timer (Requirement 02)
  const [remainingSeconds, setRemainingSeconds] = useState<number>(activePkg.durationSeconds);
  const [timeoutNotice, setTimeoutNotice] = useState<string | null>(null);

  // Package 04 Teacher Pix QR Code Overlay & Bank Details (Requirement 03)
  const [isTeacherPanelOpen, setIsTeacherPanelOpen] = useState(false);
  const [teacherQrImage, setTeacherQrImage] = useState<string>(user?.pix_qr_image || '');
  const [showTeacherQrOverlay, setShowTeacherQrOverlay] = useState<boolean>(false);
  const [bankDetailsInput, setBankDetailsInput] = useState<string>(user?.bank_details || '');
  const [teacherSaveFeedback, setTeacherSaveFeedback] = useState<string | null>(null);

  // Incoming teacher overlay/bank details seen by student on remote video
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

  // Chat & Reactions
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [floatingEmojis, setFloatingEmojis] = useState<{ id: string; emoji: string; x: number }[]>([]);
  const [inviteCopied, setInviteCopied] = useState(false);

  const shareInviteUrl = 'https://www.chatp2p.com.br';
  const shareInviteMessage = user?.unique_code
    ? `${tr(
        'Venha conversar ao vivo comigo no ChatP2P! Meu código:',
        'Join me for live video chat on ChatP2P! My code:',
        '¡Ven a chatear en vivo conmigo en ChatP2P! Mi código:',
        'Rejoins-moi en vidéo en direct sur ChatP2P ! Mon code :'
      )} ${user.unique_code}`
    : tr(
        'Venha conversar por vídeo ao vivo no ChatP2P!',
        'Come chat live on video on ChatP2P!',
        '¡Ven a chatear por video en vivo en ChatP2P!',
        'Viens discuter en vidéo en direct sur ChatP2P !'
      );

  const handleCopySocialInvite = () => {
    const fullInvite = `${shareInviteMessage} ${shareInviteUrl}`;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(fullInvite).catch(() => {});
    }
    setInviteCopied(true);
    window.setTimeout(() => setInviteCopied(false), 2600);
  };

  // Simulation mode (Realistic AI Text + Voice Partner)
  const [simulatedPeerActive, setSimulatedPeerActive] = useState(false);
  const [isSimThinking, setIsSimThinking] = useState(false);
  const [isSimSpeaking, setIsSimSpeaking] = useState(false);
  const [isSimRecording, setIsSimRecording] = useState(false);
  const [isSimVoiceMuted, setIsSimVoiceMuted] = useState(false);
  const [simSubtitle, setSimSubtitle] = useState<string>('');
  const [simError, setSimError] = useState<string | null>(null);

  // Refs
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const webrtcRef = useRef<WebRTCManager | null>(null);
  const earlyIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const inFlightMediaRef = useRef<Promise<MediaStream> | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  const simSessionIdRef = useRef<number>(0);
  const simPersonaRef = useRef<{ name: string; country: string; voiceName: string } | null>(null);
  const simHistoryRef = useRef<{ role: 'user' | 'model'; text: string }[]>([]);
  const simAudioRef = useRef<HTMLAudioElement | null>(null);
  const simRecorderRef = useRef<MediaRecorder | null>(null);
  const simRecordStreamRef = useRef<MediaStream | null>(null);
  const simChunksRef = useRef<BlobPart[]>([]);
  const isSimVoiceMutedRef = useRef<boolean>(false);

  const currentRoomIdRef = useRef<string | null>(null);
  const peerSocketIdRef = useRef<string | null>(null);
  const showTeacherQrOverlayRef = useRef<boolean>(false);
  const teacherQrImageRef = useRef<string>('');

  useEffect(() => {
    currentRoomIdRef.current = currentRoomId;
  }, [currentRoomId]);

  useEffect(() => {
    peerSocketIdRef.current = peerSocketId;
  }, [peerSocketId]);

  useEffect(() => {
    showTeacherQrOverlayRef.current = showTeacherQrOverlay;
  }, [showTeacherQrOverlay]);

  useEffect(() => {
    teacherQrImageRef.current = teacherQrImage;
  }, [teacherQrImage]);

  // Keep teacher state synchronized when user changes/logs in
  useEffect(() => {
    setTeacherQrImage(user?.pix_qr_image || '');
    setBankDetailsInput(user?.bank_details || '');
    if (!canChooseFilters) {
      setRegionFilter('all');
      setGenderFilter('all');
    }
    if (!canReceivePixOnVideo) {
      setShowTeacherQrOverlay(false);
      setIsTeacherPanelOpen(false);
    }
    if (rouletteState !== 'connected') {
      setRemainingSeconds(activePkg.durationSeconds);
    }
  }, [user?.id, user?.access_package, user?.pix_qr_image, user?.bank_details, canChooseFilters, canReceivePixOnVideo, activePkg.durationSeconds]);

  // Compute online counts per continent from live logged-in socket directory
  const onlineCountsByRegion = useMemo(() => {
    const counts: Record<WorldRegionId, number> = {
      america_norte: 0,
      america_sul: 0,
      europa: 0,
      africa: 0,
      asia: 0,
      oceania: 0,
    };
    onlineUsers.forEach((u) => {
      if (u.region && u.region in counts) {
        counts[u.region] += 1;
      }
    });
    return counts;
  }, [onlineUsers]);

  // Initialize camera and mic (concurrency-safe)
  const initLocalMedia = useCallback(async () => {
    if (localStreamRef.current && localStreamRef.current.getTracks().some((t) => t.readyState === 'live')) {
      return localStreamRef.current;
    }
    if (inFlightMediaRef.current) {
      return inFlightMediaRef.current;
    }
    const mediaPromise = (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        mediaBridge.setStream(stream);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        setCameraError(null);
        return stream;
      } catch (err: any) {
        console.warn('Physical camera unavailable, using virtual test stream:', err);
        setCameraError('Câmera física não encontrada. Usando stream virtual.');
        const fallbackStream = createMockPeerStream(user?.username || 'Você');
        localStreamRef.current = fallbackStream;
        setLocalStream(fallbackStream);
        mediaBridge.setStream(fallbackStream);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = fallbackStream;
        }
        return fallbackStream;
      } finally {
        inFlightMediaRef.current = null;
      }
    })();

    inFlightMediaRef.current = mediaPromise;
    return mediaPromise;
  }, [user]);

  useEffect(() => {
    const activity =
      rouletteState === 'connected'
        ? 'Roleta Ao Vivo'
        : rouletteState === 'searching'
        ? 'Buscando na Roleta'
        : 'Na Roleta';
    mediaBridge.setActivity(activity);
    socket.emit('user:activity', { activity });
  }, [rouletteState, socket]);

  useEffect(() => {
    initLocalMedia();

    return () => {
      simSessionIdRef.current += 1;
      if (simAudioRef.current) {
        try {
          simAudioRef.current.pause();
          simAudioRef.current.src = '';
        } catch {
          // ignore
        }
        simAudioRef.current = null;
      }
      if (simRecorderRef.current && simRecorderRef.current.state !== 'inactive') {
        try {
          simRecorderRef.current.onstop = null;
          simRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      simRecorderRef.current = null;
      if (simRecordStreamRef.current) {
        simRecordStreamRef.current.getTracks().forEach((t) => t.stop());
        simRecordStreamRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (webrtcRef.current) {
        webrtcRef.current.close();
      }
    };
  }, []);

  // Listen for live logged-in users directory per region
  useEffect(() => {
    const handleOnlineList = (list: OnlineDirectoryUser[]) => {
      if (Array.isArray(list)) {
        setOnlineUsers(list);
      }
    };
    socket.on('presence:online_list', handleOnlineList);
    socket.emit('presence:request_online_list');
    return () => {
      socket.off('presence:online_list', handleOnlineList);
    };
  }, [socket]);

  // Update video element when remote stream changes or tracks arrive dynamically
  useEffect(() => {
    const el = remoteVideoRef.current;
    if (!el || !remoteStream) return;
    el.srcObject = remoteStream;
    const tryPlay = () => {
      el.play().catch((e) => console.log('Autoplay handled:', e));
    };
    tryPlay();

    const onAddTrack = () => {
      if (el.srcObject !== remoteStream) el.srcObject = remoteStream;
      tryPlay();
    };
    const tracks = remoteStream.getTracks();
    tracks.forEach((t) => t.addEventListener('unmute', tryPlay));
    remoteStream.addEventListener('addtrack', onAddTrack);
    return () => {
      tracks.forEach((t) => t.removeEventListener('unmute', tryPlay));
      remoteStream.removeEventListener('addtrack', onAddTrack);
    };
  }, [remoteStream, rouletteState]);

  // Ensure local video stays attached cleanly
  useEffect(() => {
    const el = localVideoRef.current;
    if (!el || !localStream) return;
    el.srcObject = localStream;
    el.play().catch(() => {});
  }, [localStream, isVideoDisabled]);

  // Stop simulator audio & recording helpers
  const stopSimAudio = useCallback(() => {
    if (simAudioRef.current) {
      try {
        simAudioRef.current.pause();
        simAudioRef.current.src = '';
      } catch {
        // ignore
      }
      simAudioRef.current = null;
    }
    setIsSimSpeaking(false);
  }, []);

  const stopSimRecorderCleanup = useCallback(() => {
    if (simRecorderRef.current && simRecorderRef.current.state !== 'inactive') {
      try {
        simRecorderRef.current.onstop = null;
        simRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    simRecorderRef.current = null;
    if (simRecordStreamRef.current) {
      simRecordStreamRef.current.getTracks().forEach((t) => t.stop());
      simRecordStreamRef.current = null;
    }
    simChunksRef.current = [];
    setIsSimRecording(false);
  }, []);

  // Clean disconnect
  const cleanupCall = useCallback(() => {
    simSessionIdRef.current += 1;
    stopSimAudio();
    stopSimRecorderCleanup();
    simPersonaRef.current = null;
    simHistoryRef.current = [];
    setIsSimThinking(false);
    setSimSubtitle('');
    setSimError(null);
    setRemotePixOverlay(null);
    setRemoteBankDetails(null);

    if (webrtcRef.current) {
      webrtcRef.current.close();
      webrtcRef.current = null;
    }
    earlyIceCandidatesRef.current = [];
    setRemoteStream(null);
    setCurrentPeer(null);
    setCurrentRoomId(null);
    setPeerSocketId(null);
    setMessages([]);
    setSimulatedPeerActive(false);
    setConnectionQuality('idle');
    setRemainingSeconds(activePkg.durationSeconds);
  }, [stopSimAudio, stopSimRecorderCleanup, activePkg.durationSeconds]);

  // Countdown timer tick while connected in Roulette or Simulator
  useEffect(() => {
    if (rouletteState !== 'connected') {
      return;
    }

    const interval = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          // Time limit reached -> drop connection automatically
          sounds.playHangupTone();
          if (currentRoomIdRef.current) {
            socket.emit('roulette:next', { roomId: currentRoomIdRef.current, rejoin: false });
          }
          cleanupCall();
          setRouletteState('idle');
          setTimeoutNotice(
            `Tempo limite de ${activePkg.durationLabel} (${activePkg.shortName}) atingido. A conexão foi encerrada automaticamente.`
          );
          return activePkg.durationSeconds;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [rouletteState, activePkg.durationLabel, activePkg.shortName, activePkg.durationSeconds, cleanupCall, socket]);

  // Socket Roulette Event Listeners & Cross-Tab Relays
  useEffect(() => {
    const handleMatched = async (data: {
      roomId: string;
      isInitiator: boolean;
      peerSocketId: string;
      sessionDurationSeconds?: number;
      peer: PeerInfo;
    }) => {
      console.log('[Roulette] Matched with peer:', data);
      sounds.stopAll();
      sounds.playConnectedChime();
      cleanupCall();
      setTimeoutNotice(null);

      setCurrentRoomId(data.roomId);
      setPeerSocketId(data.peerSocketId);
      setCurrentPeer(data.peer);
      setRemainingSeconds(
        typeof data.sessionDurationSeconds === 'number' && data.sessionDurationSeconds > 0
          ? data.sessionDurationSeconds
          : activePkg.durationSeconds
      );
      setRouletteState('connected');
      setConnectionQuality('connecting');
      setIsMapOpen(false);

      // If Package 04 teacher has QR overlay enabled, share immediately with newly matched student
      if (canReceivePixOnVideo && showTeacherQrOverlayRef.current && teacherQrImageRef.current) {
        socket.emit('call:teacher_payment_overlay', {
          roomId: data.roomId,
          toSocketId: data.peerSocketId,
          visible: true,
          qrImage: teacherQrImageRef.current,
          teacherName: user?.username || 'Professor',
        });
      }

      // Ensure local media is ready
      let activeStream = localStreamRef.current;
      if (!activeStream) {
        activeStream = await initLocalMedia();
      }

      // Initialize WebRTC
      const rtc = new WebRTCManager({
        isInitiator: data.isInitiator,
        onRemoteStream: (stream) => {
          console.log('[Roulette] Got remote stream tracks:', stream.getTracks().length);
          setRemoteStream(stream);
        },
        onIceCandidate: (candidate) => {
          socket.emit('webrtc:ice_candidate', {
            toSocketId: data.peerSocketId,
            candidate,
            roomId: data.roomId,
          });
          socketService.broadcastLocal('webrtc:ice_candidate_broadcast', {
            toSocketId: data.peerSocketId,
            candidate,
            roomId: data.roomId,
          });
        },
        onConnectionStateChange: (state) => {
          console.log('[Roulette] Peer connection state:', state);
          if (state === 'connected') {
            setConnectionQuality('connected');
          } else if (state === 'disconnected' || state === 'failed') {
            setConnectionQuality('reconnecting');
          }
        },
        onIceRestartNeeded: (offer) => {
          console.log('[Roulette] Sending ICE restart offer to maintain call stability');
          socket.emit('webrtc:offer', {
            toSocketId: data.peerSocketId,
            sdp: offer,
            roomId: data.roomId,
          });
        },
      });

      webrtcRef.current = rtc;
      rtc.initConnection(activeStream);

      if (earlyIceCandidatesRef.current.length > 0) {
        const queued = earlyIceCandidatesRef.current.splice(0);
        for (const cand of queued) {
          await rtc.addIceCandidate(cand);
        }
      }

      if (data.isInitiator) {
        try {
          const offer = await rtc.createOffer();
          socket.emit('webrtc:offer', {
            toSocketId: data.peerSocketId,
            sdp: offer,
            roomId: data.roomId,
          });
          socketService.broadcastLocal('webrtc:offer_broadcast', {
            toSocketId: data.peerSocketId,
            sdp: offer,
            roomId: data.roomId,
          });
        } catch (e) {
          console.error('[Roulette] Error creating offer:', e);
        }
      }
    };

    const handlePeerLeft = (data: { reason?: string }) => {
      console.log('[Roulette] Peer left:', data);
      sounds.playHangupTone();
      cleanupCall();
      startSearching(true);
    };

    const handleTimeoutEnded = (data: { reason?: string }) => {
      console.log('[Roulette] Session ended by package time limit:', data);
      sounds.playHangupTone();
      cleanupCall();
      setRouletteState('idle');
      setTimeoutNotice(
        data?.reason ||
          `Tempo limite de ${activePkg.durationLabel} atingido. Conexão encerrada automaticamente.`
      );
    };

    // WebRTC signaling handlers
    const handleOffer = async (payload: { fromSocketId: string; sdp: any; roomId?: string }) => {
      if (webrtcRef.current) {
        try {
          const answer = await webrtcRef.current.handleOffer(payload.sdp);
          socket.emit('webrtc:answer', {
            toSocketId: payload.fromSocketId,
            sdp: answer,
            roomId: payload.roomId,
          });
          socketService.broadcastLocal('webrtc:answer_broadcast', {
            toSocketId: payload.fromSocketId,
            sdp: answer,
            roomId: payload.roomId,
          });
        } catch (e) {
          console.error('Error handling offer:', e);
        }
      }
    };

    const handleAnswer = async (payload: { fromSocketId: string; sdp: any }) => {
      if (webrtcRef.current) {
        try {
          await webrtcRef.current.handleAnswer(payload.sdp);
        } catch (e) {
          console.error('Error handling answer:', e);
        }
      }
    };

    const handleCandidate = async (payload: { candidate: any }) => {
      if (!payload?.candidate) return;
      if (webrtcRef.current) {
        try {
          await webrtcRef.current.addIceCandidate(payload.candidate);
        } catch (e) {
          console.error('Error adding ICE candidate:', e);
        }
      } else {
        earlyIceCandidatesRef.current.push(payload.candidate);
      }
    };

    // Chat
    const handleChatMessage = (msg: { id: string; sender_name: string; text: string; timestamp: string; sender_id: string }) => {
      setMessages((prev) => [
        ...prev,
        {
          id: msg.id,
          sender_name: msg.sender_name,
          text: msg.text,
          timestamp: msg.timestamp,
          isSelf: msg.sender_id === socket.id,
        },
      ]);
    };

    const handleReaction = (payload: { emoji: string }) => {
      triggerFloatingEmoji(payload.emoji);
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

    socket.on('roulette:matched', handleMatched);
    socket.on('roulette:peer_left', handlePeerLeft);
    socket.on('roulette:timeout_ended', handleTimeoutEnded);
    socket.on('webrtc:offer', handleOffer);
    socket.on('webrtc:answer', handleAnswer);
    socket.on('webrtc:ice_candidate', handleCandidate);
    socket.on('chat:message', handleChatMessage);
    socket.on('call:reaction', handleReaction);
    socket.on('call:teacher_payment_overlay', handleTeacherPixOverlay);
    socket.on('call:teacher_bank_details', handleTeacherBankDetails);

    socketService.onLocal('webrtc:offer_broadcast', handleOffer);
    socketService.onLocal('webrtc:answer_broadcast', handleAnswer);
    socketService.onLocal('webrtc:ice_candidate_broadcast', handleCandidate);

    return () => {
      socket.off('roulette:matched', handleMatched);
      socket.off('roulette:peer_left', handlePeerLeft);
      socket.off('roulette:timeout_ended', handleTimeoutEnded);
      socket.off('webrtc:offer', handleOffer);
      socket.off('webrtc:answer', handleAnswer);
      socket.off('webrtc:ice_candidate', handleCandidate);
      socket.off('chat:message', handleChatMessage);
      socket.off('call:reaction', handleReaction);
      socket.off('call:teacher_payment_overlay', handleTeacherPixOverlay);
      socket.off('call:teacher_bank_details', handleTeacherBankDetails);

      socketService.offLocal('webrtc:offer_broadcast', handleOffer);
      socketService.offLocal('webrtc:answer_broadcast', handleAnswer);
      socketService.offLocal('webrtc:ice_candidate_broadcast', handleCandidate);
    };
  }, [socket, cleanupCall, initLocalMedia, activePkg.durationSeconds, activePkg.durationLabel, canReceivePixOnVideo, user?.username]);

  // Scroll chat
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Handle World Map / Region selection
  const handleSelectRegion = (nextRegion: 'all' | WorldRegionId) => {
    if (!canChooseFilters) {
      setRegionFilter('all');
      setFilterLockNotice(
        `Seu plano atual (${activePkg.shortName}) não permite escolher região ou gênero. Escolha o Pacote 03 ou Pacote 04 no cadastro.`
      );
      return;
    }
    setFilterLockNotice(null);
    setRegionFilter((prev) => (prev === nextRegion && nextRegion !== 'all' ? 'all' : nextRegion));
  };

  const handleSelectGender = (nextGender: 'all' | 'female' | 'male') => {
    if (!canChooseFilters) {
      setGenderFilter('all');
      setFilterLockNotice(
        `Filtro de gênero disponível apenas nos Pacotes 03 (Premium) e 04 (Profissional).`
      );
      return;
    }
    setFilterLockNotice(null);
    setGenderFilter(nextGender);
  };

  // Start Searching
  const startSearching = (_immediate = false) => {
    cleanupCall();
    setTimeoutNotice(null);
    setRouletteState('searching');
    sounds.playNextSkip();
    const effectiveRegion = canChooseFilters ? regionFilter : 'all';
    const effectiveGender = canChooseFilters ? genderFilter : 'all';
    socket.emit('roulette:join_queue', {
      filter: effectiveRegion,
      regionFilter: effectiveRegion,
      genderFilter: effectiveGender,
    });
  };

  // Stop / Cancel Searching
  const stopSearching = () => {
    socket.emit('roulette:leave_queue');
    cleanupCall();
    setRouletteState('idle');
  };

  // Skip to Next User
  const handleNextUser = () => {
    sounds.playNextSkip();
    const effectiveRegion = canChooseFilters ? regionFilter : 'all';
    const effectiveGender = canChooseFilters ? genderFilter : 'all';
    if (currentRoomId) {
      socket.emit('roulette:next', {
        roomId: currentRoomId,
        rejoin: true,
        regionFilter: effectiveRegion,
        genderFilter: effectiveGender,
      });
    }
    cleanupCall();
    setRouletteState('searching');
    socket.emit('roulette:join_queue', {
      filter: effectiveRegion,
      regionFilter: effectiveRegion,
      genderFilter: effectiveGender,
    });
  };

  // Disconnect call completely
  const handleDisconnect = () => {
    sounds.playHangupTone();
    if (currentRoomId) {
      socket.emit('roulette:next', { roomId: currentRoomId, rejoin: false });
    }
    cleanupCall();
    setRouletteState('idle');
  };

  // Package 04 Teacher QR Code image upload & resize
  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const maxSide = 360;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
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
          if (showTeacherQrOverlayRef.current && currentRoomIdRef.current) {
            socket.emit('call:teacher_payment_overlay', {
              roomId: currentRoomIdRef.current,
              toSocketId: peerSocketIdRef.current || undefined,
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
    if (!simulatedPeerActive && (currentRoomId || peerSocketId)) {
      socket.emit('call:teacher_payment_overlay', {
        roomId: currentRoomId || undefined,
        toSocketId: peerSocketId || undefined,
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

    if (simulatedPeerActive) {
      const sessionId = simSessionIdRef.current;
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
      setTeacherSaveFeedback('Dados enviados ao aluno no chat!');
      setTimeout(() => setTeacherSaveFeedback(null), 3000);
      requestSimulatorTurn({
        userMessage: `Aqui estão meus dados bancários/Pix para o pagamento da aula: ${clean}`,
        sessionId,
      });
      return;
    }

    if (currentRoomId || peerSocketId) {
      socket.emit('chat:message', {
        roomId: currentRoomId || undefined,
        toSocketId: peerSocketId || undefined,
        text: formatted,
        senderName: user?.username || 'Professor',
      });
      socket.emit('call:teacher_bank_details', {
        roomId: currentRoomId || undefined,
        toSocketId: peerSocketId || undefined,
        bankDetails: clean,
        teacherName: user?.username || 'Professor',
      });
      setTeacherSaveFeedback('Dados bancários enviados ao aluno!');
    } else {
      setTeacherSaveFeedback('Dados salvos! Conecte-se a um aluno para enviar.');
    }
    setTimeout(() => setTeacherSaveFeedback(null), 3000);
  };

  const handleRemoveQrImage = async () => {
    setTeacherQrImage('');
    setShowTeacherQrOverlay(false);
    await saveTeacherPaymentInfo({ pix_qr_image: '', bank_details: bankDetailsInput });
    if (!simulatedPeerActive && (currentRoomId || peerSocketId)) {
      socket.emit('call:teacher_payment_overlay', {
        roomId: currentRoomId || undefined,
        toSocketId: peerSocketId || undefined,
        visible: false,
        qrImage: '',
        teacherName: user?.username || 'Professor',
      });
    }
    setTeacherSaveFeedback('QR Code removido.');
    setTimeout(() => setTeacherSaveFeedback(null), 2500);
  };

  // Play WAV audio returned by Gemini TTS
  const playSimAudio = useCallback(
    (base64Audio: string | null | undefined, sessionId: number) => {
      if (!base64Audio || isSimVoiceMutedRef.current || simSessionIdRef.current !== sessionId) {
        return;
      }
      stopSimAudio();
      try {
        const audio = new Audio(`data:audio/wav;base64,${base64Audio}`);
        simAudioRef.current = audio;
        setIsSimSpeaking(true);
        audio.onended = () => {
          if (simAudioRef.current === audio) {
            setIsSimSpeaking(false);
            simAudioRef.current = null;
          }
        };
        audio.onerror = () => {
          if (simAudioRef.current === audio) {
            setIsSimSpeaking(false);
            simAudioRef.current = null;
          }
        };
        audio.play().catch((err) => {
          console.warn('[Simulator] Autoplay blocked:', err);
          setIsSimSpeaking(false);
        });
      } catch (err) {
        console.warn('[Simulator] Audio playback error:', err);
        setIsSimSpeaking(false);
      }
    },
    [stopSimAudio]
  );

  const toggleSimVoiceMute = () => {
    const next = !isSimVoiceMuted;
    isSimVoiceMutedRef.current = next;
    setIsSimVoiceMuted(next);
    if (next) {
      stopSimAudio();
    }
  };

  // Call backend Gemini Realistic Partner Simulator (text & voice)
  const requestSimulatorTurn = useCallback(
    async (opts: {
      userMessage?: string;
      userAudioBase64?: string;
      userAudioMimeType?: string;
      isInitialGreeting?: boolean;
      sessionId: number;
    }) => {
      const persona = simPersonaRef.current;
      if (!persona || simSessionIdRef.current !== opts.sessionId) return;

      setIsSimThinking(true);
      setSimError(null);

      try {
        const res = await fetch('/api/simulator/reply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            persona,
            history: simHistoryRef.current,
            userMessage: opts.userMessage,
            userAudioBase64: opts.userAudioBase64,
            userAudioMimeType: opts.userAudioMimeType,
            userName: user?.username || 'Visitante',
            isInitialGreeting: opts.isInitialGreeting,
            withVoice: !isSimVoiceMutedRef.current,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (simSessionIdRef.current !== opts.sessionId) return;

        if (!res.ok) {
          setSimError(data?.error || 'Não foi possível obter resposta do simulador.');
          setIsSimThinking(false);
          return;
        }

        const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        if (opts.userAudioBase64 && data.userTranscript) {
          simHistoryRef.current.push({ role: 'user', text: data.userTranscript });
          setMessages((prev) => [
            ...prev,
            {
              id: `self_voice_${Date.now()}`,
              sender_name: `${user?.username || 'Você'} (Voz)`,
              text: data.userTranscript,
              timestamp: timeLabel,
              isSelf: true,
            },
          ]);
        } else if (opts.userMessage) {
          simHistoryRef.current.push({ role: 'user', text: opts.userMessage });
        }

        if (data.replyText) {
          simHistoryRef.current.push({ role: 'model', text: data.replyText });
          setSimSubtitle(data.replyText);
          setMessages((prev) => [
            ...prev,
            {
              id: `sim_reply_${Date.now()}`,
              sender_name: persona.name,
              text: data.replyText,
              timestamp: timeLabel,
              isSelf: false,
            },
          ]);
        }

        if (data.ttsWarning) {
          setSimError(data.ttsWarning);
        }

        if (data.audioBase64) {
          playSimAudio(data.audioBase64, opts.sessionId);
        }
      } catch (err) {
        if (simSessionIdRef.current !== opts.sessionId) return;
        console.error('[Simulator] Network error:', err);
        setSimError('Falha de conexão com o servidor do Simulador.');
      } finally {
        if (simSessionIdRef.current === opts.sessionId) {
          setIsSimThinking(false);
        }
      }
    },
    [playSimAudio, user?.username]
  );

  // Record user's voice and send to Gemini Realistic Simulator
  const toggleSimVoiceRecording = async () => {
    if (!simulatedPeerActive) return;

    if (isSimRecording && simRecorderRef.current) {
      try {
        simRecorderRef.current.stop();
      } catch {
        stopSimRecorderCleanup();
      }
      return;
    }

    const sessionId = simSessionIdRef.current;
    setSimError(null);
    stopSimAudio();

    try {
      let recordStream: MediaStream | null = null;
      const existingAudio = localStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live');
      if (existingAudio) {
        const cloned = existingAudio.clone();
        cloned.enabled = true;
        recordStream = new MediaStream([cloned]);
      } else {
        recordStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      }

      if (simSessionIdRef.current !== sessionId) {
        recordStream.getTracks().forEach((t) => t.stop());
        return;
      }

      simRecordStreamRef.current = recordStream;
      simChunksRef.current = [];

      const preferredMimes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const supportedMime =
        typeof MediaRecorder !== 'undefined'
          ? preferredMimes.find((m) => MediaRecorder.isTypeSupported?.(m)) || ''
          : '';

      const recorder = supportedMime
        ? new MediaRecorder(recordStream, { mimeType: supportedMime })
        : new MediaRecorder(recordStream);

      simRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          simChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const chunks = simChunksRef.current.slice();
        const mimeType = recorder.mimeType || supportedMime || 'audio/webm';
        stopSimRecorderCleanup();

        if (simSessionIdRef.current !== sessionId || chunks.length === 0) return;

        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 400) {
          setSimError('Áudio muito curto. Segure ou fale por pelo menos 1 segundo.');
          return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          if (!result || simSessionIdRef.current !== sessionId) return;
          requestSimulatorTurn({
            userAudioBase64: result,
            userAudioMimeType: mimeType,
            sessionId,
          });
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      setIsSimRecording(true);
    } catch (err) {
      console.warn('[Simulator] Mic capture error:', err);
      stopSimRecorderCleanup();
      setSimError('Não foi possível acessar o microfone. Você também pode enviar mensagens por texto no chat.');
    }
  };

  // Simulate Instant Realistic AI Partner (Text & Voice) — respects Planisfério region & gender filters when allowed
  const triggerSoloSimulator = () => {
    cleanupCall();
    setTimeoutNotice(null);
    const sessionId = simSessionIdRef.current;
    setSimulatedPeerActive(true);
    setRemainingSeconds(activePkg.durationSeconds);
    setRouletteState('connected');
    setConnectionQuality('connected');
    setIsMapOpen(false);
    sounds.stopAll();
    sounds.playConnectedChime();

    let pool = SIM_PERSONAS;
    if (canChooseFilters) {
      const filtered = SIM_PERSONAS.filter(
        (p) =>
          (regionFilter === 'all' || p.region === regionFilter) &&
          (genderFilter === 'all' || p.gender === genderFilter)
      );
      if (filtered.length > 0) pool = filtered;
    }
    const chosen = pool[Math.floor(Math.random() * pool.length)];

    simPersonaRef.current = {
      name: chosen.name,
      country: chosen.country,
      voiceName: chosen.voiceName,
    };
    simHistoryRef.current = [];

    setCurrentPeer({
      id: 'sim_bot',
      username: chosen.name,
      unique_code: chosen.code,
      country: chosen.country,
      region: chosen.region,
      gender: chosen.gender,
      avatar: resolveAvatarUrl(undefined, chosen.name),
    });

    const simStream = createMockPeerStream(chosen.name);
    setRemoteStream(simStream);

    if (typeof window !== 'undefined' && window.innerWidth >= 768) {
      setIsChatOpen(true);
    }

    requestSimulatorTurn({
      isInitialGreeting: true,
      sessionId,
    });
  };

  // Toggle Mute
  const toggleMic = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMicMuted(!audioTrack.enabled);
      }
    }
  };

  // Toggle Camera
  const toggleVideo = () => {
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoDisabled(!videoTrack.enabled);
      }
    }
  };

  // Send Chat message
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const text = inputText.trim();
    setInputText('');

    if (simulatedPeerActive) {
      const sessionId = simSessionIdRef.current;
      setMessages((prev) => [
        ...prev,
        {
          id: `self_${Date.now()}`,
          sender_name: user?.username || 'Você',
          text,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isSelf: true,
        },
      ]);
      requestSimulatorTurn({
        userMessage: text,
        sessionId,
      });
      return;
    }

    if (peerSocketId && currentRoomId) {
      socket.emit('chat:message', {
        roomId: currentRoomId,
        toSocketId: peerSocketId,
        text,
        senderName: user?.username || 'Usuário',
      });
    }
  };

  // Trigger floating emoji reaction
  const triggerFloatingEmoji = (emoji: string) => {
    const id = `emoji_${Date.now()}_${Math.random()}`;
    const x = Math.floor(20 + Math.random() * 60);
    setFloatingEmojis((prev) => [...prev, { id, emoji, x }]);

    setTimeout(() => {
      setFloatingEmojis((prev) => prev.filter((item) => item.id !== id));
    }, 2000);
  };

  const sendReaction = (emoji: string) => {
    triggerFloatingEmoji(emoji);
    if (!simulatedPeerActive && (currentRoomId || peerSocketId)) {
      socket.emit('call:reaction', {
        roomId: currentRoomId || undefined,
        toSocketId: peerSocketId || undefined,
        emoji,
      });
    }
  };

  const isLowTime = rouletteState === 'connected' && remainingSeconds <= 15;

  return (
    <div className="relative flex flex-col flex-1 min-h-0 bg-zinc-950 overflow-hidden">
      {/* Top Banner / Status Info + Package Countdown + Planisfério & Teacher Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2 bg-zinc-900/80 border-b border-zinc-800 text-xs shrink-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`flex h-2.5 w-2.5 rounded-full shrink-0 ${
              rouletteState === 'connected'
                ? 'bg-emerald-400 animate-pulse'
                : rouletteState === 'searching'
                ? 'bg-amber-400 animate-ping'
                : 'bg-zinc-500'
            }`}
          />
          <span className="font-bold text-zinc-200 truncate">
            {rouletteState === 'idle' && tr('Roleta Pronta', 'Roulette Ready', 'Ruleta Lista', 'Roulette Prête')}
            {rouletteState === 'searching' &&
              `${tr('Buscando', 'Searching', 'Buscando', 'Recherche')} (${canChooseFilters ? getLocalizedRegionLabel(regionFilter, tr) : tr('Global', 'Global', 'Global', 'Mondial')})...`}
            {rouletteState === 'connected' && `${tr('Conectado:', 'Connected:', 'Conectado:', 'Connecté :')} ${currentPeer?.username || tr('Parceiro', 'Partner', 'Pareja', 'Partenaire')}`}
          </span>
          {currentPeer && (
            <span className="font-mono text-[11px] text-emerald-400 font-bold px-2 py-0.5 bg-emerald-500/10 rounded-md border border-emerald-500/20">
              {currentPeer.unique_code}
            </span>
          )}
          {currentPeer?.country && <span className="text-zinc-400 hidden sm:inline">{currentPeer.country}</span>}

          {/* Package Badge + Live Countdown Timer */}
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${activePkg.badgeClass}`}>
            <span>{locActivePkg.shortName}</span>
          </span>

          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border font-mono text-[11px] font-extrabold transition ${
              isLowTime
                ? 'bg-red-600/25 text-red-300 border-red-500/60 animate-pulse'
                : rouletteState === 'connected'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : 'bg-zinc-800 text-zinc-300 border-zinc-700'
            }`}
            title={`${tr('Contagem regressiva do pacote', 'Plan countdown', 'Cuenta regresiva del plan', 'Compte à rebours du forfait')} (${locActivePkg.durationLabel})`}
          >
            <Clock className="w-3 h-3 shrink-0" />
            <span>{formatCountdownMMSS(remainingSeconds)}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {connectionQuality === 'connected' && (
            <span className="hidden lg:inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
              <CheckCircle2 className="w-3 h-3" /> {tr('P2P Ativo', 'P2P Active', 'P2P Activo', 'P2P Actif')}
            </span>
          )}

          {/* Planisfério Toggle */}
          <button
            type="button"
            onClick={() => setIsMapOpen((prev) => !prev)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition border cursor-pointer ${
              isMapOpen
                ? 'bg-sky-600/25 text-sky-300 border-sky-500/50'
                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
            }`}
            title={tr('Abrir/fechar Planisfério e Filtros de Região e Gênero', 'Toggle World Map & Region/Gender Filters', 'Abrir/cerrar Planisferio y Filtros', 'Ouvrir/fermer Planisphère et Filtres')}
          >
            <Globe className="w-3.5 h-3.5 text-sky-400" />
            <span>{tr('Planisfério', 'World Map', 'Planisferio', 'Planisphère')}</span>
            {canChooseFilters && regionFilter !== 'all' && (
              <span className="px-1.5 py-0.2 bg-sky-500/30 rounded text-[10px]">
                {getLocalizedRegionLabel(regionFilter, tr, true)}
              </span>
            )}
          </button>

          {/* Package 04 Teacher Pix QR & Bank Details Button */}
          {canReceivePixOnVideo && (
            <button
              type="button"
              onClick={() => setIsTeacherPanelOpen((prev) => !prev)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition border cursor-pointer ${
                isTeacherPanelOpen || showTeacherQrOverlay
                  ? 'bg-emerald-600/25 text-emerald-300 border-emerald-500/50'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
              }`}
              title={tr('Pacote 04: Configurar QR Code Pix no vídeo e dados bancários', 'Plan 04: Configure on-video Pix QR Code and bank details', 'Plan 04: Configurar QR Pix en video y datos bancarios', 'Forfait 04 : Configurer QR Code Pix sur vidéo et banque')}
            >
              <QrCode className="w-3.5 h-3.5 text-emerald-400" />
              <span>{tr('Pix / Aula', 'Pix / Class', 'Pix / Clase', 'Pix / Cours')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={triggerSoloSimulator}
            className="flex items-center gap-1.5 px-3 py-1 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 hover:text-white rounded-lg text-xs font-bold transition border border-indigo-500/40 cursor-pointer"
            title={tr('Conecta instantaneamente um parceiro virtual realista com texto e voz', 'Instantly connects a realistic virtual partner with text and voice', 'Conecta al instante un compañero virtual realista con texto y voz', 'Connecte instantanément un partenaire virtuel avec texte et voix')}
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span className="hidden sm:inline">{tr('Simulador de Parceiro', 'Partner Simulator', 'Simulador de Pareja', 'Simulateur Partenaire')}</span>
            <span className="sm:hidden">{tr('Simulador', 'Simulator', 'Simulador', 'Simulateur')}</span>
          </button>
        </div>
      </div>

      {/* Package Time Limit Ended Banner */}
      {timeoutNotice && (
        <div className="px-4 py-2 bg-red-950/70 border-b border-red-500/40 text-red-200 text-xs flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span className="font-semibold">{timeoutNotice}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenAuth && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold text-[11px] cursor-pointer"
              >
                {tr('Mudar Pacote', 'Change Plan', 'Cambiar Plan', 'Changer de Forfait')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setTimeoutNotice(null)}
              className="p-1 text-red-300 hover:text-white cursor-pointer"
              aria-label={tr('Fechar aviso', 'Close notice', 'Cerrar aviso', 'Fermer l’avis')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Package 04 Teacher Payment Drawer (QR Code Pix Overlay + Bank Details) */}
      {canReceivePixOnVideo && isTeacherPanelOpen && (
        <div className="bg-zinc-900/95 border-b border-emerald-500/30 px-4 py-3 text-xs shrink-0">
          <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-emerald-300 font-bold">
                <QrCode className="w-4 h-4" />
                <span>{tr('Pacote 04 • Receber pela Aula (Pix / Banco):', 'Plan 04 • Receive Class Payment (Pix / Bank):', 'Plan 04 • Cobrar Clase (Pix / Banco):', 'Forfait 04 • Recevoir Paiement Cours (Pix / Banque) :')}</span>
              </div>

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-xl border border-zinc-700 cursor-pointer font-semibold">
                <Upload className="w-3.5 h-3.5 text-emerald-400" />
                <span>{teacherQrImage ? tr('Trocar QR Code Pix', 'Change Pix QR Code', 'Cambiar QR Pix', 'Changer QR Code Pix') : tr('Anexar QR Code Pix', 'Upload Pix QR Code', 'Adjuntar QR Pix', 'Joindre QR Code Pix')}</span>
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
                <span>{showTeacherQrOverlay ? tr('QR Code Visível no Vídeo', 'QR Code Visible on Video', 'QR Visible en Video', 'QR Code Visible sur Vidéo') : tr('Exibir QR Code no Vídeo', 'Show QR Code on Video', 'Mostrar QR en Video', 'Afficher QR Code sur Vidéo')}</span>
              </button>

              {teacherQrImage && (
                <button
                  type="button"
                  onClick={handleRemoveQrImage}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-950/50 hover:bg-red-900/60 text-red-300 rounded-xl border border-red-500/30 cursor-pointer"
                  title={tr('Remover imagem do QR Code', 'Remove QR Code image', 'Eliminar imagen QR', 'Supprimer l’image QR')}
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
                  placeholder={tr('Chave Pix, Banco, Agência, Conta e Titular...', 'Pix key, Bank, Branch, Account & Holder...', 'Clave Pix, Banco, Cuenta y Titular...', 'Clé Pix, Banque, Compte et Titulaire...')}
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
                <span>{tr('Enviar ao Aluno', 'Send to Student', 'Enviar al Alumno', 'Envoyer à l’Élève')}</span>
              </button>
            </div>
          </div>
          {teacherSaveFeedback && (
            <div className="max-w-7xl mx-auto mt-2 text-[11px] font-semibold text-emerald-300">
              {teacherSaveFeedback}
            </div>
          )}
        </div>
      )}

      {/* Main Scrollable / Side-by-Side Arena */}
      <div className="relative flex-1 min-h-0 bg-zinc-950 p-2 sm:p-4 pb-24 md:pb-4 flex flex-col gap-3 overflow-y-auto">
        {/* Interactive Planisfério World Map + Region & Gender Selector (Requirement 04) */}
        {isMapOpen && (
          <div className="w-full max-w-7xl mx-auto bg-zinc-900/90 border border-zinc-800 rounded-2xl p-3 sm:p-4 shadow-xl shrink-0">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              {/* Cropped Planisfério Image with Clickable Continent Hotspots */}
              <div className="lg:col-span-7">
                <div className="relative w-full aspect-[3/2] max-h-[250px] sm:max-h-[270px] mx-auto rounded-xl overflow-hidden border border-zinc-700/80 shadow-inner bg-sky-950/30">
                  <img
                    src="/assets/aistudio/b_daee1f8d.webp"
                    alt="Planisfério Mundial de Regiões"
                    className="w-full h-full object-cover object-center select-none pointer-events-none"
                  />

                  {/* Clickable Regions Overlaid on Planisfério */}
                  {WORLD_REGIONS.map((reg) => {
                    const count = onlineCountsByRegion[reg.id] || 0;
                    const isSelected = canChooseFilters && regionFilter === reg.id;
                    return (
                      <button
                        key={reg.id}
                        type="button"
                        onClick={() => handleSelectRegion(reg.id)}
                        style={{
                          left: reg.box.left,
                          top: reg.box.top,
                          width: reg.box.width,
                          height: reg.box.height,
                        }}
                        className={`absolute group transition rounded-xl cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600/30 ring-2 ring-white shadow-lg'
                            : 'hover:bg-white/15'
                        }`}
                        title={`${getLocalizedRegionLabel(reg.id, tr)} (${count})`}
                      >
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold shadow-md border backdrop-blur-sm transition ${
                            isSelected
                              ? 'bg-indigo-600 text-white border-white scale-105'
                              : 'bg-zinc-950/85 text-zinc-100 border-zinc-600/80 group-hover:bg-indigo-600/90 group-hover:border-white'
                          }`}
                        >
                          <span>{getLocalizedRegionLabel(reg.id, tr, true)}</span>
                          <span className="px-1 rounded-full bg-emerald-500/25 text-emerald-300">
                            {count}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Region Summary, Online Count & Gender Filter */}
              <div className="lg:col-span-5 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-sky-400" />
                      <span>{tr('Planisfério da Roleta Geral', 'Global Roulette World Map', 'Planisferio de la Ruleta Global', 'Planisphère de la Roulette Mondiale')}</span>
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {canChooseFilters
                        ? tr('Clique em uma região no mapa para conectar somente com usuários logados nela.', 'Click a region on the map to match only with users logged in there.', 'Haz clic en una región del mapa para conectar solo con usuarios allí.', 'Cliquez sur une région de la carte pour ne connecter qu’avec elle.')
                        : tr('No modo gratuito ou Boas Vindas a conexão é global automática.', 'In Free or Welcome mode, matching is automatic worldwide.', 'En modo gratuito o Bienvenida la conexión es global automática.', 'En mode Gratuit ou Bienvenue, la connexion est mondiale automatique.')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsMapOpen(false)}
                    className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 cursor-pointer"
                    title={tr('Recolher mapa', 'Collapse map', 'Contraer mapa', 'Réduire la carte')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {filterLockNotice && (
                  <div className="p-2.5 bg-amber-950/50 border border-amber-500/40 rounded-xl text-[11px] text-amber-200 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{filterLockNotice}</span>
                    </span>
                    {onOpenAuth && (
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="px-2 py-1 bg-amber-500 text-zinc-950 font-bold rounded-lg shrink-0 cursor-pointer"
                      >
                        {tr('Alterar Plano', 'Upgrade Plan', 'Cambiar Plan', 'Changer de Forfait')}
                      </button>
                    )}
                  </div>
                )}

                {/* Quick Region Buttons */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="font-semibold">{tr('Região Ativa:', 'Active Region:', 'Región Activa:', 'Région Active :')}</span>
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                      <Users className="w-3 h-3" /> {onlineUsers.length} {tr('logado(s) agora', 'online now', 'en línea ahora', 'en ligne')}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSelectRegion('all')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        regionFilter === 'all'
                          ? 'bg-emerald-600 text-white border-emerald-400'
                          : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      {tr('Todas (Global)', 'All (Global)', 'Todas (Global)', 'Toutes (Mondial)')}
                    </button>
                    {WORLD_REGIONS.map((r) => {
                      const active = canChooseFilters && regionFilter === r.id;
                      const cnt = onlineCountsByRegion[r.id] || 0;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => handleSelectRegion(r.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 cursor-pointer ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-400'
                              : canChooseFilters
                              ? 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                              : 'bg-zinc-950/60 text-zinc-500 border-zinc-800/80'
                          }`}
                        >
                          {!canChooseFilters && <Lock className="w-2.5 h-2.5" />}
                          <span>{getLocalizedRegionLabel(r.id, tr, true)}</span>
                          <span className="opacity-75">({cnt})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Gender Filter (only unlocked on Packages 03 & 04) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="font-semibold flex items-center gap-1">
                      <SlidersHorizontal className="w-3 h-3" /> {tr('Filtro de Gênero:', 'Gender Filter:', 'Filtro de Género:', 'Filtre de Genre :')}
                    </span>
                    {!canChooseFilters && (
                      <span className="text-[10px] text-amber-400 font-semibold flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" /> {tr('Pacotes 03 e 04', 'Plans 03 & 04', 'Planes 03 y 04', 'Forfaits 03 & 04')}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'all' as const, label: tr('Todos', 'All', 'Todos', 'Tous') },
                      { id: 'female' as const, label: tr('Feminino', 'Female', 'Femenino', 'Femme') },
                      { id: 'male' as const, label: tr('Masculino', 'Male', 'Masculino', 'Homme') },
                    ].map((g) => {
                      const isSel = (canChooseFilters ? genderFilter : 'all') === g.id;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => handleSelectGender(g.id)}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                            isSel
                              ? 'bg-indigo-600 text-white border-indigo-400'
                              : canChooseFilters
                              ? 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                              : 'bg-zinc-950/60 text-zinc-500 border-zinc-800/80'
                          }`}
                        >
                          {!canChooseFilters && g.id !== 'all' && <Lock className="w-2.5 h-2.5" />}
                          <span>{g.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Side-by-Side Video Panels */}
        <div className="w-full flex-1 min-h-[420px] max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 items-stretch shrink-0 md:shrink">
          {/* LEFT PANEL: Você (Local User Video) */}
          <div className="relative bg-zinc-900 border-2 border-zinc-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col group min-h-[250px] md:min-h-[240px]">
            <div className="relative flex-1 bg-black flex items-center justify-center overflow-hidden">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover transform scale-x-[-1] ${isVideoDisabled ? 'hidden' : ''}`}
              />
              {isVideoDisabled && (
                <div className="w-full h-full flex flex-col items-center justify-center bg-zinc-900 text-zinc-500 p-4">
                  <div className="w-16 h-16 rounded-full bg-zinc-800 flex items-center justify-center mb-2">
                    <VideoOff className="w-8 h-8 text-zinc-400" />
                  </div>
                  <span className="text-xs font-semibold text-zinc-400">
                    {tr('Sua câmera está desativada', 'Your camera is off', 'Tu cámara está desactivada', 'Votre caméra est désactivée')}
                  </span>
                </div>
              )}

              {/* Local Header Badge */}
              <div className="absolute top-3 left-3 flex items-center gap-2 px-3 py-1.5 bg-black/70 backdrop-blur-md rounded-xl text-xs font-bold text-white border border-white/10 shadow-lg">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>{tr('Você', 'You', 'Tú', 'Vous')} ({user?.username || tr('Usuário', 'User', 'Usuario', 'Utilisateur')})</span>
                <span className="font-mono text-emerald-400 text-[11px] font-semibold">{user?.unique_code}</span>
              </div>

              {/* Local Mic Status Badge */}
              <div className="absolute top-3 right-3 flex items-center gap-1 px-2.5 py-1 bg-black/70 backdrop-blur-md rounded-xl text-xs border border-white/10">
                {isMicMuted ? (
                  <span className="flex items-center gap-1 text-red-400 font-semibold text-[11px]">
                    <MicOff className="w-3.5 h-3.5" /> {tr('Mutado', 'Muted', 'Silenciado', 'Muet')}
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-emerald-400 font-semibold text-[11px]">
                    <Mic className="w-3.5 h-3.5 animate-pulse" /> {tr('Áudio Ligado', 'Audio On', 'Audio Activo', 'Audio Activé')}
                  </span>
                )}
              </div>

              {/* Package 04 Teacher Own Pix QR Code Overlay Preview on Local Video */}
              {canReceivePixOnVideo && showTeacherQrOverlay && teacherQrImage && (
                <div className="qr-pix-card absolute bottom-3 right-3 bg-white text-zinc-900 p-2 rounded-2xl shadow-2xl border-2 border-emerald-500 flex flex-col items-center gap-1 z-20 max-w-[125px]">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-700">
                    {tr('Pix da Aula', 'Class Pix', 'Pix de Clase', 'Pix du Cours')}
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

              {/* Local Bottom Info */}
              <div className="absolute bottom-3 left-3 px-2.5 py-1 bg-black/60 backdrop-blur-sm rounded-lg text-[10px] text-zinc-300 font-medium">
                {cameraError ? cameraError : `${tr('Feed Local', 'Local Feed', 'Señal Local', 'Flux Local')} • ${getLocalizedRegionLabel(user?.region, tr)}`}
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: Parceiro (Remote User Video) */}
          <div className="relative bg-zinc-900 border-2 border-zinc-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col min-h-[260px] md:min-h-[240px]">
            {rouletteState === 'connected' && remoteStream ? (
              <div className="relative flex-1 bg-black flex items-center justify-center overflow-hidden">
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />

                {/* Remote Header Badge */}
                <div className="absolute top-3 left-3 flex items-center gap-2 px-3 py-1.5 bg-black/70 backdrop-blur-md rounded-xl text-xs font-bold text-white border border-white/10 shadow-lg">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>{currentPeer?.username || tr('Parceiro', 'Partner', 'Pareja', 'Partenaire')}</span>
                  {currentPeer?.country && <span>{currentPeer.country}</span>}
                  <span className="font-mono text-emerald-400 text-[11px] font-bold">
                    {currentPeer?.unique_code}
                  </span>
                </div>

                {/* Remote Connection State & In-Call Countdown HUD */}
                <div className="absolute top-3 right-3 flex items-center gap-1.5">
                  <div
                    className={`flex items-center gap-1 px-2.5 py-1 backdrop-blur-md rounded-xl text-xs font-mono font-extrabold border ${
                      isLowTime
                        ? 'bg-red-600/85 text-white border-red-300 animate-pulse'
                        : 'bg-black/70 text-emerald-300 border-white/15'
                    }`}
                    title={`${tr('Tempo restante', 'Time remaining', 'Tiempo restante', 'Temps restant')} (${locActivePkg.shortName})`}
                  >
                    <Clock className="w-3 h-3" />
                    <span>{formatCountdownMMSS(remainingSeconds)}</span>
                  </div>

                  <div
                    className={`flex items-center gap-1.5 px-3 py-1 backdrop-blur-md rounded-xl text-xs font-bold border ${
                      connectionQuality === 'reconnecting'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full animate-ping ${
                        connectionQuality === 'reconnecting' ? 'bg-amber-400' : 'bg-emerald-400'
                      }`}
                    />
                    <span>
                      {simulatedPeerActive
                        ? isSimSpeaking
                          ? tr('Falando por Voz', 'Speaking', 'Hablando', 'En train de parler')
                          : isSimThinking
                          ? tr('Pensando...', 'Thinking...', 'Pensando...', 'Réflexion...')
                          : tr('IA Voz & Texto', 'AI Voice & Text', 'IA Voz y Texto', 'IA Voix & Texte')
                        : connectionQuality === 'reconnecting'
                        ? tr('Reconectando P2P...', 'Reconnecting P2P...', 'Reconectando P2P...', 'Reconnexion P2P...')
                        : tr('P2P Conectado', 'P2P Connected', 'P2P Conectado', 'P2P Connecté')}
                    </span>
                  </div>
                </div>

                {/* Incoming Teacher Pix QR Code Overlay received by Student */}
                {remotePixOverlay?.visible && remotePixOverlay.qrImage && (
                  <div className="qr-pix-card absolute top-14 right-3 bg-white text-zinc-900 p-2.5 rounded-2xl shadow-2xl border-2 border-emerald-500 flex flex-col items-center gap-1 z-20 max-w-[140px]">
                    <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-700">
                      {tr('Pix da Aula', 'Class Pix', 'Pix de Clase', 'Pix du Cours')}
                    </span>
                    <img
                      src={remotePixOverlay.qrImage}
                      alt="QR Code Pix"
                      className="w-28 h-28 object-contain rounded-lg border border-zinc-200"
                    />
                    <span className="text-[10px] font-bold text-zinc-900 truncate w-full text-center">
                      {remotePixOverlay.teacherName}
                    </span>
                  </div>
                )}

                {/* Incoming Teacher Bank Details Banner for Student */}
                {remoteBankDetails && (
                  <div className="qr-pix-card absolute top-14 left-3 bg-white text-zinc-900 p-3 rounded-2xl shadow-2xl border-2 border-indigo-500 z-20 max-w-xs text-xs">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-extrabold text-[11px] text-indigo-700 flex items-center gap-1">
                        <Landmark className="w-3.5 h-3.5" /> {tr('Dados Bancários', 'Bank Details', 'Datos Bancarios', 'Banque')} • {remoteBankDetails.teacherName}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRemoteBankDetails(null)}
                        className="text-zinc-500 hover:text-zinc-900 cursor-pointer"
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
                      <span>{copiedBank ? tr('Copiado!', 'Copied!', '¡Copiado!', 'Copié !') : tr('Copiar Dados', 'Copy Details', 'Copiar Datos', 'Copier')}</span>
                    </button>
                  </div>
                )}

                {/* Live Subtitle & Error Overlay for Realistic AI Partner Simulator */}
                {simulatedPeerActive && (simSubtitle || simError || isSimThinking) && (
                  <div className="absolute bottom-14 left-3 right-3 flex flex-col gap-1.5 pointer-events-none">
                    {simError && (
                      <div className="px-3 py-1.5 bg-red-950/85 border border-red-500/50 text-red-200 rounded-xl text-[11px] font-medium backdrop-blur-md shadow-lg">
                        {simError}
                      </div>
                    )}
                    {(simSubtitle || isSimThinking) && (
                      <div className="px-3 py-2 bg-black/75 border border-white/15 text-white rounded-xl text-xs leading-snug backdrop-blur-md shadow-lg max-w-lg">
                        {isSimThinking && !isSimSpeaking ? (
                          <span className="inline-flex items-center gap-1.5 text-indigo-300 font-semibold">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            {currentPeer?.username || tr('Parceiro', 'Partner', 'Pareja', 'Partenaire')} {tr('está respondendo...', 'is replying...', 'está respondiendo...', 'répond...')}
                          </span>
                        ) : (
                          <span>{simSubtitle}</span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Remote Bottom-Left Realistic Voice Controls (only in Simulator Mode) */}
                {simulatedPeerActive && (
                  <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isSimThinking}
                      onClick={toggleSimVoiceRecording}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border backdrop-blur-md transition shadow-md cursor-pointer disabled:opacity-50 ${
                        isSimRecording
                          ? 'bg-red-600/90 hover:bg-red-500 text-white border-red-300 animate-pulse'
                          : 'bg-indigo-600/85 hover:bg-indigo-500 text-white border-indigo-400/50'
                      }`}
                      title={
                        isSimRecording
                          ? tr('Toque para enviar sua fala ao parceiro', 'Tap to send voice', 'Toca para enviar tu voz', 'Appuyez pour envoyer')
                          : tr('Gravar e falar por voz com o parceiro', 'Record and talk by voice', 'Grabar y hablar por voz', 'Enregistrer et parler')
                      }
                    >
                      {isSimRecording ? (
                        <>
                          <Square className="w-3 h-3 fill-current" />
                          <span>{tr('Enviar Voz', 'Send Voice', 'Enviar Voz', 'Envoyer Voix')}</span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5" />
                          <span>{tr('Falar por Voz', 'Speak', 'Hablar por Voz', 'Parler')}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={toggleSimVoiceMute}
                      className={`p-1.5 rounded-xl border backdrop-blur-md transition cursor-pointer ${
                        isSimVoiceMuted
                          ? 'bg-red-950/80 text-red-300 border-red-500/40'
                          : 'bg-black/70 text-emerald-300 border-white/15 hover:bg-black/85'
                      }`}
                      title={isSimVoiceMuted ? tr('Ativar voz do parceiro', 'Unmute partner voice', 'Activar voz', 'Activer voix') : tr('Silenciar voz do parceiro', 'Mute partner voice', 'Silenciar voz', 'Couper voix')}
                      aria-label={isSimVoiceMuted ? tr('Ativar voz do parceiro', 'Unmute partner voice') : tr('Silenciar voz do parceiro', 'Mute partner voice')}
                    >
                      {isSimVoiceMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsChatOpen(!isChatOpen)}
                      className={`relative md:hidden p-1.5 rounded-xl border backdrop-blur-md transition cursor-pointer ${
                        isChatOpen
                          ? 'bg-indigo-600 text-white border-indigo-400'
                          : 'bg-black/70 text-zinc-200 border-white/15 hover:bg-black/85'
                      }`}
                      title={tr('Abrir chat de texto', 'Open text chat', 'Abrir chat de texto', 'Ouvrir le chat')}
                      aria-label={tr('Abrir chat de texto', 'Open text chat')}
                    >
                      <MessageSquare className="w-4 h-4" />
                      {messages.length > 0 && !isChatOpen && (
                        <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
                      )}
                    </button>
                  </div>
                )}

                {/* Remote Bottom Controls: Denunciar */}
                <div className="absolute bottom-3 right-3">
                  <button
                    onClick={() => onReportUser(currentPeer?.unique_code || '', currentPeer?.username || 'Usuário')}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-red-950/70 hover:bg-red-900 text-red-300 rounded-xl text-xs font-bold border border-red-500/40 backdrop-blur-md transition shadow-md cursor-pointer"
                    title={tr('Denunciar este usuário', 'Report this user', 'Denunciar a este usuario', 'Signaler cet utilisateur')}
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>{tr('Denunciar', 'Report', 'Denunciar', 'Signaler')}</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Waiting / Searching State in Right Panel */
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-zinc-950/80">
                {rouletteState === 'searching' ? (
                  <div className="space-y-4 max-w-sm">
                    <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
                      <div className="absolute inset-0 rounded-full border-2 border-indigo-500/50 animate-ping" />
                      <div className="absolute inset-2 rounded-full border-2 border-emerald-500/60 animate-pulse" />
                      <Compass className="w-10 h-10 text-indigo-400 animate-spin" />
                    </div>
                    <h3 className="text-lg font-bold text-white">
                      {canChooseFilters && regionFilter !== 'all'
                        ? `${tr('Buscando em', 'Searching in', 'Buscando en', 'Recherche en')} ${getLocalizedRegionLabel(regionFilter, tr)}...`
                        : tr('Buscando Parceiro Global...', 'Searching Global Partner...', 'Buscando Pareja Global...', 'Recherche de Partenaire Mondial...')}
                    </h3>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {canChooseFilters && regionFilter !== 'all'
                        ? `${tr('Encontrando somente usuários logados na região', 'Finding only users logged into region', 'Encontrando solo usuarios conectados en la región', 'Recherche uniquement dans la région')} ${getLocalizedRegionLabel(regionFilter, tr)}${
                            genderFilter !== 'all'
                              ? ` (${genderFilter === 'female' ? tr('Feminino', 'Female', 'Femenino', 'Femme') : tr('Masculino', 'Male', 'Masculino', 'Homme')})`
                              : ''
                          }.`
                        : tr(
                            'Conectando à fila WebRTC. Assim que outro usuário for emparelhado, o vídeo aparecerá aqui lado a lado!',
                            'Connecting to WebRTC queue. As soon as another user is matched, video will appear side by side!',
                            'Conectando a la fila WebRTC. ¡Cuando otro usuario sea emparejado, el video aparecerá lado a lado!',
                            'Connexion à la file WebRTC. Dès qu’un partenaire est trouvé, la vidéo apparaîtra côte à côte !'
                          )}
                    </p>
                    <button
                      onClick={stopSearching}
                      className="px-5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-bold transition cursor-pointer"
                    >
                      {tr('Cancelar Busca', 'Cancel Search', 'Cancelar Búsqueda', 'Annuler')}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4 max-w-sm">
                    <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-indigo-600 to-violet-600 flex items-center justify-center mx-auto shadow-xl shadow-indigo-600/30">
                      <Radio className="w-10 h-10 text-white" />
                    </div>
                    <h3 className="text-xl font-extrabold text-white">
                      {tr('Roleta de Vídeo Lado a Lado', 'Side-by-Side Video Roulette', 'Ruleta de Video Lado a Lado', 'Roulette Vidéo Côte à Côte')}
                    </h3>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {tr('Pacote ativo:', 'Active plan:', 'Plan activo:', 'Forfait actif :')} <strong className="text-zinc-200">{locActivePkg.shortName}</strong> ({locActivePkg.durationLabel}).
                      {canChooseFilters
                        ? tr(' Selecione uma região no planisfério ou conecte-se globalmente.', ' Select a region on the map or connect globally.', ' Selecciona una región en el mapa o conéctate globalmente.', ' Sélectionnez une région sur la carte ou connectez-vous mondialement.')
                        : tr(' Pressione o botão verde para iniciar!', ' Press the green button to start!', ' ¡Presiona el botón verde para comenzar!', ' Appuyez sur le bouton vert pour démarrer !')}
                    </p>
                    <button
                      onClick={() => startSearching()}
                      className="px-6 py-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold rounded-2xl shadow-xl shadow-emerald-600/30 transition transform hover:scale-105 active:scale-95 text-xs flex items-center gap-2 mx-auto cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>
                        {canChooseFilters && regionFilter !== 'all'
                          ? `${tr('Iniciar em', 'Start in', 'Iniciar en', 'Démarrer en')} ${getLocalizedRegionLabel(regionFilter, tr)}`
                          : tr('Iniciar Roleta Global', 'Start Global Roulette', 'Iniciar Ruleta Global', 'Démarrer Roulette Mondiale')}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Floating Emoji Reactions Overlay */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
          {floatingEmojis.map((item) => (
            <div
              key={item.id}
              style={{ left: `${item.x}%` }}
              className="absolute bottom-20 text-5xl animate-bounce transition-all duration-1000 ease-out"
            >
              {item.emoji}
            </div>
          ))}
        </div>

        {/* In-Call Text Chat Drawer */}
        {isChatOpen && (
          <div className="absolute right-3 top-3 bottom-24 md:bottom-3 w-80 max-w-[calc(100%-24px)] bg-zinc-900/95 backdrop-blur-md border border-zinc-800 rounded-2xl z-30 flex flex-col shadow-2xl animate-in slide-in-from-right duration-200">
            <div className="p-3 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-white font-bold text-xs">
                <MessageSquare className="w-4 h-4 text-indigo-400" />
                <span>{tr('Chat com Parceiro', 'Partner Chat', 'Chat con Pareja', 'Chat Partenaire')}</span>
              </div>
              <button
                onClick={() => setIsChatOpen(false)}
                className="text-zinc-400 hover:text-white text-xs px-2 py-1 rounded hover:bg-zinc-800 cursor-pointer"
              >
                {tr('Fechar', 'Close', 'Cerrar', 'Fermer')}
              </button>
            </div>

            {/* Messages List */}
            <div className="flex-1 p-3 overflow-y-auto space-y-2 text-xs">
              {messages.length === 0 ? (
                <div className="text-center py-8 text-zinc-500 italic text-[11px]">
                  {tr('Nenhuma mensagem ainda. Envie uma mensagem no chat!', 'No messages yet. Send a message in chat!', 'Aún no hay mensajes. ¡Envía un mensaje!', 'Aucun message. Envoyez un message dans le chat !')}
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.isSelf ? 'items-end' : 'items-start'}`}
                  >
                    <span className="text-[10px] text-zinc-400 mb-0.5">
                      {m.sender_name} • {m.timestamp}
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
                ))
              )}
              {isSimThinking && simulatedPeerActive && (
                <div className="flex items-center gap-1.5 text-[11px] text-indigo-300 italic px-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>{currentPeer?.username || tr('Parceiro', 'Partner', 'Pareja', 'Partenaire')} {tr('está respondendo...', 'is replying...', 'está respondiendo...', 'répond...')}</span>
                </div>
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Quick Reactions Bar in Chat */}
            <div className="px-3 py-1.5 border-t border-zinc-800 bg-zinc-950/60 flex justify-between">
              {['❤️', '😂', '🔥', '👏', '👋', '🤩'].map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => sendReaction(emoji)}
                  className="hover:scale-125 transition text-base cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>

            {/* Input form */}
            <form onSubmit={handleSendMessage} className="p-3 border-t border-zinc-800 flex gap-2">
              {simulatedPeerActive && (
                <button
                  type="button"
                  disabled={isSimThinking}
                  onClick={toggleSimVoiceRecording}
                  className={`p-2 rounded-xl transition cursor-pointer shrink-0 disabled:opacity-50 ${
                    isSimRecording
                      ? 'bg-red-600 text-white animate-pulse'
                      : 'bg-zinc-800 hover:bg-zinc-700 text-emerald-400'
                  }`}
                  title={isSimRecording ? tr('Parar e enviar voz', 'Stop & send voice', 'Detener y enviar', 'Arrêter et envoyer') : tr('Falar por voz', 'Speak by voice', 'Hablar por voz', 'Parler')}
                  aria-label={isSimRecording ? tr('Parar e enviar voz', 'Stop & send voice') : tr('Falar por voz', 'Speak by voice')}
                >
                  {isSimRecording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
                </button>
              )}
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={isSimRecording ? tr('Gravando sua voz...', 'Recording your voice...', 'Grabando tu voz...', 'Enregistrement vocal...') : tr('Digite uma mensagem...', 'Type a message...', 'Escribe un mensaje...', 'Écrivez un message...')}
                className="flex-1 min-w-0 px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={!inputText.trim() || (simulatedPeerActive && isSimThinking)}
                className="p-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl transition cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Mobile-Only Fixed Footer Control Bar (30% transparent red background, icon-only camera & audio) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-red-600/30 backdrop-blur-md border-t border-red-400/40 px-2.5 py-2.5 shadow-2xl">
        <div className="max-w-md mx-auto flex items-center justify-between gap-2">
          {/* Start / Searching / Next Roulette Action */}
          {rouletteState === 'idle' ? (
            <button
              type="button"
              onClick={() => startSearching()}
              className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold rounded-xl shadow-md transition flex items-center justify-center gap-1.5 text-xs cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span className="truncate">{tr('Iniciar Roleta', 'Start Roulette', 'Iniciar Ruleta', 'Démarrer Roulette')}</span>
            </button>
          ) : rouletteState === 'searching' ? (
            <button
              type="button"
              onClick={stopSearching}
              className="flex-1 py-2.5 px-3 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl shadow-md transition flex items-center justify-center gap-1.5 text-xs cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
              <span className="truncate">{tr('Buscando...', 'Searching...', 'Buscando...', 'Recherche...')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleNextUser}
              className="flex-1 py-2.5 px-3 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-bold rounded-xl shadow-md transition flex items-center justify-center gap-1.5 text-xs cursor-pointer"
            >
              <SkipForward className="w-4 h-4 shrink-0" />
              <span className="truncate">{tr('Próximo', 'Next', 'Siguiente', 'Suivant')}</span>
            </button>
          )}

          {/* Camera Toggle Command (icon only) */}
          <button
            type="button"
            onClick={toggleVideo}
            className={`p-2.5 rounded-xl transition flex items-center justify-center border cursor-pointer shrink-0 ${
              isVideoDisabled
                ? 'bg-zinc-950/80 text-red-300 border-red-400/50'
                : 'bg-black/40 text-white border-white/25 hover:bg-black/60'
            }`}
            title={isVideoDisabled ? tr('Ligar câmera', 'Turn camera on', 'Encender cámara', 'Allumer caméra') : tr('Desligar câmera', 'Turn camera off', 'Apagar cámara', 'Éteindre caméra')}
            aria-label={isVideoDisabled ? tr('Ligar câmera', 'Turn camera on') : tr('Desligar câmera', 'Turn camera off')}
          >
            {isVideoDisabled ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
          </button>

          {/* Audio Toggle Command (icon only) */}
          <button
            type="button"
            onClick={toggleMic}
            className={`p-2.5 rounded-xl transition flex items-center justify-center border cursor-pointer shrink-0 ${
              isMicMuted
                ? 'bg-zinc-950/80 text-red-300 border-red-400/50'
                : 'bg-black/40 text-white border-white/25 hover:bg-black/60'
            }`}
            title={isMicMuted ? tr('Ativar microfone', 'Unmute mic', 'Activar micrófono', 'Activer micro') : tr('Silenciar microfone', 'Mute mic', 'Silenciar micrófono', 'Couper micro')}
            aria-label={isMicMuted ? tr('Ativar microfone', 'Unmute mic') : tr('Silenciar microfone', 'Mute mic')}
          >
            {isMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          {/* Disconnect Button */}
          <button
            type="button"
            disabled={rouletteState === 'idle'}
            onClick={() => {
              if (rouletteState === 'searching') stopSearching();
              else handleDisconnect();
            }}
            className="px-3 py-2.5 bg-red-700 hover:bg-red-600 disabled:bg-black/30 disabled:text-white/45 text-white font-bold rounded-xl border border-white/20 disabled:border-white/10 transition flex items-center justify-center gap-1 text-xs cursor-pointer disabled:cursor-not-allowed shrink-0"
            title={tr('Desconectar', 'Disconnect', 'Desconectar', 'Déconnecter')}
          >
            <Square className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>{tr('Desconectar', 'Disconnect', 'Desconectar', 'Quitter')}</span>
          </button>
        </div>
      </div>

      {/* Floating Bottom Control Dock (Desktop) */}
      <div className="hidden md:block bg-zinc-950/95 backdrop-blur-md border-t border-zinc-800 px-4 py-3 z-30 shrink-0">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          {/* Left Quick Reactions */}
          <div className="hidden sm:flex items-center gap-1 bg-zinc-900 border border-zinc-800 p-1 rounded-xl">
            {['👋', '❤️', '😂', '🔥', '👏'].map((emoji) => (
              <button
                key={emoji}
                onClick={() => sendReaction(emoji)}
                className="w-8 h-8 flex items-center justify-center hover:bg-zinc-800 rounded-lg text-base transition transform active:scale-125 cursor-pointer"
                title={`${tr('Reagir', 'React', 'Reaccionar', 'Réagir')} ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>

          {/* Center Main Actions */}
          <div className="flex items-center gap-2 sm:gap-3 mx-auto">
            {rouletteState === 'idle' ? (
              <button
                onClick={() => startSearching()}
                className="px-6 py-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold rounded-2xl shadow-lg shadow-emerald-600/30 transition flex items-center gap-2 text-xs sm:text-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{tr('Iniciar Roleta', 'Start Roulette', 'Iniciar Ruleta', 'Démarrer Roulette')}</span>
              </button>
            ) : rouletteState === 'searching' ? (
              <button
                onClick={stopSearching}
                className="px-6 py-3 bg-zinc-800 hover:bg-zinc-700 text-red-400 font-bold rounded-2xl transition flex items-center gap-2 text-xs sm:text-sm border border-zinc-700 cursor-pointer"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>{tr('Cancelar Busca', 'Cancel Search', 'Cancelar Búsqueda', 'Annuler')}</span>
              </button>
            ) : (
              <>
                <button
                  onClick={handleNextUser}
                  className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-bold rounded-2xl shadow-lg shadow-indigo-600/30 transition flex items-center gap-2 text-xs sm:text-sm transform hover:scale-105 active:scale-95 cursor-pointer"
                  title={tr('Pular para o próximo usuário imediatamente', 'Skip to next user immediately', 'Pasar al siguiente usuario', 'Passer à l’utilisateur suivant')}
                >
                  <SkipForward className="w-4 h-4" />
                  <span>{tr('Próximo Parceiro', 'Next Partner', 'Siguiente Pareja', 'Partenaire Suivant')}</span>
                </button>

                <button
                  onClick={handleDisconnect}
                  className="px-4 py-3 bg-red-600 hover:bg-red-500 active:bg-red-700 text-white font-bold rounded-2xl shadow-lg shadow-red-600/30 transition flex items-center gap-2 text-xs sm:text-sm cursor-pointer"
                  title={tr('Encerrar conexão', 'End connection', 'Terminar conexión', 'Terminer la connexion')}
                >
                  <Square className="w-4 h-4 fill-current" />
                  <span className="hidden sm:inline">{tr('Desconectar', 'Disconnect', 'Desconectar', 'Déconnecter')}</span>
                </button>
              </>
            )}

            {/* Media Toggles */}
            <div className="flex items-center gap-1.5 bg-zinc-900 border border-zinc-800 p-1 rounded-2xl">
              <button
                onClick={toggleMic}
                className={`p-2.5 rounded-xl transition cursor-pointer ${
                  isMicMuted
                    ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                    : 'text-zinc-300 hover:bg-zinc-800'
                }`}
                title={isMicMuted ? tr('Ativar microfone', 'Unmute mic', 'Activar micrófono', 'Activer micro') : tr('Silenciar microfone', 'Mute mic', 'Silenciar micrófono', 'Couper micro')}
              >
                {isMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <button
                onClick={toggleVideo}
                className={`p-2.5 rounded-xl transition cursor-pointer ${
                  isVideoDisabled
                    ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                    : 'text-zinc-300 hover:bg-zinc-800'
                }`}
                title={isVideoDisabled ? tr('Ligar câmera', 'Turn camera on', 'Encender cámara', 'Allumer caméra') : tr('Desligar câmera', 'Turn camera off', 'Apagar cámara', 'Éteindre caméra')}
              >
                {isVideoDisabled ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
              </button>

              <button
                onClick={() => setIsChatOpen(!isChatOpen)}
                className={`relative p-2.5 rounded-xl transition cursor-pointer ${
                  isChatOpen
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-300 hover:bg-zinc-800'
                }`}
                title={tr('Abrir Chat de Texto', 'Open Text Chat', 'Abrir Chat de Texto', 'Ouvrir le Chat')}
              >
                <MessageSquare className="w-4 h-4" />
                {messages.length > 0 && !isChatOpen && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
                )}
              </button>
            </div>
          </div>

          {/* Right Social Share Invite Links */}
          <div className="relative flex items-center gap-1 bg-zinc-900 border border-zinc-800 p-1 rounded-xl shrink-0">
            {inviteCopied && (
              <div className="absolute -top-9 right-0 whitespace-nowrap px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold shadow-lg pointer-events-none">
                {tr('Convite copiado!', 'Invite copied!', '¡Invitación copiada!', 'Invitation copiée !')}
              </div>
            )}
            <span className="hidden lg:inline text-[11px] font-semibold text-zinc-400 pl-2 pr-1">
              {tr('Convidar:', 'Invite:', 'Invitar:', 'Inviter :')}
            </span>

            {/* WhatsApp */}
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`${shareInviteMessage} ${shareInviteUrl}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              title={tr('Convidar via WhatsApp', 'Invite via WhatsApp', 'Invitar por WhatsApp', 'Inviter via WhatsApp')}
              aria-label={tr('Convidar via WhatsApp', 'Invite via WhatsApp')}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-zinc-800 text-[#25D366] transition transform active:scale-110"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.47 0 .12 5.35.12 11.94c0 2.1.55 4.16 1.6 5.97L0 24l6.26-1.64a11.9 11.9 0 0 0 5.8 1.48h.01c6.58 0 11.93-5.35 11.93-11.94 0-3.19-1.24-6.19-3.48-8.42Zm-8.46 18.34h-.01a9.89 9.89 0 0 1-5.04-1.38l-.36-.21-3.72.98.99-3.62-.24-.37a9.9 9.9 0 0 1-1.52-5.28c0-5.46 4.44-9.9 9.91-9.9 2.65 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7c0 5.47-4.45 9.88-9.91 9.88Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.41.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35Z" />
              </svg>
            </a>

            {/* Instagram */}
            <a
              href="https://www.instagram.com/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleCopySocialInvite}
              title={tr('Convidar via Instagram (copia o link)', 'Invite via Instagram (copies link)', 'Invitar por Instagram (copia enlace)', 'Inviter via Instagram (copie le lien)')}
              aria-label={tr('Convidar via Instagram (copia o link)', 'Invite via Instagram (copies link)')}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-zinc-800 text-[#E4405F] transition transform active:scale-110"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.8A3.95 3.95 0 0 0 3.8 7.75v8.5a3.95 3.95 0 0 0 3.95 3.95h8.5a3.95 3.95 0 0 0 3.95-3.95v-8.5a3.95 3.95 0 0 0-3.95-3.95h-8.5Zm9.65 1.45a1.15 1.15 0 1 1 0 2.3 1.15 1.15 0 0 1 0-2.3ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z" />
              </svg>
            </a>

            {/* Facebook */}
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareInviteUrl)}&quote=${encodeURIComponent(shareInviteMessage)}`}
              target="_blank"
              rel="noopener noreferrer"
              title={tr('Convidar via Facebook', 'Invite via Facebook', 'Invitar por Facebook', 'Inviter via Facebook')}
              aria-label={tr('Convidar via Facebook', 'Invite via Facebook')}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-zinc-800 text-[#1877F2] transition transform active:scale-110"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073Z" />
              </svg>
            </a>

            {/* TikTok */}
            <a
              href="https://www.tiktok.com/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleCopySocialInvite}
              title={tr('Convidar via TikTok (copia o link)', 'Invite via TikTok (copies link)', 'Invitar por TikTok (copia enlace)', 'Inviter via TikTok (copie le lien)')}
              aria-label={tr('Convidar via TikTok (copia o link)', 'Invite via TikTok (copies link)')}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-zinc-800 text-zinc-100 transition transform active:scale-110"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.34 0 .66.06.96.16V9.01a6.33 6.33 0 0 0-.96-.08 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.02-.07Z" />
              </svg>
            </a>

            {/* X (Twitter) */}
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareInviteMessage)}&url=${encodeURIComponent(shareInviteUrl)}`}
              target="_blank"
              rel="noopener noreferrer"
              title={tr('Convidar via X', 'Invite via X', 'Invitar por X', 'Inviter via X')}
              aria-label={tr('Convidar via X', 'Invite via X')}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-zinc-800 text-zinc-100 transition transform active:scale-110"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

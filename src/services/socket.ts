import { io, Socket } from 'socket.io-client';
import Peer, { DataConnection } from 'peerjs';
import { localDb } from './localDatabase.ts';

export interface UnifiedSocket {
  readonly id: string | undefined;
  readonly connected: boolean;
  on: (event: string, cb: (...args: any[]) => void) => UnifiedSocket;
  off: (event: string, cb?: (...args: any[]) => void) => UnifiedSocket;
  once: (event: string, cb: (...args: any[]) => void) => UnifiedSocket;
  emit: (event: string, ...args: any[]) => UnifiedSocket;
}

interface PendingCallMeta {
  callId: string;
  targetPeerId?: string;
  callerPeerId?: string;
  callerUser?: any;
  targetUser?: any;
  callType: 'video' | 'audio';
  roomId?: string;
  timeoutTimer?: ReturnType<typeof setTimeout>;
}

const P2P_EARLY_EVENTS = new Set([
  'call:accepted',
  'call:joined_group',
  'room:peer_joined',
  'webrtc:offer',
  'webrtc:answer',
  'webrtc:ice_candidate',
  'chat:message',
  'call:teacher_payment_overlay',
  'call:teacher_bank_details',
]);

class SocketService {
  private realSocket: Socket | null = null;
  private proxySocket: UnifiedSocket | null = null;
  private currentUser: {
    id: string;
    username: string;
    unique_code: string;
    avatar?: string;
    country?: string;
  } | null = null;
  private activeRoomId: string | null = null;
  private broadcastChannel: BroadcastChannel | null = null;
  public isConnected = false;
  private channelListeners = new Map<string, Set<Function>>();
  private eventListeners = new Map<string, Set<Function>>();
  private keepAliveInterval: ReturnType<typeof setInterval> | null = null;
  private isDirectCallActive = false;
  private earlyEvents: { event: string; payload: any; ts: number }[] = [];

  private backendOrigin: string = '';
  private transportMode: 'probing' | 'socketio' | 'p2p' = 'probing';
  private probePromise: Promise<'socketio' | 'p2p'> | null = null;
  private pendingQueuedEmits: { event: string; args: any[] }[] = [];
  private apiAvailable = true;

  // PeerJS P2P signaling fallback state (used when host is static / serverless without Socket.IO)
  private p2pPeer: Peer | null = null;
  private p2pPeerId: string = '';
  private p2pConnected = false;
  private p2pOpenPromise: Promise<string | null> | null = null;
  private p2pConns = new Map<string, DataConnection>();
  private p2pPendingPackets = new Map<string, { event: string; payload: any }[]>();
  private p2pCalls = new Map<string, PendingCallMeta>();
  private p2pRooms = new Map<string, Set<string>>();

  constructor() {
    this.backendOrigin = this.resolveBackendOrigin();
  }

  private resolveBackendOrigin(): string {
    if (typeof window === 'undefined') return '';
    try {
      const params = new URLSearchParams(window.location.search);
      const queryBackend = params.get('backend');
      if (queryBackend && /^https?:\/\//i.test(queryBackend)) {
        const clean = queryBackend.replace(/\/+$/, '');
        localStorage.setItem('cr_backend_url', clean);
        return clean;
      }
      const savedBackend = localStorage.getItem('cr_backend_url');
      if (savedBackend && /^https?:\/\//i.test(savedBackend)) {
        return savedBackend.replace(/\/+$/, '');
      }
    } catch {
      // ignore storage/search errors
    }
    const envBackend = (import.meta as any).env?.VITE_BACKEND_URL;
    if (envBackend && typeof envBackend === 'string' && /^https?:\/\//i.test(envBackend)) {
      return envBackend.replace(/\/+$/, '');
    }
    return window.location.origin;
  }

  public getBackendOrigin(): string {
    if (!this.backendOrigin) {
      this.backendOrigin = this.resolveBackendOrigin();
    }
    return this.backendOrigin;
  }

  public apiUrl(path: string): string {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const origin = this.getBackendOrigin();
    if (typeof window !== 'undefined' && origin && origin !== window.location.origin) {
      return `${origin}${cleanPath}`;
    }
    return cleanPath;
  }

  public isApiAvailable(): boolean {
    return this.apiAvailable;
  }

  public setApiAvailable(available: boolean) {
    this.apiAvailable = available;
  }

  public isP2PFallbackMode(): boolean {
    return this.transportMode === 'p2p';
  }

  public setDirectCallMounted(mounted: boolean) {
    this.isDirectCallActive = mounted;
  }

  public drainEarlyEvents(): { event: string; payload: any }[] {
    const now = Date.now();
    const valid = this.earlyEvents.filter((item) => now - item.ts < 15000);
    this.earlyEvents = [];
    return valid.map(({ event, payload }) => ({ event, payload }));
  }

  private dispatchLocalEvent(event: string, ...args: any[]) {
    if (P2P_EARLY_EVENTS.has(event) && !this.isDirectCallActive && args.length > 0) {
      this.earlyEvents.push({ event, payload: args[0], ts: Date.now() });
      if (this.earlyEvents.length > 40) {
        this.earlyEvents.shift();
      }
    }
    const set = this.eventListeners.get(event);
    if (!set || set.size === 0) return;
    Array.from(set).forEach((cb) => {
      try {
        cb(...args);
      } catch (err) {
        console.warn(`[SocketProxy] Listener error on "${event}":`, err);
      }
    });
  }

  private createProxySocket(): UnifiedSocket {
    const service = this;
    const proxy: UnifiedSocket = {
      get id() {
        if (service.realSocket?.id) return service.realSocket.id;
        if (service.p2pPeerId) return service.p2pPeerId;
        return undefined;
      },
      get connected() {
        return Boolean(service.realSocket?.connected || service.p2pConnected);
      },
      on(event: string, cb: (...args: any[]) => void) {
        if (!service.eventListeners.has(event)) {
          service.eventListeners.set(event, new Set());
        }
        service.eventListeners.get(event)!.add(cb);
        return proxy;
      },
      off(event: string, cb?: (...args: any[]) => void) {
        if (!cb) {
          service.eventListeners.delete(event);
        } else {
          service.eventListeners.get(event)?.delete(cb);
        }
        return proxy;
      },
      once(event: string, cb: (...args: any[]) => void) {
        const wrapper = (...args: any[]) => {
          proxy.off(event, wrapper);
          cb(...args);
        };
        return proxy.on(event, wrapper);
      },
      emit(event: string, ...args: any[]) {
        service.handleOutgoingEmit(event, args);
        return proxy;
      },
    };
    return proxy;
  }

  public init(): UnifiedSocket {
    if (!this.proxySocket) {
      this.proxySocket = this.createProxySocket();
      this.initBroadcastChannel();
      void this.probeAndInitializeTransport();
    }
    return this.proxySocket;
  }

  public getSocket(): UnifiedSocket {
    if (!this.proxySocket) {
      return this.init();
    }
    return this.proxySocket;
  }

  private async probeAndInitializeTransport(): Promise<'socketio' | 'p2p'> {
    if (this.probePromise) return this.probePromise;

    this.probePromise = (async () => {
      const origin = this.getBackendOrigin();
      let hasSocketServer = false;

      if (typeof window !== 'undefined' && origin) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3500);
          const res = await fetch(
            `${origin}/socket.io/?EIO=4&transport=polling&t=${Date.now()}`,
            { method: 'GET', signal: controller.signal, cache: 'no-store' }
          );
          clearTimeout(timer);

          if (res.ok) {
            const text = await res.text();
            // Real Engine.IO v4 handshake packet begins with `0{"sid":...`
            if (text.startsWith('0{') || /^\d+:0\{/.test(text)) {
              hasSocketServer = true;
            }
          } else if (res.status === 404) {
            hasSocketServer = false;
          }
        } catch {
          hasSocketServer = false;
        }
      }

      if (hasSocketServer) {
        this.transportMode = 'socketio';
        this.connectRealSocketIO(origin);
        return 'socketio';
      }

      // Host has no Engine.IO server (static hosting or Vercel serverless) -> use PeerJS P2P without spamming WSS 404s
      this.transportMode = 'p2p';
      console.info(
        '[SocketService] Socket.IO server unavailable on this host; activating P2P direct-call signaling bridge.'
      );
      await this.ensurePeerJS();
      this.flushQueuedEmits();
      return 'p2p';
    })();

    return this.probePromise;
  }

  private connectRealSocketIO(origin: string) {
    // Use HTTP polling first so proxies without WebSocket Upgrade headers still connect cleanly,
    // and silently stay on polling if WebSocket upgrade is rejected.
    const sock = io(origin, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 4000,
      timeout: 10000,
      transports: ['polling', 'websocket'],
    });
    this.realSocket = sock;

    sock.on('connect', () => {
      this.isConnected = true;
      console.log('[SocketClient] Connected with id:', sock.id);
      if (this.currentUser) {
        this.identify(this.currentUser);
      }
      this.startKeepAlive();
      this.flushQueuedEmits();
      this.dispatchLocalEvent('connect');
    });

    sock.on('disconnect', (reason) => {
      this.isConnected = false;
      console.log('[SocketClient] Disconnected:', reason);
      this.dispatchLocalEvent('disconnect', reason);
    });

    sock.on('connect_error', () => {
      this.isConnected = false;
    });

    sock.onAny((event: string, ...args: any[]) => {
      this.dispatchLocalEvent(event, ...args);
    });
  }

  private flushQueuedEmits() {
    if (this.pendingQueuedEmits.length === 0) return;
    const queued = [...this.pendingQueuedEmits];
    this.pendingQueuedEmits = [];
    for (const item of queued) {
      this.handleOutgoingEmit(item.event, item.args);
    }
  }

  private handleOutgoingEmit(event: string, args: any[]) {
    if (this.transportMode === 'probing') {
      if (event !== 'connection:keepalive') {
        this.pendingQueuedEmits.push({ event, args });
        if (this.pendingQueuedEmits.length > 50) {
          this.pendingQueuedEmits.shift();
        }
      }
      return;
    }

    if (this.transportMode === 'socketio' && this.realSocket) {
      this.realSocket.emit(event, ...args);
      return;
    }

    if (this.transportMode === 'p2p') {
      void this.emitViaP2P(event, args[0]);
    }
  }

  // --- PEERJS P2P SIGNALING BRIDGE (STATIC / VERCEL COMPATIBLE) ---

  private normalizeCode(raw: string): string {
    const clean = String(raw || '').trim().toUpperCase();
    if (!clean) return '';
    if (/^\d{4,}$/.test(clean)) return `#CR-${clean}`;
    if (clean.startsWith('CR-')) return `#${clean}`;
    return clean.startsWith('#') ? clean : `#${clean}`;
  }

  private getHostNamespace(): string {
    if (typeof window === 'undefined') return 'local';
    return (
      window.location.host
        .replace(/^www\./i, '')
        .replace(/[^a-zA-Z0-9]/g, '_')
        .slice(0, 24) || 'local'
    );
  }

  private makePeerId(uniqueCode: string): string {
    const normalized = this.normalizeCode(uniqueCode);
    const sanitized = normalized.replace(/[^A-Z0-9]/g, '_').replace(/^_+/, '');
    return `crp2p_${this.getHostNamespace()}_${sanitized}`;
  }

  private async ensurePeerJS(forceReopen = false): Promise<string | null> {
    if (typeof window === 'undefined') return null;

    const desiredBaseId = this.currentUser?.unique_code
      ? this.makePeerId(this.currentUser.unique_code)
      : `crp2p_${this.getHostNamespace()}_guest_${Math.random().toString(36).slice(2, 7)}`;

    if (!forceReopen && this.p2pPeer && !this.p2pPeer.destroyed) {
      if (this.p2pConnected && (this.p2pPeerId === desiredBaseId || !this.currentUser?.unique_code)) {
        return this.p2pPeerId;
      }
      if (this.p2pOpenPromise && !this.currentUser?.unique_code) {
        return this.p2pOpenPromise;
      }
    }

    // Tear down old Peer instance if switching identity
    if (this.p2pPeer) {
      try {
        this.p2pPeer.destroy();
      } catch {
        // ignore
      }
      this.p2pPeer = null;
      this.p2pPeerId = '';
      this.p2pConnected = false;
      this.p2pOpenPromise = null;
      this.p2pConns.clear();
    }

    this.p2pOpenPromise = this.openPeerInstance(desiredBaseId, true);
    return this.p2pOpenPromise;
  }

  private openPeerInstance(peerId: string, allowTabFallback: boolean): Promise<string | null> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (id: string | null) => {
        if (!settled) {
          settled = true;
          resolve(id);
        }
      };

      try {
        const peer = new Peer(peerId, {
          debug: 0,
        });
        this.p2pPeer = peer;

        const openTimeout = setTimeout(() => {
          finish(this.p2pPeerId || null);
        }, 7000);

        peer.on('open', (id) => {
          clearTimeout(openTimeout);
          this.p2pPeerId = id;
          this.p2pConnected = true;
          this.isConnected = true;
          this.dispatchLocalEvent('connect');
          this.dispatchLocalEvent('auth:identified', { success: true, socketId: id });
          finish(id);
        });

        peer.on('connection', (conn) => {
          this.attachDataConnection(conn);
        });

        peer.on('disconnected', () => {
          this.p2pConnected = false;
          this.isConnected = false;
          if (!peer.destroyed) {
            try {
              peer.reconnect();
            } catch {
              // ignore
            }
          }
        });

        peer.on('error', (err: any) => {
          const errType = err?.type || '';
          if (errType === 'unavailable-id' && allowTabFallback) {
            clearTimeout(openTimeout);
            try {
              peer.destroy();
            } catch {
              // ignore
            }
            const fallbackId = `${peerId}_tab_${Math.random().toString(36).slice(2, 6)}`;
            this.openPeerInstance(fallbackId, false).then(finish);
            return;
          }

          if (errType === 'peer-unavailable') {
            const msg = String(err?.message || '');
            for (const [callId, meta] of this.p2pCalls.entries()) {
              if (meta.targetPeerId && msg.includes(meta.targetPeerId)) {
                this.markP2PCallTargetOffline(callId, meta);
              }
            }
            return;
          }

          console.warn('[P2PSignaling] PeerJS notice:', errType || err?.message || err);
        });
      } catch (err) {
        console.warn('[P2PSignaling] Failed to initialize PeerJS:', err);
        finish(null);
      }
    });
  }

  private markP2PCallTargetOffline(callId: string, meta: PendingCallMeta) {
    if (!meta.targetUser) return;
    this.dispatchLocalEvent('call:ringing', {
      callId,
      isOffline: true,
      targetUser: meta.targetUser,
    });
  }

  private attachDataConnection(conn: DataConnection) {
    const existing = this.p2pConns.get(conn.peer);
    if (!existing || !existing.open) {
      this.p2pConns.set(conn.peer, conn);
    }

    const flushPending = () => {
      this.p2pConns.set(conn.peer, conn);
      const queued = this.p2pPendingPackets.get(conn.peer);
      if (queued && queued.length > 0) {
        this.p2pPendingPackets.delete(conn.peer);
        for (const pkt of queued) {
          try {
            conn.send(pkt);
          } catch {
            // ignore send error
          }
        }
      }
    };

    if (conn.open) {
      flushPending();
    } else {
      conn.once('open', flushPending);
    }

    conn.on('data', (raw: any) => {
      if (!raw || typeof raw !== 'object' || !raw.event) return;
      const { event, payload } = raw;
      this.handleIncomingP2PPacket(conn, event, payload);
    });

    conn.on('close', () => {
      if (this.p2pConns.get(conn.peer) === conn) {
        this.p2pConns.delete(conn.peer);
      }
    });

    conn.on('error', () => {
      if (this.p2pConns.get(conn.peer) === conn) {
        this.p2pConns.delete(conn.peer);
      }
    });
  }

  private handleIncomingP2PPacket(conn: DataConnection, event: string, payload: any) {
    if (event === 'call:incoming' && payload?.callId) {
      this.p2pCalls.set(payload.callId, {
        callId: payload.callId,
        callerPeerId: conn.peer,
        callerUser: payload.caller,
        callType: payload.callType || 'video',
      });
      this.dispatchLocalEvent('call:incoming', {
        ...payload,
        callerSocketId: conn.peer,
      });
      return;
    }

    if (event === 'call:accepted' && payload?.callId) {
      const existing = this.p2pCalls.get(payload.callId);
      if (existing?.timeoutTimer) clearTimeout(existing.timeoutTimer);
      if (payload.roomId) {
        const roomSet = this.p2pRooms.get(payload.roomId) || new Set<string>();
        roomSet.add(conn.peer);
        this.p2pRooms.set(payload.roomId, roomSet);
      }
      this.dispatchLocalEvent('call:accepted', {
        ...payload,
        peerSocketId: conn.peer,
      });
      return;
    }

    if ((event === 'call:rejected' || event === 'call:ended') && payload?.callId) {
      const existing = this.p2pCalls.get(payload.callId);
      if (existing?.timeoutTimer) clearTimeout(existing.timeoutTimer);
      this.p2pCalls.delete(payload.callId);
      this.dispatchLocalEvent(event, payload);
      return;
    }

    if (event === 'webrtc:offer' || event === 'webrtc:answer' || event === 'webrtc:ice_candidate') {
      this.dispatchLocalEvent(event, {
        ...payload,
        fromSocketId: conn.peer,
      });
      return;
    }

    if (event === 'room:media_state') {
      this.dispatchLocalEvent(event, {
        ...payload,
        socketId: conn.peer,
      });
      return;
    }

    this.dispatchLocalEvent(event, payload);
  }

  private getTargetPeerIds(payload: any): string[] {
    const targets = new Set<string>();
    if (payload?.toSocketId && typeof payload.toSocketId === 'string') {
      targets.add(payload.toSocketId);
    }
    if (payload?.targetSocketId && typeof payload.targetSocketId === 'string') {
      targets.add(payload.targetSocketId);
    }
    if (payload?.roomId && this.p2pRooms.has(payload.roomId)) {
      this.p2pRooms.get(payload.roomId)!.forEach((id) => targets.add(id));
    }
    if (payload?.callId && this.p2pCalls.has(payload.callId)) {
      const callMeta = this.p2pCalls.get(payload.callId)!;
      if (callMeta.targetPeerId) targets.add(callMeta.targetPeerId);
      if (callMeta.callerPeerId) targets.add(callMeta.callerPeerId);
    }
    return Array.from(targets);
  }

  private sendToP2PPeer(peerId: string, event: string, payload: any) {
    const conn = this.p2pConns.get(peerId);
    if (conn && conn.open) {
      try {
        conn.send({ event, payload });
        return true;
      } catch {
        return false;
      }
    }
    if (conn && !conn.open) {
      const queued = this.p2pPendingPackets.get(peerId) || [];
      queued.push({ event, payload });
      if (queued.length > 100) queued.shift();
      this.p2pPendingPackets.set(peerId, queued);
      return true;
    }
    if (this.p2pPeer && !this.p2pPeer.destroyed && peerId) {
      try {
        const newConn = this.p2pPeer.connect(peerId, { reliable: true });
        this.attachDataConnection(newConn);
        const queued = this.p2pPendingPackets.get(peerId) || [];
        queued.push({ event, payload });
        if (queued.length > 100) queued.shift();
        this.p2pPendingPackets.set(peerId, queued);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  private async emitViaP2P(event: string, payload: any) {
    if (event === 'auth:identify') {
      await this.ensurePeerJS(true);
      return;
    }

    if (event === 'auth:logout') {
      if (this.p2pPeer) {
        try {
          this.p2pPeer.destroy();
        } catch {
          // ignore
        }
      }
      this.p2pPeer = null;
      this.p2pPeerId = '';
      this.p2pConnected = false;
      this.isConnected = false;
      this.p2pConns.clear();
      this.p2pPendingPackets.clear();
      this.p2pCalls.clear();
      this.p2pRooms.clear();
      return;
    }

    if (event === 'presence:request_online_list') {
      const myCode = this.currentUser?.unique_code?.toUpperCase() || '';
      const users = localDb
        .getUsers()
        .filter((u) => u.unique_code.toUpperCase() !== myCode && u.status !== 'banned')
        .map((u) => ({
          id: u.id,
          username: u.username,
          unique_code: u.unique_code,
          country: u.country,
          region: u.region,
          gender: u.gender,
          access_package: u.access_package,
          avatar: u.avatar,
        }));
      this.dispatchLocalEvent('presence:online_list', users);
      return;
    }

    if (event === 'call:dial') {
      const myId = await this.ensurePeerJS();
      const cleanCode = this.normalizeCode(payload?.targetCode || '');
      if (!cleanCode) {
        this.dispatchLocalEvent('call:error', { message: 'Código de usuário inválido.' });
        return;
      }

      const localTarget = localDb.getUserByCode(cleanCode);
      const targetUser = localTarget || {
        id: cleanCode,
        username: `Usuário ${cleanCode}`,
        unique_code: cleanCode,
      };

      const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const targetPeerId = this.makePeerId(cleanCode);
      const callType: 'video' | 'audio' = payload?.callType || 'video';
      const callerInfo = payload?.callerInfo || this.currentUser || {
        id: myId || 'local',
        username: 'Usuário',
        unique_code: '',
      };

      const timeoutTimer = setTimeout(() => {
        const active = this.p2pCalls.get(callId);
        if (!active) return;
        this.p2pCalls.delete(callId);
        this.sendToP2PPeer(targetPeerId, 'call:ended', {
          callId,
          reason: 'Chamada perdida.',
        });
        this.dispatchLocalEvent('call:rejected', {
          callId,
          reason: `${targetUser.username} (${cleanCode}) não atendeu ou está offline no momento.`,
        });
      }, 30000);

      const meta: PendingCallMeta = {
        callId,
        targetPeerId,
        callerUser: callerInfo,
        targetUser,
        callType,
        timeoutTimer,
      };
      this.p2pCalls.set(callId, meta);

      // Immediate local ringing feedback
      this.dispatchLocalEvent('call:ringing', {
        callId,
        isOffline: false,
        targetUser,
      });

      if (this.p2pPeer && !this.p2pPeer.destroyed) {
        try {
          const existingConn = this.p2pConns.get(targetPeerId);
          const conn =
            existingConn && existingConn.open
              ? existingConn
              : this.p2pPeer.connect(targetPeerId, { reliable: true });

          if (!existingConn || existingConn !== conn) {
            this.attachDataConnection(conn);
          }

          const sendDialPacket = () => {
            try {
              conn.send({
                event: 'call:incoming',
                payload: {
                  callId,
                  callerSocketId: myId || this.p2pPeerId,
                  caller: callerInfo,
                  callType,
                },
              });
            } catch {
              // ignore send error
            }
          };

          if (conn.open) {
            sendDialPacket();
          } else {
            const connectCheck = setTimeout(() => {
              if (!conn.open && this.p2pCalls.has(callId)) {
                this.markP2PCallTargetOffline(callId, meta);
              }
            }, 5000);
            conn.once('open', () => {
              clearTimeout(connectCheck);
              if (this.p2pCalls.has(callId)) {
                this.dispatchLocalEvent('call:ringing', {
                  callId,
                  isOffline: false,
                  targetUser,
                });
                sendDialPacket();
              }
            });
          }
        } catch {
          this.markP2PCallTargetOffline(callId, meta);
        }
      }

      // Same-browser tab fallback
      this.broadcastLocal('call:incoming_broadcast', {
        targetCode: cleanCode,
        callId,
        callerSocketId: myId || this.p2pPeerId || 'local_tab',
        caller: callerInfo,
        callType,
      });
      return;
    }

    if (event === 'call:accept' && payload?.callId) {
      const meta = this.p2pCalls.get(payload.callId);
      if (meta?.timeoutTimer) clearTimeout(meta.timeoutTimer);
      const callerPeerId = payload.callerSocketId || meta?.callerPeerId || '';
      const roomId = `direct_room_${payload.callId}`;
      const callType = meta?.callType || 'video';
      const myPeerId = this.p2pPeerId || (await this.ensurePeerJS()) || 'local_tab';

      if (callerPeerId) {
        const roomSet = this.p2pRooms.get(roomId) || new Set<string>();
        roomSet.add(callerPeerId);
        this.p2pRooms.set(roomId, roomSet);

        const selfProfile = this.currentUser
          ? {
              id: this.currentUser.id,
              username: this.currentUser.username,
              unique_code: this.currentUser.unique_code,
              avatar: this.currentUser.avatar,
              country: this.currentUser.country,
            }
          : { id: myPeerId, username: 'Usuário', unique_code: '' };

        const sent = this.sendToP2PPeer(callerPeerId, 'call:accepted', {
          callId: payload.callId,
          roomId,
          peerSocketId: myPeerId,
          isInitiator: true,
          isHost: true,
          callType,
          isClientWidget: false,
          peer: selfProfile,
        });

        if (!sent && this.p2pPeer && !this.p2pPeer.destroyed) {
          const conn = this.p2pPeer.connect(callerPeerId, { reliable: true });
          this.attachDataConnection(conn);
          conn.once('open', () => {
            conn.send({
              event: 'call:accepted',
              payload: {
                callId: payload.callId,
                roomId,
                peerSocketId: myPeerId,
                isInitiator: true,
                isHost: true,
                callType,
                isClientWidget: false,
                peer: selfProfile,
              },
            });
          });
        }
      }

      this.dispatchLocalEvent('call:accepted', {
        callId: payload.callId,
        roomId,
        peerSocketId: callerPeerId,
        isInitiator: false,
        isHost: false,
        callType,
        isClientWidget: false,
        peer: meta?.callerUser || {
          id: callerPeerId,
          username: 'Participante',
          unique_code: '',
        },
      });
      return;
    }

    if (event === 'call:reject' && payload?.callId) {
      const meta = this.p2pCalls.get(payload.callId);
      if (meta?.timeoutTimer) clearTimeout(meta.timeoutTimer);
      this.p2pCalls.delete(payload.callId);
      const target = payload.callerSocketId || meta?.callerPeerId;
      if (target) {
        this.sendToP2PPeer(target, 'call:rejected', {
          callId: payload.callId,
          reason: payload.reason || 'Chamada recusada pelo usuário.',
        });
      }
      return;
    }

    if (event === 'call:hangup') {
      const targets = this.getTargetPeerIds(payload);
      if (payload?.callId) {
        const meta = this.p2pCalls.get(payload.callId);
        if (meta?.timeoutTimer) clearTimeout(meta.timeoutTimer);
        this.p2pCalls.delete(payload.callId);
      }
      if (payload?.roomId) {
        this.p2pRooms.delete(payload.roomId);
      }
      targets.forEach((pid) => {
        this.sendToP2PPeer(pid, 'call:ended', {
          callId: payload?.callId,
          reason: 'O parceiro encerrou a chamada.',
        });
      });
      return;
    }

    if (event === 'chat:message') {
      const msg = {
        id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        sender_id: this.p2pPeerId || 'local_tab',
        sender_name: payload?.senderName || this.currentUser?.username || 'Usuário',
        sender_code: payload?.senderCode || this.currentUser?.unique_code || '',
        text: String(payload?.text || ''),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      this.dispatchLocalEvent('chat:message', msg);
      const targets = this.getTargetPeerIds(payload);
      targets.forEach((pid) => this.sendToP2PPeer(pid, 'chat:message', msg));
      return;
    }

    if (
      event === 'webrtc:offer' ||
      event === 'webrtc:answer' ||
      event === 'webrtc:ice_candidate' ||
      event === 'room:media_state' ||
      event === 'call:reaction' ||
      event === 'call:teacher_payment_overlay' ||
      event === 'call:teacher_bank_details'
    ) {
      const targets = this.getTargetPeerIds(payload);
      const enriched = {
        ...payload,
        fromSocketId: this.p2pPeerId,
        socketId: this.p2pPeerId,
      };
      targets.forEach((pid) => this.sendToP2PPeer(pid, event, enriched));
    }
  }

  private startKeepAlive() {
    if (this.keepAliveInterval) clearInterval(this.keepAliveInterval);
    this.keepAliveInterval = setInterval(() => {
      if (this.realSocket && this.realSocket.connected) {
        this.realSocket.emit('connection:keepalive', {
          roomId: this.activeRoomId,
          ts: Date.now(),
        });
      }
    }, 12000);
  }

  private initBroadcastChannel() {
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        this.broadcastChannel = new BroadcastChannel('chatroulette_p2p_channel');
        this.broadcastChannel.onmessage = (event) => {
          const { eventName, payload } = event.data || {};
          if (eventName && this.channelListeners.has(eventName)) {
            this.channelListeners.get(eventName)!.forEach((cb) => {
              try {
                cb(payload);
              } catch (e) {
                console.warn('Error in BroadcastChannel listener:', e);
              }
            });
          }
        };
      }
    } catch {
      // BroadcastChannel not available
    }
  }

  public setActiveRoomId(roomId: string | null) {
    this.activeRoomId = roomId;
  }

  public getActiveRoomId(): string | null {
    return this.activeRoomId;
  }

  public identify(user: {
    id: string;
    username: string;
    unique_code: string;
    avatar?: string;
    country?: string;
  }) {
    const normalizedCode = this.normalizeCode(user.unique_code);
    const normalizedUser = { ...user, unique_code: normalizedCode };
    const codeChanged = this.currentUser?.unique_code !== normalizedCode;
    this.currentUser = normalizedUser;

    if (this.transportMode === 'socketio' && this.realSocket && this.realSocket.connected) {
      this.realSocket.emit('auth:identify', {
        userId: normalizedUser.id,
        username: normalizedUser.username,
        unique_code: normalizedCode,
        activeRoomId: this.activeRoomId,
      });
    } else if (this.transportMode === 'p2p' && codeChanged) {
      void this.ensurePeerJS(true);
    }

    this.broadcastLocal('presence:change', {
      userId: normalizedUser.id,
      unique_code: normalizedCode,
      status: 'online',
    });
  }

  public clearIdentity() {
    if (this.currentUser) {
      this.broadcastLocal('presence:change', {
        userId: this.currentUser.id,
        unique_code: this.currentUser.unique_code,
        status: 'offline',
      });
    }
    this.handleOutgoingEmit('auth:logout', []);
    this.currentUser = null;
    this.activeRoomId = null;
  }

  public broadcastLocal(eventName: string, payload: any) {
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage({ eventName, payload });
      } catch {
        // ignore
      }
    }
  }

  public onLocal(eventName: string, callback: Function) {
    if (!this.channelListeners.has(eventName)) {
      this.channelListeners.set(eventName, new Set());
    }
    this.channelListeners.get(eventName)!.add(callback);
  }

  public offLocal(eventName: string, callback: Function) {
    if (this.channelListeners.has(eventName)) {
      this.channelListeners.get(eventName)!.delete(callback);
    }
  }
}

export const socketService = new SocketService();

import type { MultiplayerClient } from '../modes/MultiplayerClient';

/**
 * Lightweight optional Push-to-Talk WebRTC Voice Chat manager (key: U).
 * Strictly opt-in via Settings/Lobby toggle; fails silently when no mic or headless.
 */
export class VoiceChatManager {
  private stream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private audioEls = new Map<string, HTMLAudioElement>();
  private unsub: (() => void) | null = null;
  enabled = false;
  pttActive = false;

  constructor(private readonly mp: MultiplayerClient) {}

  async enable(): Promise<boolean> {
    if (this.enabled) return true;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      return false;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.setTransmit(false);
      this.enabled = true;
      this.unsub = this.mp.on('rtc_signal', (msg) => {
        this.handleSignal(String(msg.fromId ?? ''), msg.signal as Record<string, unknown>);
      });
      return true;
    } catch {
      this.enabled = false;
      return false;
    }
  }

  setTransmit(active: boolean): void {
    this.pttActive = this.enabled && active;
    if (!this.stream) return;
    for (const track of this.stream.getAudioTracks()) {
      track.enabled = this.pttActive;
    }
  }

  async connectToPeers(peerIds: string[]): Promise<void> {
    if (!this.enabled || !this.stream) return;
    for (const id of peerIds) {
      if (id === this.mp.clientId || this.peers.has(id)) continue;
      const pc = this.createPeer(id);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.mp.sendRtcSignal(id, { sdp: pc.localDescription });
    }
  }

  private createPeer(peerId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    if (this.stream) {
      this.stream.getTracks().forEach((t) => pc.addTrack(t, this.stream!));
    }
    pc.onicecandidate = (ev) => {
      if (ev.candidate) this.mp.sendRtcSignal(peerId, { candidate: ev.candidate });
    };
    pc.ontrack = (ev) => {
      let el = this.audioEls.get(peerId);
      if (!el) {
        el = document.createElement('audio');
        el.autoplay = true;
        this.audioEls.set(peerId, el);
      }
      el.srcObject = ev.streams[0];
    };
    this.peers.set(peerId, pc);
    return pc;
  }

  private async handleSignal(fromId: string, signal: Record<string, unknown>): Promise<void> {
    if (!this.enabled || !fromId || !signal) return;
    let pc = this.peers.get(fromId);
    if (!pc) pc = this.createPeer(fromId);
    try {
      if (signal.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp as RTCSessionDescriptionInit));
        if ((signal.sdp as RTCSessionDescriptionInit).type === 'offer') {
          const ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          this.mp.sendRtcSignal(fromId, { sdp: pc.localDescription });
        }
      } else if (signal.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(signal.candidate as RTCIceCandidateInit));
      }
    } catch {
      // Ignore stale ICE / SDP
    }
  }

  disable(): void {
    this.unsub?.();
    this.unsub = null;
    this.peers.forEach((pc) => pc.close());
    this.peers.clear();
    this.audioEls.forEach((el) => { el.srcObject = null; });
    this.audioEls.clear();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.enabled = false;
    this.pttActive = false;
  }
}

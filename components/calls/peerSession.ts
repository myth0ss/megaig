import type { FunctionArgs, FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";

type Payload = FunctionArgs<typeof api.videoCalls.sendSignal>["payload"];
type Signal = FunctionReturnType<typeof api.videoCalls.signals>[number];
type Connection = "connecting" | "connected" | "reconnecting";

export function createPeerSession({ peer, local, remoteStream, role, send, onRemote, onState, onFailure }: {
  peer: RTCPeerConnection;
  local: MediaStream;
  remoteStream?: MediaStream;
  role: "caller" | "callee";
  send: (round: number, payload: Payload) => Promise<unknown>;
  onRemote: (stream: MediaStream) => void;
  onState: (state: Connection) => void;
  onFailure: () => void;
}) {
  let stopped = false;
  let seenSequence = 0;
  let round = 0;
  let publishedRound = 0;
  let remoteRound = 0;
  let lastRequest = -1;
  let outgoingCandidates: { payload: Payload; ufrag?: string | null }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let work = Promise.resolve();

  const fail = () => { if (!stopped) onFailure(); };
  const enqueue = (task: () => Promise<unknown>) => {
    work = work.then(async () => { if (!stopped) await task(); }).catch(fail);
  };

  async function publishDescription(kind: "offer" | "answer", description: RTCSessionDescriptionInit) {
    await peer.setLocalDescription(description);
    if (stopped) return;
    const sdp = peer.localDescription?.sdp ?? description.sdp;
    if (!sdp) throw new Error("Missing WebRTC session description.");
    await send(round, { kind, sdp });
    publishedRound = round;
    const queued = outgoingCandidates;
    outgoingCandidates = [];
    for (const candidate of queued) {
      if (candidate.ufrag && !sdp.includes(`a=ice-ufrag:${candidate.ufrag}`)) continue;
      transmitCandidate(round, candidate.payload);
    }
  }

  async function offer(restart: boolean) {
    if (round >= 4) return fail();
    round++;
    outgoingCandidates = [];
    await publishDescription("offer", await peer.createOffer(restart ? { iceRestart: true } : {}));
  }

  function transmitCandidate(version: number, payload: Payload) {
    enqueue(() => send(version, payload));
  }

  const onCandidate = ({ candidate }: RTCPeerConnectionIceEvent) => {
    if (stopped || !candidate?.candidate || (candidate.sdpMid == null && candidate.sdpMLineIndex == null)) return;
    const payload: Payload = {
      kind: "candidate", candidate: candidate.candidate,
      ...(candidate.sdpMid == null ? {} : { sdpMid: candidate.sdpMid }),
      ...(candidate.sdpMLineIndex == null ? {} : { sdpMLineIndex: candidate.sdpMLineIndex }),
    };
    if (publishedRound !== round || !round) outgoingCandidates.push({ payload, ufrag: candidate.usernameFragment });
    else if (!candidate.usernameFragment || peer.localDescription?.sdp?.includes(`a=ice-ufrag:${candidate.usernameFragment}`)) transmitCandidate(round, payload);
  };

  function scheduleCheck(delay: number) {
    if (timer || stopped) return;
    timer = setTimeout(() => {
      timer = undefined;
      enqueue(async () => {
        if (peer.connectionState === "connected") return;
        if (role === "caller" && peer.signalingState === "stable") await offer(true);
        else if (role === "callee" && round && lastRequest !== round) {
          lastRequest = round;
          await send(round, { kind: "restart" });
        }
        scheduleCheck(12_000);
      });
    }, delay);
  }

  function connectionChanged() {
    if (stopped) return;
    const connection = peer.connectionState;
    const ice = peer.iceConnectionState;
    if (connection === "connected") {
      clearTimeout(timer);
      clearTimeout(timeout);
      timer = timeout = undefined;
      onState("connected");
    } else if (connection === "failed" || connection === "disconnected" || ice === "failed" || ice === "disconnected") {
      onState("reconnecting");
      scheduleCheck(3500);
      timeout ??= setTimeout(fail, 40_000);
    }
  }

  peer.addEventListener("icecandidate", onCandidate);
  peer.addEventListener("track", (event) => {
    if (stopped) return;
    if (remoteStream) {
      for (const track of remoteStream.getTracks()) {
        if (track.kind === event.track.kind && track !== event.track) remoteStream.removeTrack(track);
      }
      remoteStream.addTrack(event.track);
      onRemote(remoteStream);
    } else if (event.streams[0]) onRemote(event.streams[0]);
  });
  peer.addEventListener("connectionstatechange", connectionChanged);
  peer.addEventListener("iceconnectionstatechange", connectionChanged);

  for (const track of local.getTracks()) peer.addTrack(track, local);
  if (role === "caller") enqueue(() => offer(false));
  scheduleCheck(15_000);
  timeout = setTimeout(fail, 45_000);

  return {
    receive(signals: Signal[]) {
      for (const signal of signals) {
        if (signal.sequence <= seenSequence) continue;
        seenSequence = signal.sequence;
        enqueue(async () => {
          const { payload, round: version } = signal;
          if (version < round) return;
          if (payload.kind === "offer" && role === "callee") {
            round = version;
            outgoingCandidates = [];
            await peer.setRemoteDescription({ type: "offer", sdp: payload.sdp });
            remoteRound = version;
            await publishDescription("answer", await peer.createAnswer());
          } else if (payload.kind === "answer" && role === "caller" && version === round) {
            await peer.setRemoteDescription({ type: "answer", sdp: payload.sdp });
            remoteRound = version;
          } else if (payload.kind === "candidate" && version === remoteRound) {
            // An old gathering cycle can finish with a candidate the new description no longer uses.
            await peer.addIceCandidate({ candidate: payload.candidate, sdpMid: payload.sdpMid, sdpMLineIndex: payload.sdpMLineIndex }).catch(() => {});
          } else if (payload.kind === "restart" && role === "caller" && version === round && peer.signalingState === "stable") {
            onState("reconnecting");
            await offer(true);
          }
        });
      }
    },
    close() {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      clearTimeout(timeout);
      peer.close();
      for (const track of local.getTracks()) track.stop();
    },
  };
}

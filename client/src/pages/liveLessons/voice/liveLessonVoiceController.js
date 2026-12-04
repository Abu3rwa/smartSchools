/**
 * Browser side of lesson voice. The teacher's browser holds one peer connection per student;
 * a student's browser holds one connection to the teacher. Only the teacher creates offers. Each
 * connection carries a two-way audio channel from the start, plus a video channel for students
 * whose browser supports it, so turning a microphone or camera on later only swaps the track
 * (replaceTrack) and never renegotiates.
 *
 * Browser APIs are passed in so this file has no React or DOM dependency and can be tested.
 */

export const VOICE_MIC_CONSTRAINTS = Object.freeze({
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
});

// Small and light: a lesson camera must not compete with the voice on a weak connection.
export const CAMERA_CONSTRAINTS = Object.freeze({
  video: {
    width: { ideal: 320 },
    height: { ideal: 240 },
    frameRate: { ideal: 15, max: 15 },
    facingMode: "user",
  },
});
export const VIDEO_MAX_BITRATE = 250000;
export const VIDEO_MAX_FRAMERATE = 15;

// A short network blip often recovers by itself; restart the connection only if it does not.
export const VOICE_DISCONNECT_GRACE_MS = 5000;

// The teacher's browser restarts its side first. A student only asks the teacher after this
// wait, and repeats the request at most this often while the connection stays down.
export const VOICE_STUDENT_RESTART_GRACE_MS = 8000;
export const VOICE_STUDENT_RESTART_RETRY_MS = 12000;

// Speaking lights up above the start level and only clears below the stop level, so a quiet
// moment in the middle of a sentence does not make the indicator flicker.
export const VOICE_SPEAKING_SAMPLE_MS = 200;
export const VOICE_SPEAKING_START_LEVEL = 0.02;
export const VOICE_SPEAKING_STOP_LEVEL = 0.01;

export const createVoicePeerId = (cryptoApi = globalThis.crypto) => {
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const micProblem = (error) => {
  switch (error?.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "blocked";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "not_found";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "in_use";
    default:
      return "failed";
  }
};

// A camera fails for the same reasons a microphone does, so it shares the classification.
export const cameraProblem = micProblem;

const LINK_BY_CONNECTION_STATE = {
  new: "connecting",
  connecting: "connecting",
  connected: "connected",
  disconnected: "reconnecting",
  failed: "reconnecting",
  closed: "disconnected",
};

export const createVoiceController = ({
  role,
  peerId,
  relayOnly = false,
  sendRtc,
  createPeerConnection,
  createMediaStream,
  createAudioElement,
  getUserMedia,
  isSecureContext = true,
  setTimer,
  clearTimer,
  createAudioContext,
  setInterval: setIntervalFn = () => null,
  clearInterval: clearIntervalFn = () => {},
  onUpdate = () => {},
}) => {
  const peers = new Map();
  let iceServers = [];
  let voiceState = null;
  let localTrack = null;
  let micStatus = "off";
  let micMuted = false;
  let localCameraTrack = null;
  let localCameraStream = null;
  let cameraStatus = "off";
  // A rejected setParameters is reported instead of hidden; browsers differ in what they allow.
  let videoEncodingError = null;
  let playbackBlocked = false;
  let closed = false;
  let chain = Promise.resolve();
  // Set when a negotiation step throws; cleared once any connection succeeds.
  let signalFailed = false;

  // One level meter per audible stream ("local" for the mic). Levels are computed in this
  // browser only; nothing is sent over the network.
  const meters = new Map();
  let meterContext = null;
  let meterTimer = null;

  const ensureAudioContext = () => {
    if (!createAudioContext) return null;
    if (!meterContext) {
      try {
        meterContext = createAudioContext() || null;
      } catch {
        meterContext = null;
      }
    }
    if (meterContext?.state === "suspended") {
      try {
        void meterContext.resume?.();
      } catch {
        // Safari only allows a resume inside a tap; the next tap tries again.
      }
    }
    return meterContext;
  };

  const meterLevel = (analyser, buffer) => {
    if (typeof analyser.getFloatTimeDomainData === "function") {
      analyser.getFloatTimeDomainData(buffer);
    } else {
      analyser.getByteTimeDomainData(buffer);
      for (let index = 0; index < buffer.length; index += 1) buffer[index] = (buffer[index] - 128) / 128;
    }
    let sum = 0;
    for (let index = 0; index < buffer.length; index += 1) sum += buffer[index] * buffer[index];
    return Math.sqrt(sum / buffer.length);
  };

  const sampleMeters = () => {
    let changed = false;
    for (const meter of meters.values()) {
      const threshold = meter.speaking ? VOICE_SPEAKING_STOP_LEVEL : VOICE_SPEAKING_START_LEVEL;
      const speaking = meterLevel(meter.analyser, meter.buffer) > threshold;
      if (speaking !== meter.speaking) {
        meter.speaking = speaking;
        changed = true;
      }
    }
    if (changed) update();
  };

  const stopMeterTimer = () => {
    if (meterTimer !== null) clearIntervalFn(meterTimer);
    meterTimer = null;
  };

  const attachMeter = (key, stream) => {
    if (!stream || meters.has(key)) return;
    const context = ensureAudioContext();
    if (!context) return;
    try {
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      meters.set(key, { source, analyser, buffer: new Float32Array(analyser.fftSize), speaking: false });
      if (meterTimer === null) meterTimer = setIntervalFn(sampleMeters, VOICE_SPEAKING_SAMPLE_MS);
    } catch {
      // No Web Audio support: voice still works, only the indicator stays dark.
    }
  };

  const detachMeter = (key) => {
    const meter = meters.get(key);
    if (!meter) return;
    meters.delete(key);
    try {
      meter.source.disconnect?.();
    } catch {
      // Already disconnected with its stream.
    }
    if (meters.size === 0) stopMeterTimer();
  };

  const meterSpeaking = () => {
    const speaking = Object.fromEntries([...meters].map(([key, meter]) => [key, meter.speaking]));
    if (speaking.local && (micStatus !== "on" || micMuted)) speaking.local = false;
    return speaking;
  };

  const snapshot = () => ({
    links: Object.fromEntries([...peers.values()].map((entry) => [entry.peerId, entry.status])),
    micStatus,
    micMuted,
    speaking: meterSpeaking(),
    playbackBlocked,
    signalFailed,
    videos: Object.fromEntries(
      [...peers.values()].filter((entry) => entry.remoteVideo).map((entry) => [entry.peerId, entry.remoteVideo]),
    ),
    localVideo: localCameraStream,
    cameraStatus,
    videoEncodingError,
  });
  const update = () => {
    if (!closed) onUpdate(snapshot());
  };

  // Signaling steps run one at a time so an answer can never be applied before its offer.
  const enqueue = (work) => {
    chain = chain.then(work).catch(() => {
      signalFailed = true;
      update();
    });
    return chain;
  };

  const studentFor = (remotePeerId) =>
    (voiceState?.students || []).find((student) => student.peerId === remotePeerId) || null;

  // The teacher only ever hears a student the teacher has allowed to speak.
  const shouldPlay = (entry) => role === "student" || Boolean(studentFor(entry.peerId)?.allowed);

  const playAudio = (entry) => {
    if (!entry.audio || entry.audio.muted) return;
    const playing = entry.audio.play?.();
    playing?.catch?.((error) => {
      if (error?.name !== "NotAllowedError") return;
      playbackBlocked = true;
      update();
    });
  };

  const applyPlayback = (entry) => {
    if (!entry.audio) return;
    entry.audio.muted = !shouldPlay(entry);
    playAudio(entry);
  };

  const setLink = (entry, status) => {
    entry.status = status;
    if (status === "connected") signalFailed = false;
    update();
  };

  // Senders are always chosen by kind: the first transceiver is not guaranteed to be audio.
  const findTransceiver = (entry, kind) =>
    entry.pc.getTransceivers().find((transceiver) => transceiver.receiver?.track?.kind === kind) || null;

  // Give the voice the higher priority so a weak connection drops video frames, not words.
  // Video limits are reported when the browser refuses them; audio priority is best effort.
  const tuneSender = async (sender, video) => {
    if (typeof sender?.getParameters !== "function") return;
    try {
      const parameters = sender.getParameters();
      if (!parameters) return;
      if (!Array.isArray(parameters.encodings) || parameters.encodings.length === 0) {
        parameters.encodings = [{}];
      }
      const encoding = parameters.encodings[0];
      if (video) {
        encoding.maxBitrate = VIDEO_MAX_BITRATE;
        encoding.maxFramerate = VIDEO_MAX_FRAMERATE;
        encoding.priority = "low";
        encoding.networkPriority = "low";
      } else {
        encoding.priority = "high";
        encoding.networkPriority = "high";
      }
      await sender.setParameters(parameters);
      if (video) videoEncodingError = null;
    } catch (error) {
      if (video) {
        videoEncodingError = error?.name || "failed";
        update();
      }
    }
  };

  const sendSignal = (entry, signal) => {
    const delivered = sendRtc(entry.peerId, signal);
    if (!delivered && signal.kind === "offer") entry.needsOffer = true;
    return delivered;
  };

  const offer = async (entry, options) => {
    if (closed || peers.get(entry.peerId) !== entry) return;
    entry.needsOffer = false;
    const description = await entry.pc.createOffer(options);
    await entry.pc.setLocalDescription(description);
    sendSignal(entry, { kind: "offer", sdp: description.sdp });
  };

  const restart = (entry) => enqueue(() => offer(entry, { iceRestart: true }));

  // A student cannot renegotiate; it asks the teacher's browser for a fresh negotiation,
  // then keeps asking at a slow rhythm while the link stays down. Requests are only ever
  // armed by a connection state change, so a healthy call never sends one.
  const requestRestart = (entry) => {
    if (closed || peers.get(entry.peerId) !== entry || entry.status === "connected") return;
    sendRtc(entry.peerId, { kind: "restart" });
    entry.restartTimer = setTimer(() => {
      entry.restartTimer = null;
      requestRestart(entry);
    }, VOICE_STUDENT_RESTART_RETRY_MS);
  };

  const onConnectionState = (entry) => {
    if (entry.restartTimer) clearTimer(entry.restartTimer);
    entry.restartTimer = null;
    const state = entry.pc.connectionState;
    setLink(entry, LINK_BY_CONNECTION_STATE[state] || "connecting");
    if (role === "teacher") {
      if (state === "failed") restart(entry);
      else if (state === "disconnected") {
        entry.restartTimer = setTimer(() => {
          entry.restartTimer = null;
          if (entry.pc.connectionState !== "connected") restart(entry);
        }, VOICE_DISCONNECT_GRACE_MS);
      }
      return;
    }
    // Give the teacher's own restart the grace period first; only then ask.
    if (entry.status === "reconnecting") {
      entry.restartTimer = setTimer(() => {
        entry.restartTimer = null;
        requestRestart(entry);
      }, VOICE_STUDENT_RESTART_GRACE_MS);
    }
  };

  const createPeer = (remotePeerId) => {
    // Relay-only is a debug mode for proving TURN works; normal pages also try direct paths.
    const pc = createPeerConnection(
      relayOnly ? { iceServers, iceTransportPolicy: "relay" } : { iceServers },
    );
    const entry = {
      peerId: remotePeerId,
      pc,
      audio: null,
      audioTx: null,
      videoTx: null,
      remoteVideo: null,
      queued: [],
      status: "connecting",
      restartTimer: null,
      needsOffer: false,
    };
    peers.set(remotePeerId, entry);
    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      const candidate = typeof event.candidate.toJSON === "function" ? event.candidate.toJSON() : event.candidate;
      sendSignal(entry, { kind: "ice", candidate });
    };
    pc.ontrack = (event) => {
      // A camera track must never reach the audio element: that would cut the sound.
      if (event.track?.kind === "video") {
        entry.remoteVideo = event.streams?.[0] || createMediaStream([event.track]);
        update();
        return;
      }
      if (!entry.audio) entry.audio = createAudioElement();
      entry.audio.srcObject = event.streams?.[0] || createMediaStream([event.track]);
      applyPlayback(entry);
      // A renegotiation can deliver a new stream for the same peer; measure the current one.
      detachMeter(entry.peerId);
      attachMeter(entry.peerId, entry.audio.srcObject);
    };
    pc.onconnectionstatechange = () => onConnectionState(entry);
    return entry;
  };

  const closePeer = (remotePeerId) => {
    const entry = peers.get(remotePeerId);
    if (!entry) return;
    peers.delete(remotePeerId);
    detachMeter(remotePeerId);
    if (entry.restartTimer) clearTimer(entry.restartTimer);
    entry.pc.onicecandidate = null;
    entry.pc.ontrack = null;
    entry.pc.onconnectionstatechange = null;
    entry.pc.close();
    entry.remoteVideo = null;
    if (entry.audio) {
      entry.audio.srcObject = null;
      entry.audio.remove?.();
    }
  };

  const attachTrack = async (transceiver, track, video = false) => {
    if (!transceiver?.sender) return;
    await transceiver.sender.replaceTrack(track);
    if (track) await tuneSender(transceiver.sender, video);
  };

  // The video channel is added up front only for a student that announced support, so a camera
  // can later be swapped in without another negotiation. Students without it stay voice-only.
  const createTeacherPeer = (remotePeerId, { video = false } = {}) => {
    const entry = createPeer(remotePeerId);
    entry.audioTx = entry.pc.addTransceiver("audio", { direction: "sendrecv" });
    if (video) entry.videoTx = entry.pc.addTransceiver("video", { direction: "sendrecv" });
    if (localTrack) void attachTrack(entry.audioTx, localTrack).catch(() => {});
    if (video && localCameraTrack) void attachTrack(entry.videoTx, localCameraTrack, true).catch(() => {});
    return entry;
  };

  const addCandidate = async (entry, candidate) => {
    if (!entry.pc.remoteDescription) {
      entry.queued.push(candidate);
      return;
    }
    // A candidate left over from before an ICE restart is rejected by the browser; that is
    // expected and harmless, and a real failure still shows in the connection state.
    await entry.pc.addIceCandidate(candidate).catch(() => {});
  };

  const flushCandidates = async (entry) => {
    const queued = entry.queued.splice(0);
    for (const candidate of queued) await addCandidate(entry, candidate);
  };

  const reconcileTeacher = () => {
    const students = voiceState.enabled ? voiceState.students || [] : [];
    // The video channel exists only when the room has video and the student's browser says it
    // supports video. A channel that becomes possible late (capability or switch) needs one
    // fresh negotiation, since a transceiver cannot be added without one.
    const wantsVideo = (student) => Boolean(voiceState.videoEnabled) && student.video === true;
    const wanted = new Map(students.map((student) => [student.peerId, student]));
    for (const remotePeerId of [...peers.keys()]) {
      if (!wanted.has(remotePeerId)) closePeer(remotePeerId);
    }
    for (const student of students) {
      let entry = peers.get(student.peerId);
      if (entry && wantsVideo(student) && !entry.videoTx) {
        closePeer(student.peerId);
        entry = null;
      }
      if (!entry) {
        if (!student.online) continue;
        const created = createTeacherPeer(student.peerId, { video: wantsVideo(student) });
        enqueue(() => offer(created));
      } else {
        applyPlayback(entry);
        if (student.online && entry.needsOffer) restart(entry);
      }
    }
  };

  const reconcileStudent = () => {
    for (const remotePeerId of [...peers.keys()]) {
      if (!voiceState.enabled || voiceState.teacher?.peerId !== remotePeerId) closePeer(remotePeerId);
    }
  };

  const handleState = (state) => {
    if (closed || !state) return;
    voiceState = state;
    if (role === "teacher") reconcileTeacher();
    else reconcileStudent();
    update();
  };

  const acceptOffer = async (from, sdp) => {
    if (!voiceState?.enabled || voiceState.teacher?.peerId !== from) return;
    let entry = peers.get(from);
    if (!entry) {
      for (const remotePeerId of [...peers.keys()]) closePeer(remotePeerId);
      entry = createPeer(from);
    }
    await entry.pc.setRemoteDescription({ type: "offer", sdp });
    // Answer with a two-way channel even while muted, so an allowed student can later speak
    // by swapping in a microphone track without another negotiation.
    for (const transceiver of entry.pc.getTransceivers()) transceiver.direction = "sendrecv";
    // A mixed-version teacher sends an audio-only offer; the missing video channel stays absent.
    entry.audioTx = findTransceiver(entry, "audio");
    entry.videoTx = findTransceiver(entry, "video");
    if (localTrack) await attachTrack(entry.audioTx, localTrack);
    if (localCameraTrack) await attachTrack(entry.videoTx, localCameraTrack, true);
    await flushCandidates(entry);
    const answer = await entry.pc.createAnswer();
    await entry.pc.setLocalDescription(answer);
    sendSignal(entry, { kind: "answer", sdp: answer.sdp });
    update();
  };

  const acceptAnswer = async (entry, sdp) => {
    if (entry.pc.signalingState !== "have-local-offer") return;
    await entry.pc.setRemoteDescription({ type: "answer", sdp });
    await flushCandidates(entry);
  };

  const handleSignal = (from, signal) => {
    if (closed || !signal) return chain;
    if (role === "student" && signal.kind === "offer") return enqueue(() => acceptOffer(from, signal.sdp));
    const entry = peers.get(from);
    if (!entry) return chain;
    if (signal.kind === "ice") return enqueue(() => addCandidate(entry, signal.candidate));
    if (role === "teacher" && signal.kind === "answer") return enqueue(() => acceptAnswer(entry, signal.sdp));
    if (role === "teacher" && signal.kind === "restart") return restart(entry);
    return chain;
  };

  const setMicTrack = async (track) => {
    localTrack = track;
    for (const entry of peers.values()) await attachTrack(entry.audioTx, track);
  };

  const startMic = async () => {
    if (closed) return false;
    if (localTrack) return true;
    if (!isSecureContext || !getUserMedia) {
      micStatus = isSecureContext ? "unsupported" : "insecure";
      update();
      return false;
    }
    micStatus = "starting";
    ensureAudioContext();
    update();
    try {
      const stream = await getUserMedia(VOICE_MIC_CONSTRAINTS);
      const track = stream.getAudioTracks()[0];
      if (!track) throw Object.assign(new Error("No audio track."), { name: "NotFoundError" });
      if (closed) {
        track.stop();
        return false;
      }
      track.enabled = !micMuted;
      track.onended = () => {
        if (localTrack !== track) return;
        detachMeter("local");
        void setMicTrack(null);
        micStatus = "ended";
        update();
      };
      await setMicTrack(track);
      attachMeter("local", createMediaStream([track]));
      micStatus = "on";
      update();
      return true;
    } catch (error) {
      micStatus = micProblem(error);
      update();
      return false;
    }
  };

  const stopMic = async () => {
    const track = localTrack;
    detachMeter("local");
    await setMicTrack(null);
    track?.stop();
    micStatus = "off";
    micMuted = false;
    update();
  };

  // Muting keeps the device open (no permission prompt again) and only stops the audio,
  // so a mute/unmute feels instant.
  const setMicMuted = (muted) => {
    micMuted = Boolean(muted);
    if (localTrack) localTrack.enabled = !micMuted;
    update();
    return micMuted;
  };

  // Like the mic, the camera is swapped into every connection's video channel. A connection
  // without that channel (an old student tab) is left voice-only.
  const setCameraTrack = async (track) => {
    localCameraTrack = track;
    localCameraStream = track ? createMediaStream([track]) : null;
    for (const entry of peers.values()) {
      if (!entry.videoTx) continue;
      await attachTrack(entry.videoTx, track, true);
    }
    update();
  };

  const startCamera = async () => {
    if (closed) return false;
    if (localCameraTrack) return true;
    if (!isSecureContext || !getUserMedia) {
      cameraStatus = isSecureContext ? "unsupported" : "insecure";
      update();
      return false;
    }
    cameraStatus = "starting";
    update();
    try {
      const stream = await getUserMedia(CAMERA_CONSTRAINTS);
      const track = stream.getVideoTracks()[0];
      if (!track) throw Object.assign(new Error("No video track."), { name: "NotFoundError" });
      if (closed) {
        track.stop();
        return false;
      }
      // iPhone pauses or ends the camera on lock or an app switch; the page restarts it when
      // it comes back if the teacher still wants it on.
      track.onended = () => {
        if (localCameraTrack !== track) return;
        void setCameraTrack(null);
        cameraStatus = "paused";
        update();
      };
      track.onmute = () => {
        if (localCameraTrack !== track) return;
        cameraStatus = "paused";
        update();
      };
      track.onunmute = () => {
        if (localCameraTrack !== track) return;
        cameraStatus = "on";
        update();
      };
      await setCameraTrack(track);
      cameraStatus = "on";
      update();
      return true;
    } catch (error) {
      cameraStatus = cameraProblem(error);
      update();
      return false;
    }
  };

  const stopCamera = async () => {
    const track = localCameraTrack;
    await setCameraTrack(null);
    track?.stop();
    cameraStatus = "off";
    videoEncodingError = null;
    update();
  };

  /** Must run inside a click: browsers only let a page start sound after the user interacts. */
  const unlockAudio = () => {
    ensureAudioContext();
  };

  /** Must run inside a click: browsers only let a page start sound after the user interacts. */
  const unlockPlayback = () => {
    unlockAudio();
    playbackBlocked = false;
    for (const entry of peers.values()) playAudio(entry);
    update();
  };

  /** Called when the page becomes visible again or the lesson socket reconnects. */
  const requestRestartIfNeeded = () => {
    if (role !== "student" || closed) return;
    for (const entry of peers.values()) {
      if (entry.status !== "reconnecting") continue;
      if (entry.restartTimer) clearTimer(entry.restartTimer);
      entry.restartTimer = null;
      requestRestart(entry);
    }
  };

  const closeAll = () => {
    for (const remotePeerId of [...peers.keys()]) closePeer(remotePeerId);
    for (const key of [...meters.keys()]) detachMeter(key);
    stopMeterTimer();
    try {
      void meterContext?.close?.();
    } catch {
      // Context already closed by the page.
    }
    meterContext = null;
    localTrack?.stop();
    localTrack = null;
    micStatus = "off";
    micMuted = false;
    localCameraTrack?.stop();
    localCameraTrack = null;
    localCameraStream = null;
    cameraStatus = "off";
    videoEncodingError = null;
    playbackBlocked = false;
    update();
    closed = true;
  };

  return {
    peerId,
    setIceServers: (servers) => {
      iceServers = Array.isArray(servers) ? servers : [];
    },
    handleState,
    handleSignal,
    startMic,
    stopMic,
    setMicMuted,
    hasMic: () => Boolean(localTrack),
    startCamera,
    stopCamera,
    hasCamera: () => Boolean(localCameraTrack),
    unlockAudio,
    unlockPlayback,
    requestRestartIfNeeded,
    closeAll,
    snapshot,
    idle: () => chain,
  };
};

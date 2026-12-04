# Live Lesson Video — Implementation Plan

**Status:** Approved product decisions (2026-12-03). Not implemented. Builds on the finished peer-to-peer voice feature (`server/realtime/liveLessonVoice.js`, `client/src/pages/liveLessons/voice/`).

**Goal:** Add small video boxes to the live lesson. The teacher sees the students' cameras; students see the teacher's camera. Free: browser-to-browser WebRTC over the same connections that already carry voice, no media server, no paid service.

## 1. Approved decisions

| Topic | Decision |
|---|---|
| Technology | WebRTC peer-to-peer on the existing voice connections (one video channel added next to the audio channel). Existing WebSocket for signaling. Google STUN + the existing Cloudflare TURN. |
| Who sees whom | Teacher sees every student who has a camera on. Students see the teacher's camera. **Students never see each other.** Observers see no video. |
| Student camera control | **The teacher turns a student's camera on and off.** The student's browser permission is asked **once when the student joins** (the browser requires it). After that the teacher can switch it on without the student doing anything. |
| Student's own control | The student can always turn their own camera off. The teacher sees that and may turn it on again. |
| Transparency | Whenever a student's camera is on, the student always sees a "Your camera is on" label and a self-preview. Nothing is recorded or stored. |
| Teacher's camera | Starts **off**; the teacher turns it on with a button next to the mic button. |
| Teacher layout | A **floating corner box** over the slides holding the student video tiles; movable between corners; can be collapsed. In fullscreen it becomes a **small strip that can be hidden**. |
| Student layout | The teacher's video shows in a small floating corner box (same component, single tile), collapsible. Self-preview shown inside it while the student's camera is on. *(Assumed default — confirm during build if unsure.)* |
| Quality | Small and light: about 320×240 at 15 fps, capped bitrate (~250 kbps per stream). |
| Capacity | Same cap as voice: up to 6 students. |
| Kill switch | New env `LIVE_LESSON_VIDEO_ENABLED` (off by default). Video also requires voice to be enabled; turning lesson voice off turns all video off. |

## 2. Current code this builds on

- **Server** `realtime/liveLessonVoice.js`: in-memory rooms, `hello` / control actions (`mic`, `hand`, `allow`, `enable`) / `rtc` relay (`offer|answer|ice|restart`), teacher-only offers, 20 s reconnect grace, newest tab wins, `voice:state` views (teacher sees all students; a student sees only teacher + `me`). Wired in `realtime/liveLessonsGateway.js` (`handleVoiceMessage`, rate buckets `voice`, `rtc`). Config `config/liveLessonVoiceConfig.js` (STUN + Cloudflare TURN credentials).
- **Client** `voice/liveLessonVoiceController.js`: one `RTCPeerConnection` per student on the teacher side, one to the teacher on the student side; the teacher creates a single `sendrecv` **audio** transceiver up front; mics are swapped in with `replaceTrack`; restarts; speaking meters; `relayOnly` debug mode. **It assumes the first transceiver is the audio one (`senderOf` = `getTransceivers()[0]`) and plays every incoming track through an `<audio>` element (`pc.ontrack`).** Both must become kind-aware.
- `voice/useLiveLessonVoice.js` (hook), `LiveVoiceChip`, `LiveVoiceMicButton`, `LiveVoiceHandButton`, `LiveVoiceRosterStatus`, `LiveVoiceSwitch`, page wiring in `pages/liveLessons/LiveLessonSessionPage.jsx`, strings in `i18n/locales/{en,ar}/liveLessonVoice.json`.

## 3. Design

### 3.1 Media
- The teacher's offer adds a **second transceiver, kind `video`, direction `sendrecv`**, created up front next to the audio one — only for students whose browser announced video support (see 3.4). Cameras are swapped in with `replaceTrack`, so turning a camera on/off **never renegotiates**, exactly like the mic.
- All sender/receiver lookups go by kind (`transceiver.receiver.track.kind` or a stored reference per kind), never by index.
- `ontrack` branches on `event.track.kind`: audio → existing hidden `<audio>` element + speaking meter (unchanged); video → stored in a per-peer video stream that the UI renders. Video never touches the audio element.
- Camera constraints: `{ video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 15 }, facingMode: "user" } }`.
- After a camera track is attached, set the video sender's encoding: `maxBitrate ≈ 250000`, `maxFramerate 15`, and give audio the higher priority (`priority`/`networkPriority` "high" for audio, "low" for video where supported) so voice survives a weak network first.
- Video elements are always `muted`, `playsInline`, `autoplay` (sound comes only from the audio elements). A video element remounting only re-attaches `srcObject`; voice is never affected.

### 3.2 Who sends what
- Teacher → each student: teacher camera track on every student connection's video sender when the teacher's camera is on.
- Student → teacher: student camera track on the one connection's video sender when the student's camera is on.
- No forwarding, so students never receive another student's video.
- The teacher's browser only displays a student's video while the server state says that student's camera is on (same idea as "only play allowed audio").

### 3.3 Camera control flow (student)
1. **On join** (student role, video available): show a small card "Your teacher may turn on your camera in this lesson" with **Allow camera**. The tap calls `getUserMedia(video)` once to get browser permission, then **stops the track immediately** (camera light goes off). Result is reported to the server as camera permission `granted` / `blocked`. If the student skips it, permission stays `unknown`.
2. **Teacher turns a student's camera on** → server sets `cameraWanted = true` for that student → student's `voice:state` shows `me.cameraWanted` → student browser starts the camera automatically (permission already granted in this page), attaches it, shows self-preview + "Your camera is on", and reports `camera: on`.
   - If the start fails (blocked, not found, in use, iPhone asking again): report that status; the student sees the problem and a button to try; the teacher's tile shows it.
3. **Teacher turns it off** → `cameraWanted = false` → student stops the track at once (`replaceTrack(null)` + `track.stop()`) and reports `off`.
4. **Student turns it off** → stops track, reports `camera: off` with `byStudent: true` → server sets `cameraWanted = false` and records `cameraOffByStudent` so the teacher sees "Student turned camera off". The teacher can turn it on again.
5. **iPhone app switch / screen lock** → the camera track ends or mutes → report `paused`; when the page is visible again and `cameraWanted` is still true, restart the camera automatically.
6. Page refresh → new page, permission card again on iPhone Safari (normal); camera off until the teacher turns it on again.

### 3.4 Mixed versions during a deploy
A student tab opened before the deploy runs the old code, which would play a video track through its audio element and cut the sound. Therefore:
- `hello` sends `capabilities: { video: true }` (new clients only). The server stores `peer.video` and includes it in the teacher's view.
- The teacher's browser adds the video transceiver **only** for students with `video: true` and only when the room has video enabled.
- A new student receiving an offer without a video section simply has no video (works as voice-only).
- Server and client must still be deployed together; this guard covers tabs left open across the deploy.

### 3.5 Server additions (`liveLessonVoice.js`)
Per peer: `video` (capability), `camera` status (`off | on | paused | blocked | not_found | in_use | unsupported | failed`), `cameraPermission` (`unknown | granted | blocked`, students), `cameraWanted` (students), `cameraOffByStudent` (students).
Room: `videoEnabled = isVideoEnabled() && room.enabled` (computed, not stored separately).

New control actions (same `voice` message type, same ack pattern, same validation style):
- `camera` — `{ status, byStudent? }` from anyone in voice, about their own camera. A student may report `on` only while `cameraWanted` is true; `byStudent: true` with `off` clears `cameraWanted` and sets `cameraOffByStudent`.
- `cameraPermission` — `{ state: "granted" | "blocked" }`, students only.
- `cameraWant` — `{ studentId, on }`, teacher only; requires video enabled and the student's `video` capability; turning on clears `cameraOffByStudent`.
- `cameraWantAll` — `{ on: false }` (turn every student camera off), teacher only.
- Turning lesson voice off (`enable false`), session end, block of video by env: clear every `cameraWanted`, set cameras `off` in state.
- `hello` ack adds `video: <bool>` so clients know whether video is available.

Views: teacher view adds `videoEnabled`, `teacher.camera`, and per student `video`, `camera`, `cameraPermission`, `cameraWanted`, `cameraOffByStudent`. Student view adds `videoEnabled`, `teacher.camera`, and `me.camera`, `me.cameraPermission`, `me.cameraWanted`. A student still never sees other students.

Config: `isLiveLessonVideoEnabled()` in `config/liveLessonVoiceConfig.js`; document `LIVE_LESSON_VIDEO_ENABLED` in `.env.example`.

Nothing is written to MongoDB, `LiveSessionEvent` or logs; no SDP/ICE/media logged.

### 3.6 Client additions
- **Controller** (`liveLessonVoiceController.js`): kind-aware transceivers; `createTeacherPeer` adds the video transceiver when the student supports video and video is enabled; `acceptOffer` sets every transceiver `sendrecv` (already) and attaches the local camera to the video sender if on; `startCamera()` / `stopCamera()` (mirror of `startMic`/`stopMic`, with `cameraProblem(error)` reusing the mic classification), encoding limits, `track.onended`/`onmute` → `paused`; per-peer remote video streams in the snapshot (`videos: { [peerId]: MediaStream | null }`, plus `localVideo`). Keep everything injectable and tested with the fake `RTCPeerConnection`.
- **Hook** (`useLiveLessonVoice.js`): send `capabilities` in hello; permission card flow; react to `me.cameraWanted` (student) by starting/stopping the camera; report camera status after every change and every successful hello (same pattern as mic); teacher actions `setStudentCamera(studentId, on)`, `turnOffAllCameras()`, `toggleTeacherCamera()`; visibility handling for paused cameras.
- **Components** (new, in `voice/`):
  - `LiveVideoTile.jsx` — one `<video muted playsInline autoPlay>` bound to a stream via ref; overlays name (teacher side), status (camera off / paused / blocked / connecting), and on the teacher side an on/off button.
  - `LiveVideoBox.jsx` + `.css` — the floating corner box (teacher: up to 6 tiles in a small grid + "Turn off all cameras"; student: teacher tile + self-preview). Corner snapping (four corners, default bottom-end, mirrored in RTL), drag with pointer events plus a keyboard-accessible "Move box" button that cycles corners, collapse/expand button, position remembered per device in `localStorage` (try/catch). Rendered inside the `.live-presentation` element so it stays visible in native fullscreen and in student fullscreen mode; it must not be inside the slide's keyed subtree.
  - Fullscreen mode: the box becomes a thin strip along one edge with a hide/show button.
  - `LiveCameraPermissionCard.jsx` — the student's one-time "Allow camera" card.
  - `LiveCameraButton.jsx` — teacher's own camera on/off next to `LiveVoiceMicButton`; student's "Turn off my camera" while on.
  - Roster: show each student's camera status next to the voice status, with the camera on/off button.
- **Strings**: add `video.*` keys to `liveLessonVoice.json` in EN and AR (no i18next plural keys — parity check requires identical keys). Extend the EN/AR key test in `liveLessonVoiceChip.test.js` (or add a new one).

### 3.7 Layout rules
- The box never covers the slide's main question/answer controls for students; for students it starts collapsed to a small tile and sits in the bottom-end corner.
- Desktop: box width ~220–280 px (teacher, 2 columns for 3–6 tiles), tiles 4:3.
- ≤620 px: box shrinks (tiles ~96 px wide, max 3 per row), still movable and collapsible; tap targets ≥ 32 px.
- Check 390 / 360 / 320 px, landscape phones, RTL Arabic, dark theme, and fullscreen.

## 4. Build steps (each step is deployable and testable on its own)

| Step | Work | User test after deploy |
|---|---|---|
| V0 | Read the plan + current voice code; record baselines (server + client suites, lint) | — |
| V1 | Server: capability, camera states, new actions, video kill switch, views, tests | Voice and slides unchanged with video off and on |
| V2 | Controller: kind-aware transceivers, video transceiver (capability-gated), camera start/stop, encoding limits, remote/local video streams in snapshot, tests. No UI. | Voice still works on all devices; nothing visible changes |
| V3 | Student side: permission card at join, auto start/stop on `cameraWanted`, self-preview + "Your camera is on", "Turn off my camera", teacher video box on the student screen, status reporting | With a temporary teacher button or roster action from V4 merged: student camera turns on/off |
| V4 | Teacher side: floating box with student tiles, per-student on/off, "Turn off all cameras", roster camera status, teacher's own camera button | Teacher turns a student's camera on/off; student sees teacher |
| V5 | Layout: corner snapping, drag, collapse, fullscreen strip, mobile sizes, RTL, dark theme | Desktop, 390/360/320, fullscreen, Arabic |
| V6 | Resilience: iPhone pause/resume, refresh, WebSocket drop, teacher refresh, mixed old/new tabs, weak network (voice priority), relay-only TURN test, data use check on Cloudflare | Scripted manual tests |
| V7 | Device matrix + final regression (Chrome, Edge, Safari macOS, iPhone Safari, Android Chrome, in-app browser), fixes in scope | Full pass |

## 5. Risks and limits

- **Privacy:** the teacher can switch a child's camera on remotely after one-time permission. Keep the always-visible "Your camera is on" label and self-preview; confirm school/parent policy before enabling video for real classes. Never record.
- **iPhone Safari** often forgets camera permission between visits; students may see the browser prompt each lesson, and the camera pauses when the app is backgrounded.
- **Teacher upload:** the teacher's camera goes to every student — up to 6 × ~250 kbps ≈ 1.5 Mbps upload.
- **TURN data:** relayed video uses far more of the free Cloudflare allowance than voice (~100–200 MB per stream-hour at this size). Watch usage after rollout.
- **Phones:** heat, battery and student mobile data. The small default size limits all three.
- **In-app browsers** (WhatsApp/Instagram) may block the camera; tell students to open the link in Safari/Chrome.
- **Over 6 students** would need a paid media server; out of scope.

## 6. Tests to add

- Server: authorization matrix for every new action; capability gating; `cameraWanted` lifecycle (teacher on/off, student off, voice disabled, session end, refresh resets, WebSocket grace keeps state); views never leak other students; env switch off hides video.
- Client controller (fake RTCPeerConnection): video transceiver only for capable students; senders found by kind (mic and camera never swap into each other's sender); video `ontrack` never touches the audio element; camera start/stop/replaceTrack without renegotiation; encoding parameters set; camera problems classified; pause on track end; `closeAll` stops camera.
- Chip/status helpers and EN/AR key presence.
- Regression: all existing voice tests stay green unchanged in meaning.

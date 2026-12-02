# Live Lesson Voice — Manual Test Script

Date: 2026-12-02

This script checks the browser-to-browser lesson voice after the reconnect and TURN work. Run it
on the deployed app, not on a local dev server. You need a teacher account and a student account
that are both enrolled in the same live lesson, on two separate devices.

Before starting:

- Render environment has `LIVE_LESSON_VOICE_ENABLED=true` and the app was redeployed after the
  voice code was built.
- Part C additionally needs the optional TURN keys (see that section).

Mark each line pass or fail. If something fails, note the browser, the device, the step number,
and what you saw instead of what this script expects.

## Part A — Normal talking (about 5 minutes)

1. Teacher opens the live lesson, starts it, and allows the microphone when the browser asks.
   - Expected: the voice chip shows "Mic on · 0/1 students connected" (or more students) and the
     teacher's own speaking light responds when they talk.
2. Student joins the same lesson on the second device.
   - Expected: the student hears the teacher right away. If the browser holds sound back, the
     chip says "Tap to hear"; one tap starts the sound.
3. Student raises hand (hand button).
   - Expected: the teacher's student list shows a raised hand.
4. Teacher taps "Allow mic" for that student, then the student taps "Unmute".
   - Expected: the student's speaking light moves, the teacher hears the student, and the
     teacher's student list shows that student speaking.
5. Teacher taps "Stop mic" for that student.
   - Expected: the student's microphone stops at once (no further prompt), the student sees
     "You may speak — tap to unmute" only after the teacher allows again.
6. Teacher switches "Lesson voice" off, then on again.
   - Expected: with voice off the student sees "Voice is off" and cannot use the mic; switching
     on restores the flow from step 4.
7. Student refreshes the page, then rejoins voice.
   - Expected: the student comes back muted and must be allowed again.

## Part B — Connection drops

1. Student turns Wi-Fi off for 10 seconds, then back on without touching the page.
   - Expected: audio returns by itself within about 10 seconds. No page refresh and no new
     microphone prompt.
2. Student refreshes the page during a live lesson.
   - Expected: the student rejoins voice muted. The teacher hears them again after allowing.
3. Teacher refreshes the page during a live lesson.
   - Expected: audio returns to every student. Students keep their allow state if the teacher
     was gone less than 20 seconds; after longer, each student must be allowed again.
4. Teacher closes the lesson page, waits 25 seconds, then reopens it.
   - Expected: every student's microphone is off and each one must be allowed again. Nobody is
     heard into a room with no teacher.
5. Deploy a harmless change to Render while a lesson is live (optional).
   - Expected: audio reconnects without reloading the page. While down, the chip shows "Audio
     reconnecting…" and keeps retrying.

## Part C — Strict network / TURN relay (optional)

Do this only after the free TURN keys are set.

1. In the Cloudflare dashboard, create a Realtime TURN key. Copy the key id and its secret.
2. In Render, add:
   - `LIVE_LESSON_TURN_KEY_ID` = the key id
   - `LIVE_LESSON_TURN_API_TOKEN` = the secret
   Then redeploy. The server asks Cloudflare for short-lived credentials and adds them to the
   Google STUN entries it already sends. Credentials last 24 hours and renew automatically; they
   are never written to logs.
3. Cost: 1,000 GB per month is included (shared with Cloudflare's realtime product), then
   $0.05 per GB. A lesson costs roughly 90 MB per hour when only the teacher speaks, and roughly
   170 MB per hour when all six students also speak.
4. Prove the relay is used: add `?voiceRelay=1` to the end of the lesson address on BOTH
   devices, then reload both. This makes each page accept relayed connections only, so if audio
   works the relay path works.
5. Remove `?voiceRelay=1` and reload both pages to return to normal.
6. If the keys are missing or wrong, voice still works on normal networks (Google STUN only).
   Strict school networks are the case that needs TURN.

## Part D — Browser and device matrix

Run Part A steps 1–4 on each row. Tick each device when the teacher is heard and the student can
talk after being allowed.

| Device / browser | Notes | Result |
| --- | --- | --- |
| Windows, Chrome | Two windows or two devices | |
| Windows, Edge | | |
| macOS, Safari | | |
| iPhone, Safari | Lock the phone for 10 seconds, unlock: audio should return | |
| Android, Chrome | | |
| WhatsApp in-app browser (iPhone and Android) | Some in-app browsers block the mic; if it does, open the link in Safari/Chrome. Hearing the teacher should still work | |
| Microphone denied | "Mic blocked. Allow it next to the address bar" plus a retry button | |
| Computer with no microphone | "No microphone found" plus a retry button | |
| Headphones vs speaker | With speakers, the student may hear an echo of themselves; headphones remove it | |

Also check:

- Observer account (principal, admin) opens the same live lesson: no voice controls are shown.
- Arabic: switch the app to Arabic. The voice chip, hand button, and student list are mirrored
  and readable; numbers and names stay left-to-right inside Arabic text.
- Fullscreen: the teacher enters fullscreen during a lesson; audio keeps playing without a gap.
- Narrow windows: 390, 360, and 320 pixels wide. The voice chip, hand button, and student list
  stay usable and do not overlap.
- A lesson with a meeting link (for example Google Meet) starts with voice off; the teacher
  switches it on deliberately.

## Part E — Nothing is stored

- After a lesson, the Render logs show no call descriptions, network addresses, or voice
  credentials. The only voice line allowed is the warning that TURN credentials are unavailable
  (only when the TURN keys are missing or wrong).
- No new voice data appears in MongoDB.

## How to report

For each failure send: device and browser, the step number, a screenshot of the voice chip and
the student list, and what happened instead of the expected result.

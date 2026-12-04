# Live Lesson Video — Manual Test Script

Date: 2026-12-03

This script checks the small peer-to-peer video boxes that sit on top of lesson voice. Run it on
the deployed app, not on a local dev server. You need a teacher account and a student account
that are both enrolled in the same live lesson, on two separate devices.

Video rides on the existing voice connections, so every part below starts by confirming voice
still works. If voice is broken, fix voice first.

Before starting:

- Render has `LIVE_LESSON_VOICE_ENABLED=true` and `LIVE_LESSON_VIDEO_ENABLED=true`, and the app
  was redeployed after the video code was built. Video does nothing while voice is off.
- Camera permission is asked once per student; after that the teacher controls the camera.
- Nothing is recorded. These are live peer-to-peer streams only.

Mark each line pass or fail. If something fails, note the browser, the device, the step number,
and what you saw instead of what this script expects.

## Part A — Teacher sees students (about 6 minutes)

1. Teacher opens the live lesson, starts it, and turns lesson voice on. Allow the microphone.
   - Expected: the voice chip works exactly as before (Mic on · 0/1). No camera prompt yet.
2. Student joins the same lesson on the second device.
   - Expected: voice works. The student sees a small "Camera" permission card at the bottom of
     the slide, not a browser pop-up.
3. Student taps "Allow camera" and accepts the browser prompt.
   - Expected: the teacher's roster shows that student's camera button in the "on" state within a
     second or two, and a video box appears at the bottom-end of the teacher's slide with that
     student's camera.
4. Teacher taps the student's camera button in the roster to turn it off, then on again.
   - Expected: the student's camera stops at once with no new permission prompt; turning it on
     resumes the same stream. The video box updates to match.
5. Add a third and fourth student (other devices, or open extra students as needed).
   - Expected: the teacher's video box grows to a two-column grid, up to six students. Every tile
     shows the right name.

## Part B — Students see only the teacher (about 4 minutes)

1. Teacher turns their own camera on with the camera button in the lesson toolbar.
   - Expected: each student sees one small teacher tile at the bottom-end of the slide,
     collapsed by default so it never covers their answer controls. Tapping the expand icon shows
     the larger box; tapping collapse shrinks it back to the single tile.
2. Student answers a question while the teacher is live.
   - Expected: the answer buttons are fully usable; the small tile does not block the question or
     the submit button. If it sits over text on a very narrow phone, it can be dragged to another
     corner.
3. Teacher turns their camera off.
   - Expected: the student's tile is replaced by the camera status ("Camera off" or
     "Connecting…"), never a frozen last frame.

## Part C — Controls, layout, and fullscreen (about 8 minutes)

1. Drag the teacher's video box by its header to each corner.
   - Expected: it snaps to the nearest corner. In Arabic, dragging to the left edge puts it at the
     logical start (right side of an RTL screen), and the choice is remembered after a reload.
2. Use the "Move box" button.
   - Expected: each tap cycles the box through the four corners.
3. Collapse and expand the box.
   - Expected: collapse hides the tiles (teacher) or shrinks to one tile (student); expand brings
     them back.
4. Hide and show the box.
   - Expected: hiding leaves a small "Show video" pill in the same corner; tapping it restores the
     box.
5. Enter fullscreen (the fullscreen button in the lesson toolbar).
   - Expected: the video stays visible as a thin strip in the chosen corner and scrolls sideways
     when there are many tiles. Leaving fullscreen restores the normal box.
6. Switch the app to Arabic.
   - Expected: box labels, roster camera buttons, permission card, and status text are all in
     Arabic and readable; names and numbers stay left-to-right inside the Arabic text.
7. Switch to dark theme.
   - Expected: the box, tiles, roster chip, and permission card use dark surfaces with readable
     text.
8. Narrow windows: 390, 360, and 320 pixels wide.
   - Expected: the box shrinks, the header buttons stay at least 32 px tap targets, and nothing
     covers the slide's main question or the teacher's slide controls.

## Part D — Camera problems and permissions

1. Student denies the browser camera prompt.
   - Expected: the permission card says the camera is blocked and offers a retry; the teacher's
     roster shows the camera as blocked with a matching label, not a silent failure.
2. Student has no camera, or the camera is used by another app.
   - Expected: the student sees "No camera found" or "Camera in use" with a retry; the teacher
     sees the same problem on that student's tile.
3. Student taps "Not now" on the permission card.
   - Expected: the card closes, no camera starts, and the teacher still sees the student in voice.
4. iPhone: start the student's camera, lock the phone for 10 seconds, unlock.
   - Expected: the camera shows "Paused" while locked and resumes when the app returns. The
     teacher sees the same pause and resume.

## Part E — Mixed versions and drops

1. One student is on an older build (no video code) while others are new.
   - Expected: the older student stays voice-only; the teacher sees no camera button for them and
     nothing breaks for everyone else.
2. Teacher turns lesson video on while a lesson is already live with cameras off.
   - Expected: existing capable students get a video channel after one short reconnect; nothing
     else in the lesson restarts.
3. Student turns Wi-Fi off for 10 seconds, then back on.
   - Expected: voice and video return by themselves within about 10 seconds; the camera resumes
     without a new permission prompt.
4. Student refreshes the page during a live lesson.
   - Expected: voice returns; the camera must be allowed again by the teacher (permission is
     remembered on the device, so no second browser prompt).
5. Teacher refreshes the page during a live lesson.
   - Expected: video returns to every student after voice reconnects.

## Part F — Nothing is stored

- After a lesson, the Render logs show no camera descriptions, network addresses, ICE candidates,
  or media. The only video line allowed is the same TURN warning the voice script describes.
- No video, media, or stream data appears in MongoDB, and no microphone or camera indicator stays
  on after leaving the lesson.

## Part G — Browser and device matrix

Run Part A steps 2–4 and Part B step 1 on each row. Tick each device when the teacher sees the
student and the student sees the teacher.

| Device / browser | Notes | Result |
| --- | --- | --- |
| Windows, Chrome | Two windows or two devices | |
| Windows, Edge | | |
| macOS, Safari | | |
| iPhone, Safari | Lock and unlock during a call; camera should pause and resume | |
| Android, Chrome | | |
| WhatsApp in-app browser (iPhone and Android) | Some in-app browsers block the camera; if so, open the link in Safari/Chrome. Seeing the teacher should still work | |
| Camera denied | Blocked text plus a retry button on both student and teacher sides | |
| Computer with no camera | "No camera found" plus a retry button | |

Also check:

- Observer account (principal, admin) opens the same live lesson: no video box, no camera
  buttons, no permission card.
- A meeting-link lesson (for example Google Meet) starts with voice and video off; the teacher
  turns video on deliberately.

## How to report

For each failure send: device and browser, the step number, a screenshot of the video box, the
roster camera state, and what happened instead of the expected result.

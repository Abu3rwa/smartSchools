/** What was on screen at one second of a recorded live lesson, read from its event log. */
export const replayMomentAt = (replay, seconds, studentFilter = "") => {
  if (!replay) return null;
  const targetMs = seconds * 1000;
  let currentSlideIndex = 0;
  let activeSlideOffsetMs = 0;
  let slideHidden = false;
  let questionOpen = false;
  let paused = false;
  const revealed = new Set();
  const answers = [];
  const presenceEvents = [];
  for (const event of replay.events || []) {
    if (event.offsetMs > targetMs) break;
    if (event.type === "slide:changed") {
      currentSlideIndex = event.payload?.index ?? currentSlideIndex;
      activeSlideOffsetMs = event.offsetMs;
      slideHidden = false;
    } else if (event.type === "slide:hidden") {
      slideHidden = Boolean(event.payload?.hidden);
    } else if (event.type === "question:opened") {
      questionOpen = true;
    } else if (event.type === "question:closed") {
      questionOpen = false;
    } else if (event.type === "session:paused") {
      paused = true;
      questionOpen = false;
    } else if (event.type === "session:resumed") {
      paused = false;
    } else if (event.type === "results:revealed") {
      revealed.add(String(event.payload?.slideId));
      questionOpen = false;
    } else if (event.type === "answer:submitted") {
      answers.push(event);
    } else if (event.type.startsWith("presence:")) {
      presenceEvents.push(event);
    }
  }
  const slide = replay.lesson?.slides?.[currentSlideIndex];
  return {
    currentSlideIndex,
    activeSlideOffsetMs,
    slideHidden,
    questionOpen,
    paused,
    slide,
    revealed: Boolean(slide && revealed.has(String(slide._id))),
    answers: answers.filter((event) =>
      String(event.payload?.slideId) === String(slide?._id) &&
      (!studentFilter || String(event.payload?.studentId) === studentFilter),
    ),
    presenceEvents: presenceEvents.filter((event) =>
      !studentFilter || String(event.actor?.userId || event.payload?.studentId) === studentFilter),
  };
};

/** The recorded slide changes just before and just after this moment, for Previous and Next. */
export const replayNeighbours = (replay, moment) => {
  const changes = (replay?.events || []).filter((event) => (
    event.type === "slide:changed" && Number.isInteger(event.payload?.index)
  ));
  const offset = moment?.activeSlideOffsetMs ?? 0;
  const elsewhere = (event) => event.payload.index !== moment?.currentSlideIndex;
  const start = { offsetMs: 0, payload: { index: 0 } };
  return {
    // The lesson starts on its first slide without a slide change, so Previous can still reach it.
    previous: [...changes].reverse().find((event) => event.offsetMs < offset && elsewhere(event))
      || (moment && offset > 0 && elsewhere(start) ? start : undefined),
    next: changes.find((event) => event.offsetMs > offset && elsewhere(event)),
  };
};

export const replayDurationSeconds = (replay) =>
  Math.max(1, Math.ceil((replay?.session?.durationMs || 1000) / 1000));

/**
 * True when playing from one second to the next lands on a question the student has not tried yet.
 * The replay stops there, so the lesson never moves on while the student is still thinking.
 */
export const stopsForQuestion = (replay, fromSeconds, toSeconds, triedSlideIds = new Set()) => {
  const before = replayMomentAt(replay, fromSeconds);
  const after = replayMomentAt(replay, toSeconds);
  return Boolean(
    after?.slide?.question &&
    after.currentSlideIndex !== before?.currentSlideIndex &&
    !triedSlideIds.has(String(after.slide._id)),
  );
};

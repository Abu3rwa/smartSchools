# Academic Excellence: teaching status and the loop — build plan

smartSchools (GitHub Abu3rwa/smartSchools). Plan date: 17 Dec 2026 (updated the same evening after the grid simulation).
Status: design agreed in debate (proposer: Claude, critic: second agent). Final decisions: Abdu. No code written yet.

---

## 1. Outcome of the debate

The design held up and got tighter in six places:

1. Standards live per semester or full year, not per unit.
2. Score cells come from a pool of recent questions, not one answer.
3. Each standard uses its own most recent work. No look-back window; each score shows its age instead.
4. A passed re-check resets the evidence, but only if it meets the same rules.
5. Four statuses, with only Not yet triggering a support lesson.
6. A stuck student leaves the automatic loop after two rounds and goes to the teacher, with evidence.

Parked for a later round: scoring of short answers and written responses (auto-marking, AI rubric drafts, teacher review screen).

---

## 2. Core principles

- **The standard is the home of the loop.** Units become a filter only.
- **Every question carries a standard.** Live lessons, in-app assessments, Google Forms, homework, classwork, quizzes.
- **Two pictures, kept apart.**
  - Teaching status = "Do I reteach?" Fast, uses all tagged work.
  - Report level = "What do parents see?" Solid, uses only the sources the admin chooses (quizzes by default).
- **Each standard keeps its own score.** New work on one standard never touches another. A standard taught last month keeps its score until new work on that standard arrives.
- **Scores are on a 0–4 scale with decimals** (e.g. 2.60, 3.23). 0 means the student answered and got nothing right. A student with no answers on a standard has no score and is not counted.
- **Everything is configurable**, with sensible defaults. Basic settings for most admins, Advanced for the rest.
- **The app drafts, the teacher decides.** Nothing reaches students without teacher review.

---

## 3. Score cell for a standard (teaching status)

The number in a student's cell for a standard comes from the **most recent 10+ questions on that standard**, taken from **at least 2 past sources** (normally the last live lesson + the last assignment, classwork or quiz), pooled by questions, then shown on a **0–4 scale with two decimals**.

This is the "most recent evidence" approach from standards-based grading (Ken O'Connor; Thomas Guskey), applied **per standard**: only that standard's own latest work counts, however long ago it was.

### Algorithm

1. Collect all tagged answers for this student and this standard only, newest first. No time limit.
2. If there is a passed, valid re-check, drop everything older than it.
3. Take whole assessments, newest first (never cut one in half), until both are true:
   - at least `minQuestions` questions (default 10), and
   - at least `minSources` assessments (default 2), preferably the last live lesson + the last assignment.
4. Pool by questions: `score = sum(correct, weighted) / sum(possible, weighted)`.
   - Example: live lesson 6/15 + Google Form 20/25 = 26/40 = 65%.
5. Apply source weights if set (default: all equal).
6. Convert the percentage to the 0–4 scale (see below).
7. If the floor is not met with all the work there is → **early read** (see section 5).
8. Show the age of the newest work used, e.g. **"2.60 · 6 weeks old"**. Cells older than the stale mark (default 4 weeks) are faded, never removed.

### Converting to 0–4
Decimals follow the band cut-offs, so the 0–4 number and the status always agree:

| Percentage | 0–4 score |
|---|---|
| 0% (answered, none right) | 0.00 |
| 0 to below 50% | 0.00 to below 2.00 |
| 50 to below 75% | 2.00 to below 3.00 |
| 75 to below 90% | 3.00 to below 4.00 |
| 90% and up | 4.00 |

Example: 65% → 2.60. Changing a cut-off in settings moves the conversion with it.

### Who is counted
- Answered at least one question on the standard → has a score, even 0.00.
- No answers on the standard → blank cell, **"not counted"**. Left out of class averages and band counts.
- The class summary shows e.g. "13 scored, 2 not counted".

### Special cases

| Case | Rule (default) | Configurable |
|---|---|---|
| Absent from the live lesson | Use the last 2 assignments | Yes: use 2 assignments / show early read |
| Fewer than 10 questions in the pair | Add the assessment before, then the one before | `minQuestions` |
| No answers at all on the standard | Blank, not counted | — |
| Old evidence (standard not taught lately) | Score kept, age shown, faded after the stale mark | `staleWeeks` |
| Pre-test / pre-check | Ignored | Count / ignore |
| Untagged question | Not counted, warning shown when written | Warning on / off |
| Pending (unconfirmed) scores | Never count until confirmed | — |

### Teacher view: sources counted (dropdown)
On the Academic Excellence page the teacher can pick how many evidence sources the grid counts: **1 to 5, default 2**.
- It filters the grid only: each cell is recalculated from the last N sources on that standard.
- A standard with fewer sources than selected **still shows**, using what there is, with a note like **"2 of 3 sources"**.
- The `minQuestions` floor still applies. Below it the cell shows an early read.
- By default the dropdown changes only what the teacher sees. Support rounds, alerts and report level keep using the school's setting (`minSources`, default 2), so a teacher viewing 1 source can't start a round from a single lesson. (Open decision 7.)
- The choice is remembered per teacher.

### Terms
Live lessons, in-app assessments, Google Forms, homework, classwork and quizzes are called **evidence sources**. Each one a student answers is one source.

### Quizzes
Quizzes count toward teaching status as an assignment **and** toward report level. The shared Meets mark keeps both pictures consistent.

---

## 4. Statuses (bands)

| Status | Default range | 0–4 score | Action |
|---|---|---|---|
| Not yet | below 50% | 0.00–1.99 | One-tap support lesson (one per standard, whole group) |
| Approaching | 50–74% | 2.00–2.99 | Extra practice on that standard; next assessment picks them up |
| Meets | 75–89% | 3.00–3.99 | Move on |
| Exceeds | 90%+ | 4.00 | Optional extension |

All cut-offs are admin-configurable. Meets is shared with report level (default 75%).

---

## 5. Early read (below the floor)

- Instead of a gray cell, show e.g. **"Leaning Not yet · 5 questions"**.
- An early read is a hint: it **cannot start a support round on its own**.
- Shows how many questions are still needed.

---

## 6. Respond, verify, continue

### Respond
- On a Not yet group, one tap drafts: **support live lesson + practice + re-check**, all tagged with the standard.
- Teacher reviews before students see anything.
- Teacher can add students to a running round without closing it for others.

### Verify (re-check)
- Only the re-check proves improvement; practice does not.
- A re-check counts only if it meets the same rules (`minQuestions`, at least one produced answer when enabled).
- **Passed valid re-check = reset point**: evidence older than it is dropped for that standard.
- Failed re-check: older evidence stays (it is the truth).
- Round closes when everyone meets, or when the admin's share is reached (e.g. 80%).

### The stuck student
1. Fails re-check once → one more round, **different approach**, smaller group.
2. Fails twice → leaves the automatic loop. Status stays Not yet.
3. Teacher gets a **flag**:
   - shows the questions missed on both re-checks, side by side, with the student's answers;
   - suggests a possible earlier missing skill as a "maybe", not a verdict;
   - stays pinned on the dashboard until closed;
   - closing requires a short note on what the teacher did;
   - reminder after 3 days if still open;
   - optional escalation to a coordinator after 7 days (Advanced).

### Continue
- Not yet students carry forward across units and weeks.
- Reminder on follow-up date and when a re-check is finished.

---

## 7. Report level (parents)

- Sources: admin chooses (default: quizzes only).
- Period: semester (default) or full year.
- Missing work: left out by default (or count as 0).
- Optional: newer quizzes count more.
- Meets mark shared with teaching status.

---

## 8. Admin settings

School-wide defaults; each can be overridden per grade or subject.

### Basic
| Setting | Default |
|---|---|
| Evidence rule | Last live lesson + last assignment (alt: last N questions, any source) |
| Minimum questions | 10 |
| Minimum sources | 2 |
| Teacher view dropdown (sources counted) | On, range 1–5, default 2 |
| Stale mark (fade cell, keep score) | 4 weeks |
| Score display | 0–4 with two decimals (option: percentage) |
| Sources counted for teaching status | All on (live, in-app, Google Form, homework, classwork, quiz) |
| Absent from live lesson | Use last 2 assignments |
| Report level sources | Quizzes |
| Report period | Semester |
| Meets mark | 75% |
| Standards period | Full year (or semester) |

### Advanced
| Setting | Default |
|---|---|
| Band cut-offs (Not yet / Approaching / Exceeds) | 50 / 75 / 90 (must go up in order; settings refuse overlapping or out-of-order cut-offs, overrides included) |
| Class share needed for "On track" | 60% of the class scored (no fixed student count) |
| Source weights | All equal |
| Question-type weights (MC counts less) | On |
| Require one produced answer | On |
| Pre-checks | Ignored |
| Untagged question warning | On |
| Teacher manual override (with note) | On |
| Round close rule | Everyone meets (alt: share %) |
| Rounds before flag | 2 |
| Flag reminder | 3 days |
| Escalate to coordinator | Off (7 days when on) |
| AI practice review before students see it | Required |
| Report: missing work | Left out |
| Report: newer quizzes weigh more | Off |

---

## 9. Build plan (phases)

### Phase 0 — Fix wrong outcomes today
- Failed re-check must not show "Ready to close" (`supportOutcome.js`).
- Supporting / moving on one student must not close the round for others (`reteachCycleService.js`, `CellDrawer.jsx`).
- Practice answers must not mark "Met after support" before the re-check.

### Phase 1 — Settings model
- Add an Academic Excellence settings schema with all Basic + Advanced fields and defaults.
- School default + grade/subject override resolution.
- Admin settings page: Basic visible, Advanced collapsed.

### Phase 2 — Standards off units
- Standards attached to semester / full year; units become a filter.
- Responses and support rounds keyed by standard (+ period), not unit (`collectUnitEvidence.js`, decision queue).
- Migration for existing unit-linked rounds.

### Phase 3 — Tag everywhere
- Standard field on live lesson questions, homework, classwork self-check, in-app, Google Form import, quizzes.
- Suggested standards for Google Form questions.
- Untagged-question warning at authoring time; count of untagged shown per assessment.
- Gradebook quizzes count without an admin switch (`gradebookEvidenceSource.js`).

### Phase 4 — Score cell engine
- Replace "latest result decides" (`standardLevelPolicy.js`, `evidenceRow.js`) with the pooled algorithm in section 3.
- Per-standard most recent evidence (no window), 0–4 conversion, age display and stale fade, not-counted state, source/question-type weights, min questions, min sources, reset point, absence rule, pre-check exclusion.
- Early read state.
- Teacher view dropdown (1–5 sources, default 2) with "N of M sources" note; view-only by default.
- Unit tests for every case in section 3, including the 65% → 2.60 example, 0.00 for answered-none-right, and blank for no answers.

### Phase 5 — Bands and decisions
- Four statuses from configurable cut-offs.
- Decision queue: Not yet → support; Approaching → practice; no "On track" while most of the class is unassessed ("Assess N more students first").
- Added 17 Dec 2026:
  - Coverage check: "On track" needs a set share of the class scored (`coverageMinPercent`, default 60%, no fixed student count so small classes are not blocked). Below it the card says "Assess N more students first". Each student still shows their own status, and a Not yet student still gets a decision straight away.
  - Cut-off check: settings refuse band cut-offs that overlap or go out of order (Not yet < Meets < Exceeds), on the server and on the admin page, for the school default and each override.
  - Most-missed questions: each standard lists the questions its Not yet group missed most, from the work their scores used. Display only; it does not change who gets support.
- Later (not in Phase 5): prerequisite checks between standards before "Meets, move on"; richer extension lessons (Phase 6).

### Phase 6 — One-tap respond
- Generate support live lesson + practice + re-check from a Not yet group, tagged with the standard.
- Teacher review step; add students to a running round.
- Built 17 Dec 2026 (behind the new scoring switch):
  - One tap starts the round for the Not yet group and drafts an in-app practice and an in-app re-check. The drafted questions wait on the round; students see nothing until the teacher reviews them and presses Send.
  - Review shows every question with its answer and marks the ones the AI wrote. The teacher can leave any out. An AI-written re-check question still goes through the pool approval it always needed.
  - "Build support lesson" opens the live lesson builder with the standard filled in. The teacher sees the cost before anything is generated.
  - Not yet and Approaching students can be added to a running round. They join its practice and re-check without closing the round for anyone else.
  - Still to do: let the teacher pick the practice and re-check format (Google Form, in-app assessment or live lesson). Today both are in-app.

### Phase 7 — Verify, stuck student, continue
- Re-check validity rules and reset point.
- Two-round limit, flag with missed-question evidence, pin, note-to-close, reminders, optional escalation.
- Carry forward across units; follow-up reminders; re-check finished alert.

### Phase 8 — Report level
- Report level from admin-chosen sources and period, shared Meets mark, missing-work rule.

### Phase 9 — Clean-up
- One name per action in Respond; trim card actions.
- Remove dead "Not enough evidence" path / old wording; update in-app guide.

---

## 10. Open decisions for Abdu

1. Meets mark: **75%** (agreed in debate) vs 80% from the 15 Dec plan — debate recommends 75.
2. Minimum sources: 2 (default) — confirm.
3. Stale mark: 4 weeks (fade only, score kept) — confirm.
4. Hard vs easy question sets: pooling across sources covers most of it; question difficulty weighting is a possible later setting.
5. Scoring of written answers (parked): auto-mark list for teacher to scan, AI rubric drafts, pending queue.
6. Later option (Marzano 0–4 scale): tag questions by level (2 = simpler, 3 = target, 4 = beyond) so the score reflects which levels a student gets right, not only the percentage. Default tag 3. This would also handle hard vs easy question sets.
7. Teacher dropdown: view only (recommended), or also used for support rounds and alerts.

## Update, Dec 17: Phase 6 replaced by copy prompts

Abdu stopped the one-tap support round (too complicated, and it errored). In its place:
- **Copy AI prompt** on each standard's Not yet and Approaching groups (behind the new scoring switch). Kinds: full pack, live lesson, Google Form, in-app assessment, study guide PDF. The prompt covers the whole group: subject, grade, standard code and text, each student only as "Student 1, Student 2..." with their score, and every question the group answered on the standard (most-missed first, up to 40) with its wording, the correct answer, right of answers, and each wrong option chosen with counts. Typed answers are counted, never quoted, and any student name, email or long number in copied text is blanked out. Before making anything, the AI asks the teacher with tap-to-choose options: how many teaching slides, how many quiz questions, and whether to add a study guide PDF. All questions it writes are clickable (multiple choice or true/false). It asks for new questions on the same ideas, never the missed or exam questions, never mentioning an exam, files tagged with the standard code and saved to the teacher's organized Drive folder with download links. No AI cost in the app.
- **Evidence list** in the cell drawer: every source behind a student's score on a standard, with date, right of total, percent, and whether it counted or why not.
- With the switch on, student rows, the status filter, the grid cell, and the drawer's status, next step and gap note use the new scores. The one-tap support round's server routes are removed.

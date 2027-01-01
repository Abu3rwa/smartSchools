// The words on the Personal Learning Plan reports, in both languages. A test
// checks that both have the same keys. What a teacher typed is never translated.

const en = {
    language: 'en',
    locale: 'en-GB',
    dir: 'ltr',
    plan: 'Personal Learning Plan',
    staffOnly: 'Staff only',
    staffOnlyLong: 'Staff only. Do not give this to families.',
    page: 'Page',
    of: 'of',
    notSet: 'Not set',
    student: 'Student',
    grade: 'Grade {value}',
    recordStatus: { in_progress: 'In progress', submitted: 'Sent for review', locked: 'Locked' },
    award: { none: 'No decision yet', selected: 'Selected for the award', not_selected: 'Not selected' },
    level: { emerging: 'Emerging', developing: 'Developing', strong: 'Strong' },
    theme: { confidence: 'Confidence', hope: 'Hope', wisdom: 'Wisdom' },
    goalType: { character: 'Character goal', academic: 'Academic goal' },
    goalStatus: { active: 'Active', completed: 'Completed', carried_forward: 'Carried forward', archived: 'Archived' },
    milestoneStatus: { pending: 'Pending', achieved: 'Achieved', adjusted: 'Adjusted' },
    reviewOutcome: { continue: 'Keep going', revise: 'Revised', complete: 'Completed' },
    taskStatus: {
        assigned: 'Assigned', in_progress: 'In progress', submitted_by_student: 'Submitted by student',
        reviewed: 'Reviewed', completed: 'Completed', needs_revision: 'Needs revision'
    },
    evidenceType: { observation: 'Observation', incident: 'Incident', positive_example: 'Positive example', reflection: 'Reflection' },
    practiceKind: { spelling_session: 'Spelling session', map_practice_plan: 'MAP practice plan', map_practice_assignment: 'MAP practice test' },
    readers: { staff: 'Staff only', family: 'Staff and family' },
    practiceSource: { ai_suggested: 'Suggested by AI, confirmed by teacher', teacher: 'Added by teacher' },
    report: {
        school: 'School', classNotSet: 'Class not set', teacherNotSet: 'Not recorded', noRound: 'Unassigned round', noTrait: 'Trait not tagged',
        trait: 'Trait', goal: 'Untitled goal', task: 'Untitled task', milestone: 'Milestone', practice: 'Unlinked practice', byTeacher: 'Recorded by teacher',
        reviewed: 'Reviewed {date}', positive: 'Positive observations', traits: 'Traits noticed', goals: 'Goals', tasks: 'Tasks', average: 'Average trait score',
        noScores: 'No scores yet', goalCount: '{total} · {done} complete', taskCount: '{total} · {done} done',
        teacher: 'Teacher', year: 'Academic year', themeIs: 'Theme', made: 'Made on', awardNote: 'Award decision note',
        glance: 'At a glance', late: 'Late tasks: {count}', strengths: 'Character strengths noticed',
        strengthsHelp: 'The number of positive notes, observations and reflections for each trait.',
        strengthsNone: 'No positive observations have been recorded for this round yet.',
        scores: 'Trait scores', scoresHelp: 'From 0 to 5, set by the homeroom teacher from the notes of the round.',
        scoresNone: 'No trait scores have been saved for this round.',
        goalsTitle: 'Goals and tasks', goalsNone: 'No goals or tasks have been recorded for this round.',
        start: 'Where the student started', success: 'What success looks like', target: 'Target', check: 'Check-in', due: 'due {date}',
        progress: 'Teacher progress note', lastReview: 'Last review', linked: 'Linked practice', noTasks: 'No tasks linked to this goal yet.',
        taskName: 'Task', status: 'Status', dueDate: 'Due', feedback: 'Teacher feedback', noDue: 'No due date', noFeedback: 'No feedback yet',
        wrote: 'The student wrote', pastDue: 'Late', noGoalTasks: 'Tasks without a goal',
        log: 'Observation log', logNone: 'Nothing has been recorded for this student yet.', needsCheck: 'Needs review',
        date: 'Date', kind: 'Kind', note: 'Note', readers: 'Who can read it', writer: 'Written by',
        omitted: '{count} earlier entries are not printed here; the full log stays in the Personal Learning Plan.',
        problems: 'Problems and follow-up', problemsNone: 'No problems in this time.', problem: 'Problem', next: 'Next step', family: 'Family contact',
        stepDone: 'Done {date}', stepBy: 'By {date}', noStep: 'No next step', noNote: 'No words were written.'
    },
    category: {
        disruptive: 'Disruption', disrespectful: 'Disrespect', tardiness: 'Late arrival', truancy: 'Missed class', academic_dishonesty: 'Academic dishonesty',
        bullying: 'Bullying', technology_misuse: 'Technology misuse', dress_code: 'Dress code', other: 'Other'
    },
    severity: { minor: 'Minor', moderate: 'Moderate', serious: 'Serious' },
    contact: {
        not_sent: 'No message sent', recorded: 'Contact recorded', draft: 'Message not sent yet', queued: 'Message waiting to be sent',
        awaiting_review: 'Message waits for a leader', sent: 'Message sent', failed: 'Message not sent: it failed', visible: 'Shown on the family page'
    },
    contactMethod: { phone: 'by phone', email: 'by email', in_person: 'in person', letter: 'by letter', other: 'another way' },
    period: { round: 'This round', semester_1: 'Semester 1', semester_2: 'Semester 2', full_year: 'Full year' },
    family: {
        page1: "Who I am and how I'm growing",
        page2: "What I'm working on",
        class: 'Class', teacher: 'Teacher', time: 'Time', date: 'Date',
        strengths: 'My strengths', noteCountOne: '1 shared note', noteCount: '{count} shared notes',
        saw: 'What my teachers saw', kinds: { positive: 'Positive', observation: 'Observation', reflection: 'Reflection' }, awards: 'My awards', moreAwards: 'More awards: {count}',
        characterGoal: 'My character goal', learningGoal: 'My learning goal',
        start: 'Where I started', now: 'Now', next: 'Next step',
        nowTasks: '{done} of {total} tasks done', nowSteps: '{done} of {total} small steps done', goalMet: 'I met this goal', working: 'I am working on it',
        levels: { not_yet: 'Not yet', almost: 'Almost', met: 'Met' },
        tasks: 'My tasks', tasksDone: '{done} of {total} done', nextTask: 'Next: {title}',
        words: 'In my words', message: 'From my teacher', home: 'How home can help',
        sign: 'We talked about this plan', signStudent: 'Student', signParent: 'Parent', signTeacher: 'Teacher',
        empty: 'There is nothing to show here yet. Your teacher will add to this plan soon.'
    }
};

const ar = {
    language: 'ar',
    locale: 'ar-LY',
    dir: 'rtl',
    plan: 'خطة التعلم الشخصية',
    staffOnly: 'للموظفين فقط',
    staffOnlyLong: 'للموظفين فقط. لا تُعطَ هذه الورقة للأسر.',
    page: 'صفحة',
    of: 'من',
    notSet: 'غير محدد',
    student: 'الطالب',
    grade: 'الصف {value}',
    recordStatus: { in_progress: 'قيد العمل', submitted: 'أُرسلت للمراجعة', locked: 'مغلقة' },
    award: { none: 'لا يوجد قرار بعد', selected: 'اختير للجائزة', not_selected: 'لم يُختر' },
    level: { emerging: 'في البداية', developing: 'في نمو', strong: 'قوي' },
    theme: { confidence: 'الثقة', hope: 'الأمل', wisdom: 'الحكمة' },
    goalType: { character: 'هدف الشخصية', academic: 'هدف أكاديمي' },
    goalStatus: { active: 'قيد العمل', completed: 'تحقق', carried_forward: 'محفوظ لوقت لاحق', archived: 'موضوع جانبًا' },
    milestoneStatus: { pending: 'للتنفيذ', achieved: 'تمت', adjusted: 'تغيّرت' },
    reviewOutcome: { continue: 'متابعة العمل', revise: 'تغيّر الهدف', complete: 'تحقق' },
    taskStatus: {
        assigned: 'للتنفيذ', in_progress: 'بدأت', submitted_by_student: 'أرسلها الطالب', reviewed: 'قرأها المعلم', completed: 'منجزة', needs_revision: 'تحتاج إلى تعديل'
    },
    evidenceType: { observation: 'ملاحظة', incident: 'مشكلة', positive_example: 'إيجابية', reflection: 'تأمل' },
    practiceKind: { spelling_session: 'جلسة إملاء', map_practice_plan: 'خطة تدريب MAP', map_practice_assignment: 'اختبار تدريبي MAP' },
    readers: { staff: 'الموظفون فقط', family: 'الموظفون والأسرة' },
    practiceSource: { ai_suggested: 'اقترحه الذكاء الاصطناعي وأكده المعلم', teacher: 'أضافه المعلم' },
    report: {
        school: 'المدرسة', classNotSet: 'الفصل غير محدد', teacherNotSet: 'غير مسجل', noRound: 'بدون جولة', noTrait: 'بدون سمة',
        trait: 'السمة', goal: 'هدف بدون عنوان', task: 'مهمة بدون عنوان', milestone: 'خطوة', practice: 'تدريب غير مرتبط', byTeacher: 'سجلها معلم',
        reviewed: 'رُوجع في {date}', positive: 'ملاحظات إيجابية', traits: 'سمات ملحوظة', goals: 'الأهداف', tasks: 'المهام', average: 'متوسط درجة السمات',
        noScores: 'لا توجد درجات بعد', goalCount: '{total} · تحقق {done}', taskCount: '{total} · أُنجز {done}',
        teacher: 'المعلم', year: 'العام الدراسي', themeIs: 'الموضوع', made: 'أُعد في', awardNote: 'ملاحظة قرار الجائزة',
        glance: 'نظرة سريعة', late: 'المهام المتأخرة: {count}', strengths: 'نقاط القوة في الشخصية',
        strengthsHelp: 'عدد الملاحظات الإيجابية والملاحظات والتأملات لكل سمة.',
        strengthsNone: 'لم تُسجل ملاحظات إيجابية في هذه الجولة بعد.',
        scores: 'درجات السمات', scoresHelp: 'من 0 إلى 5، يحددها معلم الفصل من ملاحظات الجولة.',
        scoresNone: 'لم تُحفظ درجات للسمات في هذه الجولة.',
        goalsTitle: 'الأهداف والمهام', goalsNone: 'لم تُسجل أهداف أو مهام في هذه الجولة.',
        start: 'من أين بدأ الطالب', success: 'كيف نعرف أن الهدف تحقق', target: 'الموعد', check: 'المراجعة', due: 'قبل {date}',
        progress: 'ملاحظة المعلم عن التقدم', lastReview: 'آخر مراجعة', linked: 'تدريب مرتبط', noTasks: 'لا توجد مهام لهذا الهدف بعد.',
        taskName: 'المهمة', status: 'الحالة', dueDate: 'الموعد', feedback: 'ملاحظات المعلم', noDue: 'بدون موعد', noFeedback: 'لا توجد ملاحظات بعد',
        wrote: 'كتب الطالب', pastDue: 'متأخرة', noGoalTasks: 'مهام بدون هدف',
        log: 'سجل الملاحظات', logNone: 'لم يُسجل شيء لهذا الطالب بعد.', needsCheck: 'تحتاج إلى مراجعة',
        date: 'التاريخ', kind: 'النوع', note: 'الملاحظة', readers: 'من يمكنه قراءتها', writer: 'كتبها',
        omitted: '{count} من الملاحظات الأقدم لا تظهر هنا، ويبقى السجل الكامل في خطة التعلم الشخصية.',
        problems: 'المشكلات والمتابعة', problemsNone: 'لا توجد مشكلات في هذه الفترة.', problem: 'المشكلة', next: 'الخطوة التالية', family: 'التواصل مع الأسرة',
        stepDone: 'تمت في {date}', stepBy: 'قبل {date}', noStep: 'لا توجد خطوة تالية', noNote: 'لم يُكتب نص.'
    },
    category: {
        disruptive: 'تشويش', disrespectful: 'عدم احترام', tardiness: 'تأخر', truancy: 'تغيب عن الحصة', academic_dishonesty: 'عدم أمانة أكاديمية',
        bullying: 'تنمر', technology_misuse: 'سوء استخدام التقنية', dress_code: 'الزي المدرسي', other: 'أخرى'
    },
    severity: { minor: 'بسيط', moderate: 'متوسط', serious: 'جسيم' },
    contact: {
        not_sent: 'لم تُرسل رسالة', recorded: 'سُجل التواصل', draft: 'لم تُرسل الرسالة بعد', queued: 'الرسالة بانتظار الإرسال',
        awaiting_review: 'الرسالة بانتظار القائد', sent: 'أُرسلت الرسالة', failed: 'لم تُرسل الرسالة بسبب خطأ', visible: 'تظهر في صفحة الأسرة'
    },
    contactMethod: { phone: 'بالهاتف', email: 'بالبريد الإلكتروني', in_person: 'وجهًا لوجه', letter: 'برسالة ورقية', other: 'بطريقة أخرى' },
    period: { round: 'هذه الجولة', semester_1: 'الفصل الدراسي الأول', semester_2: 'الفصل الدراسي الثاني', full_year: 'العام كله' },
    family: {
        page1: 'من أنا وكيف أنمو',
        page2: 'ما أعمل عليه',
        class: 'الفصل', teacher: 'المعلم', time: 'الفترة', date: 'التاريخ',
        strengths: 'نقاط قوتي', noteCountOne: 'ملاحظة واحدة', noteCount: 'عدد الملاحظات: {count}',
        saw: 'ما لاحظه معلمي', kinds: { positive: 'إيجابية', observation: 'ملاحظة', reflection: 'تأمل' }, awards: 'جوائزي', moreAwards: 'جوائز أخرى: {count}',
        characterGoal: 'هدفي في الشخصية', learningGoal: 'هدفي في التعلم',
        start: 'من أين بدأت', now: 'الآن', next: 'الخطوة التالية',
        nowTasks: 'أنجزت {done} من {total} مهام', nowSteps: 'أنجزت {done} من {total} خطوات صغيرة', goalMet: 'حققت هذا الهدف', working: 'أعمل عليه',
        levels: { not_yet: 'ليس بعد', almost: 'قريبًا', met: 'تحقق' },
        tasks: 'مهامي', tasksDone: 'أنجزت {done} من {total}', nextTask: 'التالية: {title}',
        words: 'بكلماتي', message: 'من معلمي', home: 'كيف يساعد البيت',
        sign: 'تحدثنا عن هذه الخطة', signStudent: 'الطالب', signParent: 'ولي الأمر', signTeacher: 'المعلم',
        empty: 'لا يوجد ما يُعرض هنا بعد. سيضيف معلمك إلى هذه الخطة قريبًا.'
    }
};

export const PLP_REPORT_TEXT = { en, ar };
export const reportText = (language) => PLP_REPORT_TEXT[language] || en;
export const fill = (sentence, values) => sentence.replace(/\{(\w+)\}/g, (whole, key) => String(values[key] ?? whole));

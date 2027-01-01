import PlpEvidence from '../../models/PlpEvidence.js';
import PlpGoal from '../../models/PlpGoal.js';
import PlpTask from '../../models/PlpTask.js';
import { finishLinkedTasks } from '../plpTaskWorkService.js';
import PlpTraitConfig from '../../models/PlpTraitConfig.js';
import { toEntryDto } from '../behavior/teacherBehaviorService.js';
import { buildPlpReportModel, formatReportDate } from '../plpReportModel.js';
import { fill, reportText } from '../plpReportText.js';
import { listTraitScores } from '../plpTraitScores.js';
import { loadBehaviorEvents } from '../studentGrowth/noteService.js';

const toId = (value) => (value ? String(value._id || value) : '');
const groupBy = (rows, keyOf) => rows.reduce((map, row) => map.set(keyOf(row), [...(map.get(keyOf(row)) || []), row]), new Map());

/** Everything in the plans of these students, read for the whole group at once. Staff only. */
export const loadStaffData = async ({ req, scope, classroom, studentIds, period, loadEvents = loadBehaviorEvents }) => {
    const inRecords = { school: req.schoolId, plpRecord: { $in: period.records.map((row) => row._id) } };
    await finishLinkedTasks({ schoolId: req.schoolId, filter: { plpRecord: inRecords.plpRecord } });
    const [notes, goals, tasks, traits, events] = await Promise.all([
        PlpEvidence.find(inRecords).populate('traitId', 'name').populate('teacher', 'firstName lastName').sort({ createdAt: -1 }).lean(),
        PlpGoal.find(inRecords).sort({ createdAt: -1 }).lean(),
        PlpTask.find(inRecords).sort({ dueDate: 1, createdAt: -1 }).lean(),
        PlpTraitConfig.find({ school: req.schoolId, isActive: true }).select('name themeCode displayOrder').sort({ displayOrder: 1, name: 1 }).lean(),
        loadEvents({
            req, scope, classes: [classroom], studentId: studentIds.length === 1 ? studentIds[0] : null,
            match: { incidentType: { $ne: 'positive' } }, limit: 1000
        })
    ]);
    const byRecord = (rows) => groupBy(rows, (row) => toId(row.plpRecord));
    return {
        traits,
        notesOf: byRecord(notes.filter((row) => period.includes(row.createdAt))),
        goalsOf: byRecord(goals.filter(period.hasGoal)),
        tasksOf: byRecord(tasks),
        // Without Behavior there is no list of problems; the notes still have them.
        problemsOf: scope.behaviorEnabled
            ? groupBy(events.items.filter((row) => row.student && period.includes(row.incidentDate)), (row) => toId(row.student))
            : null
    };
};

const problemRow = (event, t) => {
    const row = toEntryDto(event);
    const date = (value) => formatReportDate(value, t.locale);
    const method = t.contactMethod[row.communication.method];
    const step = row.followUp.completedAt
        ? fill(t.report.stepDone, { date: date(row.followUp.completedAt) })
        : row.followUpDate && fill(t.report.stepBy, { date: date(row.followUpDate) });
    return {
        category: t.category[row.category] || row.category,
        severity: t.severity[row.severity] || row.severity,
        date: date(row.occurredAt),
        place: row.place ? row.place[t.language] || row.place.key : '',
        text: row.notes,
        next: [row.followUpAction, step].filter(Boolean).join('. '),
        contact: [t.contact[row.communication.status] || t.contact.not_sent, row.communication.status === 'recorded' && method].filter(Boolean).join(', ')
    };
};

/** One student's part of the staff file: one model for each round of the chosen time. */
export const buildStaffStudent = ({ student, classroom, school, teacherNames, period, data, language, now }) => {
    const t = reportText(language);
    const own = period.records.filter((row) => toId(row.student) === toId(student));
    const modelOf = (record) => {
        const id = toId(record);
        const goals = data.goalsOf.get(id) || [];
        const goalIds = new Set(goals.map(toId));
        return buildPlpReportModel({
            record: { ...record, student, class: classroom, teacher: teacherNames.get(toId(record.teacher)) },
            goals,
            tasks: (data.tasksOf.get(id) || []).filter((task) => goalIds.has(toId(task.plpGoal))),
            evidence: data.notesOf.get(id) || [],
            school,
            traitScores: listTraitScores({ record, traits: data.traits }),
            generatedAt: now,
            language
        });
    };
    return {
        periodName: t.period[period.key],
        // A student without a record still gets a page that says so.
        models: (own.length ? own : [{ _id: '', academicYear: period.academicYear, status: 'in_progress' }]).map(modelOf),
        problems: data.problemsOf && (data.problemsOf.get(toId(student)) || []).map((row) => problemRow(row, t))
    };
};

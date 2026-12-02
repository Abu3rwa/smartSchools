/**
 * Data repair for the one curriculum map saved against a class from another
 * academic year (found 2026-12-01: map 6b0e880ac50301581cb9c65a "ELA Curriculum
 * Map" 2026-2027 points at the 2025-2026 Grade 5-R class and isCurrent is false,
 * so Create Lesson Plan shows "No current curriculum map for this class and
 * subject").
 *
 * Dry-run by default: prints the before/after state and refuses to continue if
 * the map is not in the expected broken state, if the target class is missing or
 * mismatched, or if another current map already exists for the same scope.
 * Pass --apply only with the user's explicit approval; it cannot be guessed from
 * an earlier dry run.
 *
 * Usage:
 *   node scripts/repairCurriculumMapClassScope.js            (dry run)
 *   node scripts/repairCurriculumMapClassScope.js --apply    (write)
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { pathToFileURL } from 'node:url';

export const REPAIR_TARGET = Object.freeze({
    mapId: '6b0e880ac50301581cb9c65a',
    academicYear: '2026-2027',
    fromClassId: '69c25791d9eb702cac95a7d1',
    toClassId: '69905d095a92ffed6dc078bb'
});

const toObjectId = (value) => (
    value instanceof mongoose.Types.ObjectId ? value : new mongoose.Types.ObjectId(String(value))
);

const idOf = (value) => {
    if (!value) return null;
    return String(value._id || value);
};

export const repairCurriculumMapClassScope = async ({
    connection,
    apply = false,
    logger = console,
    target = REPAIR_TARGET
} = {}) => {
    const maps = connection.collection('curriculummaps');
    const classes = connection.collection('classes');
    const result = {
        applied: false,
        repaired: false,
        alreadyRepaired: false,
        before: null,
        after: null,
        targetClass: null,
        conflict: null,
        problems: []
    };

    const map = await maps.findOne({ _id: toObjectId(target.mapId) });
    if (!map) {
        result.problems.push(`Curriculum map ${target.mapId} was not found.`);
        return result;
    }

    const currentClassId = idOf(map.classId);
    result.before = {
        mapId: String(map._id),
        title: map.title,
        academicYear: map.academicYear,
        classId: currentClassId,
        subject: idOf(map.subject),
        school: idOf(map.school),
        isCurrent: Boolean(map.isCurrent)
    };

    if (String(map.academicYear || '') !== target.academicYear) {
        result.problems.push(`Map academicYear is ${map.academicYear}; expected ${target.academicYear}.`);
    }

    const alreadyRepaired = currentClassId === target.toClassId && map.isCurrent === true;
    if (alreadyRepaired) {
        result.alreadyRepaired = true;
        result.after = { ...result.before };
        logger.log('Curriculum map scope repair (dry run unless --apply was given):');
        logger.log(`  map: ${result.before.mapId} "${result.before.title}" (${result.before.academicYear})`);
        logger.log(`  already repaired: classId=${result.before.classId} isCurrent=${result.before.isCurrent}`);
        logger.log('  Nothing was changed.');
        return result;
    }

    if (currentClassId !== target.fromClassId) {
        result.problems.push(
            `Map classId is ${currentClassId}; expected ${target.fromClassId} (or the repaired ${target.toClassId}).`
        );
    }

    const targetClass = await classes.findOne({ _id: toObjectId(target.toClassId) });
    if (!targetClass) {
        result.problems.push(`Target class ${target.toClassId} was not found.`);
    } else {
        result.targetClass = {
            _id: String(targetClass._id),
            name: targetClass.name,
            grade: targetClass.grade,
            section: targetClass.section,
            academicYear: targetClass.academicYear
        };
        if (String(targetClass.academicYear || '') !== target.academicYear) {
            result.problems.push(
                `Target class academicYear is ${targetClass.academicYear}; expected ${target.academicYear}.`
            );
        }
        if (String(targetClass.school) !== result.before.school) {
            result.problems.push('Target class belongs to a different school.');
        }
        if (map.grade != null && Number(targetClass.grade) !== Number(map.grade)) {
            result.problems.push(`Target class grade is ${targetClass.grade}; the map is grade ${map.grade}.`);
        }
    }

    const sourceClass = currentClassId ? await classes.findOne({ _id: toObjectId(currentClassId) }) : null;
    if (sourceClass && targetClass) {
        if (String(sourceClass.section || '') !== String(targetClass.section || '')) {
            result.problems.push(
                `Source class section is ${sourceClass.section || '(none)'}; target class section is ${targetClass.section || '(none)'}.`
            );
        }
        if (Number(sourceClass.grade) !== Number(targetClass.grade)) {
            result.problems.push(
                `Source class grade is ${sourceClass.grade}; target class grade is ${targetClass.grade}.`
            );
        }
    }

    const conflict = await maps.findOne({
        _id: { $ne: map._id },
        school: map.school,
        academicYear: map.academicYear,
        classId: toObjectId(target.toClassId),
        subject: map.subject,
        isCurrent: true
    });
    if (conflict) {
        result.conflict = {
            mapId: String(conflict._id),
            title: conflict.title,
            academicYear: conflict.academicYear,
            classId: idOf(conflict.classId)
        };
        result.problems.push(
            `Another current map (${conflict._id}) already exists for this school, year, class and subject.`
        );
    }

    result.after = {
        ...result.before,
        classId: target.toClassId,
        isCurrent: true
    };

    logger.log('Curriculum map scope repair (dry run unless --apply was given):');
    logger.log(`  before: classId=${result.before.classId} isCurrent=${result.before.isCurrent}`);
    logger.log(`  after:  classId=${result.after.classId} isCurrent=${result.after.isCurrent}`);
    logger.log(`  map: ${result.before.mapId} "${result.before.title}" (${result.before.academicYear})`);

    if (result.problems.length > 0) {
        logger.error('  Refusing to repair:');
        result.problems.forEach((problem) => logger.error(`    - ${problem}`));
        return result;
    }

    if (!apply) {
        logger.log('  Nothing was changed. Re-run with --apply after the user approves this dry run.');
        return result;
    }

    const update = await maps.updateOne(
        { _id: map._id, classId: map.classId, isCurrent: map.isCurrent },
        { $set: { classId: toObjectId(target.toClassId), isCurrent: true, updatedAt: new Date() } }
    );

    if (update.modifiedCount !== 1) {
        result.problems.push('The map changed between the check and the update; nothing was written.');
        return result;
    }

    const stored = await maps.findOne({ _id: map._id });
    result.applied = true;
    result.repaired = true;
    result.after = {
        ...result.before,
        classId: idOf(stored?.classId),
        isCurrent: Boolean(stored?.isCurrent)
    };
    logger.log(`  Repaired: classId=${result.after.classId} isCurrent=${result.after.isCurrent}`);
    return result;
};

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
    const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!MONGO_URI) {
        console.error('MONGO_URI is not set.');
        process.exit(1);
    }
    await mongoose.connect(MONGO_URI);
    try {
        const result = await repairCurriculumMapClassScope({
            connection: mongoose.connection,
            apply: process.argv.includes('--apply')
        });
        if (result.problems.length > 0) process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

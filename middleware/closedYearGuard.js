import { tenantStore } from './tenantIsolation.js';

const closedYears = () => tenantStore.getStore()?.closedAcademicYears || [];

const refuse = (academicYear) => Object.assign(
    new Error(`${academicYear} is closed, so its records can't be changed. An admin can reopen it in School Settings.`),
    { statusCode: 409, code: 'ACADEMIC_YEAR_CLOSED' }
);

/**
 * Mongoose plugin: refuses every write to records of a school year the admin
 * has closed. Auth puts the school's closed years in the request context, so a
 * school with none closed pays nothing.
 *
 * Records carry either their year (yearField) or only a day (dateField).
 */
export const closedYearPlugin = (schema, { yearField = 'academicYear', dateField = null } = {}) => {
    const closedYearOf = (record) => {
        if (!record) return null;
        const match = closedYears().find((year) => {
            if (!dateField) return record[yearField] === year.academicYear;
            const day = record[dateField] ? new Date(record[dateField]) : null;
            return day && year.startDate && year.endDate && day >= year.startDate && day <= year.endDate;
        });
        return match?.academicYear || null;
    };
    const refuseClosedRecord = (record) => {
        const year = closedYearOf(record);
        if (year) throw refuse(year);
    };

    const refuseClosedMatches = async (model, filters) => {
        const years = closedYears();
        if (years.length === 0 || filters.length === 0) return;
        const inClosedYear = dateField
            ? { $or: years.map((year) => ({ [dateField]: { $gte: year.startDate, $lte: year.endDate } })) }
            : { [yearField]: { $in: years.map((year) => year.academicYear) } };
        const hit = await model.findOne({ $and: [{ $or: filters }, inClosedYear] })
            .select(dateField || yearField)
            .lean();
        refuseClosedRecord(hit);
    };
    const written = (filter, update = {}) => ({ ...filter, ...update, ...update.$setOnInsert, ...update.$set });

    schema.pre('save', function () {
        refuseClosedRecord(this);
    });
    schema.pre('deleteOne', { document: true, query: false }, function () {
        refuseClosedRecord(this);
    });
    schema.pre('insertMany', function (next, docs) {
        try {
            [docs].flat().forEach(refuseClosedRecord);
            next();
        } catch (error) {
            next(error);
        }
    });
    schema.pre(
        ['updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete', 'deleteMany'],
        async function () {
            if (closedYears().length === 0 || this.getOptions().allowClosedYear) return;
            refuseClosedRecord(written(this.getFilter(), this.getUpdate() || {}));
            await refuseClosedMatches(this.model, [this.getFilter()]);
        }
    );
    schema.pre('deleteOne', { document: false, query: true }, async function () {
        await refuseClosedMatches(this.model, [this.getFilter()]);
    });
    schema.pre('bulkWrite', async function (next, operations) {
        try {
            if (closedYears().length > 0) {
                const filters = [];
                for (const operation of operations) {
                    const [kind, body] = Object.entries(operation)[0];
                    if (kind === 'insertOne') {
                        refuseClosedRecord(body.document);
                        continue;
                    }
                    refuseClosedRecord(written(body.filter, body.update || body.replacement));
                    filters.push(body.filter);
                }
                await refuseClosedMatches(this, filters);
            }
            next();
        } catch (error) {
            next(error);
        }
    });
};

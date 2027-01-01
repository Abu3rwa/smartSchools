// A small in-memory stand-in for MongoDB, for tests that follow one student or
// one teacher through several requests. It covers only what the SkillPath code
// uses, validates every document with its real schema, and enforces the unique
// indexes that keep a double press from counting twice.
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Types;
const isId = (value) => value instanceof ObjectId || value?._bsontype === 'ObjectId';
const plain = (value) => {
    if (isId(value)) return new ObjectId(String(value));
    if (value instanceof Date) return new Date(value);
    if (Array.isArray(value)) return value.map(plain);
    if (value instanceof Map) return Object.fromEntries([...value].map(([key, entry]) => [key, plain(entry)]));
    if (value && typeof value === 'object' && !(value instanceof RegExp)) {
        const source = typeof value.toObject === 'function' ? value.toObject() : value;
        return Object.fromEntries(Object.entries(source).map(([key, entry]) => [key, plain(entry)]));
    }
    return value;
};
const comparable = (value) => {
    if (isId(value)) return String(value);
    if (value instanceof Date) return value.getTime();
    return value;
};
const valuesAt = (doc, path) => {
    const walk = (value, keys) => {
        if (keys.length === 0) return [value];
        if (Array.isArray(value)) {
            if (/^\d+$/.test(keys[0])) return walk(value[Number(keys[0])], keys.slice(1));
            return value.flatMap((entry) => walk(entry, keys));
        }
        if (value === null || value === undefined) return [undefined];
        return walk(value[keys[0]], keys.slice(1));
    };
    const found = walk(doc, path.split('.'));
    return found.flatMap((value) => (Array.isArray(value) ? [value, ...value] : [value]));
};

// strict: an aggregate does not cast, so a string never matches an ObjectId.
const matchesValue = (values, condition, strict) => {
    const same = (left, right) => {
        if (right === null || right === undefined) return left === null || left === undefined;
        if (left === null || left === undefined) return false;
        if (strict && isId(left) !== isId(right)) return false;
        if (isId(left) || isId(right)) return String(left) === String(right);
        if (left instanceof Date || right instanceof Date) return new Date(left).getTime() === new Date(right).getTime();
        return left === right;
    };
    const ordered = (left, right) => {
        if (left === null || left === undefined || Array.isArray(left)) return NaN;
        const a = left instanceof Date || right instanceof Date ? new Date(left).getTime() : comparable(left);
        const b = left instanceof Date || right instanceof Date ? new Date(right).getTime() : comparable(right);
        return a < b ? -1 : a > b ? 1 : 0;
    };
    if (condition instanceof RegExp) return values.some((value) => typeof value === 'string' && condition.test(value));
    const isOperators = condition && typeof condition === 'object' && !isId(condition) && !(condition instanceof Date)
        && !Array.isArray(condition) && Object.keys(condition).some((key) => key.startsWith('$'));
    if (!isOperators) return values.some((value) => same(value, condition));
    return Object.entries(condition).every(([operator, expected]) => {
        switch (operator) {
        case '$in': return [...expected].some((entry) => values.some((value) => same(value, entry)));
        case '$nin': return ![...expected].some((entry) => values.some((value) => same(value, entry)));
        case '$ne': return !values.some((value) => same(value, expected));
        case '$eq': return values.some((value) => same(value, expected));
        case '$gt': return values.some((value) => ordered(value, expected) === 1);
        case '$gte': return values.some((value) => ordered(value, expected) >= 0);
        case '$lt': return values.some((value) => ordered(value, expected) === -1);
        case '$lte': return values.some((value) => ordered(value, expected) <= 0);
        case '$exists': return values.some((value) => value !== undefined) === Boolean(expected);
        case '$size': return values.some((value) => Array.isArray(value) && value.length === expected);
        case '$type': return values.some((value) => typeof value === expected);
        case '$not': return !matchesValue(values, expected, strict);
        case '$regex': return values.some((value) => typeof value === 'string' && new RegExp(expected).test(value));
        case '$options': return true;
        case '$elemMatch': return values.some((value) => value && !Array.isArray(value) && typeof value === 'object' && matches(value, expected, strict));
        default: throw new Error(`memoryDb: unsupported operator ${operator}`);
        }
    });
};
export const matches = (doc, query = {}, strict = false) => Object.entries(query).every(([key, condition]) => {
    if (key === '$or') return condition.some((part) => matches(doc, part, strict));
    if (key === '$and') return condition.every((part) => matches(doc, part, strict));
    if (key === '$expr') throw new Error('memoryDb: unsupported $expr');
    return matchesValue(valuesAt(doc, key), condition, strict);
});

const setPath = (target, path, value) => {
    const keys = path.split('.');
    let node = target;
    keys.slice(0, -1).forEach((key) => {
        if (node[key] === null || typeof node[key] !== 'object') node[key] = {};
        node = node[key];
    });
    node[keys.at(-1)] = value;
};
const getPath = (target, path) => path.split('.').reduce((node, key) => node?.[key], target);

const applyUpdate = (doc, update, { inserting = false } = {}) => {
    const operators = Object.keys(update).some((key) => key.startsWith('$')) ? update : { $set: update };
    for (const [operator, fields] of Object.entries(operators)) {
        for (const [path, raw] of Object.entries(fields)) {
            const value = plain(raw);
            const current = getPath(doc, path);
            if (operator === '$set') setPath(doc, path, value);
            else if (operator === '$setOnInsert') { if (inserting) setPath(doc, path, value); }
            else if (operator === '$inc') setPath(doc, path, (Number(current) || 0) + value);
            else if (operator === '$unset') { const keys = path.split('.'); delete (keys.length > 1 ? getPath(doc, keys.slice(0, -1).join('.')) : doc)?.[keys.at(-1)]; }
            else if (operator === '$max') setPath(doc, path, current === undefined || current === null || comparable(value) > comparable(current) ? value : current);
            else if (operator === '$push' || operator === '$addToSet') {
                let list = Array.isArray(current) ? [...current] : [];
                const each = value && typeof value === 'object' && Array.isArray(value.$each) ? value.$each : [value];
                each.forEach((entry) => {
                    if (operator === '$addToSet' && list.some((item) => String(comparable(item)) === String(comparable(entry)))) return;
                    list.push(entry);
                });
                if (Number.isInteger(value?.$slice)) list = value.$slice < 0 ? list.slice(value.$slice) : list.slice(0, value.$slice);
                setPath(doc, path, list);
            } else if (operator === '$pull') {
                setPath(doc, path, (current || []).filter((entry) => !(value && typeof value === 'object' && !isId(value) ? matches(entry, value) : String(comparable(entry)) === String(comparable(value)))));
            } else throw new Error(`memoryDb: unsupported update ${operator}`);
        }
    }
    return doc;
};

const evaluate = (expression, doc) => {
    if (typeof expression === 'string' && expression.startsWith('$')) {
        const path = expression.slice(1);
        const walk = (node, keys) => {
            if (keys.length === 0) return node;
            if (Array.isArray(node)) return node.map((entry) => walk(entry, keys));
            return walk(node?.[keys[0]], keys.slice(1));
        };
        return walk(doc, path.split('.'));
    }
    if (expression && typeof expression === 'object' && !isId(expression) && !(expression instanceof Date)) {
        const [operator] = Object.keys(expression);
        const value = expression[operator];
        if (operator === '$cond') {
            const [test, yes, no] = Array.isArray(value) ? value : [value.if, value.then, value.else];
            return evaluate(evaluate(test, doc) ? yes : no, doc);
        }
        if (operator === '$eq') return String(comparable(evaluate(value[0], doc))) === String(comparable(evaluate(value[1], doc)));
        if (operator === '$gt') return comparable(evaluate(value[0], doc)) > comparable(evaluate(value[1], doc));
        if (operator === '$size') return (evaluate(value, doc) || []).length;
        if (operator === '$ifNull') return evaluate(value[0], doc) ?? evaluate(value[1], doc);
        if (operator?.startsWith('$')) throw new Error(`memoryDb: unsupported expression ${operator}`);
        return Object.fromEntries(Object.entries(expression).map(([key, entry]) => [key, evaluate(entry, doc)]));
    }
    return expression;
};
const sortRows = (rows, spec) => {
    const entries = Object.entries(typeof spec === 'string'
        ? Object.fromEntries(spec.split(/\s+/).map((key) => (key.startsWith('-') ? [key.slice(1), -1] : [key, 1])))
        : spec || {});
    return [...rows].sort((left, right) => {
        for (const [path, direction] of entries) {
            const a = comparable(getPath(left, path)) ?? -Infinity;
            const b = comparable(getPath(right, path)) ?? -Infinity;
            if (a < b) return -direction;
            if (a > b) return direction;
        }
        return 0;
    });
};
const fieldNames = (spec) => (typeof spec === 'string' ? spec : Object.keys(spec).filter((key) => spec[key]).join(' '));
const project = (row, spec) => {
    if (!spec) return row;
    const fields = fieldNames(spec).split(/\s+/).filter(Boolean);
    const included = fields.filter((field) => !field.startsWith('-')).map((field) => field.replace(/^\+/, ''));
    if (included.length === 0) return row;
    const pick = (value, paths) => {
        if (Array.isArray(value)) return value.map((entry) => pick(entry, paths));
        if (!value || typeof value !== 'object') return value;
        const heads = new Map();
        paths.forEach((path) => {
            const [head, ...rest] = path.split('.');
            if (!heads.has(head)) heads.set(head, []);
            heads.get(head).push(rest.join('.'));
        });
        return Object.fromEntries(Object.entries(value).filter(([key]) => heads.has(key)).map(([key, entry]) => {
            const rest = heads.get(key);
            return [key, rest.includes('') ? entry : pick(entry, rest)];
        }));
    };
    return pick(row, [...included, '_id']);
};
const runPipeline = (rows, pipeline) => pipeline.reduce((current, stage) => {
    const [operator] = Object.keys(stage);
    const spec = stage[operator];
    if (operator === '$match') return current.filter((row) => matches(row, spec, true));
    if (operator === '$sort') return sortRows(current, spec);
    if (operator === '$limit') return current.slice(0, spec);
    if (operator === '$unwind') {
        const path = (typeof spec === 'string' ? spec : spec.path).slice(1);
        return current.flatMap((row) => (getPath(row, path) || []).map((entry) => { const copy = plain(row); setPath(copy, path, entry); return copy; }));
    }
    if (operator === '$project' || operator === '$addFields') {
        return current.map((row) => Object.fromEntries([
            ...(operator === '$addFields' ? Object.entries(row) : (spec._id === 0 ? [] : [['_id', row._id]])),
            ...Object.entries(spec).filter(([, value]) => value !== 0).map(([key, value]) => [key, value === 1 ? getPath(row, key) : evaluate(value, row)])
        ]));
    }
    if (operator === '$group') {
        const groups = new Map();
        current.forEach((row) => {
            const id = evaluate(spec._id, row);
            const key = JSON.stringify(id);
            if (!groups.has(key)) groups.set(key, { id, rows: [] });
            groups.get(key).rows.push(row);
        });
        return [...groups.values()].map(({ id, rows: members }) => Object.fromEntries([
            ['_id', id],
            ...Object.entries(spec).filter(([key]) => key !== '_id').map(([key, accumulator]) => {
                const [kind] = Object.keys(accumulator);
                const values = members.map((row) => evaluate(accumulator[kind], row));
                if (kind === '$sum') return [key, values.reduce((total, value) => total + (Number(value) || 0), 0)];
                if (kind === '$first') return [key, values[0]];
                if (kind === '$last') return [key, values.at(-1)];
                if (kind === '$push') return [key, values];
                if (kind === '$max') return [key, values.reduce((best, value) => (best === undefined || comparable(value) > comparable(best) ? value : best), undefined)];
                if (kind === '$min') return [key, values.reduce((best, value) => (best === undefined || comparable(value) < comparable(best) ? value : best), undefined)];
                if (kind === '$addToSet') return [key, [...new Map(values.map((value) => [String(comparable(value)), value])).values()]];
                throw new Error(`memoryDb: unsupported accumulator ${kind}`);
            })
        ]));
    }
    throw new Error(`memoryDb: unsupported stage ${operator}`);
}, rows.map(plain));

/** `populate: true` follows refs on lean reads, for pages that show names. */
export const createMemoryDb = (models, { populate: follows = false } = {}) => {
    const stores = new Map(models.map((model) => [model.modelName, []]));
    const rowsOf = (model) => stores.get(model.modelName);
    const checkUnique = (model, candidate) => {
        for (const [fields, options] of model.schema.indexes()) {
            if (!options?.unique) continue;
            if (options.partialFilterExpression && !matches(candidate, options.partialFilterExpression)) continue;
            const keys = Object.keys(fields);
            if (options.sparse && keys.every((key) => getPath(candidate, key) === undefined)) continue;
            const clash = rowsOf(model).some((row) => String(row._id) !== String(candidate._id)
                && (!options.partialFilterExpression || matches(row, options.partialFilterExpression))
                && keys.every((key) => String(comparable(getPath(row, key))) === String(comparable(getPath(candidate, key)))));
            if (clash) {
                throw Object.assign(new Error(`E11000 duplicate key error collection: ${model.modelName}`), { code: 11000, keyPattern: fields });
            }
        }
    };
    const toRow = async (model, input) => {
        const doc = input instanceof model ? input : new model(input);
        await doc.validate();
        const row = plain(doc.toObject({ depopulate: true }));
        if (model.schema.options.timestamps) {
            row.createdAt ||= new Date();
            row.updatedAt = new Date();
        }
        return row;
    };
    const insert = async (model, input) => {
        const row = await toRow(model, input);
        checkUnique(model, row);
        rowsOf(model).push(row);
        return row;
    };
    const hydrate = (model, row) => {
        const doc = model.hydrate(plain(row));
        doc.save = async () => {
            const next = await toRow(model, doc);
            const list = rowsOf(model);
            const index = list.findIndex((entry) => String(entry._id) === String(doc._id));
            checkUnique(model, next);
            if (index === -1) list.push(next); else list[index] = { ...next, createdAt: list[index].createdAt || next.createdAt };
            return doc;
        };
        return doc;
    };
    const populated = (model, row, paths) => paths.reduce((current, [path, spec]) => {
        const schemaPath = model.schema.path(path);
        const ref = schemaPath?.options?.ref || schemaPath?.caster?.options?.ref || schemaPath?.embeddedSchemaType?.options?.ref;
        const found = (value) => {
            const target = (stores.get(ref) || []).find((entry) => value && String(entry._id) === String(value));
            return target ? project(plain(target), spec) : null;
        };
        const value = current[path];
        return { ...current, [path]: Array.isArray(value) ? value.map(found).filter(Boolean) : found(value) };
    }, row);
    const queryFor = (model, resolveRows, { single = false } = {}) => {
        const state = { lean: false, populate: [] };
        const query = {
            // A second select adds to the first, as in Mongoose.
            select: (spec) => { state.select = state.select ? `${fieldNames(state.select)} ${fieldNames(spec)}` : spec; return query; },
            sort: (spec) => { state.sort = spec; return query; },
            limit: (count) => { state.limit = count; return query; },
            skip: (count) => { state.skip = count; return query; },
            populate: (path, spec) => { if (follows) state.populate.push([path, spec]); return query; },
            session: () => query, setOptions: () => query,
            distinct: async (path) => [...new Map((await resolveRows()).flatMap((row) => valuesAt(row, path))
                .filter((value) => value !== undefined && value !== null && !Array.isArray(value)).map((value) => [String(value), value])).values()],
            lean: () => { state.lean = true; return query; },
            exec: async () => {
                let rows = await resolveRows();
                if (state.sort) rows = sortRows(rows, state.sort);
                if (state.skip) rows = rows.slice(state.skip);
                if (state.limit) rows = rows.slice(0, state.limit);
                if (single) rows = rows.slice(0, 1);
                const out = rows.map((row) => (state.lean ? populated(model, project(plain(row), state.select), state.populate) : hydrate(model, row)));
                return single ? out[0] || null : out;
            },
            then: (resolve, reject) => query.exec().then(resolve, reject),
            catch: (reject) => query.exec().catch(reject)
        };
        return query;
    };
    const upsertBase = (query) => Object.fromEntries(Object.entries(query).filter(([key, value]) => (
        !key.startsWith('$') && !(value && typeof value === 'object' && !isId(value) && !(value instanceof Date))
    )));

    const originals = new Map();
    for (const model of models) {
        const filter = (query) => rowsOf(model).filter((row) => matches(row, query || {}));
        const updateRow = async (row, update) => {
            const next = applyUpdate(plain(row), update);
            if (model.schema.options.timestamps) next.updatedAt = new Date();
            const cast = plain(model.hydrate(next).toObject({ depopulate: true }));
            checkUnique(model, cast);
            const index = rowsOf(model).findIndex((entry) => String(entry._id) === String(row._id));
            rowsOf(model)[index] = cast;
            return cast;
        };
        const update = async (query, change, options = {}, many = false) => {
            const found = many ? filter(query) : filter(query).slice(0, 1);
            if (found.length === 0) {
                if (!options.upsert) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0, row: null };
                const row = await insert(model, applyUpdate(plain(upsertBase(query)), change, { inserting: true }));
                return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1, row };
            }
            const changed = [];
            for (const row of found) changed.push(await updateRow(row, change));
            return { matchedCount: found.length, modifiedCount: found.length, upsertedCount: 0, row: changed[0] };
        };
        const methods = {
            find: (query) => queryFor(model, () => filter(query)),
            findOne: (query) => queryFor(model, () => filter(query), { single: true }),
            findById: (id) => queryFor(model, () => filter({ _id: id }), { single: true }),
            exists: async (query) => { const [row] = filter(query); return row ? { _id: row._id } : null; },
            countDocuments: (query) => {
                const run = async () => filter(query).length;
                const counted = { setOptions: () => counted, then: (resolve, reject) => run().then(resolve, reject) };
                return counted;
            },
            distinct: async (path, query) => [...new Map(filter(query).flatMap((row) => valuesAt(row, path)).filter((value) => value !== undefined && !Array.isArray(value)).map((value) => [String(value), value])).values()],
            create: async (input) => {
                if (Array.isArray(input)) { const out = []; for (const entry of input) out.push(hydrate(model, await insert(model, entry))); return out; }
                return hydrate(model, await insert(model, input));
            },
            insertMany: async (list) => { const out = []; for (const entry of list) out.push(await insert(model, entry)); return out; },
            updateOne: (query, change, options) => update(query, change, options),
            updateMany: (query, change, options) => update(query, change, options, true),
            findOneAndUpdate: (query, change, options = {}) => queryFor(model, async () => {
                const before = filter(query)[0];
                const { row } = await update(query, change, options);
                const result = options.new || options.returnDocument === 'after' ? row : before;
                return result ? [result] : [];
            }, { single: true }),
            deleteOne: async (query) => { const [row] = filter(query); if (row) rowsOf(model).splice(rowsOf(model).indexOf(row), 1); return { deletedCount: row ? 1 : 0 }; },
            deleteMany: async (query) => { const gone = filter(query); gone.forEach((row) => rowsOf(model).splice(rowsOf(model).indexOf(row), 1)); return { deletedCount: gone.length }; },
            aggregate: (pipeline) => { const run = async () => runPipeline(rowsOf(model), pipeline); return { option: () => run(), then: (resolve, reject) => run().then(resolve, reject) }; }
        };
        for (const [name, method] of Object.entries(methods)) {
            originals.set(`${model.modelName}.${name}`, [model, name, model[name]]);
            model[name] = method;
        }
    }
    // `new Model(...).save()` on a record that is not stored yet.
    const saves = models.map((model) => [model, model.prototype.save]);
    models.forEach((model) => {
        model.prototype.save = async function save() { await insert(model, this); return this; };
    });
    const startSession = mongoose.startSession;
    // One transaction at a time, which is how two that touch the same record
    // end up in the database (the later one runs again). A failed one puts
    // every store back.
    let queue = Promise.resolve();
    mongoose.startSession = async () => ({
        withTransaction: (run) => {
            const turn = queue.then(async () => {
                const before = new Map([...stores].map(([name, rows]) => [name, rows.map(plain)]));
                try { return await run(); } catch (error) {
                    before.forEach((rows, name) => { stores.get(name).splice(0, Infinity, ...rows); });
                    throw error;
                }
            });
            queue = turn.catch(() => {});
            return turn;
        },
        endSession: async () => {}
    });

    return {
        rows: (model) => rowsOf(model),
        seed: async (model, ...docs) => { const out = []; for (const doc of docs) out.push(await insert(model, doc)); return out.length === 1 ? out[0] : out; },
        seedRaw: (model, ...docs) => { rowsOf(model).push(...docs.map(plain)); },
        clear: () => stores.forEach((rows) => rows.splice(0)),
        restore: () => {
            originals.forEach(([model, name, method]) => { model[name] = method; });
            saves.forEach(([model, save]) => { model.prototype.save = save; });
            mongoose.startSession = startSession;
        }
    };
};

export const id = () => new ObjectId();

// Runs an asyncHandler controller the way Express would.
export const call = async (handler, { user, schoolId, body = {}, params = {}, query = {}, school } = {}) => {
    const res = {
        statusCode: 200, body: null, headers: {},
        status(code) { this.statusCode = code; return this; },
        setHeader(name, value) { this.headers[name] = value; },
        set(name, value) { this.headers[name] = value; return this; }
    };
    await new Promise((resolve, reject) => {
        res.json = (value) => { res.body = JSON.parse(JSON.stringify(value)); resolve(); return res; };
        res.send = (value) => { res.body = value; resolve(); return res; };
        handler({ user, schoolId, school, body, params, query }, res, (error) => (error ? reject(error) : resolve()));
    });
    return res;
};

/**
 * Shared argument and school lookup helpers for one-off operations scripts.
 * A school can be named by ObjectId, slug or exact school name (case-insensitive).
 */
import School from '../models/School.js';

export const argValue = (name) => {
    const index = process.argv.indexOf(name);
    return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : '';
};

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const resolveSchoolRef = async (ref) => {
    const value = String(ref || '').trim();
    if (!value) return null;

    const school = /^[a-f\d]{24}$/i.test(value)
        ? await School.findById(value).select('name slug').lean()
        : await School.findOne({
            $or: [
                { slug: value.toLowerCase() },
                { name: { $regex: `^${escapeRegex(value)}$`, $options: 'i' } }
            ]
        }).select('name slug').lean();

    if (!school) {
        console.error(`School "${value}" not found (tried id, slug and exact name).`);
        process.exit(1);
    }
    return school;
};

import { randomUUID } from 'node:crypto';
import { DEFAULT_BEHAVIOR_PLACES, MAX_BEHAVIOR_PLACES } from '../../constants/behaviorPlaces.js';
import BehaviorSettings from '../../models/BehaviorSettings.js';
import { getBehaviorSettings, invalidateBehaviorSettingsCache } from './settingsService.js';

const badRequest = (message, code) => Object.assign(new Error(message), { statusCode: 400, code });
const clean = (value) => String(value || '').trim().replace(/\s+/g, ' ');

/** The school's places, hidden ones included. */
export const schoolPlaces = (settings) => {
    const saved = settings?.places;
    const list = Array.isArray(saved) && saved.length ? saved : DEFAULT_BEHAVIOR_PLACES;
    return list.map(({ key, en, ar, isActive }) => ({ key, en, ar, isActive: isActive !== false }));
};

export const listPlaces = async (schoolId) => schoolPlaces(await getBehaviorSettings(schoolId));

/**
 * The place for a new note. A place that is hidden or not on the list is
 * refused, so a note never points at a place the school does not have.
 */
export const placeForNote = async (schoolId, key) => {
    if (!key) return null;
    const place = (await listPlaces(schoolId)).find((entry) => entry.key === key && entry.isActive);
    if (!place) throw badRequest('Choose a place from the list.', 'PLACE_UNKNOWN');
    return place;
};

/**
 * Checks the whole list an admin saves. A place can be renamed or hidden but
 * not dropped, because old notes use it.
 */
export const normalizePlaces = (input, current, newKey = () => `place_${randomUUID().slice(0, 12)}`) => {
    if (!Array.isArray(input)) throw badRequest('Send the list of places.', 'PLACES_INVALID');
    if (input.length > MAX_BEHAVIOR_PLACES) {
        throw badRequest(`A school can have up to ${MAX_BEHAVIOR_PLACES} places.`, 'PLACES_TOO_MANY');
    }
    const known = new Set(current.map((place) => place.key));
    const usedKeys = new Set();
    const usedNames = { en: new Set(), ar: new Set() };
    const places = input.map((row) => {
        const en = clean(row?.en);
        const ar = clean(row?.ar);
        if (!en || !ar) throw badRequest('Write the English and the Arabic name.', 'PLACE_NAME_MISSING');
        if (en.length > 80 || ar.length > 80) throw badRequest('Keep the name under 80 characters.', 'PLACE_NAME_LONG');
        for (const [language, name] of [['en', en.toLowerCase()], ['ar', ar]]) {
            if (usedNames[language].has(name)) throw badRequest('This place is already on the list.', 'PLACE_DUPLICATE');
            usedNames[language].add(name);
        }
        const key = known.has(row?.key) && !usedKeys.has(row.key) ? row.key : newKey();
        usedKeys.add(key);
        return { key, en, ar, isActive: row?.isActive !== false };
    });
    if (current.some((place) => !usedKeys.has(place.key))) {
        throw badRequest('Hide a place instead of deleting it. Old notes still use it.', 'PLACE_REMOVED');
    }
    if (!places.some((place) => place.isActive)) throw badRequest('Keep at least one place.', 'PLACES_EMPTY');
    return places;
};

export const savePlaces = async ({ schoolId, places, actorId }) => {
    const next = normalizePlaces(places, await listPlaces(schoolId));
    await BehaviorSettings.updateOne(
        { school: schoolId },
        { $set: { places: next, updatedBy: actorId } },
        { upsert: true }
    );
    invalidateBehaviorSettingsCache(schoolId);
    return next;
};

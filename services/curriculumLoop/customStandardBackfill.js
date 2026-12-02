import {
    normalizeDescription,
    standardImportContext
} from './standardCreationService.js';
import { normalizeStandardCode } from './csvImport/curriculumCsvStandardMatcher.js';

const CUSTOM_ENTRY = 'custom_entry';

const trimText = (value = '') => String(value || '').trim();

export const isCustomEntryLink = (link = {}) => (
    !link?.standardId && link?.sourceType === CUSTOM_ENTRY
);

// The same key the AI import uses, so decisions/results round-trip through
// normalizeStandardDecisions. Uppercased so the DESC: key survives unchanged.
export const standardKeyForLink = (link = {}) => {
    const code = normalizeStandardCode(link.code);
    if (code) return code;
    return `DESC:${normalizeDescription(link.description || link.title).toUpperCase()}`;
};

const visitItemLinks = (item = {}, visit) => {
    for (const link of item.standards || []) visit(link);
    for (const lesson of item.plannedLessons || []) {
        for (const link of lesson.standards || []) visit(link);
    }
};

// One deduped entry per custom standard across the whole map, in the shape
// standardCreationService.prepare/ensureMany expect.
export const collectCustomEntryStandards = (sections = []) => {
    const seen = new Map();
    const visit = (link) => {
        if (!isCustomEntryLink(link)) return;
        const key = standardKeyForLink(link);
        if (key === 'DESC:') return;
        const existing = seen.get(key);
        if (existing) {
            if (!existing.description && trimText(link.description)) existing.description = trimText(link.description);
            if (!existing.title && trimText(link.title)) existing.title = trimText(link.title);
            return;
        }
        seen.set(key, {
            key,
            code: normalizeStandardCode(link.code),
            title: trimText(link.title),
            description: trimText(link.description || link.title),
            framework: trimText(link.framework)
        });
    };
    for (const section of sections || []) {
        for (const item of section?.items || []) visitItemLinks(item, visit);
    }
    return [...seen.values()];
};

export const importContextForMap = (map = {}) => standardImportContext({
    map,
    unitLabel: (map?.sections || [])[0]?.title || ''
});

// Map a standardCreationService.ensureMany result back to a link lookup by key.
export const linkLookupFromResults = (results = []) => {
    const lookup = new Map();
    for (const result of results) {
        if (result.status !== 'matched' && result.status !== 'created') continue;
        lookup.set(result.key, {
            standardId: result.standardId,
            sourceType: 'school_defined',
            code: result.code,
            title: result.name || '',
            description: result.description || '',
            framework: result.framework || ''
        });
    }
    return lookup;
};

// Replace every custom_entry link that has a real standard with a
// school_defined link, preserving priority and the rest of the link data.
export const rewriteCustomEntryLinks = (sections = [], lookup) => {
    let linked = 0;
    let remaining = 0;

    const rewriteLink = (link) => {
        if (!isCustomEntryLink(link)) return link;
        const match = lookup.get(standardKeyForLink(link));
        if (!match) {
            remaining += 1;
            return link;
        }
        linked += 1;
        return {
            ...link,
            standardId: match.standardId,
            sourceType: 'school_defined',
            code: match.code || link.code,
            title: match.title || link.title,
            description: match.description || link.description,
            framework: match.framework || link.framework
        };
    };

    const nextSections = (sections || []).map((section) => ({
        ...section,
        items: (section?.items || []).map((item) => ({
            ...item,
            standards: (item.standards || []).map(rewriteLink),
            plannedLessons: (item.plannedLessons || []).map((lesson) => ({
                ...lesson,
                standards: (lesson.standards || []).map(rewriteLink)
            }))
        }))
    }));

    return { sections: nextSections, linked, remaining };
};

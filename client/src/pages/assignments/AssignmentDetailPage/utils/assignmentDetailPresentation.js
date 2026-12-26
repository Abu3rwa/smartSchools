export const getSafeUrl = (value) => {
  try {
    const url = new URL(String(value || '').trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
};

/** The link of a Google Form quiz, or null for any other address. */
export const getGoogleFormUrl = (value) => {
  const safe = getSafeUrl(value);
  if (!safe) return null;
  const { hostname, pathname } = new URL(safe);
  return hostname === 'docs.google.com' && pathname.startsWith('/forms/') ? safe : null;
};

// Mirrors the results page: Arabic locales read Arabic-Indic digits, others
// follow the page locale, so a released score reads the same on both screens.
export const formatNumber = (value, locale) => {
  if (value === null || value === undefined || value === '') return '';
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  const tag = String(locale || '').startsWith('ar') ? 'ar-EG-u-nu-arab' : locale || 'en-GB';
  try {
    return new Intl.NumberFormat(tag, { maximumFractionDigits: 2 }).format(number);
  } catch {
    return String(number);
  }
};

export const formatDateTime = (value, locale) => {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';

  return parsed.toLocaleString(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const DAY_MS = 24 * 60 * 60 * 1000;

// The teacher picks a day, stored as that day's UTC midnight; answering stays
// open until the day it names ends, not the moment it begins.
export const dueDayEndsAt = (value) => {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time + DAY_MS - 1 : null;
};

export const getValidLessonPlans = (assignment) => {
  if (!Array.isArray(assignment?.lessonPlans)) return [];
  return assignment.lessonPlans.filter((item) => item && (item.title || item.date));
};

// Mirrors the server's resource list so the page and the emails never disagree:
// external links, Drive files, uploaded files, and the Classroom coursework.
export const collectAssignmentResources = (assignment) => {
  const resources = [];
  const seen = new Set();

  const push = (key, title, rawUrl) => {
    const url = getSafeUrl(rawUrl);
    if (!url || seen.has(url)) return;
    seen.add(url);
    resources.push({ key: key || url, title: title || url, url });
  };

  const pushReference = (key, title) => {
    if (!key || seen.has(key)) return;
    seen.add(key);
    resources.push({ key, title, url: '' });
  };

  for (const link of Array.isArray(assignment?.links) ? assignment.links : []) {
    if (link?.type === 'external_url') {
      push(link._id, link.title, link.url);
    } else if (link?.type === 'practice_objective' || link?.type === 'assessment') {
      // In-app references (a standard or another assessment) have no URL to open.
      pushReference(
        link._id || `${link.type}-${link.refId}`,
        String(link.title || '').trim()
      );
    }
  }
  for (const att of Array.isArray(assignment?.driveAttachments) ? assignment.driveAttachments : []) {
    push(att?.fileId, att?.fileName, att?.webViewLink);
  }
  for (const att of Array.isArray(assignment?.attachments) ? assignment.attachments : []) {
    push(att?._id, att?.fileName, att?.url);
  }

  return resources.filter((resource) => resource.title);
};

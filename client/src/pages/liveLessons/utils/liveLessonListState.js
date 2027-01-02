export const defaultListState = {
  view: "home",
  classId: "",
  subject: "",
  page: 1,
  pageSize: 25,
  folderId: "",
  search: "",
  order: "recent",
  dateFrom: "",
  dateTo: "",
  status: "",
};
export const LESSON_PAGE_SIZE = 10;
export const defaultLessonListState = { ...defaultListState, pageSize: LESSON_PAGE_SIZE };
const LIBRARY_VIEWS = ["home", "folder", "all", "unfiled", "search"];
const LIBRARY_ORDERS = ["teaching", "az", "recent"];

export const normalizeListState = (saved = {}, defaults = defaultListState) => {
  const preferences = saved && typeof saved === "object" ? saved : {};
  return {
    view: LIBRARY_VIEWS.includes(preferences.view) ? preferences.view : "home",
    classId: typeof preferences.classId === "string" ? preferences.classId : "",
    subject: typeof preferences.subject === "string" ? preferences.subject : "",
    page:
      Number.isInteger(Number(preferences.page)) && Number(preferences.page) > 0
        ? Number(preferences.page)
        : 1,
    pageSize: [10, 25, 50].includes(Number(preferences.pageSize))
      ? Number(preferences.pageSize)
      : defaults.pageSize,
    folderId: typeof preferences.folderId === "string" ? preferences.folderId : "",
    search: typeof preferences.search === "string" ? preferences.search : "",
    order: LIBRARY_ORDERS.includes(preferences.order)
      ? preferences.order
      : "recent",
    dateFrom:
      typeof preferences.dateFrom === "string" ? preferences.dateFrom : "",
    dateTo: typeof preferences.dateTo === "string" ? preferences.dateTo : "",
    status: ["waiting", "live", "ended"].includes(preferences.status)
      ? preferences.status
      : "",
  };
};

export const readListPreferences = (key) => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) || "{}");
    // 25 used to be saved for everyone who never picked a size, so without the marker it is not a choice.
    const oldDefault =
      saved.lessonPageSizeDefault !== LESSON_PAGE_SIZE &&
      Number(saved.lessons?.pageSize) === 25;
    return {
      lessons: normalizeListState(
        oldDefault ? { ...saved.lessons, pageSize: LESSON_PAGE_SIZE } : saved.lessons,
        defaultLessonListState,
      ),
      sessions: normalizeListState(saved.sessions),
    };
  } catch {
    return { lessons: defaultLessonListState, sessions: defaultListState };
  }
};

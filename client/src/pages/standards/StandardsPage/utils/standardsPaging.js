export const STANDARDS_PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
export const DEFAULT_STANDARDS_PAGE_SIZE = 20;

/** Keeps the page inside the list, for example after the last row of a page is deleted. */
export const paginateStandards = (standards, page, pageSize) => {
    const totalPages = Math.max(Math.ceil(standards.length / pageSize), 1);
    const safePage = Math.min(Math.max(page, 1), totalPages);
    const start = (safePage - 1) * pageSize;
    return {
        page: safePage,
        totalPages,
        items: standards.slice(start, start + pageSize)
    };
};

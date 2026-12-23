import { useState } from 'react';
import { DEFAULT_STANDARDS_PAGE_SIZE, paginateStandards } from '../utils/standardsPaging';

/** `resetKey` describes the filters: when it changes, the list starts again at page 1. */
const useStandardsPaging = (standards, resetKey) => {
    const [pageSize, setPageSize] = useState(DEFAULT_STANDARDS_PAGE_SIZE);
    const [position, setPosition] = useState({ key: resetKey, page: 1 });
    const requestedPage = position.key === resetKey ? position.page : 1;
    const { page, totalPages, items } = paginateStandards(standards, requestedPage, pageSize);

    return {
        page,
        pageSize,
        totalPages,
        pageStandards: items,
        setPage: (nextPage) => setPosition({ key: resetKey, page: nextPage }),
        setPageSize: (nextSize) => {
            setPageSize(nextSize);
            setPosition({ key: resetKey, page: 1 });
        }
    };
};

export default useStandardsPaging;

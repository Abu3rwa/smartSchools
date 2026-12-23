import { useEffect, useRef, useState } from 'react';
import standardService from '../../services/standardService';

/**
 * Names for standards the form knows only by id, such as one that came with a
 * link. A standard is undefined while it loads and null when it cannot be read.
 */
const useStandardDetails = (ids) => {
    const [details, setDetails] = useState({});
    const asked = useRef(new Set());
    const key = ids.join(',');

    useEffect(() => {
        for (const id of key.split(',').filter(Boolean)) {
            if (asked.current.has(id)) continue;
            asked.current.add(id);
            standardService.getStandard(id)
                .then((response) => response?.data?.standard || null)
                .catch(() => null)
                .then((standard) => setDetails((current) => ({ ...current, [id]: standard })));
        }
    }, [key]);

    return details;
};

export default useStandardDetails;

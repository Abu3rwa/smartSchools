import api from '../config/api';

const toData = (response) => response?.data?.data ?? {};

/**
 * Live-lesson groups are created by the live lesson module, so this stays a
 * thin transport for the one call the Academic Excellence screen needs.
 */
export const liveGroupService = {
    async createGroup({ classId, name, studentIds }) {
        const response = await api.post('/live/groups', { classId, name, studentIds });
        return toData(response);
    }
};

export default liveGroupService;

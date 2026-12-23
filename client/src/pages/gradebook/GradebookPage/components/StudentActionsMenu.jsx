import { Divider, ListItemIcon, Menu, MenuItem } from '@mui/material';
import { HiOutlineChartBar, HiOutlineClipboardCopy, HiOutlineClipboardList, HiOutlineSparkles } from 'react-icons/hi';
import { useTranslation } from 'react-i18next';

/** One menu shared by every row: it opens on whichever student's button was pressed. */
const StudentActionsMenu = ({
    anchorEl,
    canCopyComments,
    onClose,
    onShowAssessments,
    onCopyComments,
    onProgressReport,
    onLearningTrace
}) => {
    const { t, i18n } = useTranslation(['gradebook']);
    const side = i18n.dir() === 'rtl' ? 'right' : 'left';

    return (
        <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={onClose}
            disableScrollLock
            slotProps={{ list: { dense: true } }}
            anchorOrigin={{ vertical: 'bottom', horizontal: side }}
            transformOrigin={{ vertical: 'top', horizontal: side }}
        >
            <MenuItem onClick={onShowAssessments}>
                <ListItemIcon><HiOutlineClipboardList size={18} /></ListItemIcon>
                {t('gradebook:table.viewAssessments')}
            </MenuItem>
            <MenuItem onClick={onCopyComments} disabled={!canCopyComments}>
                <ListItemIcon><HiOutlineClipboardCopy size={18} /></ListItemIcon>
                {t('gradebook:table.copyComments')}
            </MenuItem>
            <Divider />
            <MenuItem onClick={onProgressReport}>
                <ListItemIcon><HiOutlineSparkles size={18} /></ListItemIcon>
                {t('gradebook:table.generateProgressReport')}
            </MenuItem>
            <MenuItem onClick={onLearningTrace}>
                <ListItemIcon><HiOutlineChartBar size={18} /></ListItemIcon>
                {t('gradebook:table.openLearningTrace')}
            </MenuItem>
        </Menu>
    );
};

export default StudentActionsMenu;

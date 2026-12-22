import { Box, Button, Chip, FormControl, IconButton, MenuItem, Select, Stack, Tooltip, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { HiOutlineEllipsisVertical } from 'react-icons/hi2';

const SPELLING_GRADES = ['KG', 'G1', 'G2', 'G3', 'G4', 'G5'];

const fullName = (student) => `${student.firstName} ${student.lastName}`;

export const RosterStudent = ({ row }) => {
    const { t } = useTranslation('spelling');
    return (
        <Box>
            <Typography variant="body2" sx={{ fontWeight: row.session ? 600 : 400 }}>{fullName(row.student)}</Typography>
            <Typography variant="caption" color="text.secondary">{t('studentId', { id: row.student.studentId })}</Typography>
        </Box>
    );
};

export const RosterGrade = ({ row, saving, onChangeGrade }) => {
    const { t } = useTranslation('spelling');
    return (
        <Box>
            <FormControl size="small" sx={{ minWidth: 110 }}>
                <Select
                    displayEmpty
                    value={row.level.grade}
                    onChange={(event) => onChangeGrade(row.student, event.target.value, row.week)}
                    disabled={saving}
                    inputProps={{ 'aria-label': t('spellingGradeFor', { name: fullName(row.student) }) }}
                >
                    <MenuItem value="">{t('selectGrade')}</MenuItem>
                    {SPELLING_GRADES.map((grade) => <MenuItem key={grade} value={grade}>{grade}</MenuItem>)}
                </Select>
            </FormControl>
            {row.week && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                    {t('studentCurrentWeek', { week: row.week })}
                </Typography>
            )}
        </Box>
    );
};

export const RosterStatus = ({ row, showCurrentWords }) => {
    const { t } = useTranslation('spelling');
    const { session } = row;
    if (!session) return <Typography variant="body2" color="text.secondary">{t('noActiveSession')}</Typography>;
    const mode = session.mode === 'self-serve' ? t('modeSelfServe') : t('teacherLed');

    return (
        <Stack spacing={0.5} alignItems="flex-start">
            {row.gradeMismatch && (
                <Typography variant="body2" color="warning.main" sx={{ fontWeight: 600 }}>
                    {t(row.isScheduled ? 'assignedScheduledGrade' : 'assignedLiveGrade', {
                        assigned: row.level.grade,
                        live: session.curriculumGrade
                    })}
                </Typography>
            )}
            {row.isScheduled && (
                <>
                    <Typography variant="body2" color="info.main">
                        {t('scheduledFor', { date: new Date(session.scheduledAt).toLocaleString() })}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">{mode}</Typography>
                </>
            )}
            {row.wordNumber !== null && (
                <Typography variant="body2">{t('wordNumber', { count: row.wordNumber })} · {mode}</Typography>
            )}
            {row.isRetest && row.currentWord && (
                <Chip
                    size="small"
                    color="warning"
                    variant="outlined"
                    label={t('retestFromGradeWeek', { grade: session.currentWordGrade, week: session.currentWordWeek })}
                />
            )}
            {showCurrentWords && row.currentWord && (
                <Chip size="small" color="warning" label={row.currentWord} sx={{ fontWeight: 700 }} />
            )}
        </Stack>
    );
};

export const RosterMistakes = ({ row }) => {
    const { t } = useTranslation('spelling');
    if (row.mistakes === null) return <Typography variant="body2" color="text.secondary">—</Typography>;
    return (
        <Chip
            size="small"
            variant="outlined"
            color={row.mistakes > 0 ? 'error' : 'default'}
            label={t('mistakesValue', { count: row.mistakes })}
        />
    );
};

export const RosterActions = ({ row, justifyContent, onStartSession, onOpenSession, onViewDetails, onOpenMenu }) => {
    const { t } = useTranslation('spelling');
    const { student, session, busy } = row;
    const isLive = Boolean(session) && !row.isScheduled;

    return (
        <Stack direction="row" spacing={1} justifyContent={justifyContent} alignItems="center" flexWrap="wrap" useFlexGap>
            {isLive ? (
                <Button size="small" variant="contained" onClick={() => onOpenSession(student, session)} disabled={busy}>
                    {row.gradeMismatch ? t('openGradeSession', { grade: session.curriculumGrade }) : t('openSession')}
                </Button>
            ) : (
                <Button size="small" variant="contained" onClick={() => onStartSession(student)} disabled={busy || !row.level.grade}>
                    {t('startSession')}
                </Button>
            )}
            <Button size="small" variant="outlined" onClick={() => onViewDetails(student)} disabled={busy}>
                {t('viewDetails')}
            </Button>
            <Tooltip title={t('moreStudentActions')}>
                <IconButton
                    size="small"
                    aria-label={t('moreActionsFor', { name: fullName(student) })}
                    aria-haspopup="menu"
                    onClick={(event) => onOpenMenu(event.currentTarget, student._id)}
                    disabled={busy}
                >
                    <HiOutlineEllipsisVertical />
                </IconButton>
            </Tooltip>
        </Stack>
    );
};

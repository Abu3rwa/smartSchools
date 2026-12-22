import { useState } from 'react';
import { Box, Button, Card, CardContent, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControl, FormControlLabel, InputLabel, Menu, MenuItem, Select, Stack, Switch, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TableSortLabel, TextField, Typography, useMediaQuery } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineArrowPath } from 'react-icons/hi2';
import api from '../../../config/api';
import { isSkippedSpellingAttempt } from './spellingTeacherConstants';
import { RosterActions, RosterGrade, RosterMistakes, RosterStatus, RosterStudent } from './SpellingRosterCells';
import { getRosterRow, sortRosterRows } from '../utils/rosterRows';

const SORT_OPTIONS = [
    { value: 'default', labelKey: 'sortClassOrder', sort: { key: null, direction: 'asc' } },
    { value: 'name-asc', labelKey: 'sortNameAsc', sort: { key: 'name', direction: 'asc' } },
    { value: 'name-desc', labelKey: 'sortNameDesc', sort: { key: 'name', direction: 'desc' } },
    { value: 'mistakes-desc', labelKey: 'sortMostMistakes', sort: { key: 'mistakes', direction: 'desc' } },
    { value: 'mistakes-asc', labelKey: 'sortFewestMistakes', sort: { key: 'mistakes', direction: 'asc' } }
];

const CardField = ({ label, children }) => (
    <Box>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.25 }}>{label}</Typography>
        {children}
    </Box>
);

const SpellingStudentRosterTable = ({
    selectedClass,
    classStudents,
    overviewLoading,
    onRefreshActiveSessions,
    rowLevels,
    activeSessionMap,
    studentHistoryMap,
    rowActionLoadingId,
    savingRowId,
    exportingRowId,
    onUpdateRowLevel: onChangeGrade,
    onOpenSessionReview,
    onViewStudentSessions,
    onEndActiveSession,
    onStartStudentSession,
    onStartFormalTest,
    onScheduleFormalTest,
    onExportStudentReport
}) => {
    const navigate = useNavigate();
    const { t, i18n } = useTranslation('spelling');
    const theme = useTheme();
    const showCards = useMediaQuery(theme.breakpoints.down('md'));
    const [showCurrentWords, setShowCurrentWords] = useState(false);
    const [sort, setSort] = useState(SORT_OPTIONS[0].sort);
    const [menu, setMenu] = useState({ open: false, anchor: null, studentId: null });
    const [scheduleStudent, setScheduleStudent] = useState(null);
    const [scheduleDate, setScheduleDate] = useState('');
    const [emailFormalTestWordList, setEmailFormalTestWordList] = useState(false);
    const [formalTestEmailAudience, setFormalTestEmailAudience] = useState('student-and-parents');
    const [scheduleSubmitting, setScheduleSubmitting] = useState(false);
    const [prepCheck, setPrepCheck] = useState(null);
    const minScheduleDate = new Date(Date.now() + 60 * 1000);
    minScheduleDate.setMinutes(minScheduleDate.getMinutes() - minScheduleDate.getTimezoneOffset());
    const minScheduleDateValue = minScheduleDate.toISOString().slice(0, 16);

    const openScheduleDialog = (student) => {
        const defaultDate = new Date(Date.now() + 5 * 60 * 1000);
        defaultDate.setMinutes(defaultDate.getMinutes() - defaultDate.getTimezoneOffset());
        setScheduleDate(defaultDate.toISOString().slice(0, 16));
        setEmailFormalTestWordList(false);
        setFormalTestEmailAudience('student-and-parents');
        setPrepCheck({ studentId: student._id, count: null });
        setScheduleStudent(student);
        api.get('/spelling/prep-test-readiness', { params: { studentId: student._id } })
            .then((response) => {
                const count = Number(response.data?.data?.wordCount);
                if (!Number.isFinite(count)) return;
                setPrepCheck((current) => (
                    current?.studentId === student._id ? { studentId: student._id, count } : current
                ));
            })
            .catch(() => setPrepCheck(null));
    };

    const noPrepWordsForSchedule = Boolean(scheduleStudent)
        && prepCheck?.studentId === scheduleStudent._id
        && prepCheck.count === 0;

    const submitScheduledTest = async () => {
        if (scheduleSubmitting || !scheduleStudent || !scheduleDate || new Date(scheduleDate).getTime() <= Date.now()) return;
        const scheduledAt = new Date(scheduleDate).toISOString();
        setScheduleSubmitting(true);
        try {
            const succeeded = await onScheduleFormalTest(
                scheduleStudent,
                scheduledAt,
                emailFormalTestWordList,
                formalTestEmailAudience
            );
            if (succeeded) setScheduleStudent(null);
        } finally {
            setScheduleSubmitting(false);
        }
    };

    const rows = sortRosterRows(classStudents.map((student) => {
        const skippedSession = (studentHistoryMap[student._id] || []).find((session) =>
            session.mode === 'self-serve' && session.attempts?.some(isSkippedSpellingAttempt)
        );
        return {
            ...getRosterRow({ student, level: rowLevels[student._id] || { grade: '' }, session: activeSessionMap[student._id] || null }),
            skippedSession,
            skippedCount: skippedSession?.attempts?.filter(isSkippedSpellingAttempt).length || 0,
            busy: rowActionLoadingId === student._id
        };
    }), sort, i18n.language);

    const toggleSort = (key) => setSort((current) => {
        if (current.key === key) return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
        return { key, direction: key === 'mistakes' ? 'desc' : 'asc' };
    });

    const sortValue = sort.key ? `${sort.key}-${sort.direction}` : 'default';

    const sortLabel = (key, label) => (
        <TableSortLabel
            active={sort.key === key}
            direction={sort.key === key ? sort.direction : (key === 'mistakes' ? 'desc' : 'asc')}
            onClick={() => toggleSort(key)}
        >
            {label}
        </TableSortLabel>
    );

    const openMenu = (anchor, studentId) => setMenu({ open: true, anchor, studentId });
    const closeMenu = () => setMenu((current) => ({ ...current, open: false }));
    const menuRow = rows.find((row) => row.student._id === menu.studentId);
    const runMenuAction = (action) => () => {
        closeMenu();
        action();
    };

    const rowActions = (row, justifyContent) => (
        <RosterActions
            row={row}
            justifyContent={justifyContent}
            onStartSession={onStartStudentSession}
            onOpenSession={onOpenSessionReview}
            onViewDetails={onViewStudentSessions}
            onOpenMenu={openMenu}
        />
    );

    const rowGrade = (row) => (
        <RosterGrade row={row} saving={savingRowId === row.student._id} onChangeGrade={onChangeGrade} />
    );

    return (
        <>
        <Card sx={{ mb: 3 }}>
            <CardContent>
                <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap spacing={2} sx={{ mb: 1 }}>
                    <Typography variant="h6">{selectedClass?.name || t('allStudentsOverview')}</Typography>
                    <Stack direction="row" alignItems="center" flexWrap="wrap" useFlexGap spacing={2}>
                        <FormControlLabel
                            control={<Switch size="small" checked={showCurrentWords} onChange={(event) => setShowCurrentWords(event.target.checked)} />}
                            label={<Typography variant="body2">{t('showCurrentWords')}</Typography>}
                            sx={{ m: 0, gap: 0.5 }}
                        />
                        <Button
                            type="button"
                            variant="outlined"
                            size="small"
                            startIcon={<HiOutlineArrowPath />}
                            onClick={onRefreshActiveSessions}
                            disabled={overviewLoading}
                        >
                            {overviewLoading ? t('refreshingSessions') : t('refreshSessions')}
                        </Button>
                    </Stack>
                </Stack>
                {overviewLoading && <Typography color="text.secondary">{t('loadingSessions')}</Typography>}
                {!rows.length && <Typography color="text.secondary">{t('noStudentsInClass')}</Typography>}
                {rows.length > 0 && showCards && (
                    <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                        <FormControl size="small" fullWidth>
                            <InputLabel id="spelling-roster-sort-label">{t('sortBy')}</InputLabel>
                            <Select
                                labelId="spelling-roster-sort-label"
                                label={t('sortBy')}
                                value={sortValue}
                                onChange={(event) => setSort(SORT_OPTIONS.find((option) => option.value === event.target.value).sort)}
                            >
                                {SORT_OPTIONS.map((option) => <MenuItem key={option.value} value={option.value}>{t(option.labelKey)}</MenuItem>)}
                            </Select>
                        </FormControl>
                        {rows.map((row) => (
                            <Box key={row.student._id} component="article" sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1.5 }}>
                                <Stack spacing={1.5}>
                                    <RosterStudent row={row} />
                                    <CardField label={t('gradeAndWeek')}>{rowGrade(row)}</CardField>
                                    <CardField label={t('sessionStatus')}><RosterStatus row={row} showCurrentWords={showCurrentWords} /></CardField>
                                    {row.mistakes !== null && <CardField label={t('mistakes')}><RosterMistakes row={row} /></CardField>}
                                    {rowActions(row, 'flex-start')}
                                </Stack>
                            </Box>
                        ))}
                    </Stack>
                )}
                {rows.length > 0 && !showCards && (
                    <TableContainer>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell sortDirection={sort.key === 'name' ? sort.direction : false}>{sortLabel('name', t('student'))}</TableCell>
                                    <TableCell>{t('gradeAndWeek')}</TableCell>
                                    <TableCell>{t('sessionStatus')}</TableCell>
                                    <TableCell sortDirection={sort.key === 'mistakes' ? sort.direction : false}>{sortLabel('mistakes', t('mistakes'))}</TableCell>
                                    <TableCell align="right">{t('actions')}</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {rows.map((row) => (
                                    <TableRow key={row.student._id}>
                                        <TableCell><RosterStudent row={row} /></TableCell>
                                        <TableCell>{rowGrade(row)}</TableCell>
                                        <TableCell><RosterStatus row={row} showCurrentWords={showCurrentWords} /></TableCell>
                                        <TableCell><RosterMistakes row={row} /></TableCell>
                                        <TableCell align="right">{rowActions(row, 'flex-end')}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                )}
            </CardContent>
        </Card>
        <Menu anchorEl={menu.anchor} open={menu.open && Boolean(menuRow)} onClose={closeMenu}>
            {menuRow && [
                !menuRow.session && (
                    <MenuItem
                        key="launch-formal-test"
                        onClick={runMenuAction(() => onStartFormalTest(menuRow.student))}
                        disabled={menuRow.busy || !menuRow.level.grade}
                    >
                        {t('launchFormalTestNow')}
                    </MenuItem>
                ),
                !menuRow.session && (
                    <MenuItem
                        key="schedule-formal-test"
                        onClick={runMenuAction(() => openScheduleDialog(menuRow.student))}
                        disabled={menuRow.busy || !menuRow.level.grade}
                    >
                        {t('scheduleFormalTest')}
                    </MenuItem>
                ),
                menuRow.skippedCount > 0 && (
                    <MenuItem key="skipped" onClick={runMenuAction(() => onOpenSessionReview(menuRow.student, menuRow.skippedSession))}>
                        {t('reviewSkippedWords', { count: menuRow.skippedCount })}
                    </MenuItem>
                ),
                <MenuItem
                    key="export"
                    onClick={runMenuAction(() => onExportStudentReport(menuRow.student))}
                    disabled={exportingRowId === menuRow.student._id}
                >
                    {exportingRowId === menuRow.student._id ? t('exporting') : t('exportWord')}
                </MenuItem>,
                <MenuItem key="charts" onClick={runMenuAction(() => navigate(`/portal/students/${menuRow.student._id}/spelling`))}>
                    {t('viewDetailsCharts')}
                </MenuItem>,
                menuRow.session && <Divider key="end-divider" />,
                menuRow.session && (
                    <MenuItem
                        key="end-session"
                        sx={{ color: 'error.main' }}
                        onClick={runMenuAction(() => onEndActiveSession(menuRow.student))}
                        disabled={menuRow.busy}
                    >
                        {menuRow.isScheduled ? t('cancelScheduledTest') : t('endActiveSession')}
                    </MenuItem>
                )
            ]}
        </Menu>
        <Dialog
            open={Boolean(scheduleStudent)}
            onClose={() => {
                if (!scheduleSubmitting) setScheduleStudent(null);
            }}
            maxWidth="sm"
            fullWidth
        >
            <DialogTitle>{t('scheduleFormalTest')}</DialogTitle>
            <DialogContent>
                <Stack spacing={2} sx={{ pt: 1 }}>
                    <Typography color="text.secondary">
                        {scheduleStudent && t('scheduleFormalTestDescription', {
                            name: `${scheduleStudent.firstName} ${scheduleStudent.lastName}`
                        })}
                    </Typography>
                    <TextField
                        type="datetime-local"
                        label={t('scheduledDateTime')}
                        value={scheduleDate}
                        onChange={(event) => setScheduleDate(event.target.value)}
                        inputProps={{ min: minScheduleDateValue }}
                        InputLabelProps={{ shrink: true }}
                        fullWidth
                    />
                    <FormControlLabel
                        control={(
                            <Checkbox
                                checked={emailFormalTestWordList}
                                onChange={(event) => setEmailFormalTestWordList(event.target.checked)}
                                disabled={noPrepWordsForSchedule}
                            />
                        )}
                        label={t('emailFormalTestWordList')}
                    />
                    {noPrepWordsForSchedule && (
                        <Typography color="warning.main" variant="body2">
                            {t('noPrepWordsToEmail')}
                        </Typography>
                    )}
                    {emailFormalTestWordList && (
                        <FormControl fullWidth>
                            <InputLabel id="formal-test-email-audience-label">{t('formalTestEmailAudience')}</InputLabel>
                            <Select
                                value={formalTestEmailAudience}
                                labelId="formal-test-email-audience-label"
                                label={t('formalTestEmailAudience')}
                                onChange={(event) => setFormalTestEmailAudience(event.target.value)}
                            >
                                <MenuItem value="student-only">{t('studentOnly')}</MenuItem>
                                <MenuItem value="parents-only">{t('parentsOnly')}</MenuItem>
                                <MenuItem value="student-and-parents">{t('studentAndParents')}</MenuItem>
                            </Select>
                        </FormControl>
                    )}
                    {scheduleDate && new Date(scheduleDate).getTime() <= Date.now() && (
                        <Typography color="error" variant="body2">{t('scheduledDateMustBeFuture')}</Typography>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={() => setScheduleStudent(null)} disabled={scheduleSubmitting}>{t('close')}</Button>
                <Button
                    variant="contained"
                    onClick={submitScheduledTest}
                    disabled={scheduleSubmitting || !scheduleDate || new Date(scheduleDate).getTime() <= Date.now()}
                >
                    {scheduleSubmitting ? t('creating') : t('scheduleFormalTest')}
                </Button>
            </DialogActions>
        </Dialog>
        </>
    );
};

export default SpellingStudentRosterTable;

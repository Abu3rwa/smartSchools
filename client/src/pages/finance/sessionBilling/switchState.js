// What the billing switch card shows, worked out from the switches the server
// returned. Kept free of React so it can be tested on its own.
export const switchCardState = (data) => {
    const billingOn = Boolean(data) && data.billingEnabled !== false;
    const autoOn = billingOn && data.autoChargeLiveLessons !== false;
    const isAdmin = Boolean(data?.canManageSchool);
    return {
        billingOn,
        autoOn,
        // The automatic-charging switch only means something while billing is on.
        autoToggleDisabled: !billingOn,
        autoToggleHint: billingOn
            ? 'When off, ended live lessons are not charged. Teachers can still log lesson time by hand, and those entries are charged.'
            : 'Turn on session billing first.',
        // Teachers see one line explaining why their live lessons are not charged.
        teacherNote: !isAdmin && billingOn && !autoOn
            ? 'Live lessons are not charged automatically. Log lesson time by hand to charge it.'
            : '',
        schoolOffNote: !isAdmin && !billingOn
            ? 'Session billing is turned off for the school. Only a school admin can turn it back on.'
            : ''
    };
};

// The Lessons and charges banner: only while billing is on and automatic
// charging is off.
export const lessonsBanner = (data) => (
    data && data.billingEnabled !== false && data.autoChargeLiveLessons === false
        ? 'Automatic live-lesson charges are off. Only logged lesson time is charged.'
        : ''
);

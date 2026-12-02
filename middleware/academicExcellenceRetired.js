// The legacy Academic Excellence endpoints were retired when the standards
// decision loop replaced them. They answer 410 for one release so a stale
// client fails loudly instead of rendering empty data. The settings routes
// stay because the loop's policy and evidence settings live there.
export const academicExcellenceRetired = (req, res) => res.status(410).json({
    success: false,
    code: 'ACADEMIC_EXCELLENCE_RETIRED',
    message: 'This Academic Excellence feature has been retired. Use the Academic Excellence page built on standards.'
});

export default academicExcellenceRetired;

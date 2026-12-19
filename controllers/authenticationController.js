import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { getGoogle, isGoogleConfigured } from '../services/googleApiClient.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import School from '../models/School.js';
import SchoolAdminPreviewAudit from '../models/SchoolAdminPreviewAudit.js';
import { uploadFile, deleteFile } from '../services/firebaseStorageService.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import {
    clearRefreshToken,
    decodeRefreshToken,
    generateAccessToken,
    generateRefreshToken,
    isRefreshTokenValidForUser,
    storeRefreshToken,
    endAllSessions
} from '../services/authTokenService.js';
import { sendTransactionalEmail } from '../services/transactionalEmailService.js';
import { getPlatformBranding } from '../services/platformBrandingService.js';
import { getClientUrl } from '../helpers/portalUrl.js';
import { encryptSecret, decryptSecret } from '../utils/secretCrypto.js';
import { normalizeSupportPackPreferences } from '../utils/academicExcellenceSettings.js';
import { clientRedirectOrigins } from '../utils/requestOrigins.js';
import logger from '../utils/logger.js';

const DEFAULT_CLIENT_URL = getClientUrl();

const accountRoles = (user) => (
    Array.isArray(user?.roles) && user.roles.length ? user.roles : [user?.role].filter(Boolean)
);

/**
 * A teacher who is not also an admin. Admins keep the password door because
 * support preview and impersonation flows depend on it.
 */
export const isTeacherOnlyAccount = (user) => {
    const roles = accountRoles(user);
    return roles.includes('teacher')
        && !roles.includes('admin')
        && !roles.includes('super_admin');
};

/**
 * Staff roles the Google "teacher" door may admit. A Google account with none
 * of these is not school staff and still gets the not-teacher refusal.
 */
const GOOGLE_DOOR_STAFF_ROLES = ['teacher', 'admin', 'super_admin'];

/**
 * Every reason the Google callback must refuse a sign-in, as a single word the
 * login page can turn into a sentence. Empty means the sign-in may continue.
 */
export const googleSignInIssue = ({ user, schoolId, role }) => {
    if (user && user.isActive === false) return 'account_inactive';
    const roles = user ? accountRoles(user) : [];
    const isPlatformStaff = roles.includes('super_admin');
    if (user && role === 'teacher' && !roles.some((entry) => GOOGLE_DOOR_STAFF_ROLES.includes(entry))) {
        return 'not_teacher';
    }
    // Platform staff sign in outside any one school's tenant context.
    if (user && !isPlatformStaff && user.school && schoolId && String(user.school) !== String(schoolId)) {
        return 'school_mismatch';
    }
    // Google sign-in never creates accounts. A school admin creates or invites
    // every account first; anyone else could otherwise join any school by
    // opening its branded login link with their own Google account.
    if (!user) return 'no_account';
    return '';
};

const isLocalLikeUrl = (value = '') => /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(String(value));

const getAllowedClientOrigins = () => (
    clientRedirectOrigins.map((value) => String(value).trim().replace(/\/$/, ''))
);

const resolveSafeClientUrl = (candidate) => {
    if (!candidate) return DEFAULT_CLIENT_URL;
    try {
        const parsed = new URL(String(candidate));
        const normalizedOrigin = `${parsed.protocol}//${parsed.host}`;
        const allowedOrigins = getAllowedClientOrigins();
        return allowedOrigins.includes(normalizedOrigin) ? normalizedOrigin : DEFAULT_CLIENT_URL;
    } catch {
        return DEFAULT_CLIENT_URL;
    }
};

const resolveGoogleLoginRedirectUri = (req) => {
    const configuredRedirectUri = process.env.GOOGLE_LOGIN_REDIRECT_URI;
    const isProduction = process.env.NODE_ENV === 'production';

    if (configuredRedirectUri && (!isProduction || !isLocalLikeUrl(configuredRedirectUri))) {
        return configuredRedirectUri;
    }

    if (isProduction) {
        throw new Error('GOOGLE_LOGIN_REDIRECT_URI must be set in production');
    }

    const host = req.get('host');
    if (host) {
        const protocol = req.get('x-forwarded-proto') || req.protocol || 'https';
        return `${protocol}://${host}/api/auth/google/callback`;
    }

    return 'http://localhost:5000/api/auth/google/callback';
};

const MAX_HEADER_SHORTCUTS = 10;

const normalizeHeaderShortcuts = (raw) => {
    if (!Array.isArray(raw)) return [];

    const seen = new Set();
    const normalized = [];
    for (const value of raw) {
        const path = String(value || '').trim();
        if (!path || !path.startsWith('/portal/')) continue;
        if (seen.has(path)) continue;
        seen.add(path);
        normalized.push(path);
        if (normalized.length >= MAX_HEADER_SHORTCUTS) break;
    }
    return normalized;
};

const normalizeClassworkBehaviorRules = (raw) => {
    if (!Array.isArray(raw)) return undefined;
    return raw.slice(0, 100).map((rule, index) => {
        const direction = rule?.direction === 'negative' ? 'negative' : 'positive';
        const amount = Math.abs(Number(rule?.value));
        const safeAmount = Number.isFinite(amount) ? amount : 1;
        return {
            id: String(rule?.id || `classwork-rule-${index + 1}`).slice(0, 80),
            label: String(rule?.label || '').trim().slice(0, 200),
            value: direction === 'negative' ? -safeAmount : safeAmount,
            direction
        };
    }).filter((rule) => rule.label && rule.value !== 0);
};

/**
 * @desc    Register a new user
 * @route   POST /api/auth/register
 * @access  Public
 */
export const register = asyncHandler(async (req, res) => {
    const { email, password, firstName, lastName, phone, role } = req.body;

    // super_admin cannot be self-assigned
    if (role === 'super_admin') {
        return res.status(403).json({
            success: false,
            message: 'Cannot self-assign super_admin role'
        });
    }

    // Check if user exists (skip tenant filter - no school context yet)
    const existingUser = await User.findOne({ email }).setOptions({ skipTenantFilter: true });
    if (existingUser) {
        return res.status(400).json({
            success: false,
            message: 'User already exists with this email'
        });
    }

    // School context must come from authenticated admin context only
    const schoolId = req.schoolId;
    if (!schoolId) {
        return res.status(400).json({
            success: false,
            message: 'School context is required to register a user'
        });
    }

    // Create user — role is assigned by the school admin
    const user = await User.create({
        email,
        password,
        firstName,
        lastName,
        phone,
        role: role || 'teacher',
        school: schoolId
    });

    // Generate token
    const token = generateAccessToken(user);

    res.status(201).json({
        success: true,
        message: 'User registered successfully',
        data: {
            user: {
                id: user._id,
                _id: user._id,
                email: user.email,
                firstName: user.firstName,
                lastName: user.lastName,
                fullName: user.fullName,
                role: user.role,
                school: user.school,
                mustChangePassword: user.mustChangePassword
            },
            token
        }
    });
});

/**
 * @desc    Login user
 * @route   POST /api/auth/login
 * @access  Public
 */
export const login = asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    // Find user and include password (skip tenant filter - no school context yet)
    const user = await User.findOne({ email }).select('+password').setOptions({ skipTenantFilter: true }).populate('school');

    if (!user) {
        return res.status(401).json({
            success: false,
            message: 'Invalid email or password'
        });
    }

    // Check if user is active
    if (!user.isActive) {
        return res.status(401).json({
            success: false,
            message: 'Account is deactivated. Please contact administrator.'
        });
    }

    // Teachers sign in with Google so their mail leaves from their own
    // mailbox instead of the school's SMTP account. The flag stays off until
    // every client has a Google door; see docs/plans/login-google-theme.
    if (process.env.TEACHER_GOOGLE_ONLY === 'true' && isTeacherOnlyAccount(user)) {
        return res.status(403).json({
            success: false,
            code: 'TEACHER_GOOGLE_ONLY',
            message: 'Teachers sign in with Google. Use "Continue with Google" on the login page.'
        });
    }

    // Check password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
        return res.status(401).json({
            success: false,
            message: 'Invalid email or password'
        });
    }

    // Update last login
    await user.updateLastLogin();

    // Generate token with school context
    const token = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user._id);
    await storeRefreshToken(user._id, refreshToken);

    // Get teacher profile if applicable
    let teacherProfile = null;
    if (user.role === 'teacher') {
        teacherProfile = await Teacher.findOne({ user: user._id })
            .populate('subjects', 'name code')
            .populate('assignedClasses.class', 'name grade section')
            .populate('assignedClasses.subject', 'name code');
    }

    res.json({
        success: true,
        message: 'Login successful',
        data: {
            user: {
                id: user._id,
                _id: user._id,
                email: user.email,
                firstName: user.firstName,
                lastName: user.lastName,
                fullName: user.fullName,
                title: user.title,
                titles: user.titles || [],
                role: user.role,
                roles: user.roles?.length ? user.roles : [user.role],
                school: user.school,
                lastLogin: user.lastLogin,
                permissions: user.permissions || [],
                mustChangePassword: user.mustChangePassword,
                permissionScopes: user.permissionScopes || {},
                uiPreferences: {
                    headerShortcuts: normalizeHeaderShortcuts(user.uiPreferences?.headerShortcuts),
                    academicExcellenceAiExplain: Boolean(user.uiPreferences?.academicExcellenceAiExplain),
                    academicExcellenceNarrativePolish: Boolean(user.uiPreferences?.academicExcellenceNarrativePolish),
                    academicExcellenceSupportPack: normalizeSupportPackPreferences(user.uiPreferences?.academicExcellenceSupportPack)
                }
            },
            teacherProfile,
            token,
            refreshToken
        }
    });
});

/**
 * @desc    Get current logged in user
 * @route   GET /api/auth/me
 * @access  Private
 */
export const getMe = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id)
        .populate('school')
        .populate('department', 'name type');

    let profile = null;
    if (user.role === 'teacher') {
        profile = await Teacher.findOne({ user: user._id })
            .populate('subjects', 'name code')
            .populate('assignedClasses.class', 'name grade section')
            .populate('assignedClasses.subject', 'name code');
    }

    res.json({
        success: true,
        data: {
            user: {
                id: user._id,
                _id: user._id,
                email: user.email,
                firstName: user.firstName,
                lastName: user.lastName,
                fullName: user.fullName,
                title: user.title,
                titles: user.titles || [],
                role: user.role,
                roles: user.roles?.length ? user.roles : [user.role],
                school: user.school,
                department: user.department,
                phone: user.phone,
                avatar: user.avatar,
                lastLogin: user.lastLogin,
                mustChangePassword: user.mustChangePassword,
                // Screens can say "reconnect Google to send mail" instead of
                // failing silently when the token is gone.
                gmailConnected: Boolean(user.hasGmailConnected?.()),
                permissions: user.permissions || [],
                permissionScopes: user.permissionScopes || {},
                uiPreferences: {
                    headerShortcuts: normalizeHeaderShortcuts(user.uiPreferences?.headerShortcuts),
                    academicExcellenceAiExplain: Boolean(user.uiPreferences?.academicExcellenceAiExplain),
                    academicExcellenceNarrativePolish: Boolean(user.uiPreferences?.academicExcellenceNarrativePolish),
                    academicExcellenceSupportPack: normalizeSupportPackPreferences(user.uiPreferences?.academicExcellenceSupportPack),
                    classworkBehaviorRules: user.uiPreferences?.classworkBehaviorRules?.length
                        ? user.uiPreferences.classworkBehaviorRules.map((rule) => ({
                            id: rule.id, label: rule.label, value: rule.value, direction: rule.direction
                        }))
                        : undefined
                }
            },
            profile
        }
    });
});

/**
 * @desc    Update user profile
 * @route   PUT /api/auth/profile
 * @access  Private
 */
export const updateProfile = asyncHandler(async (req, res) => {
    // Whitelist allowed fields to prevent privilege escalation
    const allowedFields = ['firstName', 'lastName', 'phone'];
    const updates = {};
    allowedFields.forEach(field => {
        if (req.body[field] !== undefined) updates[field] = req.body[field];
    });

    const submittedHeaderShortcuts = req.body?.uiPreferences?.headerShortcuts;
    if (submittedHeaderShortcuts !== undefined) {
        updates['uiPreferences.headerShortcuts'] = normalizeHeaderShortcuts(submittedHeaderShortcuts);
    }

    const submittedClassworkRules = normalizeClassworkBehaviorRules(req.body?.uiPreferences?.classworkBehaviorRules);
    if (submittedClassworkRules !== undefined) {
        updates['uiPreferences.classworkBehaviorRules'] = submittedClassworkRules;
    }

    const submittedAiExplain = req.body?.uiPreferences?.academicExcellenceAiExplain;
    if (submittedAiExplain !== undefined) {
        updates['uiPreferences.academicExcellenceAiExplain'] = submittedAiExplain === true;
    }

    const submittedNarrativePolish = req.body?.uiPreferences?.academicExcellenceNarrativePolish;
    if (submittedNarrativePolish !== undefined) {
        updates['uiPreferences.academicExcellenceNarrativePolish'] = submittedNarrativePolish === true;
    }

    const submittedSupportPack = req.body?.uiPreferences?.academicExcellenceSupportPack;
    if (submittedSupportPack !== undefined) {
        const normalized = normalizeSupportPackPreferences(submittedSupportPack);
        if (!normalized) {
            return res.status(400).json({
                success: false,
                message: 'Support pack preferences must be an object',
                code: 'SUPPORT_PACK_PREFERENCES_INVALID'
            });
        }
        updates['uiPreferences.academicExcellenceSupportPack'] = normalized;
    }

    const userToUpdate = await User.findById(req.user._id);

    // Handle avatar upload if present
    if (req.file) {
        // Delete old avatar if it exists and is stored in Firebase
        if (userToUpdate.avatar && userToUpdate.avatar.includes('storage.googleapis.com')) {
            await deleteFile(userToUpdate.avatar);
        }

        const destinationPath = `schools/${userToUpdate.school || 'global'}/users/${userToUpdate._id}/avatar-${Date.now()}`;
        const newAvatarUrl = await uploadFile(req.file.buffer, req.file.mimetype, destinationPath);
        updates.avatar = newAvatarUrl;
    } else if (req.body.avatar === null || req.body.avatar === '') {
        // Allow removing avatar safely
        if (userToUpdate.avatar && userToUpdate.avatar.includes('storage.googleapis.com')) {
            await deleteFile(userToUpdate.avatar);
        }
        updates.avatar = null;
    }

    const user = await User.findByIdAndUpdate(
        req.user._id,
        updates,
        { new: true, runValidators: true }
    );

    res.json({
        success: true,
        message: 'Profile updated successfully',
        data: { user }
    });
});

/**
 * @desc    Change password
 * @route   PUT /api/auth/password
 * @access  Private
 */
export const changePassword = asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;

    // Get user with password
    const user = await User.findById(req.user._id).select('+password');

    if (!user) {
        return res.status(404).json({
            success: false,
            message: 'User not found'
        });
    }

    // Verify current password
    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
        return res.status(400).json({
            success: false,
            message: 'Current password is incorrect'
        });
    }

    // Update password
    user.password = newPassword;
    user.mustChangePassword = false;
    await user.save();
    // Sign out every other device, then give this one a fresh session so the
    // person who just changed their password stays signed in here.
    await endAllSessions(user._id);
    const token = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user._id);
    await storeRefreshToken(user._id, refreshToken);

    res.json({
        success: true,
        message: 'Password updated successfully',
        data: { token, refreshToken }
    });
});

/**
 * @desc    Send password reset email
 * @route   POST /api/auth/forgot-password
 * @access  Public
 */
export const forgotPassword = asyncHandler(async (req, res) => {
    const { email } = req.body;

    if (!email) {
        return res.status(400).json({
            success: false,
            message: 'Email is required'
        });
    }

    // Every outcome gets the same answer, so the form never reveals which
    // email addresses have accounts.
    const genericAnswer = {
        success: true,
        message: 'If an account with that email exists, a password reset link has been sent.'
    };

    // Find user by email (skip tenant filter for password reset)
    const user = await User.findOne({ email: String(email).toLowerCase() }).setOptions({ skipTenantFilter: true });

    if (!user) {
        return res.json(genericAnswer);
    }

    // Generate reset token
    const resetToken = crypto.randomBytes(32).toString('hex');
    user.passwordResetToken = crypto
        .createHash('sha256')
        .update(resetToken)
        .digest('hex');
    user.passwordResetExpires = Date.now() + 10 * 60 * 1000; // 10 minutes

    await user.save({ validateBeforeSave: false });

    // Create reset URL
    const frontendUrl = getClientUrl();
    const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;

    try {
        await sendPasswordResetEmail(user, resetUrl);
    } catch (error) {
        logger.error('password_reset_email_failed', { userId: String(user._id), error: error?.message });

        // Clear reset token on error
        user.passwordResetToken = undefined;
        user.passwordResetExpires = undefined;
        await user.save({ validateBeforeSave: false });
    }

    res.json(genericAnswer);
});

/**
 * @desc    Reset password with token
 * @route   POST /api/auth/reset-password
 * @access  Public
 */
export const resetPassword = asyncHandler(async (req, res) => {
    const { token, password } = req.body;

    if (!token || !password) {
        return res.status(400).json({
            success: false,
            message: 'Token and password are required'
        });
    }

    // Hash token and find user
    const hashedToken = crypto
        .createHash('sha256')
        .update(token)
        .digest('hex');

    const user = await User.findOne({
        passwordResetToken: hashedToken,
        passwordResetExpires: { $gt: Date.now() }
    }).setOptions({ skipTenantFilter: true });

    if (!user) {
        return res.status(400).json({
            success: false,
            message: 'Invalid or expired reset token'
        });
    }

    // Set new password
    user.password = password;
    user.mustChangePassword = false;
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    await user.save();
    await endAllSessions(user._id);

    res.json({
        success: true,
        message: 'Password reset successful'
    });
});

/**
 * @desc    Send password reset email
 * @param   {Object} user - User document
 * @param   {string} resetUrl - Password reset URL
 */
const sendPasswordResetEmail = async (user, resetUrl) => {
    if (!user?.email) {
        throw new Error('Cannot send password reset email without a valid recipient');
    }

    const subject = 'Password Reset Request';
    const text = `You requested a password reset. Use the link below within 10 minutes:\n\n${resetUrl}\n\nIf you did not request this reset, you can ignore this email.`;
    const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2>Password Reset Request</h2>
            <p>You requested to reset your password. Click the link below to reset it:</p>
            <p style="margin: 24px 0;">
                <a href="${resetUrl}" style="background-color: #0d9488; color: #ffffff; padding: 10px 20px; text-decoration: none; border-radius: 5px;">
                    Reset Password
                </a>
            </p>
            <p>This link expires in 10 minutes.</p>
            <p>If you did not request this, you can safely ignore this email.</p>
        </div>
    `;

    await sendTransactionalEmail({
        to: user.email,
        subject,
        text,
        html,
        schoolId: user.school
    });
};

/**
 * @desc    Refresh access token
 * @route   POST /api/auth/refresh
 * @access  Public
 */
export const refresh = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body || {};
    if (!refreshToken || typeof refreshToken !== 'string') {
        return res.status(400).json({
            success: false,
            message: 'Refresh token is required'
        });
    }

    let decoded;
    try {
        decoded = decodeRefreshToken(refreshToken);
    } catch {
        return res.status(401).json({
            success: false,
            message: 'Invalid refresh token'
        });
    }

    const user = await User.findById(decoded.id)
        .select('+refreshTokenHash +refreshTokenExpiresAt')
        .populate('school')
        .setOptions({ skipTenantFilter: true });

    if (!user || !user.isActive) {
        return res.status(401).json({
            success: false,
            message: 'Session is no longer valid'
        });
    }

    if (!isRefreshTokenValidForUser({ user, refreshToken })) {
        await clearRefreshToken(user._id);
        return res.status(401).json({
            success: false,
            message: 'Refresh token expired or revoked'
        });
    }

    const nextAccessToken = generateAccessToken(user);
    const nextRefreshToken = generateRefreshToken(user._id);
    await storeRefreshToken(user._id, nextRefreshToken);

    res.json({
        success: true,
        message: 'Token refreshed',
        data: {
            token: nextAccessToken,
            refreshToken: nextRefreshToken
        }
    });
});

/**
 * @desc    Logout user (client-side token removal)
 * @route   POST /api/auth/logout
 * @access  Private
 */
export const logout = asyncHandler(async (req, res) => {
    // A support preview acts as the previewed user; ending it must never sign
    // that user out.
    if (!req.previewSession) {
        await endAllSessions(req.user._id);
    }
    res.json({
        success: true,
        message: 'Logged out successfully'
    });
});

/**
 * @desc    Switch active role for the current user
 * @route   POST /api/auth/switch-role
 * @access  Private
 */
export const switchRole = asyncHandler(async (req, res) => {
    const { role } = req.body;

    if (!role) {
        return res.status(400).json({ success: false, message: 'Role is required' });
    }

    const user = await User.findById(req.user._id).populate('school').populate('department', 'name type');

    if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Build the effective roles list (roles array OR fallback to [role])
    const availableRoles = user.roles?.length ? user.roles : [user.role];

    if (!availableRoles.includes(role)) {
        return res.status(403).json({
            success: false,
            message: `Role '${role}' is not assigned to this user`
        });
    }

    // Update active role
    user.role = role;
    await user.save({ validateBeforeSave: false });

    // Reload teacher profile if switching to teacher
    let profile = null;
    if (role === 'teacher') {
        profile = await Teacher.findOne({ user: user._id })
            .populate('subjects', 'name code')
            .populate('assignedClasses.class', 'name grade section')
            .populate('assignedClasses.subject', 'name code');
    }

    // Generate fresh token with updated role context
    const token = generateAccessToken(user);

    res.json({
        success: true,
        message: `Switched to ${role} role`,
        data: {
            user: {
                id: user._id,
                _id: user._id,
                email: user.email,
                firstName: user.firstName,
                lastName: user.lastName,
                fullName: user.fullName,
                title: user.title,
                titles: user.titles || [],
                role: user.role,
                roles: user.roles?.length ? user.roles : [user.role],
                school: user.school,
                department: user.department,
                phone: user.phone,
                avatar: user.avatar,
                lastLogin: user.lastLogin,
                permissions: user.permissions || [],
                permissionScopes: user.permissionScopes || {},
                uiPreferences: {
                    headerShortcuts: normalizeHeaderShortcuts(user.uiPreferences?.headerShortcuts),
                    academicExcellenceAiExplain: Boolean(user.uiPreferences?.academicExcellenceAiExplain),
                    academicExcellenceNarrativePolish: Boolean(user.uiPreferences?.academicExcellenceNarrativePolish),
                    academicExcellenceSupportPack: normalizeSupportPackPreferences(user.uiPreferences?.academicExcellenceSupportPack)
                }
            },
            profile,
            token
        }
    });
});

/**
 * @desc    Impersonate a user (Super Admin only)
 * @route   POST /api/auth/impersonate
 * @access  Private (Super Admin)
 */
export const impersonateUser = asyncHandler(async (req, res) => {
    const { userId } = req.body;

    // Allow both super_admin and admin to impersonate
    if (req.user.role !== 'super_admin' && req.user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    if (!userId) {
        return res.status(400).json({ success: false, message: 'User ID is required' });
    }

    const userToImpersonate = await User.findById(userId).populate('school');

    if (!userToImpersonate) {
        return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Admin can only impersonate users in their own school
    if (req.user.role === 'admin') {
        const adminSchoolId = req.user.school?._id || req.user.school;
        const targetSchoolId = userToImpersonate.school?._id || userToImpersonate.school;
        if (!adminSchoolId || !targetSchoolId || adminSchoolId.toString() !== targetSchoolId.toString()) {
            return res.status(403).json({ success: false, message: 'Cannot impersonate users from other schools' });
        }
        if (!['teacher', 'student'].includes(userToImpersonate.role)) {
            return res.status(403).json({ success: false, message: 'School admins may preview only teacher or student accounts' });
        }
    }

    // Log the impersonation action for auditing
    logger.warn('SECURITY_AUDIT: User Impersonation', {
        impersonator: { id: req.user._id, email: req.user.email, role: req.user.role },
        target: { id: userToImpersonate._id, email: userToImpersonate.email, role: userToImpersonate.role },
        schoolId: userToImpersonate.school?._id || userToImpersonate.school,
        timestamp: new Date().toISOString()
    });

    let token;
    let previewAudit = null;
    if (req.user.role === 'admin') {
        const schoolId = userToImpersonate.school?._id || userToImpersonate.school;
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
        previewAudit = await SchoolAdminPreviewAudit.create({
            school: schoolId,
            admin: req.user._id,
            targetUser: userToImpersonate._id,
            targetRole: userToImpersonate.role,
            expiresAt,
            ipAddress: req.ip || null
        });
        token = jwt.sign({
            id: String(req.user._id),
            schoolId: String(schoolId),
            previewMode: 'school_admin_readonly',
            previewUserId: String(userToImpersonate._id),
            previewAuditId: String(previewAudit._id)
        }, process.env.JWT_SECRET, { expiresIn: '30m' });
    } else {
        token = generateAccessToken(userToImpersonate);
    }

    res.json({
        success: true,
        message: req.user.role === 'admin'
            ? `Started read-only support preview for ${userToImpersonate.fullName}`
            : `Successfully impersonating ${userToImpersonate.fullName}`,
        data: {
            user: {
                id: userToImpersonate._id,
                _id: userToImpersonate._id,
                email: userToImpersonate.email,
                firstName: userToImpersonate.firstName,
                lastName: userToImpersonate.lastName,
                fullName: userToImpersonate.fullName,
                role: userToImpersonate.role,
                roles: userToImpersonate.roles?.length ? userToImpersonate.roles : [userToImpersonate.role],
                permissions: userToImpersonate.permissions || [],
                titles: userToImpersonate.titles || [],
                school: userToImpersonate.school,
            },
            token,
            readOnlyPreview: req.user.role === 'admin',
            previewAuditId: previewAudit?._id || null
        }
    });
});

export const endSchoolAdminPreview = asyncHandler(async (req, res) => {
    if (!req.previewSession) {
        return res.status(403).json({ success: false, message: 'This is not an active school-admin preview.' });
    }

    const audit = await SchoolAdminPreviewAudit.findOneAndUpdate(
        {
            _id: req.previewSession.auditId,
            school: req.schoolId,
            admin: req.previewSession.adminId,
            targetUser: req.user._id,
            endedAt: null
        },
        { $set: { endedAt: new Date() } },
        { new: true }
    );
    if (!audit) {
        return res.status(404).json({ success: false, message: 'Preview audit record was not found.' });
    }

    res.json({ success: true, message: 'Support preview ended.' });
});

/**
 * @desc    Get Google OAuth URL for login/register (includes Gmail scopes)
 * @route   GET /api/auth/google/url
 * @access  Public
 */
export const getGoogleAuthUrl = asyncHandler(async (req, res) => {
    const { schoolSlug, frontendOrigin, role } = req.query;

    // Check if Google OAuth credentials are configured
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return res.status(500).json({
            success: false,
            message: 'Google OAuth is not configured. Please set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your environment variables.'
        });
    }

    // Step 1: Create OAuth2 client with your credentials
    const google = getGoogle();
    const oauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        resolveGoogleLoginRedirectUri(req)
    );

    // Step 2: Define what permissions (scopes) we need
    const scopes = [
        'https://www.googleapis.com/auth/userinfo.email',    // Get user's email
        'https://www.googleapis.com/auth/userinfo.profile',  // Get user's name & picture
        'https://www.googleapis.com/auth/gmail.send'         // Send emails on their behalf
    ];

    // Step 3: Prepare signed state with school context (CSRF protection)
    const statePayload = { nonce: crypto.randomBytes(16).toString('hex') };
    if (schoolSlug) statePayload.schoolSlug = schoolSlug;
    // Which door the sign-in started from. It is signed with the state, so the
    // callback can refuse a Google account that is not a teacher.
    if (role === 'teacher') statePayload.role = 'teacher';
    if (frontendOrigin) statePayload.frontendOrigin = resolveSafeClientUrl(frontendOrigin);
    const state = jwt.sign(statePayload, process.env.JWT_SECRET, { expiresIn: '10m' });

    // Step 4: Generate the authorization URL
    const authUrl = oauth2Client.generateAuthUrl({
        access_type: 'offline',   // We need refresh_token for long-term access
        scope: scopes,
        prompt: 'consent',         // Always show consent screen to get refresh_token
        state: state               // Pass school context
    });

    res.json({
        success: true,
        authUrl
    });
});

/**
 * @desc    Report whether Google sign-in can be offered on this deployment
 * @route   GET /api/auth/google/status
 * @access  Public
 */
export const getGoogleAuthStatus = asyncHandler(async (req, res) => {
    res.json({
        success: true,
        data: { configured: isGoogleConfigured() }
    });
});

/**
 * @desc    Handle Google OAuth callback - Login/Register + Get Gmail tokens
 * @route   GET /api/auth/google/callback
 * @access  Public
 */
export const googleCallback = asyncHandler(async (req, res) => {
    const { code, error } = req.query;
    let state = {};
    try {
        state = jwt.verify(req.query.state || '', process.env.JWT_SECRET);
    } catch {
        state = {};
    }
    const clientUrl = resolveSafeClientUrl(state.frontendOrigin);

    // Handle errors from Google
    if (error) {
        return res.redirect(`${clientUrl}/login?error=${encodeURIComponent(error)}`);
    }

    if (!code) {
        return res.redirect(`${clientUrl}/login?error=missing_code`);
    }

    // Check if Google OAuth credentials are configured
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return res.redirect(`${clientUrl}/login?error=${encodeURIComponent('Google OAuth is not configured')}`);
    }

    try {
        // Step 1: Create OAuth2 client (same as before)
        const google = getGoogle();
        const oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            resolveGoogleLoginRedirectUri(req)
        );

        // Step 2: Exchange the authorization code for tokens
        const { tokens } = await oauth2Client.getToken(code);
        // Tokens received from Google

        // Step 3: Set the tokens on the client to make API calls
        oauth2Client.setCredentials(tokens);

        // Step 4: Get user info from Google
        const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
        const { data: googleUser } = await oauth2.userinfo.get();

        // Step 5: Get school from state parameter
        let schoolId = null;
        if (state.schoolSlug) {
            const school = await School.findOne({ slug: state.schoolSlug, isActive: true });
            if (school) schoolId = school._id;
        }

        // Google must vouch for the address before it can match an account.
        if (!googleUser?.email || googleUser.verified_email === false) {
            return res.redirect(`${clientUrl}/login?error=${encodeURIComponent('access_denied')}`);
        }

        // Step 6: Find the existing user in our database (never created here)
        let user = await User.findOne({ email: String(googleUser.email).toLowerCase() }).setOptions({ skipTenantFilter: true });
        const isNewUser = false;

        // Deactivated accounts, the wrong door and the wrong school are
        // refused before any token is issued or any token is stored.
        const issue = googleSignInIssue({ user, schoolId, role: state.role });
        if (issue) {
            return res.redirect(`${clientUrl}/login?error=${encodeURIComponent(issue)}`);
        }

        if (!user.school && schoolId && !accountRoles(user).includes('super_admin')) {
            // Existing user without school - assign to selected school.
            // Platform staff stay school-free even when they arrive through a
            // school-branded login link.
            user.school = schoolId;
            await user.save();
        }

        // Step 7: Store Gmail tokens on the user (encrypted at rest). The model
        // helper keeps the previous refresh token when Google omits a new one.
        await user.updateGmailTokens(tokens, googleUser.email);
        user.mustChangePassword = false;
        user.lastLogin = new Date();
        await user.save();

        // Step 9: Generate our own JWT token for the app
        const jwtToken = generateAccessToken(user);

        // Step 10: Redirect back to frontend with the token
        // Put token in fragment instead of query string to reduce leakage via logs/referrers.
        res.redirect(`${clientUrl}/auth/callback#token=${encodeURIComponent(jwtToken)}&isNew=${isNewUser}`);

    } catch (err) {
        console.error('Google OAuth callback error:', err);
        res.redirect(`${clientUrl}/login?error=${encodeURIComponent(err.message)}`);
    }
});

/**
 * @desc    Send a test email using stored Gmail tokens
 * @route   POST /api/auth/test-email
 * @access  Private
 */
export const sendTestEmail = asyncHandler(async (req, res) => {
    const { to, subject, message } = req.body;
    const user = req.user;

    // Check if user has Gmail connected
    if (!user.gmailTokens || !user.gmailTokens.isActive) {
        return res.status(400).json({
            success: false,
            message: 'Gmail not connected. Please login with Google first.'
        });
    }


    try {
        // Import nodemailer
        const nodemailer = await import('nodemailer');

        // Check if token needs refresh
        const now = new Date();
        const expiryDate = new Date(user.gmailTokens.expiryDate);

        if (now >= expiryDate) {
            // Token expired, refreshing

            // Refresh the token
            const google = getGoogle();
            const oauth2Client = new google.auth.OAuth2(
                process.env.GOOGLE_CLIENT_ID,
                process.env.GOOGLE_CLIENT_SECRET,
                process.env.GOOGLE_LOGIN_REDIRECT_URI
            );

            oauth2Client.setCredentials({
                refresh_token: decryptSecret(user.gmailTokens.refreshToken)
            });

            const { credentials } = await oauth2Client.refreshAccessToken();

            // Update user's tokens (encrypted)
            user.gmailTokens.accessToken = encryptSecret(credentials.access_token);
            user.gmailTokens.expiryDate = new Date(credentials.expiry_date);
            await user.save();

        }

        // Create transporter with OAuth2
        const transporter = nodemailer.default.createTransport({
            service: 'gmail',
            auth: {
                type: 'OAuth2',
                user: user.gmailTokens.email,
                clientId: process.env.GOOGLE_CLIENT_ID,
                clientSecret: process.env.GOOGLE_CLIENT_SECRET,
                refreshToken: decryptSecret(user.gmailTokens.refreshToken),
                accessToken: decryptSecret(user.gmailTokens.accessToken)
            }
        });

        const branding = await getPlatformBranding();
        const appName = branding?.appName || 'School Platform';

        // Send email
        const mailOptions = {
            from: `"${user.firstName} via ${appName}" <${user.gmailTokens.email}>`,
            to: to || user.email,
            subject: subject || `Test Email from ${appName}`,
            text: message || `This is a test email sent using your Gmail account through ${appName}.`,
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                    <h2 style="color: #0f172a;">✅ Test Email Successful!</h2>
                    <p>${message || `This is a test email sent using your Gmail account through ${appName}.`}</p>
                    <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
                    <p style="color: #334155; font-size: 12px;">
                        Sent from: ${user.gmailTokens.email}<br>
                        Sent via: ${appName} App
                    </p>
                </div>
            `
        };

        const info = await transporter.sendMail(mailOptions);

        res.json({
            success: true,
            message: 'Test email sent successfully!',
            data: {
                to: mailOptions.to,
                subject: mailOptions.subject,
                messageId: info.messageId
            }
        });

    } catch (error) {
        console.error('Email send error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to send email: ' + error.message
        });
    }
});

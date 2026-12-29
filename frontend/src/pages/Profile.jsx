import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage } from '../services/api';
import { ROLES, LEVELS, formatDate, getPasswordStrength } from '../constants/options';
import toast from 'react-hot-toast';
import {
  HiOutlineUser,
  HiOutlineLockClosed,
  HiOutlineCheckCircle,
  HiOutlineShieldCheck,
} from 'react-icons/hi';
import Spinner from '../components/Spinner';
import ErrorBanner from '../components/ErrorBanner';

export default function Profile() {
  const { user, updateProfile, changePassword } = useAuth();

  const [name, setName] = useState(user?.name || '');
  const [targetRole, setTargetRole] = useState(user?.targetRole || '');
  const [experienceLevel, setExperienceLevel] = useState(user?.experienceLevel || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    setName(user?.name || '');
    setTargetRole(user?.targetRole || '');
    setExperienceLevel(user?.experienceLevel || '');
  }, [user]);

  const strength = getPasswordStrength(newPassword);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileError('');
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setProfileError('Name must be at least 2 characters.');
      return;
    }

    setSavingProfile(true);
    try {
      await updateProfile({
        name: trimmedName,
        targetRole: targetRole || null,
        experienceLevel: experienceLevel || null,
      });
      toast.success('Profile updated!');
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to update profile.');
      setProfileError(msg);
      toast.error(msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordError('');

    if (!currentPassword || !newPassword) {
      setPasswordError('Please enter both your current and new password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError('New password must be different from your current password.');
      return;
    }

    setSavingPassword(true);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated. Other active sessions have been signed out.');
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to change password.');
      setPasswordError(msg);
      toast.error(msg);
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-900">Profile &amp; Settings</h1>
        <p className="text-slate-500 mt-1">
          Manage your account details, target career preferences, and security settings
        </p>
      </div>

      {/* Account Overview */}
      <div className="card mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-primary-50 to-indigo-50 border-primary-100">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-primary-600 text-white font-bold text-2xl flex items-center justify-center flex-shrink-0">
            {(user?.name || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 truncate">{user?.name}</h2>
            <p className="text-sm text-slate-600 truncate">{user?.email}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Member since {formatDate(user?.createdAt)}
            </p>
          </div>
        </div>
        {(user?.targetRole || user?.experienceLevel) && (
          <div className="flex flex-wrap gap-2">
            {user?.targetRole && (
              <span className="px-3 py-1 rounded-full bg-white text-primary-700 border border-primary-200 text-xs font-semibold">
                {user.targetRole}
              </span>
            )}
            {user?.experienceLevel && (
              <span className="px-3 py-1 rounded-full bg-white text-slate-700 border border-slate-200 text-xs font-semibold">
                {user.experienceLevel}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Profile Form */}
        <div className="card">
          <div className="flex items-center gap-2 mb-5">
            <HiOutlineUser className="w-5 h-5 text-primary-600" />
            <h2 className="text-lg font-bold text-slate-900">Career Preferences</h2>
          </div>

          <ErrorBanner message={profileError} className="mb-4" />

          <form onSubmit={handleSaveProfile} noValidate className="space-y-4">
            <div>
              <label htmlFor="profile-name" className="block text-sm font-medium text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-field"
                disabled={savingProfile}
              />
            </div>

            <div>
              <label htmlFor="profile-role" className="block text-sm font-medium text-slate-700 mb-1">
                Target Role
              </label>
              <select
                id="profile-role"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="input-field"
                disabled={savingProfile}
              >
                <option value="">No preference set</option>
                {ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <p className="text-xs text-slate-500 mt-1">
                Pre-fills your default role in the Interview Simulator.
              </p>
            </div>

            <div>
              <label htmlFor="profile-level" className="block text-sm font-medium text-slate-700 mb-1">
                Experience Level
              </label>
              <select
                id="profile-level"
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value)}
                className="input-field"
                disabled={savingProfile}
              >
                <option value="">No preference set</option>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {savingProfile ? (
                <>
                  <Spinner size="sm" light label="Saving profile" />
                  Saving...
                </>
              ) : (
                <>
                  <HiOutlineCheckCircle className="w-5 h-5" />
                  Save Changes
                </>
              )}
            </button>
          </form>
        </div>

        {/* Password Form */}
        <div className="card">
          <div className="flex items-center gap-2 mb-5">
            <HiOutlineShieldCheck className="w-5 h-5 text-emerald-600" />
            <h2 className="text-lg font-bold text-slate-900">Change Password</h2>
          </div>

          <ErrorBanner message={passwordError} className="mb-4" />

          <form onSubmit={handleChangePassword} noValidate className="space-y-4">
            <div>
              <label htmlFor="current-password" className="block text-sm font-medium text-slate-700 mb-1">
                Current Password
              </label>
              <div className="relative">
                <HiOutlineLockClosed className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
                <input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="input-field pl-10"
                  disabled={savingPassword}
                />
              </div>
            </div>

            <div>
              <label htmlFor="new-password" className="block text-sm font-medium text-slate-700 mb-1">
                New Password <span className="text-xs text-slate-400 font-normal">(min 8 characters)</span>
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field"
                disabled={savingPassword}
              />
              {newPassword && (
                <div className="mt-2">
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((step) => (
                      <div
                        key={step}
                        className={`h-1.5 rounded-full transition-colors ${
                          step <= strength.score ? strength.color : 'bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                  <p className={`text-xs mt-1 font-medium ${strength.textClass}`}>
                    Strength: {strength.label}
                  </p>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="confirm-new-password" className="block text-sm font-medium text-slate-700 mb-1">
                Confirm New Password
              </label>
              <input
                id="confirm-new-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="input-field"
                disabled={savingPassword}
              />
            </div>

            <p className="text-xs text-slate-500">
              Updating your password immediately invalidates all previously issued sessions on other devices.
            </p>

            <button
              type="submit"
              disabled={savingPassword}
              className="btn-success w-full flex items-center justify-center gap-2"
            >
              {savingPassword ? (
                <>
                  <Spinner size="sm" light label="Updating password" />
                  Updating Password...
                </>
              ) : (
                'Update Password'
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

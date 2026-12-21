import React, { useState } from 'react';
import { Eye, EyeOff, Lock, LogIn, ShieldCheck, User } from 'lucide-react';
import {
  DEVELOPER_CREDIT,
  PRODUCT_SUBTITLE,
  type DemoUser,
  type OfficeBranding
} from '@shared/types';
import { validateLoginInput } from '@shared/validation';
import { api, ApiError } from '../services/api';
import { SanadLogo } from '../components/SanadLogo';

export function LoginPage({
  branding,
  onLoginSuccess
}: {
  branding: OfficeBranding;
  onLoginSuccess: (user: DemoUser) => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');
    const validation = validateLoginInput({ username, password });
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const res = await api.auth.login({ username: username.trim(), password });
      onLoginSuccess(res.user);
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors(err.fieldErrors);
      }
      setServerError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول، يرجى المحاولة مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page" dir="rtl">
      <div className="login-card">
        <div className="login-header">
          <SanadLogo size={82} showText />
          <p className="login-subtitle" style={{ marginTop: 8, fontWeight: 600, color: 'var(--color-ink-secondary)' }}>
            {PRODUCT_SUBTITLE}
          </p>
          <p className="login-subtitle">
            بوابة تسجيل الدخول الآمنة — نظام إدارة القضايا والأرشيف
          </p>
          {branding.officeName && (
            <div className="login-licensed-office">
              النسخة المرخصة لـ: <strong>{branding.officeName}</strong>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="login-form" noValidate>
          {serverError && (
            <div className="login-error-alert" role="alert">
              {serverError}
            </div>
          )}

          <div className="form-field">
            <label htmlFor="login-username" className="form-label">
              اسم المستخدم <span className="required-star">*</span>
            </label>
            <div className="login-input-wrap">
              <User size={18} className="login-input-icon" />
              <input
                id="login-username"
                name="username"
                type="text"
                autoComplete="username"
                className={`input login-input ${errors.username ? 'has-error' : ''}`}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="أدخل اسم المستخدم"
              />
            </div>
            {errors.username && <div className="field-error">{errors.username}</div>}
          </div>

          <div className="form-field">
            <label htmlFor="login-password" className="form-label">
              كلمة المرور <span className="required-star">*</span>
            </label>
            <div className="login-input-wrap">
              <Lock size={18} className="login-input-icon" />
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                className={`input login-input ${errors.password ? 'has-error' : ''}`}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="أدخل كلمة المرور"
              />
              <button
                type="button"
                className="login-eye-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {errors.password && <div className="field-error">{errors.password}</div>}
          </div>

          <button
            type="submit"
            className="btn btn-primary login-submit-btn"
            disabled={submitting}
          >
            <LogIn size={18} />
            {submitting ? 'جارٍ التحقق من البيانات...' : 'تسجيل الدخول'}
          </button>

          <div className="login-security-note">
            <ShieldCheck size={15} />
            <span>جلسة محمية بكلمة مرور مشفرة وملف تعريف ارتباط آمن (HttpOnly)</span>
          </div>
        </form>

        <div className="sanad-developer-footer">{DEVELOPER_CREDIT}</div>
      </div>
    </main>
  );
}


import {
  DEVELOPER_CREDIT,
  PRODUCT_FULL_TITLE,
  PRODUCT_VERSION,
  type LicenseStatus,
  type OfficeBranding
} from '@shared/types';
import { Modal } from './Modal';
import { SanadLogo } from './SanadLogo';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
  branding: OfficeBranding;
  licenseStatus: LicenseStatus | null;
}

export function AboutModal({ open, onClose, branding, licenseStatus }: AboutModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="حول البرنامج"
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          إغلاق
        </button>
      }
    >
      <div className="about-modal-body" dir="rtl">
        <div className="about-hero">
          <SanadLogo size={74} showText />
          <p className="about-full-title">{PRODUCT_FULL_TITLE}</p>
          <span className="badge badge-navy" dir="ltr">{PRODUCT_VERSION}</span>
        </div>

        <div className="stats-grid" style={{ marginTop: 14, marginBottom: 14 }}>
          <div className="stat-card">
            <span className="stat-label">المكتب المرخص له</span>
            <strong>{branding.officeName}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">الباقة الحالية</span>
            <strong>{(licenseStatus?.plan || 'PRO').toUpperCase()}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">صلاحية الترخيص</span>
            <strong dir="ltr">
              {licenseStatus?.expiresAt === '9999-12-31'
                ? 'Lifetime (مدى الحياة)'
                : (licenseStatus?.expiresAt ?? '—')}
            </strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">كود الجهاز (Machine ID)</span>
            <strong dir="ltr" style={{ fontFamily: 'monospace', fontSize: '0.86rem' }}>
              {licenseStatus?.machineId ?? '—'}
            </strong>
          </div>
        </div>

        <div className="about-developer-box">
          <strong>{DEVELOPER_CREDIT}</strong>
        </div>
      </div>
    </Modal>
  );
}


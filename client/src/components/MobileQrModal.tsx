import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, ExternalLink, Laptop, MessageCircle, QrCode, Smartphone, Wifi, Globe } from 'lucide-react';
import type { SystemAccessInfo } from '@shared/types';
import { api } from '../services/api';
import { copyTextToClipboard } from '../utils/clipboard';
import { Modal } from './Modal';
import { useToast } from './ToastProvider';

interface MobileQrModalProps {
  open: boolean;
  onClose: () => void;
}

const TARGET_ROUTES = [
  { path: '/', label: 'الشاشة الرئيسية' },
  { path: '/cases', label: 'متابعة القضايا' },
  { path: '/hearings', label: 'سجل الجلسات' }
] as const;

export function MobileQrModal({ open, onClose }: MobileQrModalProps) {
  const { showToast } = useToast();
  const [info, setInfo] = useState<SystemAccessInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [targetPath, setTargetPath] = useState<string>('/cases');
  const [onlineQrDataUrl, setOnlineQrDataUrl] = useState('');
  const [lanQrDataUrl, setLanQrDataUrl] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    api.system
      .accessInfo()
      .then((res) => {
        if (active) setInfo(res);
      })
      .catch(() => {
        if (active) {
          setInfo({
            lanUrl: window.location.origin,
            localUrl: window.location.origin,
            tunnelUrl: window.location.hostname !== '127.0.0.1' && window.location.hostname !== 'localhost' ? window.location.origin : '',
            activePort: Number(window.location.port || (window.location.protocol === 'https:' ? 443 : 80)),
            limits: { maxUsers: null, maxDesktopDevices: null, maxMobileDevices: null, maxOfflineDays: null },
            usage: { activeUsers: 0, activeDesktopSessions: 0, activeMobileSessions: 0 }
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const currentOriginOnline =
    typeof window !== 'undefined' &&
    window.location.hostname !== '127.0.0.1' &&
    window.location.hostname !== 'localhost' &&
    window.location.protocol === 'https:'
      ? window.location.origin
      : '';

  const onlineBaseUrl = (info?.tunnelUrl || currentOriginOnline || '').replace(/\/+$/, '');
  const rawLanBaseUrl = (info?.lanUrl || '').replace(/\/+$/, '');
  const isLoopbackLan = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(rawLanBaseUrl);
  const lanBaseUrl = isLoopbackLan ? '' : rawLanBaseUrl;
  const onlineFullUrl = onlineBaseUrl ? `${onlineBaseUrl}${targetPath}` : '';
  const lanFullUrl = lanBaseUrl ? `${lanBaseUrl}${targetPath}` : '';

  useEffect(() => {
    if (!open) return;
    let active = true;

    if (onlineFullUrl) {
      QRCode.toDataURL(onlineFullUrl, { width: 220, margin: 1 })
        .then((url) => {
          if (active) setOnlineQrDataUrl(url);
        })
        .catch(() => {
          if (active) setOnlineQrDataUrl('');
        });
    } else {
      setOnlineQrDataUrl('');
    }

    if (lanFullUrl) {
      QRCode.toDataURL(lanFullUrl, { width: 220, margin: 1 })
        .then((url) => {
          if (active) setLanQrDataUrl(url);
        })
        .catch(() => {
          if (active) setLanQrDataUrl('');
        });
    } else {
      setLanQrDataUrl('');
    }

    return () => {
      active = false;
    };
  }, [open, onlineFullUrl, lanFullUrl]);

  const copyLink = async (url: string, label: string) => {
    const ok = await copyTextToClipboard(url);
    if (ok) {
      showToast(`تم نسخ ${label}`);
    } else {
      showToast('تعذر النسخ التلقائي — يمكنك تحديد الرابط ونسخه يدوياً', 'error');
    }
  };

  const openWhatsAppShare = (url: string) => {
    const text = `رابط متابعة القضايا من الموبايل (سند سيستم):\n${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  const desktopCap = info?.limits.maxDesktopDevices;
  const mobileCap = info?.limits.maxMobileDevices;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="متابعة القضايا من الموبايل (QR Code)"
      size="lg"
      footer={
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          إغلاق
        </button>
      }
    >
      <div className="stack-md">
        <div
          className="muted-box"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <QrCode size={18} color="var(--color-gold-600)" />
            <span style={{ fontSize: '0.88rem', fontWeight: 700 }}>الصفحة التي تفتح عند مسح الكود:</span>
            {TARGET_ROUTES.map((route) => (
              <button
                key={route.path}
                type="button"
                className={`btn btn-sm ${targetPath === route.path ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTargetPath(route.path)}
              >
                {route.label}
              </button>
            ))}
          </div>
          {info && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-navy" style={{ gap: 4 }}>
                <Laptop size={13} />
                الكمبيوتر: {info.usage.activeDesktopSessions}
                {desktopCap !== null && desktopCap !== undefined ? ` / ${desktopCap}` : ' (غير محدود)'}
              </span>
              <span className="badge badge-gold" style={{ gap: 4 }}>
                <Smartphone size={13} />
                الموبايل: {info.usage.activeMobileSessions}
                {mobileCap !== null && mobileCap !== undefined
                  ? mobileCap === 0
                    ? ' / غير مفعّل'
                    : ` / ${mobileCap}`
                  : ' (غير محدود)'}
              </span>
            </div>
          )}
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: 28 }}>جارٍ تجهيز روابط ورموز QR...</div>
        ) : (
          <div className="form-grid-2">
            {/* Online Tunnel QR */}
            <div className="card" style={{ padding: 16, textAlign: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 8 }}>
                <Globe size={18} color="var(--color-success-fg)" />
                <strong>الرابط الأونلاين (من خارج المكتب)</strong>
              </div>
              {onlineFullUrl ? (
                <>
                  {onlineQrDataUrl && (
                    <img
                      src={onlineQrDataUrl}
                      alt="QR الرابط الأونلاين للموبايل"
                      style={{
                        width: 200,
                        height: 200,
                        borderRadius: 10,
                        border: '1px solid var(--color-border)',
                        background: '#ffffff',
                        padding: 6,
                        margin: '6px auto 10px'
                      }}
                    />
                  )}
                  <div
                    dir="ltr"
                    style={{
                      fontSize: '0.78rem',
                      fontFamily: 'monospace',
                      wordBreak: 'break-all',
                      marginBottom: 10,
                      color: 'var(--color-ink-secondary)'
                    }}
                  >
                    {onlineFullUrl}
                  </div>
                  <div className="row-actions" style={{ justifyContent: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => copyLink(onlineFullUrl, 'الرابط الأونلاين')}
                    >
                      <Copy size={14} /> نسخ الرابط
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => openWhatsAppShare(onlineFullUrl)}
                    >
                      <MessageCircle size={14} /> واتساب
                    </button>
                    <a
                      href={onlineFullUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      <ExternalLink size={14} /> فتح
                    </a>
                  </div>
                </>
              ) : (
                <div className="alert alert-warning" style={{ marginTop: 12, textAlign: 'start', fontSize: '0.84rem' }}>
                  لتشغيل الرابط الأونلاين من خارج المكتب: اضغط كليك يمين على أيقونة الميزان الذهبي بجوار الساعة ←{' '}
                  <strong>تشغيل رابط أونلاين (Cloudflare Tunnel)</strong> ثم أعد فتح هذه النافذة ليظهر كود QR فوراً.
                </div>
              )}
            </div>

            {/* Office Wi-Fi LAN QR */}
            <div className="card" style={{ padding: 16, textAlign: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 8 }}>
                <Wifi size={18} color="var(--color-navy-700)" />
                <strong>واي فاي المكتب (أوفلاين بدون إنترنت)</strong>
              </div>
              {lanFullUrl ? (
                <>
                  {lanQrDataUrl && (
                    <img
                      src={lanQrDataUrl}
                      alt="QR شبكة المكتب الداخلية"
                      style={{
                        width: 200,
                        height: 200,
                        borderRadius: 10,
                        border: '1px solid var(--color-border)',
                        background: '#ffffff',
                        padding: 6,
                        margin: '6px auto 10px'
                      }}
                    />
                  )}
                  <div
                    dir="ltr"
                    style={{
                      fontSize: '0.78rem',
                      fontFamily: 'monospace',
                      wordBreak: 'break-all',
                      marginBottom: 10,
                      color: 'var(--color-ink-secondary)'
                    }}
                  >
                    {lanFullUrl}
                  </div>
                  <div className="row-actions" style={{ justifyContent: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => copyLink(lanFullUrl, 'رابط واي فاي المكتب')}
                    >
                      <Copy size={14} /> نسخ الرابط
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => openWhatsAppShare(lanFullUrl)}
                    >
                      <MessageCircle size={14} /> واتساب
                    </button>
                  </div>
                </>
              ) : (
                <div className="alert alert-warning" style={{ marginTop: 12 }}>
                  تعذر تحديد عنوان الشبكة المحلية.
                </div>
              )}
            </div>
          </div>
        )}

        {mobileCap === 0 && (
          <div className="alert alert-danger" style={{ fontSize: '0.84rem' }}>
            تنبيه: أجهزة الموبايل غير مفعلة ضمن اشتراك هذا المكتب حالياً (الحد الأقصى = 0). تواصل مع المطور لتفعيل متابعة الموبايل.
          </div>
        )}

        <div className="alert alert-success" style={{ fontSize: '0.84rem', marginBottom: 0 }}>
          <strong>📲 لتثبيت البرنامج كتطبيق مستقل على الهاتف:</strong> بعد مسح كود QR وفتح الرابط، اضغط زر{' '}
          <strong>«تثبيت التطبيق»</strong> بالأعلى (أو من قائمة المتصفح اختر{' '}
          <strong>«إضافة إلى الشاشة الرئيسية»</strong>) ليظهر بأيقونة سند سيستم بوضع ملء الشاشة.
        </div>
      </div>
    </Modal>
  );
}

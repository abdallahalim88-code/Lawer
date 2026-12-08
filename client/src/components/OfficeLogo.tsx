import { ScalesEmblem } from './ScalesEmblem';

interface OfficeLogoProps {
  logoDataUrl?: string;
  officeName?: string;
  size?: number;
  className?: string;
}

export function OfficeLogo({ logoDataUrl, officeName, size = 56, className = '' }: OfficeLogoProps) {
  if (logoDataUrl && logoDataUrl.trim()) {
    return (
      <img
        src={logoDataUrl}
        alt={officeName ? `شعار ${officeName}` : 'شعار المكتب'}
        className={`office-custom-logo ${className}`.trim()}
        style={{ width: size, height: size, objectFit: 'contain', borderRadius: 8 }}
      />
    );
  }
  return <ScalesEmblem size={size} />;
}

export default OfficeLogo;

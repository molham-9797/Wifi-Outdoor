import { Lang } from '../types/network';

export function t(lang: Lang, ar: string, en: string): string {
  return lang === 'ar' ? ar : en;
}

export const ROLE_LABELS: Record<string, [string, string]> = {
  main: ['برج رئيسي (Core)', 'Main Tower'],
  relay: ['برج ربط (Relay)', 'Relay Tower'],
  reseller: ['برج موزع (Reseller)', 'Reseller Tower'],
  access: ['نقطة بث (Access)', 'Access Site'],
  pole: ['عمود إنارة / مراقبة', 'Light Pole'],
  camera: ['نقطة كاميرا', 'Camera Point'],
};

export const STRUCT_LABELS: Record<string, [string, string]> = {
  lattice: ['برج شبكي معدني', 'Lattice Tower'],
  monopole: ['صاري أحادي', 'Monopole'],
  roof_mast: ['صاري سطح', 'Roof Mast'],
  light_pole: ['عمود إنارة', 'Light Pole'],
  wall_mount: ['تثبيت جداري', 'Wall Mount'],
};

export const CAT_LABELS: Record<string, [string, string]> = {
  antenna: ['هوائي / طبق PtP', 'PtP Antenna / Dish'],
  sector: ['سكتور', 'Sector'],
  router: ['راوتر / راديو', 'Router / Radio'],
  ap: ['نقطة وصول AP', 'Access Point'],
  switch: ['سويتش', 'Switch'],
  poe: ['محقن / سويتش PoE', 'PoE Injector/Switch'],
  ups: ['جهاز UPS', 'UPS'],
  odf: ['لوحة فايبر ODF', 'Fiber ODF'],
  pdu: ['موزع طاقة PDU', 'PDU'],
  camera: ['كاميرا مراقبة', 'CCTV Camera'],
  recorder: ['مسجل NVR/DVR/XVR', 'Recorder'],
  box: ['علبة حماية IP66', 'IP66 Enclosure'],
  battery: ['بطارية', 'Battery'],
  solar: ['طاقة شمسية', 'Solar Panel'],
  other: ['أخرى', 'Other'],
};

export const PROJECT_TYPE_LABELS: Record<string, [string, string]> = {
  wireless: ['شبكة مزود خدمة لاسلكية', 'Wireless ISP Network'],
  cctv_outdoor: ['كاميرات خارجية وشوارع', 'Outdoor Street CCTV'],
  cctv_indoor: ['كاميرات داخلية ومخطط طابقي', 'Indoor Floorplan CCTV'],
};

export const PROJECT_STATUS_LABELS: Record<string, [string, string]> = {
  planning: ['تخطيط أولي', 'Planning'],
  survey: ['مسح ميداني وخط نظر', 'Site Survey'],
  approved: ['معتمد للتنفيذ', 'Approved'],
  installing: ['قيد التركيب', 'Installing'],
  active: ['تشغيلي', 'Active'],
};

export const ZONE_KIND_LABELS: Record<string, [string, string]> = {
  allowed: ['مسموح', 'Allowed'],
  warning: ['تحذير / يتطلب موافقة', 'Warning'],
  forbidden: ['محظور', 'Forbidden'],
};

export const MEDIA_LABELS: Record<string, [string, string]> = {
  air: ['وصلة هوائية', 'Wireless Air'],
  utp: ['كبل شبكة UTP', 'UTP Ethernet'],
  fiber: ['ألياف ضوئية Fiber', 'Fiber Optic'],
  coax: ['كبل محوري Coax', 'Coaxial'],
  wifi: ['وايفاي Wi-Fi', 'Wi-Fi'],
};

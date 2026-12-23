export type Lang = 'ar' | 'en';
export type ThemeMode = 'light' | 'dark';

export type NavSection =
  | 'dashboard'
  | 'projects'
  | 'map'
  | 'wireless'
  | 'cctv'
  | 'library';

export type ProjectType = 'wireless' | 'cctv_indoor' | 'cctv_outdoor';
export type ProjectStatus = 'planning' | 'survey' | 'approved' | 'installing' | 'active';

export type TowerRole = 'main' | 'relay' | 'reseller' | 'access' | 'pole' | 'camera';
export type TowerStructure = 'lattice' | 'monopole' | 'roof_mast' | 'light_pole' | 'wall_mount';
export type DeviceCategory =
  | 'antenna'
  | 'sector'
  | 'router'
  | 'ap'
  | 'switch'
  | 'poe'
  | 'ups'
  | 'odf'
  | 'pdu'
  | 'camera'
  | 'recorder'
  | 'box'
  | 'battery'
  | 'solar'
  | 'other';

export type CamForm = 'dome' | 'bullet' | 'turret' | 'ptz' | 'fisheye';
export type CamSignal = 'ip' | 'analog' | 'wifi';
export type RecType = 'nvr' | 'dvr' | 'xvr';
export type UplinkMedia = 'air' | 'utp' | 'fiber' | 'coax' | 'wifi';
export type ZoneKind = 'allowed' | 'warning' | 'forbidden';

export interface HardwareModel {
  id: string;
  category: DeviceCategory;
  brand: string;
  model: string;
  // RF fields
  gain_dbi?: number;
  beam_deg?: number;
  v_beam_deg?: number;
  tx_max_dbm?: number;
  freq_min_mhz?: number;
  freq_max_mhz?: number;
  rate_mbps?: number;
  sensitivity_dbm?: number;
  ports_count?: number;
  sfp_count?: number;
  poe_out_w?: number;
  power_w?: number;
  rack_u?: number;
  // CCTV fields
  cam_form?: CamForm;
  cam_signal?: CamSignal;
  resolution_mp?: number;
  focal_mm?: number;
  fov_h_deg?: number;
  ir_range_m?: number;
  dori_d_m?: number;
  dori_o_m?: number;
  dori_r_m?: number;
  dori_i_m?: number;
  rec_type?: RecType;
  channels?: number;
  max_bw_mbps?: number;
  hdd_bays?: number;
  // Common
  ip_rating?: string;
  price_usd?: number;
  source_url?: string;
  review?: boolean;
  notes?: string;
}

export interface Company {
  id: string;
  name: string;
  code: string;
  kind: 'isp' | 'reseller' | 'client' | 'contractor';
  parent_id?: string;
  contact?: string;
  phone?: string;
  notes?: string;
}

export interface Network {
  id: string;
  name: string;
  company_id: string;
  color: string;
  vlan_base?: number;
  cidr?: string;
  notes?: string;
}

export interface Tower {
  id: string;
  project_id?: string;
  name: string;
  code?: string;
  role: TowerRole;
  structure: TowerStructure;
  lat: number;
  lng: number;
  height_m: number;
  ground_elev_m?: number;
  company_id: string;
  network_id?: string;
  owner_name?: string;
  status: 'planned' | 'active' | 'maintenance' | 'down';
  permit_status?: 'pending' | 'approved' | 'expired' | 'not_needed';
  power_source?: 'grid' | 'solar' | 'ups_grid' | 'poe' | 'generator';
  grounding_ok?: boolean;
  notes?: string;
  created_at: string;
}

export interface InstalledDevice {
  id: string;
  tower_id: string;
  model_id?: string;
  name: string;
  category: DeviceCategory;
  mount_type: 'mast' | 'rack' | 'wall' | 'pole';
  // Mast position
  mount_height_m: number;
  azimuth_deg: number;
  tilt_deg: number;
  side_offset_m: number;
  // Rack position
  rack_u_start?: number;
  rack_u_size?: number;
  // Radio / Sector config
  freq_mhz?: number;
  channel_bw_mhz?: number;
  tx_dbm?: number;
  gain_dbi?: number;
  beam_deg?: number;
  max_range_km?: number;
  // Network identity
  ip?: string;
  mac?: string;
  vlan?: number;
  ssid?: string;
  role_note?: string;
  poe_draw_w?: number;
  status: 'active' | 'planned' | 'down';
  notes?: string;
}

export interface PortRef {
  device_id: string;
  port_name: string;
  port_type: 'eth' | 'sfp' | 'poe' | 'power' | 'coax' | 'rf';
}

export interface Cable {
  id: string;
  tower_id: string;
  name: string;
  kind: 'cat5e' | 'cat6' | 'fiber_sm' | 'fiber_mm' | 'coax' | 'power_dc' | 'power_ac';
  length_m: number;
  from: PortRef;
  to: PortRef;
  vlan?: string;
  notes?: string;
}

export interface Link {
  id: string;
  project_id?: string;
  name: string;
  from_tower_id: string;
  to_tower_id: string;
  from_device_id?: string;
  to_device_id?: string;
  kind: 'ptp' | 'ptmp' | 'fiber' | 'utp' | 'backup';
  freq_mhz: number;
  channel_bw_mhz: number;
  tx_dbm_a: number;
  gain_dbi_a: number;
  tx_dbm_b: number;
  gain_dbi_b: number;
  extra_loss_db: number;
  capacity_mbps: number;
  vlan?: string;
  status: 'planned' | 'active' | 'degraded' | 'down';
  los_status?: 'clear' | 'marginal' | 'blocked' | 'unchecked';
  notes?: string;
}

export interface AirMeasurement {
  id: string;
  link_id: string;
  timestamp: string;
  rssi_a_dbm: number;
  rssi_b_dbm: number;
  noise_floor_dbm: number;
  snr_db: number;
  throughput_dl_mbps: number;
  throughput_ul_mbps: number;
  ccq_pct: number;
  notes?: string;
}

export interface ClientSubscriber {
  id: string;
  project_id?: string;
  name: string;
  phone?: string;
  lat: number;
  lng: number;
  mount_height_m: number;
  kind: 'subscriber' | 'reseller' | 'branch' | 'camera_site';
  package_mbps: number;
  status: 'lead' | 'survey' | 'ready' | 'connected' | 'blocked';
  assigned_tower_id?: string;
  assigned_sector_id?: string;
  cpe_model_id?: string;
  ip?: string;
  vlan?: number;
  cidr?: string;
  expected_rssi_dbm?: number;
  notes?: string;
}

export interface ClientKit {
  id: string;
  client_id: string;
  vlan_id: number;
  subnet_cidr: string;
  gateway_ip: string;
  cpe_ip: string;
  router_ip?: string;
  pppoe_user?: string;
  cable_length_m: number;
  poe_w: number;
  grounding: boolean;
  surge_protector: boolean;
  ups_included: boolean;
  checklist_done: string[];
  notes?: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Zone {
  id: string;
  name: string;
  kind: ZoneKind;
  company_id?: string;
  buffer_m: number;
  points: GeoPoint[];
  reason?: string;
  permit_ref?: string;
  expires_at?: string;
  created_at: string;
}

export interface FloorWall {
  id: string;
  x1: number; // meters
  y1: number; // meters
  x2: number;
  y2: number;
  thickness_m: number;
  kind: 'concrete' | 'drywall' | 'glass' | 'door';
}

export interface IndoorCamera {
  id: string;
  label: string;
  model_id: string;
  x: number; // meters
  y: number; // meters
  height_m: number;
  azimuth_deg: number; // 0 = +Y (north/up on plan), 90 = +X (east/right)
  tilt_deg: number;
  fov_h_deg: number;
  range_m: number;
  bitrate_mbps: number;
  poe_w: number;
  recorder_id?: string;
  zone_label?: string;
  notes?: string;
}

export interface FloorPlan {
  width_m: number;
  height_m: number;
  ceiling_height_m: number;
  scale_px_per_m: number;
  bg_image_url?: string;
  walls: FloorWall[];
  rack_x: number;
  rack_y: number;
  cameras: IndoorCamera[];
  retention_days: number;
  motion_pct: number;
  ups_runtime_min: number;
}

export interface CctvNode {
  id: string;
  project_id?: string;
  name: string;
  kind: 'camera' | 'switch' | 'receiver' | 'router' | 'nvr' | 'dvr' | 'xvr' | 'ups' | 'box' | 'other';
  tower_id?: string;
  uplink_id?: string; // parent CctvNode id toward NVR
  uplink_media: UplinkMedia;
  cable_length_m?: number;
  model_id?: string;
  lat?: number;
  lng?: number;
  mount_height_m?: number;
  azimuth_deg?: number;
  fov_h_deg?: number;
  pan_range_deg?: number;
  range_m?: number;
  channels?: number;
  storage_tb?: number;
  retention_days?: number;
  bitrate_mbps?: number;
  poe_w?: number;
  poe_budget_w?: number;
  ports_count?: number;
  ip?: string;
  vlan?: number;
  power_source?: 'grid' | 'solar' | 'battery' | 'poe';
  permit_ok?: boolean;
  box_ip66?: boolean;
  status: 'active' | 'planned' | 'down';
  notes?: string;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  type: ProjectType;
  status: ProjectStatus;
  client_name: string;
  client_phone?: string;
  area_name: string;
  center_lat: number;
  center_lng: number;
  current_step: number;
  completed_steps: number[];
  company_id: string;
  network_id?: string;
  target_mbps?: number;
  expected_clients?: number;
  budget_usd?: number;
  floor_plan?: FloorPlan;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface ComplianceRule {
  id: string;
  name: string;
  band_min_mhz: number;
  band_max_mhz: number;
  max_tx_dbm: number;
  max_eirp_dbm: number;
  indoor_only?: boolean;
  license_required?: boolean;
  notes?: string;
}

export interface License {
  id: string;
  company_id: string;
  ref_no: string;
  title: string;
  band: string;
  expires_at: string;
  status: 'active' | 'expiring' | 'expired';
  notes?: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  action: string;
  entity: string;
  summary: string;
  hash: string;
}

export interface AppSettings {
  theme: ThemeMode;
  lang: Lang;
  default_freq_mhz: number;
  default_bw_mhz: number;
  noise_floor_dbm: number;
  min_fade_margin_db: number;
  magnetic_declination_deg: number;
  currency: 'USD' | 'EUR' | 'SYP' | 'SAR';
  clutter_m: number;
  k_factor: number;
  company_name: string;
  company_phone: string;
}

export interface AppState {
  projects: Project[];
  companies: Company[];
  networks: Network[];
  towers: Tower[];
  devices: InstalledDevice[];
  cables: Cable[];
  links: Link[];
  measurements: AirMeasurement[];
  clients: ClientSubscriber[];
  kits: ClientKit[];
  zones: Zone[];
  cctvNodes: CctvNode[];
  library: HardwareModel[];
  rules: ComplianceRule[];
  licenses: License[];
  audit: AuditEntry[];
  settings: AppSettings;
  activeProjectId: string | null;
}

export interface ElevationSample {
  distance_m: number;
  lat: number;
  lng: number;
  ground_m: number;
  clutter_m: number;
  los_m: number;
  fresnel_r_m: number;
  fresnel_60_m: number;
  earth_bulge_m: number;
  clearance_m: number;
}

export interface LosResult {
  distance_m: number;
  bearing_ab_deg: number;
  bearing_ba_deg: number;
  downtilt_ab_deg: number;
  downtilt_ba_deg: number;
  samples: ElevationSample[];
  status: 'clear' | 'marginal' | 'blocked';
  worst_clearance_m: number;
  worst_dist_m: number;
  worst_fresnel_pct: number;
  min_add_height_a_m: number;
  min_add_height_b_m: number;
  min_add_height_both_m: number;
  relay_candidate?: { lat: number; lng: number; distance_m: number; ground_m: number };
  source: 'open-meteo' | 'synthetic';
}

export interface LinkBudgetResult {
  distance_km: number;
  fspl_db: number;
  eirp_a_dbm: number;
  eirp_b_dbm: number;
  rx_a_dbm: number;
  rx_b_dbm: number;
  avg_rx_dbm: number;
  snr_db: number;
  fade_margin_db: number;
  quality: 'excellent' | 'good' | 'marginal' | 'poor';
  est_mbps: number;
}

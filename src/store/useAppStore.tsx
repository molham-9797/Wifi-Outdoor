import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  AirMeasurement,
  AppSettings,
  AppState,
  Cable,
  CctvNode,
  ClientKit,
  ClientSubscriber,
  Company,
  FloorPlan,
  HardwareModel,
  InstalledDevice,
  License,
  Link,
  Network,
  Project,
  Tower,
  Zone,
} from '../types/network';
import { createSeedState } from '../data/seed';
import { hashAudit, uid } from '../utils/rf';

const STORAGE_KEY = 'mihwar_net_state_v1';

interface ToastMsg {
  id: string;
  text: string;
  tone: 'ok' | 'warn' | 'bad' | 'info';
}

interface AppContextValue {
  state: AppState;
  activeProject: Project | null;
  toasts: ToastMsg[];
  toast: (text: string, tone?: ToastMsg['tone']) => void;
  dismissToast: (id: string) => void;
  setActiveProject: (id: string | null) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  // Projects
  upsertProject: (p: Omit<Project, 'id' | 'created_at' | 'updated_at'> & { id?: string }) => Project;
  deleteProject: (id: string) => void;
  updateFloorPlan: (projectId: string, fp: FloorPlan) => void;
  // Towers
  upsertTower: (t: Omit<Tower, 'id' | 'created_at'> & { id?: string }) => Tower;
  deleteTower: (id: string) => void;
  // Devices
  upsertDevice: (d: Omit<InstalledDevice, 'id'> & { id?: string }) => { ok: boolean; error?: string; device?: InstalledDevice };
  deleteDevice: (id: string) => void;
  // Cables
  upsertCable: (c: Omit<Cable, 'id'> & { id?: string }) => Cable;
  deleteCable: (id: string) => void;
  // Links
  upsertLink: (l: Omit<Link, 'id'> & { id?: string }) => Link;
  deleteLink: (id: string) => void;
  addMeasurement: (m: Omit<AirMeasurement, 'id'>) => void;
  // Clients & Kits
  upsertClient: (c: Omit<ClientSubscriber, 'id'> & { id?: string }) => ClientSubscriber;
  deleteClient: (id: string) => void;
  upsertKit: (k: Omit<ClientKit, 'id'> & { id?: string }) => void;
  // Zones
  upsertZone: (z: Omit<Zone, 'id' | 'created_at'> & { id?: string }) => Zone;
  deleteZone: (id: string) => void;
  // CCTV Nodes
  upsertCctvNode: (n: Omit<CctvNode, 'id'> & { id?: string }) => { ok: boolean; error?: string };
  deleteCctvNode: (id: string) => void;
  // Hardware Library
  upsertHardware: (m: Omit<HardwareModel, 'id'> & { id?: string }) => HardwareModel;
  deleteHardware: (id: string) => void;
  // Companies / Networks / Licenses
  upsertCompany: (c: Omit<Company, 'id'> & { id?: string }) => void;
  upsertNetwork: (n: Omit<Network, 'id'> & { id?: string }) => void;
  upsertLicense: (l: Omit<License, 'id'> & { id?: string }) => void;
  // Backup / Reset
  restoreState: (next: AppState) => void;
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadInitialState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!parsed || !Array.isArray(parsed.towers) || !Array.isArray(parsed.library)) {
      return createSeedState();
    }
    const seed = createSeedState();
    return {
      ...seed,
      ...parsed,
      settings: { ...seed.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return createSeedState();
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppState>(loadInitialState);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage quota exceeded — skip silent crash
    }
  }, [state]);

  // Apply theme & language dir/lang to documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (state.settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    root.lang = state.settings.lang;
    root.dir = state.settings.lang === 'ar' ? 'rtl' : 'ltr';
  }, [state.settings.theme, state.settings.lang]);

  const toast = useCallback((text: string, tone: ToastMsg['tone'] = 'ok') => {
    const id = uid('tst');
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const pushAudit = (prev: AppState, action: string, entity: string, summary: string) => {
    const lastHash = prev.audit[0]?.hash ?? 'GENESIS';
    const entry = {
      id: uid('au'),
      timestamp: new Date().toISOString(),
      action,
      entity,
      summary,
      hash: hashAudit(lastHash, `${action}|${entity}|${summary}`),
    };
    return [entry, ...prev.audit].slice(0, 120);
  };

  const setActiveProject = useCallback((id: string | null) => {
    setState((s) => ({ ...s, activeProjectId: id }));
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  }, []);

  const upsertProject = useCallback(
    (p: Omit<Project, 'id' | 'created_at' | 'updated_at'> & { id?: string }): Project => {
      const now = new Date().toISOString();
      const existing = state.projects.find((x) => x.id === p.id);
      const item: Project = {
        ...p,
        id: existing ? existing.id : uid('proj'),
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      setState((s) => ({
        ...s,
        projects: existing ? s.projects.map((x) => (x.id === item.id ? item : x)) : [item, ...s.projects],
        activeProjectId: item.id,
        audit: pushAudit(s, existing ? 'UPDATE' : 'CREATE', 'project', item.name),
      }));
      return item;
    },
    [state.projects]
  );

  const deleteProject = useCallback((id: string) => {
    setState((s) => {
      const target = s.projects.find((p) => p.id === id);
      return {
        ...s,
        projects: s.projects.filter((p) => p.id !== id),
        activeProjectId: s.activeProjectId === id ? s.projects.find((p) => p.id !== id)?.id ?? null : s.activeProjectId,
        audit: pushAudit(s, 'DELETE', 'project', target?.name ?? id),
      };
    });
  }, []);

  const updateFloorPlan = useCallback((projectId: string, fp: FloorPlan) => {
    setState((s) => ({
      ...s,
      projects: s.projects.map((p) =>
        p.id === projectId ? { ...p, floor_plan: fp, updated_at: new Date().toISOString() } : p
      ),
    }));
  }, []);

  const upsertTower = useCallback(
    (t: Omit<Tower, 'id' | 'created_at'> & { id?: string }): Tower => {
      const existing = state.towers.find((x) => x.id === t.id);
      const item: Tower = {
        ...t,
        id: existing ? existing.id : uid('tw'),
        created_at: existing?.created_at ?? new Date().toISOString(),
      };
      setState((s) => ({
        ...s,
        towers: existing ? s.towers.map((x) => (x.id === item.id ? item : x)) : [...s.towers, item],
        audit: pushAudit(s, existing ? 'UPDATE' : 'CREATE', 'tower', item.name),
      }));
      return item;
    },
    [state.towers]
  );

  const deleteTower = useCallback((id: string) => {
    setState((s) => {
      const target = s.towers.find((t) => t.id === id);
      const removedDevices = new Set(s.devices.filter((d) => d.tower_id === id).map((d) => d.id));
      return {
        ...s,
        towers: s.towers.filter((t) => t.id !== id),
        devices: s.devices.filter((d) => d.tower_id !== id),
        cables: s.cables.filter((c) => c.tower_id !== id && !removedDevices.has(c.from.device_id) && !removedDevices.has(c.to.device_id)),
        links: s.links.filter((l) => l.from_tower_id !== id && l.to_tower_id !== id),
        clients: s.clients.map((c) =>
          c.assigned_tower_id === id ? { ...c, assigned_tower_id: undefined, assigned_sector_id: undefined } : c
        ),
        cctvNodes: s.cctvNodes.map((n) => (n.tower_id === id ? { ...n, tower_id: undefined } : n)),
        audit: pushAudit(s, 'DELETE', 'tower', target?.name ?? id),
      };
    });
  }, []);

  const upsertDevice = useCallback(
    (d: Omit<InstalledDevice, 'id'> & { id?: string }) => {
      // Validate rack U overlap
      if (d.mount_type === 'rack' && d.rack_u_start && d.rack_u_size) {
        const sA = d.rack_u_start;
        const eA = sA + d.rack_u_size - 1;
        const overlap = state.devices.find((x) => {
          if (x.id === d.id || x.tower_id !== d.tower_id || x.mount_type !== 'rack') return false;
          if (!x.rack_u_start || !x.rack_u_size) return false;
          const sB = x.rack_u_start;
          const eB = sB + x.rack_u_size - 1;
          return sA <= eB && sB <= eA;
        });
        if (overlap) {
          return {
            ok: false,
            error:
              state.settings.lang === 'ar'
                ? `تعارض في خانة الراك (U) مع الجهاز: ${overlap.name}`
                : `Rack U-slot overlap with: ${overlap.name}`,
          };
        }
      }
      const existing = state.devices.find((x) => x.id === d.id);
      const item: InstalledDevice = { ...d, id: existing ? existing.id : uid('dv') };
      setState((s) => ({
        ...s,
        devices: existing ? s.devices.map((x) => (x.id === item.id ? item : x)) : [...s.devices, item],
        audit: pushAudit(s, existing ? 'UPDATE' : 'CREATE', 'device', item.name),
      }));
      return { ok: true, device: item };
    },
    [state.devices, state.settings.lang]
  );

  const deleteDevice = useCallback((id: string) => {
    setState((s) => {
      const target = s.devices.find((d) => d.id === id);
      return {
        ...s,
        devices: s.devices.filter((d) => d.id !== id),
        cables: s.cables.filter((c) => c.from.device_id !== id && c.to.device_id !== id),
        links: s.links.map((l) => ({
          ...l,
          from_device_id: l.from_device_id === id ? undefined : l.from_device_id,
          to_device_id: l.to_device_id === id ? undefined : l.to_device_id,
        })),
        clients: s.clients.map((c) => (c.assigned_sector_id === id ? { ...c, assigned_sector_id: undefined } : c)),
        audit: pushAudit(s, 'DELETE', 'device', target?.name ?? id),
      };
    });
  }, []);

  const upsertCable = useCallback(
    (c: Omit<Cable, 'id'> & { id?: string }): Cable => {
      const existing = state.cables.find((x) => x.id === c.id);
      const item: Cable = { ...c, id: existing ? existing.id : uid('cb') };
      setState((s) => ({
        ...s,
        cables: existing ? s.cables.map((x) => (x.id === item.id ? item : x)) : [...s.cables, item],
        audit: pushAudit(s, existing ? 'UPDATE' : 'CREATE', 'cable', item.name),
      }));
      return item;
    },
    [state.cables]
  );

  const deleteCable = useCallback((id: string) => {
    setState((s) => ({ ...s, cables: s.cables.filter((c) => c.id !== id) }));
  }, []);

  const upsertLink = useCallback(
    (l: Omit<Link, 'id'> & { id?: string }): Link => {
      const existing = state.links.find((x) => x.id === l.id);
      const item: Link = { ...l, id: existing ? existing.id : uid('lk') };
      setState((s) => ({
        ...s,
        links: existing ? s.links.map((x) => (x.id === item.id ? item : x)) : [...s.links, item],
        audit: pushAudit(s, existing ? 'UPDATE' : 'CREATE', 'link', item.name),
      }));
      return item;
    },
    [state.links]
  );

  const deleteLink = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      links: s.links.filter((l) => l.id !== id),
      measurements: s.measurements.filter((m) => m.link_id !== id),
      audit: pushAudit(s, 'DELETE', 'link', id),
    }));
  }, []);

  const addMeasurement = useCallback((m: Omit<AirMeasurement, 'id'>) => {
    setState((s) => ({
      ...s,
      measurements: [{ ...m, id: uid('ms') }, ...s.measurements],
    }));
  }, []);

  const upsertClient = useCallback(
    (c: Omit<ClientSubscriber, 'id'> & { id?: string }): ClientSubscriber => {
      const existing = state.clients.find((x) => x.id === c.id);
      const item: ClientSubscriber = { ...c, id: existing ? existing.id : uid('cl') };
      setState((s) => ({
        ...s,
        clients: existing ? s.clients.map((x) => (x.id === item.id ? item : x)) : [...s.clients, item],
        audit: pushAudit(s, existing ? 'UPDATE' : 'CREATE', 'client', item.name),
      }));
      return item;
    },
    [state.clients]
  );

  const deleteClient = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      clients: s.clients.filter((c) => c.id !== id),
      kits: s.kits.filter((k) => k.client_id !== id),
    }));
  }, []);

  const upsertKit = useCallback((k: Omit<ClientKit, 'id'> & { id?: string }) => {
    setState((s) => {
      const existing = s.kits.find((x) => x.id === k.id || x.client_id === k.client_id);
      const item: ClientKit = { ...k, id: existing ? existing.id : uid('kit') };
      return {
        ...s,
        kits: existing ? s.kits.map((x) => (x.id === item.id ? item : x)) : [...s.kits, item],
      };
    });
  }, []);

  const upsertZone = useCallback(
    (z: Omit<Zone, 'id' | 'created_at'> & { id?: string }): Zone => {
      const existing = state.zones.find((x) => x.id === z.id);
      const item: Zone = {
        ...z,
        id: existing ? existing.id : uid('zn'),
        created_at: existing?.created_at ?? new Date().toISOString(),
      };
      setState((s) => ({
        ...s,
        zones: existing ? s.zones.map((x) => (x.id === item.id ? item : x)) : [...s.zones, item],
        audit: pushAudit(s, existing ? 'UPDATE' : 'CREATE', 'zone', item.name),
      }));
      return item;
    },
    [state.zones]
  );

  const deleteZone = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      zones: s.zones.filter((z) => z.id !== id),
      audit: pushAudit(s, 'DELETE', 'zone', id),
    }));
  }, []);

  const upsertCctvNode = useCallback(
    (n: Omit<CctvNode, 'id'> & { id?: string }) => {
      // Prevent circular uplink loop
      if (n.uplink_id && n.id) {
        let cur: string | undefined = n.uplink_id;
        const visited = new Set<string>([n.id]);
        while (cur) {
          if (visited.has(cur)) {
            return {
              ok: false,
              error:
                state.settings.lang === 'ar'
                  ? 'لا يمكن إنشاء حلقة ربط دائرية (Uplink Loop)'
                  : 'Circular uplink loop detected',
            };
          }
          visited.add(cur);
          cur = state.cctvNodes.find((x) => x.id === cur)?.uplink_id;
        }
      }
      const existing = state.cctvNodes.find((x) => x.id === n.id);
      const item: CctvNode = { ...n, id: existing ? existing.id : uid('cc') };
      setState((s) => ({
        ...s,
        cctvNodes: existing ? s.cctvNodes.map((x) => (x.id === item.id ? item : x)) : [...s.cctvNodes, item],
        audit: pushAudit(s, existing ? 'UPDATE' : 'CREATE', 'cctv_node', item.name),
      }));
      return { ok: true };
    },
    [state.cctvNodes, state.settings.lang]
  );

  const deleteCctvNode = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      cctvNodes: s.cctvNodes
        .filter((n) => n.id !== id)
        .map((n) => (n.uplink_id === id ? { ...n, uplink_id: undefined } : n)),
    }));
  }, []);

  const upsertHardware = useCallback(
    (m: Omit<HardwareModel, 'id'> & { id?: string }): HardwareModel => {
      const existing = state.library.find((x) => x.id === m.id);
      const item: HardwareModel = { ...m, id: existing ? existing.id : uid('hw') };
      setState((s) => ({
        ...s,
        library: existing ? s.library.map((x) => (x.id === item.id ? item : x)) : [item, ...s.library],
        audit: pushAudit(s, existing ? 'UPDATE' : 'CREATE', 'hardware', `${item.brand} ${item.model}`),
      }));
      return item;
    },
    [state.library]
  );

  const deleteHardware = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      library: s.library.filter((m) => m.id !== id),
    }));
  }, []);

  const upsertCompany = useCallback((c: Omit<Company, 'id'> & { id?: string }) => {
    setState((s) => {
      const ex = s.companies.find((x) => x.id === c.id);
      const item: Company = { ...c, id: ex ? ex.id : uid('co') };
      return { ...s, companies: ex ? s.companies.map((x) => (x.id === item.id ? item : x)) : [...s.companies, item] };
    });
  }, []);

  const upsertNetwork = useCallback((n: Omit<Network, 'id'> & { id?: string }) => {
    setState((s) => {
      const ex = s.networks.find((x) => x.id === n.id);
      const item: Network = { ...n, id: ex ? ex.id : uid('net') };
      return { ...s, networks: ex ? s.networks.map((x) => (x.id === item.id ? item : x)) : [...s.networks, item] };
    });
  }, []);

  const upsertLicense = useCallback((l: Omit<License, 'id'> & { id?: string }) => {
    setState((s) => {
      const ex = s.licenses.find((x) => x.id === l.id);
      const item: License = { ...l, id: ex ? ex.id : uid('lic') };
      return { ...s, licenses: ex ? s.licenses.map((x) => (x.id === item.id ? item : x)) : [...s.licenses, item] };
    });
  }, []);

  const restoreState = useCallback((next: AppState) => {
    setState(next);
  }, []);

  const resetDemoData = useCallback(() => {
    setState(createSeedState());
  }, []);

  const activeProject = useMemo(
    () => state.projects.find((p) => p.id === state.activeProjectId) ?? null,
    [state.projects, state.activeProjectId]
  );

  const value: AppContextValue = {
    state,
    activeProject,
    toasts,
    toast,
    dismissToast,
    setActiveProject,
    updateSettings,
    upsertProject,
    deleteProject,
    updateFloorPlan,
    upsertTower,
    deleteTower,
    upsertDevice,
    deleteDevice,
    upsertCable,
    deleteCable,
    upsertLink,
    deleteLink,
    addMeasurement,
    upsertClient,
    deleteClient,
    upsertKit,
    upsertZone,
    deleteZone,
    upsertCctvNode,
    deleteCctvNode,
    upsertHardware,
    deleteHardware,
    upsertCompany,
    upsertNetwork,
    upsertLicense,
    restoreState,
    resetDemoData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

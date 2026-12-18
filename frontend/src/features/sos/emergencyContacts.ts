export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
}

export interface ContactsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const MAX_EMERGENCY_CONTACTS = 3;
const CONTACTS_STORAGE_KEY = 'fogguard:emergency_contacts_v1';

const browserStorage: ContactsStorage = {
  getItem(key) {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // ignore storage errors
    }
  },
};

export function loadEmergencyContacts(
  storage: ContactsStorage = browserStorage,
): EmergencyContact[] {
  const raw = storage.getItem(CONTACTS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (c): c is EmergencyContact =>
          typeof c === 'object' &&
          c !== null &&
          typeof c.id === 'string' &&
          typeof c.name === 'string' &&
          typeof c.phone === 'string',
      )
      .slice(0, MAX_EMERGENCY_CONTACTS);
  } catch {
    return [];
  }
}

export function saveEmergencyContacts(
  contacts: EmergencyContact[],
  storage: ContactsStorage = browserStorage,
): EmergencyContact[] {
  const trimmed = contacts
    .map((c) => ({
      id: c.id,
      name: c.name.trim(),
      phone: c.phone.trim(),
    }))
    .filter((c) => c.name.length > 0 && c.phone.length > 0)
    .slice(0, MAX_EMERGENCY_CONTACTS);

  storage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(trimmed));
  return trimmed;
}

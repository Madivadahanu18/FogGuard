import { useState } from 'react';
import { Lock, Plus, Trash2, UserPlus } from 'lucide-react';
import {
  MAX_EMERGENCY_CONTACTS,
  saveEmergencyContacts,
  type EmergencyContact,
} from '@/features/sos/emergencyContacts';
import { useToastStore } from '@/store';

interface EmergencyContactsCardProps {
  contacts: EmergencyContact[];
  onChange: (next: EmergencyContact[]) => void;
}

export function EmergencyContactsCard({ contacts, onChange }: EmergencyContactsCardProps) {
  const pushToast = useToastStore((s) => s.pushToast);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (contacts.length >= MAX_EMERGENCY_CONTACTS) {
      pushToast({
        title: 'Maximum 3 emergency contacts',
        description: 'Remove an existing contact before adding another.',
        variant: 'warning',
      });
      return;
    }
    if (!name.trim() || !phone.trim()) {
      return;
    }
    const next = saveEmergencyContacts([
      ...contacts,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim(),
        phone: phone.trim(),
      },
    ]);
    onChange(next);
    setName('');
    setPhone('');
    pushToast({
      title: 'Emergency contact saved',
      description: 'Stored locally in your browser.',
      variant: 'success',
    });
  };

  const handleRemove = (id: string) => {
    const next = saveEmergencyContacts(contacts.filter((c) => c.id !== id));
    onChange(next);
  };

  return (
    <section
      aria-label="Emergency contacts"
      data-testid="emergency-contacts-card"
      className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-amber-300" aria-hidden="true" />
          <h2 className="text-base font-extrabold text-white">
            Emergency Contacts ({contacts.length} / {MAX_EMERGENCY_CONTACTS})
          </h2>
        </div>
      </div>

      <div className="mt-2 flex items-start gap-2 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-300">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
        <span>
          Privacy note: Contacts stay exclusively in this browser&apos;s localStorage. FogGuard has
          no user accounts and never uploads your contacts or phone numbers.
        </span>
      </div>

      {contacts.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {contacts.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5"
            >
              <div>
                <div className="text-sm font-bold text-white">{c.name}</div>
                <div className="text-xs text-slate-300">{c.phone}</div>
              </div>
              <button
                type="button"
                onClick={() => handleRemove(c.id)}
                aria-label={`Remove ${c.name}`}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-semibold text-red-300 hover:bg-red-950"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remove</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {contacts.length < MAX_EMERGENCY_CONTACTS ? (
        <form onSubmit={handleAdd} className="mt-3 grid gap-2.5 sm:grid-cols-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contact name"
            aria-label="Contact name"
            required
            className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
            aria-label="Contact phone number"
            required
            className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            data-testid="add-contact-btn"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-sm font-extrabold text-slate-950 hover:bg-amber-300"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Save contact</span>
          </button>
        </form>
      ) : null}
    </section>
  );
}

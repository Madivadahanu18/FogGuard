import { NearbyPanel } from '@/features/nearby/NearbyPanel';

export function NearbyPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">
          Nearby Medical, Off-Road Stops &amp; Police
        </h1>
        <p className="mt-1 text-sm text-slate-300">
          Trauma hospitals, clinics, off-road stopping plazas, police stations, and country
          emergency helplines along your corridor.
        </p>
      </header>

      <NearbyPanel />
    </div>
  );
}

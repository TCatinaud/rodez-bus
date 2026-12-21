import type { VersionDonnees } from "../domain/types";

function dateLisible(gtfs: string): string {
  return `${gtfs.slice(6, 8)}/${gtfs.slice(4, 6)}/${gtfs.slice(0, 4)}`;
}

export function Bandeau({ version, horsPeriode }: { version: VersionDonnees; horsPeriode: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center gap-2 p-3">
      <p className="pointer-events-auto rounded-full bg-white/90 px-3 py-1 text-xs text-neutral-700 shadow">
        Application non officielle · horaires théoriques · données jusqu'au {dateLisible(version.fin)}
      </p>
      {horsPeriode && (
        <p role="alert" className="pointer-events-auto max-w-md rounded-lg bg-accent px-4 py-2 text-sm text-white shadow">
          Horaires officiels non publiés pour aujourd'hui. Consultez les fiches horaires de l'opérateur.
        </p>
      )}
    </div>
  );
}

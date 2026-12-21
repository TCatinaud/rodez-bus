import { useEffect, useMemo, useState } from "react";
import { chargerPassages } from "../donnees";
import { prochainsPassages, type Passage } from "../domain/passages";
import { formaterHeure, momentParis } from "../domain/temps";
import type { Arret, Calendrier, Depart, Ligne } from "../domain/types";

interface Props {
  arret: Arret;
  lignes: Ligne[];
  calendrier: Calendrier;
  onFermer: () => void;
}

function useMaintenant(intervalleMs = 30_000): Date {
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setMaintenant(new Date()), intervalleMs);
    return () => clearInterval(id);
  }, [intervalleMs]);
  return maintenant;
}

function delai(passage: Passage): string {
  const minutes = Math.floor(passage.dans / 60);
  if (minutes < 1) return "à l'approche";
  if (minutes < 60) return `dans ${minutes} min`;
  return formaterHeure(passage.depart.h);
}

export function FicheArret({ arret, lignes, calendrier, onFermer }: Props) {
  const [chargement, setChargement] = useState<{ arret: string; departs: Depart[] } | null>(null);
  const maintenant = useMaintenant();

  useEffect(() => {
    let actif = true;
    chargerPassages(arret).then((p) => actif && setChargement({ arret: arret.id, departs: p.departs }));
    return () => {
      actif = false;
    };
  }, [arret]);

  const departs = chargement?.arret === arret.id ? chargement.departs : null;

  const groupes = useMemo(() => {
    if (!departs) return null;
    const passages = prochainsPassages(departs, calendrier, momentParis(maintenant), 50);
    const parDirection = new Map<string, Passage[]>();
    for (const p of passages) {
      const cle = `${p.depart.l}|${p.depart.d}`;
      const liste = parDirection.get(cle) ?? [];
      if (liste.length < 3) liste.push(p);
      parDirection.set(cle, liste);
    }
    return [...parDirection.values()];
  }, [departs, calendrier, maintenant]);

  const ligne = (id: string) => lignes.find((l) => l.id === id);

  return (
    <section
      aria-label={`Arrêt ${arret.nom}`}
      className="absolute inset-x-0 bottom-0 max-h-[60%] overflow-y-auto rounded-t-2xl bg-white p-4 shadow-[0_-4px_24px_rgba(0,0,0,0.15)] sm:inset-x-auto sm:bottom-4 sm:left-4 sm:w-96 sm:rounded-2xl"
    >
      <header className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{arret.nom}</h2>
          <p className="text-xs text-neutral-500">
            Horaires théoriques{arret.pmr === 1 ? " · arrêt accessible PMR" : ""}
          </p>
        </div>
        <button onClick={onFermer} className="rounded-full px-2 text-2xl leading-none text-neutral-500 hover:bg-neutral-100" aria-label="Fermer">
          ×
        </button>
      </header>

      {groupes === null && <p className="text-neutral-500">Chargement…</p>}
      {groupes?.length === 0 && <p className="text-neutral-600">Plus de départ prévu aujourd'hui.</p>}

      <ul className="space-y-3">
        {groupes?.map((passages) => {
          const { l, d } = passages[0].depart;
          const infos = ligne(l);
          return (
            <li key={`${l}|${d}`} className="flex items-center gap-3">
              <span
                className="min-w-10 rounded-md px-2 py-1 text-center text-sm font-bold"
                style={{ background: infos?.couleur, color: infos?.couleurTexte }}
              >
                {infos?.nomCourt ?? l}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">→ {d}</p>
                <p className="text-sm text-neutral-700">
                  {passages.map((p, i) => (
                    <span key={i}>
                      {i > 0 && " · "}
                      {delai(p)}
                      {p.depart.r && <abbr title="Sur réservation"> (réserv.)</abbr>}
                    </span>
                  ))}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

import { useEffect, useState } from "react";
import { Carte } from "./carte/Carte";
import { chargerReseau, type DonneesReseau } from "./donnees";
import { dateCouverte } from "./domain/passages";
import { momentParis } from "./domain/temps";
import { FicheArret } from "./ecrans/FicheArret";
import { Bandeau } from "./ui/Bandeau";

type Etat =
  | { statut: "chargement" }
  | { statut: "erreur"; message: string }
  | { statut: "pret"; donnees: DonneesReseau };

export default function App() {
  const [etat, setEtat] = useState<Etat>({ statut: "chargement" });
  const [arretId, setArretId] = useState<string | null>(null);

  useEffect(() => {
    chargerReseau()
      .then((donnees) => setEtat({ statut: "pret", donnees }))
      .catch((e: Error) => setEtat({ statut: "erreur", message: e.message }));
  }, []);

  if (etat.statut === "chargement") {
    return <p className="grid h-full place-items-center text-neutral-600">Chargement…</p>;
  }
  if (etat.statut === "erreur") {
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div className="max-w-md space-y-3">
          <h1 className="text-xl font-bold">Données introuvables</h1>
          <p>
            Lancez <code className="rounded bg-neutral-100 px-1">pnpm donnees</code> (ou{" "}
            <code className="rounded bg-neutral-100 px-1">pnpm donnees:demo</code>) pour générer{" "}
            <code>public/donnees/</code>, puis rechargez la page.
          </p>
          <p className="text-sm text-neutral-500">{etat.message}</p>
        </div>
      </div>
    );
  }

  const { donnees } = etat;
  const arret = donnees.arrets.find((a) => a.id === arretId) ?? null;
  const horsPeriode = !dateCouverte(donnees.calendrier, momentParis(new Date()).date);

  return (
    <div className="relative h-full">
      <Carte arrets={donnees.arrets} arretSelectionne={arretId} onSelection={setArretId} />
      <Bandeau version={donnees.version} horsPeriode={horsPeriode} />
      {arret && (
        <FicheArret
          arret={arret}
          lignes={donnees.lignes}
          calendrier={donnees.calendrier}
          onFermer={() => setArretId(null)}
        />
      )}
    </div>
  );
}

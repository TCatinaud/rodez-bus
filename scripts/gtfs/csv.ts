// Lecteur CSV minimal pour les fichiers GTFS (RFC 4180 : guillemets, virgules et sauts de ligne échappés).

export type Ligne = Record<string, string>;

export function lireCsv(texte: string): Ligne[] {
  const lignes = decouper(texte.replace(/^\uFEFF/, ""));
  const entetes = lignes.shift()?.map((e) => e.trim());
  if (!entetes) return [];
  return lignes
    .filter((champs) => champs.length > 1 || champs[0] !== "")
    .map((champs) => Object.fromEntries(entetes.map((e, i) => [e, champs[i]?.trim() ?? ""])));
}

function decouper(texte: string): string[][] {
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let champ = "";
  let entreGuillemets = false;

  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (entreGuillemets) {
      if (c === '"' && texte[i + 1] === '"') {
        champ += '"';
        i++;
      } else if (c === '"') {
        entreGuillemets = false;
      } else {
        champ += c;
      }
    } else if (c === '"') {
      entreGuillemets = true;
    } else if (c === ",") {
      ligne.push(champ);
      champ = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texte[i + 1] === "\n") i++;
      ligne.push(champ);
      lignes.push(ligne);
      ligne = [];
      champ = "";
    } else {
      champ += c;
    }
  }
  if (champ !== "" || ligne.length > 0) {
    ligne.push(champ);
    lignes.push(ligne);
  }
  return lignes;
}

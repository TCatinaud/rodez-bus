import { describe, expect, it } from "vitest";
import type { Point } from "./routage.ts";
import { raisonsDeDouter, repasse } from "./verification.ts";

describe("raisonsDeDouter", () => {
  it("ne signale rien pour un tracé direct", () => {
    expect(raisonsDeDouter([[2.57, 44.35], [2.571, 44.35], [2.572, 44.35]], 0)).toEqual([]);
  });

  it("signale une petite boucle qui revient à son point de départ (cas de Pivert)", () => {
    // On quitte la route, on fait le tour d'une résidence et on revient au même carrefour.
    const boucle: Point[] = [[2.5684, 44.3737], [2.5686, 44.3739], [2.5692, 44.3740], [2.5694, 44.3736], [2.5686, 44.3735], [2.56842, 44.37372], [2.5684, 44.3734]];
    expect(repasse(boucle)).toBe(true);
    expect(raisonsDeDouter(boucle, 120)).toEqual(expect.arrayContaining(["demi-tour", "desserte"]));
  });

  it("signale un détour important", () => {
    const detour: Point[] = [[2.57, 44.35], [2.57, 44.36], [2.572, 44.36], [2.572, 44.35]];
    expect(raisonsDeDouter(detour, 0)).toContain("detour");
  });
});

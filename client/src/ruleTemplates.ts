// Règlements prédéfinis : le plus adapté à la catégorie est proposé automatiquement,
// l'administrateur peut ensuite le modifier librement. Ajoute ou adapte des modèles ici.

import { getLanguage } from "./i18n";
import { localizedRules } from "./localizedRules";

export type RuleTemplate = {
  id: string;
  label: string;
  /** Mots-clés (minuscules) cherchés dans « jeu + catégorie » pour recommander ce modèle. */
  keywords: RegExp;
  build: (game: string, category: string) => string;
};

const COMMON = `
PREUVE ET CHRONOMÉTRAGE
• Chaque run doit être accompagnée d'une vidéo continue (YouTube ou fichier), sans coupure ni montage.
• Le temps soumis doit correspondre à celui de la vidéo ; le chronomètre doit être visible ou calculable depuis la vidéo.
• Une seule run par soumission ; seule la meilleure run validée compte au classement.

FAIR-PLAY
• Aucun outil d'assistance, triche, macro, ni modification non autorisée du jeu.
• Les décisions des modérateurs sont finales ; un refus est toujours accompagné d'une explication.`;

const header = (game: string, category: string) => `RÈGLEMENT : ${game} · ${category}\n`;

const FRENCH_TEMPLATES: RuleTemplate[] = [
  {
    id: "glitchless",
    label: "Glitchless (sans glitch)",
    keywords: /glitchless/i,
    build: (g, c) => `${header(g, c)}
OBJECTIF
• Terminer le jeu le plus vite possible dans la catégorie « ${c} » sans utiliser de glitch.

RÈGLES DE LA CATÉGORIE
• Les glitches, bugs volontaires et exploits de mouvement ou de duplication sont interdits.
• Seules les mécaniques prévues par le jeu sont autorisées.
• En cas de doute sur une technique, demande confirmation à un modérateur avant de soumettre.
${COMMON}`,
  },
  {
    id: "set-seed",
    label: "Seed fixe (Set Seed)",
    keywords: /set\s*seed|seed fixe/i,
    build: (g, c) => `${header(g, c)}
OBJECTIF
• Terminer l'objectif de la catégorie « ${c} » le plus vite possible sur la seed imposée par le tournoi.

RÈGLES DE LA CATÉGORIE
• La seed (et la version du jeu) annoncées par l'organisateur doivent être utilisées et visibles dans la vidéo.
• Le chronomètre démarre à la création du monde / au premier contrôle du joueur et s'arrête à la fin de l'objectif.
• Toute autre seed ou version rend la run invalide.
${COMMON}`,
  },
  {
    id: "all-bosses",
    label: "Tous les boss",
    keywords: /all\s*bosses|tous les boss/i,
    build: (g, c) => `${header(g, c)}
OBJECTIF
• Vaincre l'ensemble des boss requis par la catégorie « ${c} » le plus vite possible.

RÈGLES DE LA CATÉGORIE
• Tous les boss de la liste officielle de la catégorie doivent être battus dans la même run.
• Le chronomètre s'arrête au dernier coup porté au dernier boss.
• L'ordre est libre, sauf indication contraire de l'organisateur.
${COMMON}`,
  },
  {
    id: "hundred",
    label: "100 % (complétion totale)",
    keywords: /100\s*%|100 percent|full completion/i,
    build: (g, c) => `${header(g, c)}
OBJECTIF
• Atteindre 100 % de complétion dans la catégorie « ${c} » le plus vite possible.

RÈGLES DE LA CATÉGORIE
• Le taux de complétion final doit être affiché à l'écran dans la vidéo.
• Tous les objets, objectifs et succès requis par la définition officielle des 100 % doivent être obtenus.
• Le chronomètre s'arrête lorsque le taux de 100 % est atteint et confirmé.
${COMMON}`,
  },
  {
    id: "any",
    label: "Any% (fin du jeu)",
    keywords: /any\s*%|\bany\b/i,
    build: (g, c) => `${header(g, c)}
OBJECTIF
• Terminer le jeu le plus vite possible dans la catégorie « ${c} », par n'importe quel moyen autorisé.

RÈGLES DE LA CATÉGORIE
• Seul l'achèvement du jeu compte ; aucun objectif secondaire n'est requis.
• Les techniques et raccourcis du jeu sont autorisés tant qu'ils ne nécessitent aucun outil externe.
• Le chronomètre démarre au premier contrôle du joueur et s'arrête à la fin du jeu.
${COMMON}`,
  },
  {
    id: "percent",
    label: "Pourcentage de complétion (ex. 6 %)",
    keywords: /\d+\s*%/,
    build: (g, c) => `${header(g, c)}
OBJECTIF
• Atteindre le pourcentage de complétion défini par la catégorie « ${c} » le plus vite possible.

RÈGLES DE LA CATÉGORIE
• Le pourcentage requis doit être clairement affiché dans la vidéo au moment de l'arrêt du chronomètre.
• Dépasser le pourcentage n'apporte aucun avantage ; le temps s'arrête dès qu'il est atteint.
• Précise ici les objectifs exacts qui comptent pour ce pourcentage (à adapter par l'organisateur).
${COMMON}`,
  },
  {
    id: "general",
    label: "Règlement général",
    keywords: /.*/,
    build: (g, c) => `${header(g, c)}
OBJECTIF
• Réaliser le meilleur temps possible dans la catégorie « ${c} » du jeu ${g}.

RÈGLES DE LA CATÉGORIE
• Les règles officielles de la catégorie s'appliquent ; en cas de doute, un modérateur tranche.
• Le chronomètre démarre et s'arrête aux moments définis par la catégorie.
${COMMON}`,
  },
];

export const RULE_TEMPLATES: RuleTemplate[] = FRENCH_TEMPLATES.map((template) => ({
  ...template,
  build: (game, category) => {
    const language = getLanguage();
    return language === "fr" ? template.build(game, category) : localizedRules(language, template.id, game, category);
  },
}));

/** Modèle conseillé pour un jeu et une catégorie (le « général » sert de repli). */
export function recommendedTemplate(game: string, category: string): RuleTemplate {
  const haystack = `${game} ${category}`;
  return RULE_TEMPLATES.find((template) => template.id !== "general" && template.keywords.test(haystack)) ?? RULE_TEMPLATES[RULE_TEMPLATES.length - 1];
}

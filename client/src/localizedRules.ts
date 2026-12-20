import type { Language } from "./i18n";

type Translation = { objective: string; rules: string[] };
const common = {
  en: [
    "PROOF AND TIMING",
    "Each run needs a continuous video (YouTube or file), without cuts or edits.",
    "The submitted time must match the video. The timer must be visible or calculable from the video.",
    "Submit one run at a time. Only the best approved run counts on the leaderboard.",
    "FAIR PLAY",
    "Assistance tools, cheats, macros and unauthorized game modifications are prohibited.",
    "Moderators make the final decision and explain every rejection.",
  ],
  es: [
    "PRUEBA Y CRONOMETRAJE",
    "Cada partida necesita un vídeo continuo (YouTube o archivo), sin cortes ni montajes.",
    "El tiempo enviado debe coincidir con el vídeo. El cronómetro debe ser visible o calculable a partir del vídeo.",
    "Envía una partida cada vez. Solo la mejor partida aprobada cuenta en la clasificación.",
    "JUEGO LIMPIO",
    "Se prohíben las herramientas de asistencia, trampas, macros y modificaciones no autorizadas.",
    "Los moderadores toman la decisión final y explican cada rechazo.",
  ],
};

const categories: Record<"en" | "es", Record<string, (game: string, category: string) => Translation>> = {
  en: {
    glitchless: (_, c) => ({ objective: `Finish ${c} as quickly as possible without glitches.`, rules: [
      "Deliberate glitches, bugs and movement or duplication exploits are prohibited.",
      "Only intended game mechanics are allowed.",
      "Ask a moderator about any technique you are unsure of before submitting.",
    ] }),
    "set-seed": (_, c) => ({ objective: `Complete ${c} as quickly as possible using the tournament seed.`, rules: [
      "Use the seed and game version announced by the organizer and show them in the video.",
      "Start timing when the world is created or the player first gains control. Stop when the objective is complete.",
      "Any other seed or version invalidates the run.",
    ] }),
    "all-bosses": (_, c) => ({ objective: `Defeat all bosses required by ${c} as quickly as possible.`, rules: [
      "Defeat every boss on the official category list in the same run.",
      "Stop timing at the final hit on the last boss.",
      "Any order is allowed unless the organizer specifies otherwise.",
    ] }),
    hundred: (_, c) => ({ objective: `Reach 100% completion in ${c} as quickly as possible.`, rules: [
      "Show the final completion percentage in the video when timing stops.",
      "Collect all items and complete all objectives and achievements required by the official definition of 100%.",
      "Stop timing when 100% is reached and confirmed.",
    ] }),
    any: (_, c) => ({ objective: `Finish ${c} as quickly as possible by any permitted means.`, rules: [
      "Only finishing the game counts. No secondary objectives are required.",
      "In game techniques and shortcuts are allowed if they require no external tools.",
      "Start timing when the player first gains control and stop at the end of the game.",
    ] }),
    percent: (_, c) => ({ objective: `Reach the completion percentage defined by ${c} as quickly as possible.`, rules: [
      "Show the required percentage clearly in the video when timing stops.",
      "Exceeding the percentage gives no advantage. Stop timing as soon as it is reached.",
      "Specify which objectives count toward this percentage here.",
    ] }),
    general: (g, c) => ({ objective: `Achieve the best possible time in ${g}, category ${c}.`, rules: [
      "Follow the official category rules. A moderator decides any unclear cases.",
      "Start and stop timing at the points defined by the category.",
    ] }),
  },
  es: {
    glitchless: (_, c) => ({ objective: `Completar ${c} lo más rápido posible sin glitches.`, rules: [
      "Se prohíben los glitches y errores deliberados y los exploits de movimiento o duplicación.",
      "Solo se permiten las mecánicas previstas por el juego.",
      "Consulta a un moderador antes de enviar la partida si dudas sobre una técnica.",
    ] }),
    "set-seed": (_, c) => ({ objective: `Completar ${c} lo más rápido posible con la semilla del torneo.`, rules: [
      "Usa la semilla y la versión anunciadas por el organizador y muéstralas en el vídeo.",
      "Inicia el tiempo al crear el mundo o al tomar el control. Detén el tiempo al completar el objetivo.",
      "Cualquier otra semilla o versión invalida la partida.",
    ] }),
    "all-bosses": (_, c) => ({ objective: `Derrotar a todos los jefes de ${c} lo más rápido posible.`, rules: [
      "Derrota a todos los jefes de la lista oficial en la misma partida.",
      "Detén el tiempo con el último golpe al último jefe.",
      "El orden es libre salvo que el organizador indique lo contrario.",
    ] }),
    hundred: (_, c) => ({ objective: `Alcanzar el 100 % en ${c} lo más rápido posible.`, rules: [
      "Muestra el porcentaje final en el vídeo al detener el tiempo.",
      "Completa todos los objetos, objetivos y logros exigidos por la definición oficial del 100 %.",
      "Detén el tiempo cuando se alcance y confirme el 100 %.",
    ] }),
    any: (_, c) => ({ objective: `Terminar ${c} lo más rápido posible por cualquier medio permitido.`, rules: [
      "Solo cuenta terminar el juego. No se requieren objetivos secundarios.",
      "Se permiten técnicas y atajos del juego que no requieran herramientas externas.",
      "Inicia el tiempo al tomar el control y deténlo al final del juego.",
    ] }),
    percent: (_, c) => ({ objective: `Alcanzar el porcentaje de ${c} lo más rápido posible.`, rules: [
      "Muestra claramente el porcentaje requerido al detener el tiempo.",
      "Superar el porcentaje no aporta ventajas. Detén el tiempo al alcanzarlo.",
      "Especifica aquí los objetivos que cuentan para este porcentaje.",
    ] }),
    general: (g, c) => ({ objective: `Lograr el mejor tiempo posible en ${g}, categoría ${c}.`, rules: [
      "Se aplican las reglas oficiales de la categoría. Un moderador resuelve las dudas.",
      "Inicia y detén el tiempo en los momentos definidos por la categoría.",
    ] }),
  },
};

export function localizedRules(language: Exclude<Language, "fr">, id: string, game: string, category: string): string {
  const content = (categories[language][id] ?? categories[language].general)(game, category);
  const [proof, ...lines] = common[language];
  const fairIndex = lines.indexOf(language === "en" ? "FAIR PLAY" : "JUEGO LIMPIO");
  return [
    `${language === "en" ? "RULES" : "REGLAS"}: ${game} · ${category}`,
    "", language === "en" ? "OBJECTIVE" : "OBJETIVO", "• " + content.objective,
    "", language === "en" ? "CATEGORY RULES" : "REGLAS DE LA CATEGORÍA", ...content.rules.map((r) => "• " + r),
    "", proof, ...lines.slice(0, fairIndex).map((r) => "• " + r),
    "", lines[fairIndex], ...lines.slice(fairIndex + 1).map((r) => "• " + r),
  ].join("\n");
}

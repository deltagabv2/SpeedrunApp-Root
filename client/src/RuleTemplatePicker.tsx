import { t as tr } from "./i18n";
import { RULE_TEMPLATES, recommendedTemplate } from "./ruleTemplates";

/** Liste déroulante de règlements prédéfinis ; le modèle adapté à la catégorie est mis en tête. */
export function RuleTemplatePicker({ game, category, onPick }: { game: string; category: string; onPick: (text: string) => void }) {
  const recommended = recommendedTemplate(game, category);
  const gameName = game || "Jeu";
  const categoryName = category || "Catégorie";
  return (
    <label>{tr("Règlement prédéfini")}
      <select
        value=""
        onChange={(event) => {
          const template = RULE_TEMPLATES.find((item) => item.id === event.target.value);
          if (template) onPick(template.build(gameName, categoryName));
        }}
      >
        <option value="">{tr("Choisir un modèle (modifiable ensuite)…")}</option>
        <option value={recommended.id}>{tr("★ Recommandé :")} {tr(recommended.label)}</option>
        {RULE_TEMPLATES.filter((item) => item.id !== recommended.id).map((item) => (
          <option key={item.id} value={item.id}>{tr(item.label)}</option>
        ))}
      </select>
    </label>
  );
}

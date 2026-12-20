import { t as tr } from "./i18n";
import { useEffect, useMemo, useRef, useState } from "react";

export type MemberOption = { userId: string; username: string };

/** Menu déroulant avec recherche pour choisir plusieurs membres de la communauté. */
export function MemberPicker({ members, value, onChange, loading }: { members: MemberOption[]; value: string[]; onChange: (ids: string[]) => void; loading?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const names = useMemo(() => new Map(members.map((m) => [m.userId, m.username])), [members]);
  const filtered = members.filter((m) => m.username.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);

  return (
    <div className="member-picker" ref={rootRef}>
      <div className="member-chips">
        {value.map((id) => (
          <span className="chip selected member-chip" key={id}>
            {names.get(id) ?? tr("Membre inconnu")}
            <button type="button" aria-label={tr("Retirer")} onClick={() => toggle(id)}>×</button>
          </span>
        ))}
        {!value.length && <span className="empty-inline">{tr("Aucun modérateur supplémentaire.")}</span>}
      </div>
      <button type="button" className="secondary-action member-trigger" onClick={() => setOpen(!open)} aria-expanded={open}>
        {loading ? tr("Chargement des membres…") : tr("Ajouter des modérateurs")} <span>▾</span>
      </button>
      {open && (
        <div className="member-menu">
          <input autoFocus placeholder={tr("Rechercher un membre…")} value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="member-list" role="listbox" aria-multiselectable="true">
            {filtered.map((m) => (
              <button type="button" key={m.userId} role="option" aria-selected={value.includes(m.userId)} className={`member-option ${value.includes(m.userId) ? "selected" : ""}`} onClick={() => toggle(m.userId)}>
                <span className="member-check">{value.includes(m.userId) ? "✓" : ""}</span>{m.username}
              </button>
            ))}
            {!filtered.length && <p className="empty">{members.length ? tr("Aucun membre trouvé.") : tr("Aucun membre disponible.")}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Council picker: one native list of the 350 billing authorities, grouped by nation (same box as SelectField). */
import { COUNCILS, NATIONS, NATION_NAME } from '../../lib/engine/counciltax';
interface Props { id: string; label: string; value: string; onChange: (v: string) => void; help?: string; only?: 'england' | 'wales' | 'scotland' }
const sorted = [...COUNCILS].sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
// Le choix s'affiche en entier, sur deux lignes si besoin (hauteur de champ fixe ; une liste native coupe le texte) :
// la liste native reste par-dessus, transparente, pour le clavier, le lecteur d'écran et le sélecteur du téléphone.
export default function CouncilSelect({ id, label, value, onChange, help, only }: Props) {
  const shown = COUNCILS.find((c) => c.id === value)?.name ?? '';
  return (
    <div className="grid grid-rows-subgrid row-span-3 content-start gap-y-0">
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-navy-700">{label}</label>
      <div className="relative self-start rounded-lg border border-navy-300 bg-white focus-within:border-accent-500 focus-within:ring-2 focus-within:ring-accent-500/20">
        <div aria-hidden="true" className={`flex h-12 items-center overflow-hidden pl-3 pr-10 text-navy-900 ${shown.length > 28 ? 'text-sm leading-tight' : ''}`}><span className="line-clamp-2">{shown}</span></div>
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={help ? `${id}-help` : undefined}
          className="absolute inset-0 h-full w-full cursor-pointer appearance-none pl-3 pr-10 opacity-0">
          {NATIONS.filter((n) => !only || n === only).map((n) => (
            <optgroup key={n} label={NATION_NAME[n]}>
              {sorted.filter((c) => c.nation === n).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </optgroup>
          ))}
        </select>
        <svg className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-500" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 7.5l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>
      {help && <p id={`${id}-help`} className="mt-1 text-xs text-navy-500">{help}</p>}
    </div>
  );
}

/**
 * Mini-calculator (RECETTE §9.3): a few fields, the figure of the page's subject in large type, two to
 * four lines of detail and a link to the full calculator. The arithmetic is the engine's, through
 * `lib/mini-specs.ts`. First render = build defaults (§17.5). `primary`: main tool of a tool page
 * (result marked `data-resultat`, first screen); otherwise the form is `data-simulateur-secondaire`.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import NumberField from '../ui/NumberField';
import SelectField from '../ui/SelectField';
import { getSpec } from '../../lib/mini-specs';
import { CARRY, reussite } from '../../lib/url-state';

interface Props { kind: string; href?: string; nextHref?: string; defaults?: Record<string, number>; primary?: boolean; idPrefix?: string }

export default function MiniSim({ kind, href, nextHref, defaults = {}, primary = false, idPrefix = 'm' }: Props) {
  const spec = getSpec(kind);
  const [v, setV] = useState<Record<string, number>>(() => Object.fromEntries(spec.inputs.map((i) => [i.id, defaults[i.id] ?? i.def])));
  const out = useMemo(() => spec.run(v), [v, spec]);
  const touched = useRef(false);
  // A typed amount replaces the carried estimate for good: it must not come back at the next visit of the tab.
  const set = (id: string) => (x: number) => { touched.current = true; if (kind === 'instalments') try { sessionStorage.removeItem(CARRY); } catch { /* storage refused */ } setV((o) => ({ ...o, [id]: x })); };
  useEffect(() => { if (touched.current) reussite(kind); }, [out, kind]);
  // Amount carried from another calculator of the site (after hydration only: the first render equals the build).
  const [carried, setCarried] = useState<{ annual: number; from: string } | null>(null);
  useEffect(() => { if (kind !== 'instalments') return; try { const c = JSON.parse(sessionStorage.getItem(CARRY) || 'null'); if (c && c.annual > 0 && typeof c.from === 'string') { setCarried(c); setV((o) => ({ ...o, annual: c.annual })); } } catch { /* nothing carried */ } }, [kind]);
  const carry = (n: { annual: number; from: string }) => { try { sessionStorage.setItem(CARRY, JSON.stringify({ annual: n.annual, from: n.from })); } catch { /* the link still opens the calculator */ } };
  const fid = (id: string) => `${idPrefix}-${kind}-${id}`;
  return (
    <div data-chrome data-mini={kind} className={`not-prose rechner ${primary ? '' : 'my-8'} border border-navy-300 bg-white p-4 sm:p-5`}>
      <p className="font-serif text-lg font-semibold text-navy-900">{spec.title}</p>
      <div className="mt-3 grid gap-5 sm:grid-cols-2">
        <form className="grid content-start gap-3" onSubmit={(e) => e.preventDefault()} {...(primary ? {} : { 'data-simulateur-secondaire': '' })}>
          {spec.inputs.map((i) => i.options
            ? <SelectField key={i.id} id={fid(i.id)} label={i.label} value={String(v[i.id])} onChange={(x) => set(i.id)(Number(x))} options={i.options} help={i.help} />
            : <NumberField key={i.id} id={fid(i.id)} label={i.label} value={v[i.id]} onChange={set(i.id)} unit={i.unit} max={i.max} decimals={i.decimals} help={i.help} />)}
          {carried && v.annual === carried.annual && <p className="text-xs text-navy-700">Estimate carried from the band calculator: {carried.from}. It is not your real bill: type the yearly amount printed on your demand notice to replace it.</p>}
        </form>
        <div aria-live="polite" {...(primary ? { 'data-resultat': '' } : {})} className="self-start border-l-4 border-accent-500 bg-accent-50 p-4">
          <p className="text-sm font-medium text-navy-700">{out.head[0]}</p>
          <p className="tabular-nums mt-1 text-4xl font-bold text-navy-900">{out.head[1]}</p>
          <table className="ledger mt-3 w-full text-sm"><tbody>
            {out.rows.map(([l, x]) => <tr key={l}><td className="pr-3 text-navy-700">{l}</td><td className="tabular-nums text-right text-navy-900">{x}</td></tr>)}
          </tbody></table>
          {out.note && <p className="mt-2 text-xs text-navy-600">{out.note}</p>}
          {nextHref && out.next && <p className="mt-3 text-sm text-navy-900">Compare monthly payments for this estimate: {out.next.map((n, k) => <span key={k}>{k > 0 && ' or '}<a href={nextHref} onClick={() => carry(n)} className="font-medium text-accent-700 underline underline-offset-2 hover:text-accent-900">{n.label}</a></span>)}. An estimate, not your bill.</p>}
        </div>
      </div>
      {href && spec.cta && <a href={href} className="mt-4 inline-block text-sm font-medium text-accent-700 underline underline-offset-2 hover:text-accent-900">{spec.cta}</a>}
    </div>
  );
}

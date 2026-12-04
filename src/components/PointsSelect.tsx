import { DEFAULT_POINTS, POINT_CHOICES } from '@/lib/validation';
import { Field } from '@/components/Field';

/** Choix des points rapportés par un besoin (5, 10, 20 ou 30). */
export function PointsSelect({ defaultValue = DEFAULT_POINTS }: { defaultValue?: number }) {
  return (
    <Field label="Points rapportés">
      <select name="points" defaultValue={defaultValue} className="rounded-xl border p-3">
        {POINT_CHOICES.map((points) => (
          <option key={points} value={points}>
            {points} points
          </option>
        ))}
      </select>
    </Field>
  );
}

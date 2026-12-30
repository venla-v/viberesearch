import { formatWeight } from './core/units';
import { useStore } from './store';

export const useUnit = () => useStore((s) => s.settings.unit);
export const useFormatWeight = () => {
  const unit = useUnit();
  return (kg: number) => formatWeight(kg, unit);
};

import { LineIcon } from '@/shared/ui';

/** Important's mark everywhere (E86, M169): desktop's Lucide star, filled when set. */
export function StarIcon({ size = 20, color, filled = false }: { size?: number; color: string; filled?: boolean }) {
  return <LineIcon name="star" size={size} color={color} filled={filled} />;
}

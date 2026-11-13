import { Text } from './Text';
import { useTheme } from './theme';

/** What a field still needs, one red line under it (M123, M176). */
export function FieldError({ text, gap = 'below' }: { text: string; gap?: 'below' | 'above' }) {
  const { space } = useTheme();
  return (
    <Text variant="footnote" color="danger" accessibilityLiveRegion="polite" style={gap === 'below' ? { marginBottom: space.sm } : { marginTop: space.sm }}>
      {text}
    </Text>
  );
}

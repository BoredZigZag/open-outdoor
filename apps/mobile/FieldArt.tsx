import { Image, View, type ViewStyle } from 'react-native';
import dawn from './assets/dawn.jpg';
import night from './assets/night.jpg';
import autumn from './assets/autumn.jpg';
import forest from './assets/forest.jpg';
import alpine from './assets/alpine.jpg';
import sunset from './assets/sunset.jpg';
import camp from './assets/camp.jpg';
import { usePalette } from './theme';

const prints = { dawn, night, autumn, forest, alpine, sunset, camp };
export type Print = keyof typeof prints;
const covers: Print[] = ['autumn', 'alpine', 'forest', 'sunset', 'dawn'];
export function journalCover(index: number): Print {
  return covers[index % covers.length]!;
}

/** Decorative prints only. Never a geographic representation of the feature. */
export function FieldArt({
  scene,
  height = 146,
  style,
}: {
  scene: Print;
  height?: number;
  style?: ViewStyle;
}) {
  const p = usePalette();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        height,
        borderRadius: 23,
        overflow: 'hidden',
        backgroundColor: p.selected,
        ...style,
      }}
    >
      <Image
        accessible={false}
        source={prints[scene]}
        resizeMode="cover"
        style={{ width: '100%', height: '100%' }}
      />
    </View>
  );
}

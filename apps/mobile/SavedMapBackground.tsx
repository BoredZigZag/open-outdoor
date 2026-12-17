import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { StaticMapImageManager } from '@maplibre/maplibre-react-native';
import { useAssets } from 'expo-asset';
import { ProductText as Text } from './accessibility';
import { usePalette } from './theme';
import { savedHikeStyle, type SavedHikeFrame } from './savedHikeMap';
import world from '../../packages/map/src/assets/world-overview-z6.pmtiles';
import regional from '../../packages/map/src/assets/us-canada-territories-z7-z9.pmtiles';

// Scrolling can mount many rows at once. Render one background at a time and
// skip queued work for rows that have since left the list.
let pending = Promise.resolve();
export function SavedMapBackground({ frame }: { frame: SavedHikeFrame }) {
  const p = usePalette();
  const [assets] = useAssets([world, regional]);
  const archive = assets?.[frame.regionalDetail ? 1 : 0];
  const uri = archive?.localUri ?? archive?.uri;
  const [image, setImage] = useState<{ frame: SavedHikeFrame; uri: string } | null>(null);
  useEffect(() => {
    if (!uri) return;
    let cancelled = false;
    pending = pending
      .then(async () => {
        if (cancelled) return;
        const result = await StaticMapImageManager.createImage({
          center: frame.center,
          zoom: frame.zoom,
          width: frame.width,
          height: frame.height,
          mapStyle: savedHikeStyle(uri, frame.regionalDetail, p),
          output: 'base64',
          logo: false,
        });
        if (!cancelled && result) setImage({ frame, uri: result });
      })
      .catch(() => {
        /* The measured grid and GPS path remain available offline. */
      });
    return () => {
      cancelled = true;
    };
  }, [uri, frame, p]);
  const { width, height, grid } = frame;
  const label = { color: p.text, fontSize: 10, lineHeight: 13, fontWeight: '600' as const };
  const paper = {
    backgroundColor: p.surface,
    borderRadius: 6,
    paddingHorizontal: 5,
    opacity: 0.92,
  };
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      style={{ position: 'absolute', left: 0, top: 0, width, height }}
    >
      {image?.frame === frame ? (
        <Image
          accessible={false}
          source={{ uri: image.uri }}
          resizeMode="stretch"
          style={{ position: 'absolute', width, height }}
        />
      ) : null}
      {Array.from({ length: 2 * Math.floor(width / (2 * grid)) + 1 }, (_, i) => (
        <View
          key={'x' + i}
          style={{
            position: 'absolute',
            height,
            width: 1,
            left: width / 2 + (i - Math.floor(width / grid / 2)) * grid,
            backgroundColor: p.accent,
            opacity: 0.1,
          }}
        />
      ))}
      {Array.from({ length: 2 * Math.floor(height / (2 * grid)) + 1 }, (_, i) => (
        <View
          key={'y' + i}
          style={{
            position: 'absolute',
            width,
            height: 1,
            top: height / 2 + (i - Math.floor(height / grid / 2)) * grid,
            backgroundColor: p.accent,
            opacity: 0.1,
          }}
        />
      ))}
      <View
        style={{
          ...paper,
          position: 'absolute',
          right: 9,
          top: 9,
          borderRadius: 14,
          width: 26,
          height: 32,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text maxFontSizeMultiplier={1.2} style={label}>
          N
        </Text>
        <View
          style={{
            borderLeftWidth: 5,
            borderRightWidth: 5,
            borderBottomWidth: 11,
            borderColor: 'transparent',
            borderBottomColor: p.accent,
          }}
        />
      </View>
      <View
        style={{
          ...paper,
          position: 'absolute',
          left: 10,
          bottom: 7,
          alignItems: 'center',
          paddingBottom: 3,
        }}
      >
        <Text maxFontSizeMultiplier={1.2} style={label}>
          {frame.label}
        </Text>
        <View
          style={{
            width: grid,
            height: 4,
            borderColor: p.text,
            borderBottomWidth: 1.5,
            borderLeftWidth: 1.5,
            borderRightWidth: 1.5,
          }}
        />
      </View>
    </View>
  );
}

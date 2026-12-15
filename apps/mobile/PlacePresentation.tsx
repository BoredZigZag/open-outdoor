import { View } from 'react-native';
import {
  campingLegend,
  outdoorIoverlanderCategory,
  type OutdoorFeatureProperties,
} from '@open-outdoor/map';
import { ioverlanderCategoryDefinition, type IconName } from '@open-outdoor/shared';
import { ProductText as Text } from './accessibility';
import { FieldArt, type Print } from './FieldArt';
import { ProductIcon, ProductIconButton, usePalette } from './ProductComponents';
import { usePlaceJournal, type JournalPlace } from './usePlaceJournal';
import type { PlaceJournalService } from './privatePersistence';

export function describePlace(p: OutdoorFeatureProperties): {
  label: string;
  scene: Print;
  icon: IconName;
} {
  if (p.kind === 'trail') return { label: 'Trail', scene: 'dawn', icon: 'track' };
  if (p.kind === 'land' || p.kind === 'boundary')
    return { label: p.kind === 'land' ? 'Land' : 'Boundary', scene: 'forest', icon: 'tree' };
  if (p.kind === 'road') return { label: 'Road', scene: 'alpine', icon: 'map' };
  const kind = outdoorIoverlanderCategory(p.category);
  const label = ioverlanderCategoryDefinition(kind).label;
  if (['campsite', 'informal_campsite', 'wild_campsite', 'farm'].includes(kind))
    return { label, scene: 'camp', icon: 'tent' };
  if (kind === 'water') return { label, scene: 'alpine', icon: 'water' };
  return { label, scene: kind === 'tourist_attraction' ? 'sunset' : 'forest', icon: 'pin' };
}

export function PlaceBookmark({
  place,
  service,
}: {
  place: JournalPlace;
  service: PlaceJournalService | null;
}) {
  const journal = usePlaceJournal(service, place);
  if (!service) return null;
  const saved = !!journal.entry?.bookmarked;
  return (
    <View style={{ alignItems: 'center' }}>
      <ProductIconButton
        icon="saved"
        label={saved ? 'Remove bookmark' : 'Bookmark place'}
        selected={saved}
        disabled={journal.busy}
        onPress={() => void journal.toggleBookmark()}
      />
      {journal.status.startsWith('Could not') ? (
        <Text accessibilityLiveRegion="polite" style={{ maxWidth: 136, fontSize: 14 }}>
          {journal.status}
        </Text>
      ) : null}
    </View>
  );
}

export function PlaceHeading({ place }: { place: OutdoorFeatureProperties }) {
  const p = usePalette(),
    kind = describePlace(place);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 }}>
      <ProductIcon name={kind.icon} color={p.caution} size={18} />
      <Text
        style={{
          color: p.caution,
          fontWeight: '700',
          fontSize: 12,
          letterSpacing: 1.35,
          textTransform: 'uppercase',
          flexShrink: 1,
        }}
      >
        {kind.label}
      </Text>
    </View>
  );
}

export function AccessNotice({ place }: { place: OutdoorFeatureProperties }) {
  const p = usePalette();
  // Only display explicit source classifications. A POI category is never a camping permission.
  const status =
    'campingStatus' in place
      ? campingLegend.find((item) => item.id === place.campingStatus)
      : undefined;
  const blocked = place.navigationAllowed === false;
  const color =
    blocked || status?.tone === 'danger'
      ? p.danger
      : status?.tone === 'success'
        ? p.success
        : p.caution;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 9,
        padding: 12,
        borderRadius: 16,
        backgroundColor: color === p.caution ? p.warm : p.selected,
      }}
    >
      <ProductIcon
        name={status?.tone === 'success' && !blocked ? 'check' : blocked ? 'stop' : 'info'}
        size={20}
        color={color}
      />
      <View style={{ flex: 1, gap: 3 }}>
        {blocked ? <Text style={{ fontWeight: '700', color }}>Directions unavailable</Text> : null}
        {status ? <Text style={{ fontWeight: '700', color }}>Camping · {status.label}</Text> : null}
        <Text style={{ fontSize: 15, color: p.text }}>
          {place.publicUse || 'Access unknown. Check with the managing agency.'}
        </Text>
      </View>
    </View>
  );
}

const amenityIcons: Record<string, IconName> = {
  water: 'water',
  'drinking water': 'water',
  'picnic tables': 'table',
  parking: 'car',
  toilets: 'hut',
  restrooms: 'hut',
  camping: 'tent',
  hiking: 'track',
  picnicking: 'table',
};
export function VisitorSummary({ place }: { place: OutdoorFeatureProperties }) {
  const palette = usePalette();
  const category = describePlace(place);
  return (
    <View style={{ gap: 14 }}>
      <FieldArt scene={category.scene} height={188} />
      <PlaceHeading place={place} />
      <AccessNotice place={place} />
      {place.amenities?.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {place.amenities.slice(0, 5).map((text, i) => (
            <View
              key={i}
              style={{
                flexDirection: 'row',
                gap: 6,
                alignItems: 'center',
                maxWidth: '100%',
                backgroundColor: palette.selected,
                paddingHorizontal: 10,
                paddingVertical: 7,
                borderRadius: 15,
              }}
            >
              <ProductIcon
                name={amenityIcons[text.toLowerCase().replace(/^activity: /, '')] ?? 'info'}
                color={palette.accent}
                size={17}
              />
              <Text style={{ flexShrink: 1, fontSize: 14 }}>{text}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

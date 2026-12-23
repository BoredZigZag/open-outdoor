import { FieldArt } from './FieldArt';
import { designTokens as tokens, palettes } from '@open-outdoor/shared';
import { useMemo, useState } from 'react';
import { savedHikeFrame } from './savedHikeMap';
import { SavedMapBackground } from './SavedMapBackground';
import { ActionSheetIOS, View } from 'react-native';
import { type NativeTrackingMode } from './nativeSpikes';
import { ProductText as Text } from './accessibility';
import {
  ProductIconButton,
  ProductButton,
  ProductDisclosure,
  ProductIcon,
  ProductMetric,
  ProductRow,
  usePalette,
} from './ProductComponents';
import type { HikeCaptureActions } from './HikeCaptureControls';
import { LocationAccessControls } from './LocationAccessControls';
import type { RecordedHikeDisplay } from '@open-outdoor/recorder';

export const recordingModes: Readonly<Record<NativeTrackingMode, string>> = {
  balanced: 'Balanced',
  endurance: 'Endurance',
  'high-accuracy': 'High Accuracy',
};
export function recordingTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');
}

/** Render the private trace independently so missing tiles never hide a recording. */
export function RecordedPathPreview({
  display,
  height = 180,
  embedded = false,
  showMap = false,
}: {
  display: RecordedHikeDisplay | null;
  height?: number;
  embedded?: boolean;
  showMap?: boolean;
}) {
  const p = usePalette();
  const thumbnail = embedded && !showMap && height <= 80;
  const [width, setWidth] = useState(showMap ? 0 : thumbnail ? height : 300);
  const points = display?.coordinates ?? [];
  const bounds = display?.bounds;
  const frame = useMemo(
    () => (showMap && bounds ? savedHikeFrame(bounds, width, height) : null),
    // A new GPS sample inside the current extent needs only a new stroke.
    [showMap, bounds?.[0], bounds?.[1], bounds?.[2], bounds?.[3], width, height],
  );
  let firstPosition: readonly number[] | undefined;

  const segments: { x: number; y: number; length: number; angle: number }[] = [];
  const isolated: { x: number; y: number }[] = [];
  let lastPosition: readonly number[] | undefined;
  if (bounds && points.length && width > 0) {
    const longitudeScale = Math.cos((((bounds[1] + bounds[3]) / 2) * Math.PI) / 180);
    const dx = (bounds[2] - bounds[0]) * longitudeScale;
    const dy = bounds[3] - bounds[1];
    const padding = thumbnail ? 22 : 48;
    const scale = Math.min(
      Math.max(1, width - padding) / Math.max(0.00001, dx),
      (height - padding) / Math.max(0.00001, dy),
    );
    const xy =
      frame?.project ??
      ((point: readonly number[]) => [
        (width - dx * scale) / 2 + (point[0]! - bounds[0]) * longitudeScale * scale,
        (height - dy * scale) / 2 + (bounds[3] - point[1]!) * scale,
      ]);
    if (showMap && points.length > 1) firstPosition = xy(points[0]!);
    lastPosition = xy(points[points.length - 1]!);
    const step = Math.max(1, Math.ceil(points.length / (embedded ? 64 : 120)));
    const gaps = new Set(display?.breaks);
    let start = 0;
    for (let end = 1; end < points.length; end++) {
      if (gaps.has(end)) {
        // A leg with only one fix is still part of the hike.
        if (end === 1 || gaps.has(end - 1)) {
          const [x, y] = xy(points[end - 1]!);
          isolated.push({ x: x!, y: y! });
        }
        start = end;
        continue;
      }
      if (end - start < step && !gaps.has(end + 1) && end !== points.length - 1) continue;
      const a = xy(points[start]!);
      const b = xy(points[end]!);
      start = end;
      const x = b[0]! - a[0]!;
      const y = b[1]! - a[1]!;
      segments.push({
        x: (a[0]! + b[0]!) / 2,
        y: (a[1]! + b[1]!) / 2,
        length: Math.hypot(x, y),
        angle: Math.atan2(y, x),
      });
    }
  }
  const separateStart =
    firstPosition &&
    lastPosition &&
    Math.hypot(firstPosition[0]! - lastPosition[0]!, firstPosition[1]! - lastPosition[1]!) > 15;
  return (
    <View
      accessible={!embedded}
      accessibilityLabel={
        points.length ? 'Recorded path preview. Pause gaps are preserved.' : 'No recorded path yet'
      }
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      style={{
        height,
        backgroundColor: p.selected,
        borderRadius: thumbnail ? 16 : 22,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {frame ? <SavedMapBackground frame={frame} /> : null}
      {(showMap ? [8, 4] : [4]).flatMap((stroke) =>
        segments.map((segment, i) => (
          <View
            key={stroke + '-' + i}
            style={{
              position: 'absolute',
              left: segment.x - (segment.length + stroke) / 2,
              top: segment.y - stroke / 2,
              width: segment.length + stroke,
              height: stroke,
              borderRadius: stroke / 2,
              backgroundColor: stroke === 4 ? p.route : p.surface,
              transform: [{ rotate: `${segment.angle}rad` }],
            }}
          />
        )),
      )}
      {separateStart && firstPosition ? (
        <View
          style={{
            position: 'absolute',
            left: firstPosition[0]! - 6,
            top: firstPosition[1]! - 6,
            width: 12,
            height: 12,
            borderRadius: 6,
            borderWidth: 3,
            borderColor: p.accent,
            backgroundColor: p.surface,
          }}
        />
      ) : null}
      {isolated.map(({ x, y }, i) => (
        <View
          key={`fix-${i}`}
          style={{
            position: 'absolute',
            left: x - 3,
            top: y - 3,
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: p.route,
          }}
        />
      ))}
      {lastPosition ? (
        <View
          style={{
            position: 'absolute',
            left: lastPosition[0]! - 6,
            top: lastPosition[1]! - 6,
            width: 12,
            height: 12,
            borderRadius: 6,
            backgroundColor: showMap && separateStart ? p.route : p.accent,
            borderWidth: 2,
            borderColor: p.surface,
          }}
        />
      ) : points.length ? null : embedded ? (
        <Text style={{ color: p.muted }}>No recorded positions</Text>
      ) : (
        <View style={{ alignItems: 'center', gap: 12 }}>
          <ProductIcon name="explore" color={p.accent} size={40} />
          <Text style={{ color: p.muted }}>No recorded positions yet</Text>
        </View>
      )}
    </View>
  );
}

export function RecordingScreen({
  capture,
  mode,
  onMode,
  onSettings,
  onMap,
}: {
  onSettings: () => void;
  onMap: () => void;
  capture: HikeCaptureActions;
  mode: NativeTrackingMode;
  onMode: (mode: NativeTrackingMode) => void;
}) {
  const p = usePalette();
  const display = capture.view?.state === 'saved' ? null : (capture.view?.display ?? null);

  const day = p === palettes.light;
  const active = capture.state !== 'idle';
  const route = display?.route;
  const seconds = display?.recordedSeconds ?? 0;
  const speed =
    route && seconds > 0 ? ((route.distanceM * 3.6) / seconds).toFixed(1) + ' km/h' : null;
  const stateLabel = {
    idle: 'Ready',
    recording: 'Recording',
    paused: 'Paused',
    stopped: 'Stopped · Save pending',
    recoverable: 'Interrupted',
  }[capture.state];
  return (
    <View style={{ marginHorizontal: -tokens.space.xl }}>
      <View style={{ minHeight: active ? undefined : 285 }}>
        {!active ? (
          <FieldArt
            scene={day ? 'dawn' : 'night'}
            height={285}
            style={{ borderRadius: 0, width: '100%', position: 'absolute' }}
          />
        ) : null}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 22,
            paddingTop: 6,
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <Text
            accessibilityRole="header"
            style={{
              flexGrow: 1,
              flexShrink: 1,
              color: p.text,
              fontFamily: 'Georgia',
              fontSize: 39,
              letterSpacing: -1,
            }}
          >
            Track
          </Text>
          {active ? (
            <ProductButton
              label="Map"
              icon="map"
              hint="Open this track on the full map"
              onPress={onMap}
            />
          ) : null}
          <ProductIconButton label="Settings" icon="settings" onPress={onSettings} />
        </View>
        {active ? (
          <View style={{ marginTop: 12, marginHorizontal: 12 }}>
            {display?.coordinates.length ? (
              <>
                <RecordedPathPreview display={display} height={234} showMap />
                <Text
                  style={{
                    color: p.muted,
                    fontSize: 12,
                    textAlign: 'right',
                    marginTop: 4,
                    marginRight: 8,
                  }}
                >
                  Protomaps © OpenStreetMap contributors
                </Text>
              </>
            ) : (
              <View
                style={{
                  height: 234,
                  borderRadius: 22,
                  backgroundColor: p.selected,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                }}
              >
                <ProductIcon name="location" color={p.accent} size={32} />
                <Text style={{ color: p.text, textAlign: 'center' }}>
                  {capture.state === 'recording' ? 'Waiting for GPS' : 'No recorded positions'}
                </Text>
              </View>
            )}
          </View>
        ) : (
          <View
            style={{ alignSelf: 'flex-end', marginRight: 18, marginTop: 'auto', marginBottom: 42 }}
          >
            <ProductButton
              label="Map"
              icon="map"
              hint="Return to the map and current track"
              onPress={onMap}
            />
          </View>
        )}
      </View>
      <View
        style={{
          marginTop: active ? 0 : -30,
          paddingHorizontal: 22,
          paddingTop: active ? 10 : 20,
          borderTopLeftRadius: 30,
          borderTopRightRadius: 30,
          backgroundColor: p.background,
          gap: 12,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 6,
          }}
        >
          <Text
            accessibilityLiveRegion="polite"
            style={{
              color:
                capture.state === 'recoverable' ||
                capture.state === 'paused' ||
                capture.state === 'stopped'
                  ? p.caution
                  : p.accent,
              fontSize: 13,
              letterSpacing: 1.5,
              textTransform: 'uppercase',
              fontWeight: '700',
            }}
          >
            ● {stateLabel}
          </Text>
          <View
            style={{
              flexDirection: 'row',
              gap: 6,
              alignItems: 'center',
              backgroundColor: p.selected,
              paddingVertical: 6,
              paddingHorizontal: 12,
              borderRadius: 22,
            }}
          >
            <ProductIcon name="signal" size={17} color={p.accent} />
            <Text
              accessibilityLabel={`GPS ${display?.gpsQuality ?? 'Unknown'}`}
              style={{ fontSize: 14, fontWeight: '600', flexShrink: 1 }}
            >
              GPS {display?.gpsQuality ?? '—'}
            </Text>
          </View>
        </View>
        <Text
          accessibilityLabel={`Recorded time ${recordingTime(seconds)}`}
          style={{
            textAlign: 'center',
            fontSize: tokens.type.timer,
            letterSpacing: -1.8,
            lineHeight: 64,
            fontWeight: '600',
            fontVariant: ['tabular-nums'],
          }}
        >
          {recordingTime(seconds)}
        </Text>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            borderBottomWidth: 1,
            borderColor: p.rule,
            paddingBottom: 8,
          }}
        >
          <ProductMetric
            label="Distance"
            value={route ? `${(route.distanceM / 1000).toFixed(2)} km` : null}
          />
          <ProductMetric
            label="Ascent"
            value={route?.ascentM === undefined ? null : `${Math.round(route.ascentM)} m`}
          />
          <ProductMetric
            label="Avg. speed"
            value={speed}
            degraded={display?.gpsQuality === 'Degraded' || display?.gpsQuality === 'Poor'}
          />
        </View>
        {capture.state === 'idle' ? (
          <>
            <ProductRow
              title="Recording mode"
              subtitle={recordingModes[mode]}
              icon="track"
              onPress={() => {
                const modes = Object.keys(recordingModes) as NativeTrackingMode[];
                ActionSheetIOS.showActionSheetWithOptions(
                  {
                    title: 'Recording mode',
                    options: [
                      ...modes.map((value) =>
                        value === mode ? recordingModes[value] + ' ✓' : recordingModes[value],
                      ),
                      'Cancel',
                    ],
                    cancelButtonIndex: modes.length,
                  },
                  (index) => {
                    const next = modes[index];
                    if (next) onMode(next);
                  },
                );
              }}
            />
            <ProductButton
              icon="play"
              label="Start recording"
              hint="Start private location and elevation recording"
              primary
              disabled={!capture.available || capture.busy}
              onPress={() => capture.onStart()}
            />
            <ProductDisclosure title="Location access" icon="location">
              <LocationAccessControls
                access={capture.locationAccess}
                disabled={!capture.available || capture.busy}
              />
            </ProductDisclosure>
          </>
        ) : capture.state === 'recoverable' ? (
          <>
            <Text style={{ color: p.text }}>Resume from the last saved checkpoint.</Text>
            <ProductButton
              label="Resume hike"
              hint="Recover the interrupted recording from durable samples"
              primary
              disabled={!capture.available || capture.busy}
              onPress={capture.onRecover}
            />
            <ProductButton
              label="Discard hike…"
              hint="Confirm before permanently discarding the interrupted hike"
              destructive
              disabled={capture.busy}
              onPress={capture.onDiscard}
            />
          </>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {capture.state !== 'stopped' ? (
              <ProductButton
                variant="inline"
                icon={capture.state === 'paused' ? 'play' : 'pause'}
                label={capture.state === 'paused' ? 'Resume' : 'Pause'}
                hint={
                  capture.state === 'paused'
                    ? 'Continue recording in a new segment'
                    : 'Stop sensors and preserve a pause gap'
                }
                primary
                disabled={capture.busy}
                onPress={capture.state === 'paused' ? capture.onResume : capture.onPause}
              />
            ) : null}
            <ProductButton
              variant="inline"
              icon="stop"
              label={capture.state === 'stopped' ? 'Retry save' : 'Finish hike'}
              hint="Review this hike before saving"
              disabled={capture.busy}
              onPress={capture.onFinish}
            />
          </View>
        )}
        {active ? <ElevationStrip display={display} /> : null}
        {capture.status.startsWith('Ready') ||
        /^Recording |^Paused |^Resumed /.test(capture.status) ? null : (
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: p.text, fontSize: 14, lineHeight: 20 }}
          >
            {capture.status}
          </Text>
        )}
      </View>
    </View>
  );
}

// Pair only adjacent samples within one segment. A missing height or pause breaks the stroke.
export function ElevationStrip({ display }: { display: RecordedHikeDisplay | null }) {
  const p = usePalette();
  const [width, setWidth] = useState(280);
  const route = display?.route;
  const min = route?.minimumElevationM,
    max = route?.maximumElevationM;
  if (
    !route ||
    route.elevationSource === 'unavailable' ||
    min == null ||
    max == null ||
    route.distanceM <= 0 ||
    route.samples.length < 2
  )
    return <Text style={{ color: p.muted }}>Waiting for usable elevations</Text>;
  const label = display?.relativeElevation ? 'Elevation change' : 'Elevation';
  const x = (d: number) => width * Math.max(0, Math.min(1, d / route.distanceM));
  const y = (h: number) => 76 - (70 * (h - min)) / Math.max(1, max - min);
  return (
    <View
      accessible
      accessibilityLabel={`${label} ${Math.round(min)} to ${Math.round(max)} metres`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <ProductIcon name="explore" color={p.accent} size={19} />
        <Text style={{ fontWeight: '600', flexShrink: 1 }}>{label}</Text>
        <Text style={{ marginLeft: 'auto', fontSize: 14, color: p.muted }}>
          {Math.round(min)} – {Math.round(max)} m
        </Text>
      </View>
      <View
        style={{ height: 84, borderBottomWidth: 1, borderColor: p.rule }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        {route.samples.slice(1).map((b, i) => {
          const a = route.samples[i]!;
          if (a[4] !== b[4] || a[1] === null || b[1] === null) return null;
          const dx = x(b[0]) - x(a[0]),
            dy = y(b[1]) - y(a[1]),
            length = Math.hypot(dx, dy);
          return (
            <View key={i}>
              <View
                style={{
                  position: 'absolute',
                  left: x(a[0]),
                  top: Math.max(y(a[1]), y(b[1])),
                  height: 83 - Math.max(y(a[1]), y(b[1])),
                  width: Math.max(1, dx),
                  backgroundColor: p.accent,
                  opacity: 0.16,
                }}
              />
              <View
                style={{
                  position: 'absolute',
                  left: x(a[0]) + (dx - length) / 2,
                  top: y(a[1]) + dy / 2,
                  width: length,
                  height: 2.5,
                  borderRadius: 2,
                  backgroundColor: p.accent,
                  transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
                }}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}

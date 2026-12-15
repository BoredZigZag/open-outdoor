import { boundedDisplayPoints, type Coordinate } from '@open-outdoor/shared';
import {
  hikeDistanceM,
  type HikeProfileSample,
  type HikeRouteDetails,
} from '@open-outdoor/shared/hike-route';
import {
  calculateTrackRevisions,
  normalizeObservations,
  type TrackObservation,
} from '@open-outdoor/tracking';
import type { DerivedRevisionRecord, RecordedActivity } from '@open-outdoor/storage';

export interface RecordedHikeDisplay {
  readonly coordinates: readonly Coordinate[];
  readonly breaks: readonly number[];
  readonly bounds: readonly [number, number, number, number] | null;
  readonly route: HikeRouteDetails | null;
  readonly recordedSeconds: number;
  readonly sequence: number;
  readonly gpsQuality: 'Waiting' | 'Good' | 'Degraded' | 'Poor';
  readonly elevationConfidence: 'gps' | 'barometer-fused' | 'insufficient';
  readonly relativeElevation: boolean;
}
export type CaptureRevision = Pick<
  DerivedRevisionRecord,
  | 'distanceM'
  | 'ascentM'
  | 'descentM'
  | 'elevationSource'
  | 'elevationProfile'
  | 'calibrationAnchors'
>;

/** Private display projection of durable samples; never mutates or exports the recording. */
export function recordedHikeDisplay(
  observations: readonly TrackObservation[],
  savedRevision?: CaptureRevision,
): RecordedHikeDisplay {
  const { ordered, recordedSeconds, revision } = savedRevision
    ? { ...normalizeObservations(observations), revision: savedRevision }
    : liveCapture(observations);
  const levels = new Map<number, number>();
  for (const { sequence, elevationM } of revision.elevationProfile) {
    if (Number.isFinite(elevationM) && Math.abs(elevationM) <= 100_000)
      levels.set(sequence, elevationM);
  }
  const accepted: {
    point: TrackObservation;
    part: number;
    profilePart: number;
    distanceM: number;
  }[] = [];
  let profilePart = -1;
  let previous: TrackObservation | undefined;
  let part = -1;
  let along = 0;
  let west = Infinity,
    south = Infinity,
    east = -Infinity,
    north = -Infinity;
  let minimumElevationM = Infinity,
    maximumElevationM = -Infinity;
  for (const point of ordered) {
    if (point.paused || point.horizontalAccuracyM > 50) {
      previous = undefined;
      continue;
    }
    if (
      !previous ||
      point.sequence !== previous.sequence + 1 ||
      (point.segment ?? 1) !== (previous.segment ?? 1)
    )
      part++;
    else along += hikeDistanceM(previous.coordinate, point.coordinate);
    // Frame the entire hike, including turns and peaks omitted by display sampling.
    const [x, y] = point.coordinate;
    west = Math.min(west, x);
    east = Math.max(east, x);
    south = Math.min(south, y);
    north = Math.max(north, y);
    const level = levels.get(point.sequence);
    if (level !== undefined) {
      minimumElevationM = Math.min(minimumElevationM, level);
      maximumElevationM = Math.max(maximumElevationM, level);
    }
    const prior = accepted.at(-1);
    if (!prior || prior.part !== part || level === undefined || !levels.has(prior.point.sequence))
      profilePart++;
    accepted.push({ point, part, profilePart, distanceM: along });
    previous = point;
  }
  // Retaining original part IDs prevents simplification from reconnecting omitted gaps.
  const display = boundedDisplayPoints(accepted, 2048);
  const coordinates = display.map(({ point }) => point.coordinate);
  const breaks = display.flatMap((point, i) =>
    i > 0 && point.part !== display[i - 1]?.part ? [i] : [],
  );
  const profile = boundedDisplayPoints(accepted, 128);
  const samples: HikeProfileSample[] = profile.map(({ point, profilePart, distanceM }) => [
    distanceM,
    levels.get(point.sequence) ?? null,
    point.coordinate[0],
    point.coordinate[1],
    profilePart,
  ]);
  const hasProfile = samples.some(
    (point, i) =>
      i > 0 && point[1] !== null && samples[i - 1]![1] !== null && point[4] === samples[i - 1]![4],
  );
  const first = accepted[0]?.point.coordinate;
  const last = accepted.at(-1)?.point.coordinate;
  const accuracy = ordered.at(-1)?.horizontalAccuracyM;
  const confidence = revision.elevationSource;
  const route: HikeRouteDetails | null =
    first && last
      ? {
          distanceM: revision.distanceM,
          segmentCount: part + 1,
          closedLoop: part === 0 && along >= 40 && hikeDistanceM(first, last) <= 20,
          start: first,
          end: last,
          samples,
          elevationSource: hasProfile ? 'recorded' : 'unavailable',
          ...(confidence !== 'insufficient'
            ? { ascentM: revision.ascentM, descentM: revision.descentM }
            : {}),
          ...(minimumElevationM !== Infinity ? { minimumElevationM, maximumElevationM } : {}),
        }
      : null;
  let relativeElevation = false;
  if (confidence === 'barometer-fused') {
    const anchors = new Set(revision.calibrationAnchors.map((anchor) => anchor.sequence));
    const anchoredParts = new Set<number>();
    for (const entry of accepted) {
      if (anchors.has(entry.point.sequence)) anchoredParts.add(entry.profilePart);
    }
    relativeElevation = accepted.some(
      ({ point, profilePart }) => levels.has(point.sequence) && !anchoredParts.has(profilePart),
    );
  }
  return {
    coordinates,
    breaks,
    route,
    bounds: accepted.length ? [west, south, east, north] : null,
    recordedSeconds,
    sequence: ordered.at(-1)?.sequence ?? 0,
    gpsQuality:
      accuracy === undefined
        ? 'Waiting'
        : accuracy <= 10
          ? 'Good'
          : accuracy <= 50
            ? 'Degraded'
            : 'Poor',
    elevationConfidence: confidence,
    relativeElevation,
  };
}

function liveCapture(observations: readonly TrackObservation[]) {
  const { ordered, recordedSeconds, distance, elevation } = calculateTrackRevisions(observations);
  return {
    ordered,
    recordedSeconds,
    revision: { ...elevation, distanceM: distance.distanceM, elevationSource: elevation.source },
  };
}

export function storedHikeObservations(activity: RecordedActivity): readonly TrackObservation[] {
  return activity.samples.map((sample) => ({
    sequence: sample.sequence,
    coordinate: sample.coordinate,
    recordedAt: sample.recordedAt,
    horizontalAccuracyM: sample.horizontalAccuracyM,
    segment: sample.segment,
    paused: sample.paused,
    ...(sample.altitudeM === null ? {} : { altitudeM: sample.altitudeM }),
    ...(sample.verticalAccuracyM === null ? {} : { verticalAccuracyM: sample.verticalAccuracyM }),
    ...(sample.pressureKPa === null ? {} : { pressureKPa: sample.pressureKPa }),
  }));
}

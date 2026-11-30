// What a film page puts on window: the scene contract the renderer reads, and timelines for other tools.
interface Window {
  SCENE: {
    width: number; height: number; duration: number; fps: number; meta?: Record<string, unknown>;
    frame(t: number): unknown; samples(t: number): number; same?(a: number, b: number): boolean; cues(): { t: number; kind: string; note?: string; gain?: number }[];
  };
  READY: boolean;
  __mkGlLost: boolean;
  __timelines: Record<string, unknown>;
  MK_FILM: unknown;
}

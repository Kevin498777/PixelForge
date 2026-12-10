import { compositeFrame, type Project } from '@pixelforge/core';
import { setWebmDuration } from './webmDuration';

// VP8 first: it plays everywhere WebM does and Chrome encodes it reliably.
const MIME_TYPES = ['video/webm;codecs=vp8', 'video/webm', 'video/webm;codecs=vp9'];
/** Capture rate: each redraw of the canvas becomes a frame, at most this often. */
const CAPTURE_FPS = 60;

/** The WebM type this browser can record, or null (no MediaRecorder or no WebM, e.g. Safari). */
export function supportedVideoType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

export interface VideoOptions {
  /** Frame indices in play order (one pass); see playSequence. */
  sequence: number[];
  /** Integer zoom: 4 = each pixel becomes 4x4. */
  scale: number;
  /** How many times the sequence is recorded. */
  loops: number;
  /** CSS color behind the drawing (WebM players do not show transparency). */
  background: string;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

export interface VideoResult {
  bytes: Uint8Array;
  /** Sum of the frame durations. */
  expectedMs: number;
  /** Measured recording time: how long the video really lasts. */
  actualMs: number;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));

/**
 * Records the animation as WebM with MediaRecorder. Each frame is held for
 * its own duration; waits aim at absolute times from the start, so small
 * timer delays do not add up. The tab must stay visible meanwhile (browsers
 * slow down timers in hidden tabs).
 */
export async function recordVideo(project: Project, options: VideoOptions): Promise<VideoResult> {
  const type = supportedVideoType();
  if (!type) throw new Error('Este navegador no puede grabar video WebM (prueba con Chrome, Edge o Firefox)');
  const { sequence, loops } = options;
  const scale = Math.max(1, Math.floor(options.scale));
  const canvas = document.createElement('canvas');
  canvas.width = project.width * scale;
  canvas.height = project.height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');
  ctx.imageSmoothingEnabled = false;

  // Each distinct frame composited once.
  const frames = new Map<number, HTMLCanvasElement>();
  for (const index of new Set(sequence)) {
    const cel = compositeFrame(project, index);
    const small = document.createElement('canvas');
    small.width = project.width;
    small.height = project.height;
    small.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(cel.data), cel.width, cel.height), 0, 0);
    frames.set(index, small);
  }
  const draw = (index: number): void => {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const frame = frames.get(index);
    if (frame) ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
  };

  // Automatic capture: frames requested by hand (captureStream(0) + requestFrame) are
  // dropped by Chrome while the encoder starts, which can leave an empty file.
  const stream = canvas.captureStream(CAPTURE_FPS);
  const track = stream.getVideoTracks()[0];
  if (!track) throw new Error('No se pudo capturar el lienzo para el video');
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });
  const stopped = new Promise<void>((resolve) => recorder.addEventListener('stop', () => resolve()));

  const plan = Array.from({ length: Math.max(1, loops) }, () => sequence).flat();
  const total = plan.length;
  let expectedMs = 0;
  // The first frame is on the canvas before recording, so the stream has something to start with.
  draw(plan[0] ?? 0);
  const started = new Promise<void>((resolve) => recorder.addEventListener('start', () => resolve()));
  recorder.start(1000);
  await Promise.race([started, wait(1000)]);
  const start = performance.now();
  try {
    for (let i = 0; i < total; i++) {
      if (options.signal?.aborted) throw new DOMException('Grabación cancelada', 'AbortError');
      const index = plan[i] ?? 0;
      draw(index);
      options.onProgress?.(i + 1, total);
      expectedMs += project.frames[index]?.duration ?? 100;
      await wait(start + expectedMs - performance.now());
    }
    // Redraw the last frame so its full duration is in the video.
    draw(plan[total - 1] ?? 0);
    await wait(1000 / CAPTURE_FPS);
  } finally {
    recorder.stop();
  }
  const actualMs = performance.now() - start;
  // The track stops only after the recorder has flushed: stopping it earlier loses the data.
  await Promise.race([stopped, wait(5000)]);
  track.stop();
  if (chunks.length === 0) throw new Error('el navegador no generó datos de video');
  const raw = new Uint8Array(await new Blob(chunks, { type }).arrayBuffer());
  return { bytes: setWebmDuration(raw, actualMs), expectedMs, actualMs };
}

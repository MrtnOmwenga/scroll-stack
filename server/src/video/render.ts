// Renders a video with Remotion. The studio bundle is built once per process and reused.
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { join } from "node:path";
import { ROOT } from "../paths.ts";
import { PRIORITY, renderLock } from "../gpu.ts";

let bundled: Promise<string> | null = null;
const serveUrl = () => (bundled ??= bundle({ entryPoint: join(ROOT, "studio/src/index.ts") }));

export function render(inputProps: Record<string, unknown>, outFile: string, prio: number = PRIORITY.background) {
  return renderLock.run(prio, () => renderNow(inputProps, outFile));
}

async function renderNow(inputProps: Record<string, unknown>, outFile: string) {
  const url = await serveUrl();
  const composition = await selectComposition({ serveUrl: url, id: "Video", inputProps });
  await renderMedia({
    serveUrl: url,
    composition,
    inputProps,
    codec: "h264",
    crf: 23,
    outputLocation: outFile,
    concurrency: 6,
  });
  return { durationS: composition.durationInFrames / composition.fps };
}

/** One still frame (the "Still" composition: a creator's drawing for a reply), as a JPEG. */
export function renderDrawing(inputProps: Record<string, unknown>, outFile: string, prio: number = PRIORITY.request) {
  return renderLock.run(prio, async () => {
    const url = await serveUrl();
    const composition = await selectComposition({ serveUrl: url, id: "Still", inputProps });
    // the last frame, when every entrance animation has settled
    await renderStill({ serveUrl: url, composition, inputProps, frame: composition.durationInFrames - 1, output: outFile, imageFormat: "jpeg", jpegQuality: 88 });
  });
}

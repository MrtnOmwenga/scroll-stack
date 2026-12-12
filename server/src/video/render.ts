// Renders a video with Remotion. The studio bundle is built once per process and reused.
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { join } from "node:path";
import { ROOT } from "../paths.ts";

let bundled: Promise<string> | null = null;
const serveUrl = () => (bundled ??= bundle({ entryPoint: join(ROOT, "studio/src/index.ts") }));

export async function render(inputProps: Record<string, unknown>, outFile: string) {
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

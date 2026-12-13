import React from "react";
import { Composition } from "remotion";
import { Video, sceneFrames } from "./Video";
import { FPS, H, W } from "./theme";
import type { VideoProps } from "./types";
import sample from "./sample.json";

export const Root: React.FC = () => (
  <Composition
    id="Video"
    component={Video}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={300}
    defaultProps={sample as unknown as VideoProps}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.max(30, props.audio.reduce((s, a) => s + sceneFrames(a.duration + (a.think ?? 0)), 0)),
    })}
  />
);

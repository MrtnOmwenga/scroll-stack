import React from "react";
import { Composition } from "remotion";
import { Video, sceneFrames } from "./Video";
import { FPS, H, W } from "./theme";
import type { VideoProps } from "./types";
import sample from "./sample.json";
import { STILL, Still, type StillProps } from "./Still";

export const Root: React.FC = () => (
  <>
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
  <Composition
    id="Still"
    component={Still}
    width={STILL.width}
    height={STILL.height}
    fps={30}
    durationInFrames={STILL.frames}
    defaultProps={{ scene: (sample as unknown as VideoProps).script.scenes[1], persona: (sample as unknown as VideoProps).persona, caption: "" } as StillProps}
  />
  </>
);

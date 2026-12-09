import React from "react";
import { Composition } from "remotion";
import { Demo } from "./Demo";

export const Root: React.FC = () => {
  return (
    <>
      <Composition
        id="SolanaPoolScoutDemo"
        component={Demo}
        durationInFrames={2250}
        fps={30}
        width={1280}
        height={720}
        defaultProps={{}}
      />
    </>
  );
};

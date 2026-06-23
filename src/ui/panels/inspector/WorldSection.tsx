// ---------------------------------------------------------------------------
// World properties — shown when nothing is selected.
//
// Background color + ambient lighting go through the undoable store.updateWorld
// action. Background color is stored linear; converted at the UI edge.
// ---------------------------------------------------------------------------

import { hexToLinear, linearToHex } from '@domain';
import { useEditorStore } from '@state/editorStore';
import { Section, Row, ColorInput, Slider } from './fields';

export function WorldSection() {
  const world = useEditorStore((s) => s.scene.world);
  const updateWorld = useEditorStore((s) => s.updateWorld);

  return (
    <Section title="World">
      <Row label="Background">
        <ColorInput
          hex={linearToHex(world.backgroundColor)}
          onCommit={(hex) => updateWorld({ backgroundColor: hexToLinear(hex) })}
        />
      </Row>
      <Row label="Ambient">
        <Slider
          value={world.ambientIntensity}
          min={0}
          max={4}
          step={0.05}
          onCommit={(v) => updateWorld({ ambientIntensity: v })}
        />
      </Row>
      <Row label="Env Intensity">
        <Slider
          value={world.environmentIntensity}
          min={0}
          max={4}
          step={0.05}
          onCommit={(v) => updateWorld({ environmentIntensity: v })}
        />
      </Row>
    </Section>
  );
}

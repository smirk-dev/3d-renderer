// ---------------------------------------------------------------------------
// Light data editor.
//
// There is no dedicated typed store action for light data, so we go through the
// generic, undoable path: store.dispatch(updateNodeCommand(scene, id, { light }))
// patches the node's inline LightData. This is still a real, undoable command
// (not a direct scene mutation). A purpose-built `setLightData` store action
// would be cleaner — see followups.
// ---------------------------------------------------------------------------

import {
  hexToLinear,
  linearToHex,
  updateNodeCommand,
  type LightData,
  type LightKind,
  type SceneNode,
} from '@domain';
import { useEditorStore } from '@state/editorStore';
import { Section, Row, Slider, ColorInput, Select, NumberInput } from './fields';

const LIGHT_KINDS: ReadonlyArray<{ value: LightKind; label: string }> = [
  { value: 'directional', label: 'Directional' },
  { value: 'point', label: 'Point' },
  { value: 'spot', label: 'Spot' },
  { value: 'area', label: 'Area' },
  { value: 'hemisphere', label: 'Hemisphere' },
];

export function LightSection({ node, light }: { node: SceneNode; light: LightData }) {
  const dispatch = useEditorStore((s) => s.dispatch);
  const scene = useEditorStore((s) => s.scene);

  const patch = (p: Partial<LightData>) => {
    const next: LightData = { ...light, ...p };
    dispatch(updateNodeCommand(scene, node.id, { light: next }, 'Edit light'));
  };

  const isSpot = light.kind === 'spot';
  const hasFalloff = light.kind === 'point' || light.kind === 'spot';

  return (
    <Section title="Light">
      <Row label="Kind">
        <Select
          value={light.kind}
          options={LIGHT_KINDS}
          onChange={(kind) => patch({ kind })}
        />
      </Row>
      <Row label="Color">
        <ColorInput
          hex={linearToHex(light.color)}
          onCommit={(hex) => patch({ color: hexToLinear(hex) })}
        />
      </Row>
      <Row label="Intensity">
        <NumberInput
          value={light.intensity}
          min={0}
          step={0.1}
          onCommit={(v) => patch({ intensity: v })}
        />
      </Row>
      {hasFalloff && (
        <>
          <Row label="Distance">
            <NumberInput
              value={light.distance}
              min={0}
              step={0.1}
              onCommit={(v) => patch({ distance: v })}
            />
          </Row>
          <Row label="Decay">
            <NumberInput
              value={light.decay}
              min={0}
              step={0.1}
              onCommit={(v) => patch({ decay: v })}
            />
          </Row>
        </>
      )}
      {isSpot && (
        <>
          <Row label="Cone Angle">
            <Slider
              value={light.angle}
              min={0}
              max={Math.PI / 2}
              step={0.01}
              onCommit={(v) => patch({ angle: v })}
            />
          </Row>
          <Row label="Penumbra">
            <Slider
              value={light.penumbra}
              onCommit={(v) => patch({ penumbra: v })}
            />
          </Row>
        </>
      )}
    </Section>
  );
}

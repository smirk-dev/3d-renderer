// ---------------------------------------------------------------------------
// Material editor for the first material slot of a mesh node.
//
// Edits go through store.updateMaterial(id, patch) which is undoable AND mutates
// the live cached THREE.Material in place (see editorStore) so the viewport
// updates without a mesh rebuild. Colors are stored linear; we convert at the
// UI edge with hexToLinear / linearToHex.
// ---------------------------------------------------------------------------

import { hexToLinear, linearToHex, type MaterialAsset } from '@domain';
import { useEditorStore } from '@state/editorStore';
import { Section, Row, Slider, ColorInput, Checkbox } from './fields';

export function MaterialSection({ material }: { material: MaterialAsset }) {
  const updateMaterial = useEditorStore((s) => s.updateMaterial);
  const patch = (p: Partial<MaterialAsset>) => updateMaterial(material.id, p);

  return (
    <Section title="Material">
      <Row label="Name">
        <span className="muted" style={{ fontSize: 12 }}>
          {material.name}
        </span>
      </Row>
      <Row label="Base Color">
        <ColorInput
          hex={linearToHex(material.baseColor)}
          onCommit={(hex) => patch({ baseColor: hexToLinear(hex) })}
        />
      </Row>
      <Row label="Metalness">
        <Slider
          value={material.metalness}
          onCommit={(v) => patch({ metalness: v })}
        />
      </Row>
      <Row label="Roughness">
        <Slider
          value={material.roughness}
          onCommit={(v) => patch({ roughness: v })}
        />
      </Row>
      <Row label="Emissive">
        <ColorInput
          hex={linearToHex(material.emissive)}
          onCommit={(hex) => patch({ emissive: hexToLinear(hex) })}
        />
      </Row>
      <Row label="Emission Str.">
        <Slider
          value={material.emissiveIntensity}
          min={0}
          max={10}
          step={0.1}
          onCommit={(v) => patch({ emissiveIntensity: v })}
        />
      </Row>
      <Row label="Opacity">
        <Slider
          value={material.opacity}
          onCommit={(v) =>
            patch({
              opacity: v,
              // Keep alpha mode coherent so transparency actually renders.
              alphaMode: v < 1 ? 'blend' : 'opaque',
            })
          }
        />
      </Row>
      <Row label="Flat Shading">
        <Checkbox
          checked={material.flatShading}
          onChange={(v) => patch({ flatShading: v })}
        />
      </Row>
      <Row label="Double Sided">
        <Checkbox
          checked={material.doubleSided}
          onChange={(v) => patch({ doubleSided: v })}
        />
      </Row>
    </Section>
  );
}

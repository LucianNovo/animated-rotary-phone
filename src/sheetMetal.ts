import * as THREE from 'three';
import type { CameraPose, SheetMetalModel } from './types';

const panelMaterial = new THREE.MeshStandardMaterial({
  color: '#c9d3df',
  metalness: 0.65,
  roughness: 0.32,
});

const bendMaterial = new THREE.MeshStandardMaterial({
  color: '#9fb2c3',
  metalness: 0.7,
  roughness: 0.38,
});

const darkMaterial = new THREE.MeshBasicMaterial({
  color: '#111827',
  side: THREE.DoubleSide,
});

const edgeMaterial = new THREE.LineBasicMaterial({
  color: '#1f2937',
  transparent: true,
  opacity: 0.55,
});

export const cameraPresets: Record<string, CameraPose> = {
  isometric: { azimuth: 45, elevation: 32, distance: 320, fov: 38 },
  perspective: { azimuth: -35, elevation: 24, distance: 330, fov: 44 },
  front: { azimuth: 0, elevation: 7, distance: 320, fov: 35 },
  side: { azimuth: 90, elevation: 8, distance: 320, fov: 35 },
  top: { azimuth: 0, elevation: 89, distance: 360, fov: 32 },
  schematic: { azimuth: 0, elevation: 89, distance: 380, fov: 30 },
};

export function defaultModel(): SheetMetalModel {
  return {
    length: 160,
    width: 95,
    thickness: 1.6,
    sideFlangeHeight: 28,
    endFlangeHeight: 18,
    bendRadius: 3,
    cornerRelief: 4,
    material: '5052-H32 aluminum',
    holes: [
      { id: crypto.randomUUID(), x: -45, y: 0, diameter: 9 },
      { id: crypto.randomUUID(), x: 45, y: 0, diameter: 9 },
    ],
  };
}

export function createSheetMetalGroup(model: SheetMetalModel): THREE.Group {
  const group = new THREE.Group();
  const t = model.thickness;
  const baseZ = t / 2;

  addBox(group, model.length, model.width, t, 0, 0, baseZ, panelMaterial);
  addBox(
    group,
    model.length,
    t,
    model.sideFlangeHeight,
    0,
    -model.width / 2 - t / 2,
    t + model.sideFlangeHeight / 2,
    panelMaterial,
  );
  addBox(
    group,
    model.length,
    t,
    model.sideFlangeHeight,
    0,
    model.width / 2 + t / 2,
    t + model.sideFlangeHeight / 2,
    panelMaterial,
  );
  addBox(
    group,
    t,
    model.width,
    model.endFlangeHeight,
    -model.length / 2 - t / 2,
    0,
    t + model.endFlangeHeight / 2,
    panelMaterial,
  );
  addBox(
    group,
    t,
    model.width,
    model.endFlangeHeight,
    model.length / 2 + t / 2,
    0,
    t + model.endFlangeHeight / 2,
    panelMaterial,
  );

  addBendPreview(group, model.length, model.width, model.bendRadius, t);

  model.holes.forEach((hole) => {
    const geometry = new THREE.CircleGeometry(hole.diameter / 2, 48);
    const mesh = new THREE.Mesh(geometry, darkMaterial);
    mesh.position.set(hole.x, hole.y, t + 0.03);
    group.add(mesh);
  });

  const box = new THREE.Box3().setFromObject(group);
  const center = box.getCenter(new THREE.Vector3());
  group.position.sub(center);
  return group;
}

export function cameraPositionFromPose(pose: CameraPose): THREE.Vector3 {
  const azimuth = THREE.MathUtils.degToRad(pose.azimuth);
  const elevation = THREE.MathUtils.degToRad(pose.elevation);
  const horizontal = pose.distance * Math.cos(elevation);

  return new THREE.Vector3(
    horizontal * Math.sin(azimuth),
    -horizontal * Math.cos(azimuth),
    pose.distance * Math.sin(elevation),
  );
}

export function generateOpenScad(model: SheetMetalModel): string {
  const holes = model.holes
    .map((hole) => `  [${fmt(hole.x)}, ${fmt(hole.y)}, ${fmt(hole.diameter)}]`)
    .join(',\n');

  return `// Adjustable sheet metal product reverse-engineered from uploaded views.
// Units: millimeters. Render with render_mode = "folded" or "flat".
render_mode = "folded";
material_name = "${escapeScad(model.material)}";

length = ${fmt(model.length)};
width = ${fmt(model.width)};
thickness = ${fmt(model.thickness)};
side_flange_height = ${fmt(model.sideFlangeHeight)};
end_flange_height = ${fmt(model.endFlangeHeight)};
bend_radius = ${fmt(model.bendRadius)};
corner_relief = ${fmt(model.cornerRelief)};
holes = [
${holes || '  // [x_from_center, y_from_center, diameter]'}
];

module base_panel() {
  difference() {
    translate([-length / 2, -width / 2, 0])
      cube([length, width, thickness]);

    for (hole = holes) {
      translate([hole[0], hole[1], -0.1])
        cylinder(h = thickness + 0.2, d = hole[2], $fn = 64);
    }
  }
}

module folded_preview() {
  union() {
    base_panel();

    translate([-length / 2, -width / 2 - thickness, thickness])
      cube([length, thickness, side_flange_height]);
    translate([-length / 2, width / 2, thickness])
      cube([length, thickness, side_flange_height]);

    translate([-length / 2 - thickness, -width / 2, thickness])
      cube([thickness, width, end_flange_height]);
    translate([length / 2, -width / 2, thickness])
      cube([thickness, width, end_flange_height]);
  }
}

module unfolded_blank() {
  difference() {
    linear_extrude(thickness)
      union() {
        translate([-length / 2, -width / 2])
          square([length, width]);
        translate([-length / 2, -width / 2 - side_flange_height])
          square([length, side_flange_height]);
        translate([-length / 2, width / 2])
          square([length, side_flange_height]);
        translate([-length / 2 - end_flange_height, -width / 2])
          square([end_flange_height, width]);
        translate([length / 2, -width / 2])
          square([end_flange_height, width]);
      }

    for (hole = holes) {
      translate([hole[0], hole[1], -0.1])
        cylinder(h = thickness + 0.2, d = hole[2], $fn = 64);
    }
  }
}

if (render_mode == "flat") {
  unfolded_blank();
} else {
  folded_preview();
}
`;
}

function addBox(
  group: THREE.Group,
  xSize: number,
  ySize: number,
  zSize: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
) {
  const geometry = new THREE.BoxGeometry(xSize, ySize, zSize);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMaterial);
  edges.position.copy(mesh.position);
  group.add(edges);
}

function addBendPreview(
  group: THREE.Group,
  length: number,
  width: number,
  radius: number,
  thickness: number,
) {
  if (radius <= 0) {
    return;
  }

  const sideGeometry = new THREE.CylinderGeometry(radius, radius, length, 32, 1, true, 0, Math.PI / 2);
  const sideBendA = new THREE.Mesh(sideGeometry, bendMaterial);
  sideBendA.rotation.z = Math.PI / 2;
  sideBendA.rotation.y = Math.PI / 2;
  sideBendA.position.set(0, -width / 2, thickness);
  group.add(sideBendA);

  const sideBendB = sideBendA.clone();
  sideBendB.position.set(0, width / 2, thickness);
  sideBendB.rotation.x = Math.PI;
  group.add(sideBendB);
}

function fmt(value: number) {
  return Number.isInteger(value) ? `${value}` : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

function escapeScad(value: string) {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

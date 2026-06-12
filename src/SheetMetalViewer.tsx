import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { cameraPositionFromPose, createSheetMetalGroup } from './sheetMetal';
import type { CameraPose, SheetMetalModel } from './types';

type SheetMetalViewerProps = {
  model: SheetMetalModel;
  pose: CameraPose;
  overlaySrc?: string;
  overlayOpacity: number;
};

export function SheetMetalViewer({ model, pose, overlaySrc, overlayOpacity }: SheetMetalViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) {
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eef4fb');

    const camera = new THREE.PerspectiveCamera(pose.fov, 1, 0.1, 5000);
    camera.up.set(0, 0, 1);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    mount.appendChild(renderer.domElement);

    const modelGroup = createSheetMetalGroup(model);
    scene.add(modelGroup);

    const grid = new THREE.GridHelper(320, 16, '#8fa3b8', '#d5dee8');
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -0.02;
    scene.add(grid);

    scene.add(new THREE.HemisphereLight('#ffffff', '#7b8794', 2.4));

    const keyLight = new THREE.DirectionalLight('#ffffff', 3.4);
    keyLight.position.set(180, -220, 260);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#bfd7ff', 1.2);
    fillLight.position.set(-180, 140, 170);
    scene.add(fillLight);

    const resizeObserver = new ResizeObserver(() => {
      const { width, height } = mount.getBoundingClientRect();
      const safeWidth = Math.max(1, Math.floor(width));
      const safeHeight = Math.max(1, Math.floor(height));
      renderer.setSize(safeWidth, safeHeight, false);
      camera.aspect = safeWidth / safeHeight;
      camera.updateProjectionMatrix();
    });

    resizeObserver.observe(mount);

    renderer.setAnimationLoop(() => {
      camera.fov = pose.fov;
      camera.position.copy(cameraPositionFromPose(pose));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      mount.removeChild(renderer.domElement);
      disposeScene(scene);
      renderer.dispose();
    };
  }, [model, pose]);

  return (
    <div className="viewerShell">
      <div ref={mountRef} className="viewerCanvas" aria-label="Parametric sheet metal 3D render" />
      {overlaySrc ? (
        <img
          className="viewerOverlay"
          src={overlaySrc}
          alt="Selected source view overlay"
          style={{ opacity: overlayOpacity }}
        />
      ) : null}
    </div>
  );
}

function disposeScene(scene: THREE.Scene) {
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }

    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((material) => material.dispose());
    } else if (mesh.material) {
      mesh.material.dispose();
    }
  });
}

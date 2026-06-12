import { useMemo, useState } from 'react';
import { SheetMetalViewer } from './SheetMetalViewer';
import { fileToUploadedImage, processUploadedImage } from './imageTools';
import { cameraPresets, defaultModel, generateOpenScad } from './sheetMetal';
import type { CameraPose, ProductView, SheetMetalModel, ViewKind } from './types';

const viewKinds: ViewKind[] = ['isometric', 'perspective', 'front', 'side', 'top', 'schematic'];

export default function App() {
  const [views, setViews] = useState<ProductView[]>([]);
  const [selectedViewId, setSelectedViewId] = useState<string>('');
  const [model, setModel] = useState<SheetMetalModel>(() => defaultModel());
  const [pose, setPose] = useState<CameraPose>(cameraPresets.isometric);
  const [overlayOpacity, setOverlayOpacity] = useState(0.45);
  const [status, setStatus] = useState('Upload images to begin automatic cropping and orientation labeling.');

  const selectedView = views.find((view) => view.id === selectedViewId);
  const openScad = useMemo(() => generateOpenScad(model), [model]);

  async function handleUpload(fileList: FileList | null) {
    if (!fileList?.length) {
      return;
    }

    setStatus('Processing images: auto-cropping content and detecting orientation...');
    const uploaded = await Promise.all(
      Array.from(fileList)
        .filter((file) => file.type.startsWith('image/'))
        .map((file) => fileToUploadedImage(file)),
    );

    const processedViews = await Promise.all(
      uploaded.map(async (image) => {
        const { analysis, croppedSrc } = await processUploadedImage(image);
        const cameraPose = cameraPresets[analysis.orientation] ?? cameraPresets.perspective;

        return {
          id: crypto.randomUUID(),
          imageId: image.id,
          name: image.name,
          kind: analysis.orientation,
          crop: analysis.crop,
          src: croppedSrc,
          cameraPose,
          orientationLabel: analysis.orientationLabel,
          projectionLabel: analysis.projectionLabel,
        } satisfies ProductView;
      }),
    );

    setViews((current) => [...current, ...processedViews]);

    if (!selectedViewId && processedViews[0]) {
      setSelectedViewId(processedViews[0].id);
      setPose(processedViews[0].cameraPose);
    }

    setStatus(
      `Processed ${uploaded.length} image${uploaded.length === 1 ? '' : 's'} with automatic crops and orientation labels.`,
    );
  }

  function selectView(view: ProductView) {
    setSelectedViewId(view.id);
    setPose(view.cameraPose);
    setStatus(`Aligned render camera to "${view.name}" (${view.orientationLabel}, ${view.projectionLabel}).`);
  }

  function saveCameraToSelectedView() {
    if (!selectedView) {
      setStatus('Select a processed view before saving camera alignment.');
      return;
    }

    setViews((current) =>
      current.map((view) => (view.id === selectedView.id ? { ...view, cameraPose: { ...pose } } : view)),
    );
    setStatus(`Saved current camera alignment to "${selectedView.name}".`);
  }

  function applyPreset(kind: ViewKind) {
    const preset = cameraPresets[kind] ?? cameraPresets.perspective;
    setPose(preset);
    setStatus(`Applied ${kind} camera preset. Fine-tune it and save it to the selected view if needed.`);
  }

  function updateModelNumber(field: NumericModelField, value: number) {
    setModel((current) => ({ ...current, [field]: Math.max(0, value) }));
  }

  function updateHole(id: string, field: 'x' | 'y' | 'diameter', value: number) {
    setModel((current) => ({
      ...current,
      holes: current.holes.map((hole) =>
        hole.id === id ? { ...hole, [field]: field === 'diameter' ? Math.max(0.1, value) : value } : hole,
      ),
    }));
  }

  function addHole() {
    setModel((current) => ({
      ...current,
      holes: [...current.holes, { id: crypto.randomUUID(), x: 0, y: 0, diameter: 8 }],
    }));
  }

  function removeHole(id: string) {
    setModel((current) => ({
      ...current,
      holes: current.holes.filter((hole) => hole.id !== id),
    }));
  }

  function downloadOpenScad() {
    const blob = new Blob([openScad], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'reverse-engineered-sheet-metal.scad';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="app">
      <header className="hero">
        <div>
          <p className="eyebrow">Parametric CAD from product images</p>
          <h1>Sheet Metal Reverse Engineer</h1>
          <p>
            Upload isometric photos, perspective photos, and dimensioned schematics. Each image is auto-cropped to its
            content, labeled with orientation and projection type, then used to align the adjustable 3D model camera for
            overlay validation.
          </p>
        </div>
        <div className="statusCard">
          <span>Status</span>
          <strong>{status}</strong>
        </div>
      </header>

      <section className="workspace">
        <aside className="panel sourcePanel">
          <SectionTitle step="1" title="Upload and auto-process views" />
          <label className="dropZone">
            <input type="file" accept="image/*" multiple onChange={(event) => void handleUpload(event.target.files)} />
            <span>Upload photos or schematics</span>
            <small>
              Images are automatically cropped to their content and labeled with orientation and projection type.
            </small>
          </label>

          <div className="viewList">
            <h3>Processed views</h3>
            {views.length ? (
              views.map((view) => (
                <button
                  key={view.id}
                  type="button"
                  className={`viewCard ${selectedViewId === view.id ? 'selected' : ''}`}
                  onClick={() => selectView(view)}
                >
                  <ProcessedImage
                    src={view.src}
                    alt={view.name}
                    orientationLabel={view.orientationLabel}
                    projectionLabel={view.projectionLabel}
                    compact
                  />
                  <span>
                    <strong>{view.name}</strong>
                    <small>
                      {view.orientationLabel} · {view.projectionLabel} — click to overlay and align camera
                    </small>
                  </span>
                </button>
              ))
            ) : (
              <p className="hint">No processed views yet. Upload images to auto-crop and label them.</p>
            )}
          </div>

          {views.length ? (
            <div className="processedGallery">
              <h3>Processed image preview</h3>
              {selectedView ? (
                <ProcessedImage
                  src={selectedView.src}
                  alt={selectedView.name}
                  orientationLabel={selectedView.orientationLabel}
                  projectionLabel={selectedView.projectionLabel}
                />
              ) : (
                <p className="hint">Select a processed view to preview it.</p>
              )}
            </div>
          ) : null}
        </aside>

        <section className="panel modelPanel">
          <SectionTitle step="2" title="Reverse-engineered model parameters" />
          <p className="hint">
            Adjust these dimensions from the schematics or measured photo features. The 3D preview and OpenSCAD output
            update from this shared model.
          </p>

          <div className="parameterGrid">
            <NumberField label="Length" value={model.length} onChange={(value) => updateModelNumber('length', value)} />
            <NumberField label="Width" value={model.width} onChange={(value) => updateModelNumber('width', value)} />
            <NumberField
              label="Thickness"
              value={model.thickness}
              step={0.1}
              onChange={(value) => updateModelNumber('thickness', value)}
            />
            <NumberField
              label="Side flange"
              value={model.sideFlangeHeight}
              onChange={(value) => updateModelNumber('sideFlangeHeight', value)}
            />
            <NumberField
              label="End flange"
              value={model.endFlangeHeight}
              onChange={(value) => updateModelNumber('endFlangeHeight', value)}
            />
            <NumberField
              label="Bend radius"
              value={model.bendRadius}
              step={0.1}
              onChange={(value) => updateModelNumber('bendRadius', value)}
            />
            <NumberField
              label="Corner relief"
              value={model.cornerRelief}
              step={0.1}
              onChange={(value) => updateModelNumber('cornerRelief', value)}
            />
            <label className="field">
              Material
              <input value={model.material} onChange={(event) => setModel({ ...model, material: event.target.value })} />
            </label>
          </div>

          <div className="holesHeader">
            <h3>Base-panel holes and cutouts</h3>
            <button type="button" onClick={addHole}>
              Add hole
            </button>
          </div>
          <div className="holeList">
            {model.holes.map((hole) => (
              <div className="holeRow" key={hole.id}>
                <NumberField label="X" value={hole.x} onChange={(value) => updateHole(hole.id, 'x', value)} />
                <NumberField label="Y" value={hole.y} onChange={(value) => updateHole(hole.id, 'y', value)} />
                <NumberField
                  label="Dia."
                  value={hole.diameter}
                  step={0.1}
                  onChange={(value) => updateHole(hole.id, 'diameter', value)}
                />
                <button type="button" className="iconButton" onClick={() => removeHole(hole.id)} aria-label="Remove hole">
                  Remove
                </button>
              </div>
            ))}
            {!model.holes.length ? <p className="hint">No holes are defined.</p> : null}
          </div>

          <div className="calibrationBox">
            <h3>Reverse-engineering workflow</h3>
            <ol>
              <li>Upload product images; each one is auto-cropped and orientation-labeled.</li>
              <li>Use schematic dimensions to update the parametric fields and holes.</li>
              <li>Select each processed view, pick or tune the camera, and save the camera alignment.</li>
              <li>Compare the translucent source crop against the generated model from the same perspective.</li>
            </ol>
          </div>
        </section>

        <section className="panel renderPanel">
          <SectionTitle step="3" title="Overlay validation and export" />
          <SheetMetalViewer
            model={model}
            pose={pose}
            overlaySrc={selectedView?.src}
            overlayOpacity={overlayOpacity}
          />

          <div className="cameraControls">
            <div className="presetRow">
              {viewKinds.map((kind) => (
                <button key={kind} type="button" onClick={() => applyPreset(kind)}>
                  {kind}
                </button>
              ))}
            </div>
            <RangeField
              label="Azimuth"
              value={pose.azimuth}
              min={-180}
              max={180}
              onChange={(value) => setPose((current) => ({ ...current, azimuth: value }))}
            />
            <RangeField
              label="Elevation"
              value={pose.elevation}
              min={-10}
              max={89}
              onChange={(value) => setPose((current) => ({ ...current, elevation: value }))}
            />
            <RangeField
              label="Distance"
              value={pose.distance}
              min={120}
              max={700}
              onChange={(value) => setPose((current) => ({ ...current, distance: value }))}
            />
            <RangeField
              label="Field of view"
              value={pose.fov}
              min={18}
              max={70}
              onChange={(value) => setPose((current) => ({ ...current, fov: value }))}
            />
            <RangeField
              label="Overlay opacity"
              value={Math.round(overlayOpacity * 100)}
              min={0}
              max={100}
              onChange={(value) => setOverlayOpacity(value / 100)}
            />
            <button type="button" className="primaryButton" onClick={saveCameraToSelectedView}>
              Save camera alignment to selected view
            </button>
          </div>

          <div className="codeHeader">
            <h3>Generated OpenSCAD</h3>
            <button type="button" onClick={downloadOpenScad}>
              Download .scad
            </button>
          </div>
          <textarea className="codeBox" value={openScad} readOnly spellCheck={false} />
        </section>
      </section>
    </main>
  );
}

type NumericModelField = Exclude<keyof SheetMetalModel, 'material' | 'holes'>;

function ProcessedImage({
  src,
  alt,
  orientationLabel,
  projectionLabel,
  compact = false,
}: {
  src: string;
  alt: string;
  orientationLabel: string;
  projectionLabel: string;
  compact?: boolean;
}) {
  return (
    <div className={`processedImage ${compact ? 'processedImageCompact' : ''}`}>
      <img src={src} alt={alt} />
      <div className="imageLabels" aria-label={`${orientationLabel}, ${projectionLabel}`}>
        <span className="imageLabel orientationLabel">{orientationLabel}</span>
        <span className="imageLabel projectionLabel">{projectionLabel}</span>
      </div>
    </div>
  );
}

function SectionTitle({ step, title }: { step: string; title: string }) {
  return (
    <div className="sectionTitle">
      <span>{step}</span>
      <h2>{title}</h2>
    </div>
  );
}

function NumberField({
  label,
  value,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="field compactField">
      {label}
      <input type="number" value={value} step={step} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function RangeField({
  label,
  value,
  min = 0,
  max = 100,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="rangeField">
      <span>
        {label}
        <strong>{value}</strong>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

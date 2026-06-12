import { useMemo, useState } from 'react';
import { SheetMetalViewer } from './SheetMetalViewer';
import { clampCrop, cropImage, fileToUploadedImage } from './imageTools';
import { cameraPresets, defaultModel, generateOpenScad } from './sheetMetal';
import type { CameraPose, CropRect, ProductView, SheetMetalModel, UploadedImage, ViewKind } from './types';

const initialCrop: CropRect = { x: 0, y: 0, width: 100, height: 100 };
const viewKinds: ViewKind[] = ['isometric', 'perspective', 'front', 'side', 'top', 'schematic'];

export default function App() {
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [views, setViews] = useState<ProductView[]>([]);
  const [selectedImageId, setSelectedImageId] = useState<string>('');
  const [selectedViewId, setSelectedViewId] = useState<string>('');
  const [crop, setCrop] = useState<CropRect>(initialCrop);
  const [viewKind, setViewKind] = useState<ViewKind>('isometric');
  const [viewName, setViewName] = useState('Primary view');
  const [model, setModel] = useState<SheetMetalModel>(() => defaultModel());
  const [pose, setPose] = useState<CameraPose>(cameraPresets.isometric);
  const [overlayOpacity, setOverlayOpacity] = useState(0.45);
  const [status, setStatus] = useState('Upload images to begin extracting product views.');

  const selectedImage = images.find((image) => image.id === selectedImageId);
  const selectedView = views.find((view) => view.id === selectedViewId);
  const openScad = useMemo(() => generateOpenScad(model), [model]);

  async function handleUpload(fileList: FileList | null) {
    if (!fileList?.length) {
      return;
    }

    setStatus('Reading images and creating initial full-frame views...');
    const uploaded = await Promise.all(
      Array.from(fileList)
        .filter((file) => file.type.startsWith('image/'))
        .map((file) => fileToUploadedImage(file)),
    );

    const autoViews = await Promise.all(
      uploaded.map(async (image, index) => {
        const kind = guessKind(image.name);
        const cameraPose = cameraPresets[kind] ?? cameraPresets.perspective;
        return {
          id: crypto.randomUUID(),
          imageId: image.id,
          name: `${image.name} full view`,
          kind,
          crop: initialCrop,
          src: await cropImage(image, initialCrop),
          cameraPose,
        } satisfies ProductView;
      }),
    );

    setImages((current) => [...current, ...uploaded]);
    setViews((current) => [...current, ...autoViews]);

    if (!selectedImageId && uploaded[0]) {
      setSelectedImageId(uploaded[0].id);
    }

    if (!selectedViewId && autoViews[0]) {
      setSelectedViewId(autoViews[0].id);
      setPose(autoViews[0].cameraPose);
    }

    setViewName(uploaded.length > 1 ? `View ${views.length + uploaded.length + 1}` : 'Cropped view');
    setStatus(`Imported ${uploaded.length} image${uploaded.length === 1 ? '' : 's'} and created full-frame views.`);
  }

  async function saveCropAsView() {
    if (!selectedImage) {
      setStatus('Select or upload an image before saving a cropped view.');
      return;
    }

    const safeCrop = clampCrop(crop);
    const src = await cropImage(selectedImage, safeCrop);
    const newView: ProductView = {
      id: crypto.randomUUID(),
      imageId: selectedImage.id,
      name: viewName.trim() || `${selectedImage.name} crop`,
      kind: viewKind,
      crop: safeCrop,
      src,
      cameraPose: { ...pose },
    };

    setViews((current) => [...current, newView]);
    setSelectedViewId(newView.id);
    setPose(newView.cameraPose);
    setStatus(`Saved "${newView.name}" as a cropped ${viewKind} view.`);
  }

  function selectView(view: ProductView) {
    setSelectedViewId(view.id);
    setSelectedImageId(view.imageId);
    setCrop(view.crop);
    setViewKind(view.kind);
    setViewName(`${view.name} copy`);
    setPose(view.cameraPose);
    setStatus(`Aligned render camera to "${view.name}" and overlaid its crop.`);
  }

  function saveCameraToSelectedView() {
    if (!selectedView) {
      setStatus('Select a cropped view before saving camera alignment.');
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
    setViewKind(kind);
    setStatus(`Applied ${kind} camera preset. Fine-tune it and save it to a cropped view if needed.`);
  }

  function updateCropField(field: keyof CropRect, value: number) {
    setCrop((current) => clampCrop({ ...current, [field]: value }));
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
            Upload isometric photos, perspective photos, and dimensioned schematics; crop every relevant view; then align
            the adjustable 3D model camera to each cropped source image for overlay validation.
          </p>
        </div>
        <div className="statusCard">
          <span>Status</span>
          <strong>{status}</strong>
        </div>
      </header>

      <section className="workspace">
        <aside className="panel sourcePanel">
          <SectionTitle step="1" title="Upload and crop source views" />
          <label className="dropZone">
            <input type="file" accept="image/*" multiple onChange={(event) => void handleUpload(event.target.files)} />
            <span>Upload photos or schematics</span>
            <small>Multiple image files are supported. Each upload also creates a full-frame view.</small>
          </label>

          <label className="field">
            Source image
            <select value={selectedImageId} onChange={(event) => setSelectedImageId(event.target.value)}>
              <option value="">No image selected</option>
              {images.map((image) => (
                <option key={image.id} value={image.id}>
                  {image.name} ({image.width}x{image.height})
                </option>
              ))}
            </select>
          </label>

          <div className="cropPreview">
            {selectedImage ? (
              <>
                <img src={selectedImage.src} alt={selectedImage.name} />
                <div
                  className="cropBox"
                  style={{
                    left: `${crop.x}%`,
                    top: `${crop.y}%`,
                    width: `${crop.width}%`,
                    height: `${crop.height}%`,
                  }}
                />
              </>
            ) : (
              <div className="emptyState">Upload an image to see the crop frame.</div>
            )}
          </div>

          <div className="cropControls">
            <RangeField label="Crop X" value={crop.x} max={99} onChange={(value) => updateCropField('x', value)} />
            <RangeField label="Crop Y" value={crop.y} max={99} onChange={(value) => updateCropField('y', value)} />
            <RangeField
              label="Crop width"
              value={crop.width}
              min={1}
              max={100}
              onChange={(value) => updateCropField('width', value)}
            />
            <RangeField
              label="Crop height"
              value={crop.height}
              min={1}
              max={100}
              onChange={(value) => updateCropField('height', value)}
            />
          </div>

          <div className="twoColumn">
            <label className="field">
              View name
              <input value={viewName} onChange={(event) => setViewName(event.target.value)} />
            </label>
            <label className="field">
              View type
              <select value={viewKind} onChange={(event) => setViewKind(event.target.value as ViewKind)}>
                {viewKinds.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button className="primaryButton" type="button" onClick={() => void saveCropAsView()}>
            Save cropped view
          </button>

          <div className="viewList">
            <h3>Cropped views</h3>
            {views.length ? (
              views.map((view) => (
                <button
                  key={view.id}
                  type="button"
                  className={`viewCard ${selectedViewId === view.id ? 'selected' : ''}`}
                  onClick={() => selectView(view)}
                >
                  <img src={view.src} alt={view.name} />
                  <span>
                    <strong>{view.name}</strong>
                    <small>{view.kind} view - click to overlay and align camera</small>
                  </span>
                </button>
              ))
            ) : (
              <p className="hint">No cropped views yet. Upload an image or save a crop.</p>
            )}
          </div>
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
              <li>Crop each product view from the uploaded images.</li>
              <li>Use schematic dimensions to update the parametric fields and holes.</li>
              <li>Select each cropped view, pick or tune the camera, and save the camera alignment.</li>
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

function guessKind(fileName: string): ViewKind {
  const normalized = fileName.toLowerCase();
  if (normalized.includes('iso')) return 'isometric';
  if (normalized.includes('front')) return 'front';
  if (normalized.includes('side') || normalized.includes('right') || normalized.includes('left')) return 'side';
  if (normalized.includes('top') || normalized.includes('plan')) return 'top';
  if (normalized.includes('schem') || normalized.includes('drawing') || normalized.includes('dim')) return 'schematic';
  return 'perspective';
}

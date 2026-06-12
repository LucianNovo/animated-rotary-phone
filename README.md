# Sheet Metal Reverse Engineer

A browser-based reverse-engineering workspace for sheet metal products. Upload photos or dimensioned schematics, crop each product view, tune a parametric folded-sheet model, align the render camera to every cropped view, and export adjustable OpenSCAD code.

## Features

- Multi-image upload for isometric, perspective, orthographic, and schematic source images
- Canvas-based crop extraction for each view of the product
- Adjustable sheet metal model parameters: length, width, thickness, flanges, bend radius, relief, material, and base holes
- Three.js folded-model preview with translucent source-image overlay
- Per-view camera presets and fine tuning so the model can be compared against each cropped image
- Generated OpenSCAD with folded and flat-blank render modes

## Development

```bash
npm install
npm run dev
```

The dev server binds to `0.0.0.0` so cloud workspaces can expose it through a forwarded port. Open the forwarded URL for port `5173` from your editor or cloud environment.

## Build

```bash
npm run build
```

To inspect the production build locally:

```bash
npm run preview
```

Preview also binds to `0.0.0.0`; open the forwarded preview URL printed for the configured port.

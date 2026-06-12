export type ViewKind = 'isometric' | 'perspective' | 'front' | 'side' | 'top' | 'schematic';

export type CropRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type UploadedImage = {
  id: string;
  name: string;
  src: string;
  width: number;
  height: number;
};

export type CameraPose = {
  azimuth: number;
  elevation: number;
  distance: number;
  fov: number;
};

export type ProductView = {
  id: string;
  imageId: string;
  name: string;
  kind: ViewKind;
  crop: CropRect;
  src: string;
  cameraPose: CameraPose;
};

export type Hole = {
  id: string;
  x: number;
  y: number;
  diameter: number;
};

export type SheetMetalModel = {
  length: number;
  width: number;
  thickness: number;
  sideFlangeHeight: number;
  endFlangeHeight: number;
  bendRadius: number;
  cornerRelief: number;
  material: string;
  holes: Hole[];
};

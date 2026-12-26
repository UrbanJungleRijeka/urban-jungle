// msaa = samples per pixel for the city (0, 2, 4), on top of SMAA; settings.msaa overrides it
// shadow = pixels per shadow box, cascades = half size of each box in metres, shadowRange = how far small props throw shadows
export const PRESETS = {
  low:    { name: 'low', pixelRatio: 0.75, maxPixels: 1.5e6, streetFar: 260, detailFar: 90, shadow: 1024, cascades: [26, 110], shadowTaps: 4, shadowSoft: false, shadowRange: 70, post: false, ao: false, bloom: false, ssr: false, far: 3000, props: 0.5, treeFar: 180, mirror: 0, aniso: 2, water: 'simple' },
  // phones and tablets, and any device after the guard of core/device.js had to step down twice: 'low' with half-size pictures (core/small.js), the second detail level of the streets as the first one, and nothing kept twice.
  // The name stays 'low': planting, solids and all rules for 'low' are the same. Who needs to know asks for quality.phone
  phone:  { name: 'low', phone: true, pixelRatio: 0.75, maxPixels: 0.9e6, streetFar: 260, detailFar: 90, shadow: 1024, cascades: [26, 110], shadowTaps: 4, shadowSoft: false, shadowRange: 70, post: false, ao: false, bloom: false, ssr: false, far: 3000, props: 0.5, treeFar: 180, mirror: 0, aniso: 2, water: 'simple' },
  medium: { name: 'medium', pixelRatio: 1, maxPixels: 2.4e6, streetFar: 320, detailFar: 140, shadow: 1536, cascades: [20, 75, 330], shadowTaps: 6, shadowSoft: true, shadowRange: 130, post: true, ao: false, bloom: true, ssr: false, far: 3200, props: 0.8, treeFar: 320, mirror: 256, aniso: 4, water: 'full' },
  high:   { name: 'high', pixelRatio: 1, maxPixels: 3.9e6, streetFar: 600, detailFar: 250, shadow: 2048, cascades: [22, 62, 190, 560], shadowTaps: 9, shadowSoft: true, shadowRange: 230, post: true, ao: true, bloom: true, ssr: false, far: 3200, props: 1, treeFar: 520, mirror: 384, aniso: 8, water: 'full' },
  ultra:  { name: 'ultra', msaa: 2, pixelRatio: 1.5, maxPixels: 8.3e6, streetFar: 900, detailFar: 350, shadow: 3072, cascades: [24, 70, 220, 700], shadowTaps: 14, shadowSoft: true, shadowRange: 320, post: true, ao: true, bloom: true, ssr: false, far: 4500, props: 1, treeFar: 900, mirror: 512, aniso: 16, water: 'full' },
};

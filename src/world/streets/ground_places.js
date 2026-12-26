// Ground at two places as docs/review describes it. The kinds of surface of the map stay as they are: height, grip and the free width of the circuits do not change, only the drawing. Outlines: OpenStreetMap and our kerbs. Widths of the strips: our own choice.

/** Ulica Hinka Bačića, south side, up to the bridge (compare_s.md s24, looked at again on 25 December): how far south of the kerb of the road, for x 304 to 582 (within 2 m) */
const kerbLine = 'vP.z-(396.51+.35367*(min(vP.x,430.84)-334.48)+.0365*min(vP.x-334.48,0.)+.2854*clamp(vP.x-430.84,0.,19.41)+.2352*clamp(vP.x-450.25,0.,12.2)+.1711*clamp(vP.x-462.45,0.,12.16)+.1363*clamp(vP.x-474.61,0.,12.99)+.0741*clamp(vP.x-487.6,0.,16.59))';
/** phones: their paving lies a little higher than the kerb stones and hides them; the first 24 cm behind the edge of the road, x 320 to 504 */
export const BACICA_KERB = '(1.-smoothstep(.22,.26,(' + kerbLine + ')*.945))*step(320.,vP.x)*step(vP.x,503.)';
export const BACICA = [304, 582], bacica = (x, z) => { const u = (x - 313) / 195; return z - (388 + 56 * u + 35 * u * (1 - u)); }, BACICA_GLSL = '(vP.z-(388.+(vP.x-313.)*(.28718+.17949*(1.-(vP.x-313.)/195.))))';
/** the middle of the harbour track beside it (OpenStreetMap, within 0.3 m): how far away a point is */
export const TRACK_GLSL = '(abs(vP.z-(396.68+.3565*(vP.x-322.51)-pow(max(vP.x-436.,0.),2.)/(240.+2.4*max(vP.x-436.,0.))))*.95)';
/** the narrow pavement there: reddish-pink asphalt */
export const pinkWalk = (x, z) => x > BACICA[0] && x < BACICA[1] && Math.abs(bacica(x, z)) < 7;
/** the harbour track beside it lies on ballast with grass, not in paving, from the corner to the driveway before the bridge; there it lies in asphalt again */
export const trackBed = (x, z) => x > 326 && x < 500 && z > 384 && z < 464;
/** the standing rails come down towards both ends of the ballast, so that no rail breaks off high above the ground: height of the top at x; sleepers are 0.07 high */
export const railTop = x => 0.09 + 0.12 * Math.min(1, Math.max(0, Math.min(x - 327, 497 - x) / 5));

/** Krešimirova, north side at the level crossing (compare_t.md t2): behind the guard rail a strip of white-grey gravel, then asphalt. A point of our kerb, the direction of the kerb to the east, and the metres along it that were seen */
export const GRIT = { x: -531.1, z: -154.01, dx: 0.7988, dz: 0.6016, from: -48, to: 24, gap: [-6.5, 1.5] /* mouth of the side street */, near: 0.95, far: 2.15 };

/** Krešimirova, corner of house 103680331 (compare_t.md t9, new look 25 December): a strip of small cobbles under the thin posts, from the side street round the corner. Corners of its middle line (the posts of props/round_w.js), half its width */
export const SETTS = { line: [[-761.75, -305.15], [-763.63, -299.86], [-759.84, -298.3], [-752.9, -295.5]], half: 0.5 };

/** Krešimirova (compare_t.md t9, compare_s.md s16): the planes stand in pits of small cobbles with a pale edge. Trunks from flora_trunks.bin; the direction of the street; half the size of a pit along and across, the width of its edge: our own choice. The two planes in the narrow strip on the north side have cobbles all along it (surfaces.js) */
export const PITS = { at: [[-831.501,-325.479],[-823.456,-320.492],[-771.583,-302.139],[-758.147,-297.383],[-743.521,-291.998],[-735.636,-289.176],[-727.75,-286.355],[-711.979,-280.712],[-770.229,-285.039],[-753.774,-279.212],[-745.546,-276.298],[-737.319,-273.384],[-720.864,-267.557]], r: [0.35, 0.41, 0.4, 0.27, 0.32, 0.23, 0.29, 0.26, 0.44, 0.4, 0.39, 0.43, 0.41], strip: [[-814.748, -318.534, 0.41], [-784.967, -308.087, 0.39]] /* trunks in the strip: x, z, radius; earth round them, no pit */, dx: 0.9453, dz: 0.3262, along: 0.95, across: 0.8, edge: 0.09 };

/** Pavements with a strip along the kerb in which the trees stand (comparison, looked at on 25 December). 13: grid pavers, 14: earth with dry leaves. Middle line of the street from the map; side: 1 right of its direction, -1 left, 0 both. Seen at single points only: how far each strip runs is our own choice (up to the next junction, or about 40 m), and so is its width */
export const STRIPS = [
  { code: 13, side: 0, line: [[751.52,79.49],[743.81,75.83],[691.17,48.63],[666.02,33.5],[646.42,18.96],[633.73,7.89]] }, // Bulevar oslobođenja (695,56), (688,47)
  { code: 13, side: 1, line: [[588.2,25.37],[603.27,49.43],[635.79,94.77],[644.68,106.88]] }, // Bulevar (611,60), side towards the town
  { code: 13, side: -1, line: [[948.38,60.86],[871.91,18.92],[864.55,14.28]] }, // Kovačića (910,40), valley side
  { code: 13, side: 0, line: [[1185.82,222.61],[1174.95,215.52],[1132.89,186.74],[1129.7,184.34]] }, // Kovačića (1166,209)
  { code: 14, side: 0, line: [[1307.62,283.15],[1299.25,280.14],[1264.59,266.72],[1254.72,261.94],[1216.31,241.59]] }, // Kovačića (1240,255)
], STRIP = { kerb: 3.25, width: 1.75 };
/** Kovačića, bus stop on the south side of the last strip: asphalt under the shelter and in front of it. Middle of the shelter (props.bin), direction of the street, half the length: the roof (4.44 m) and 2 m before and after it. The one tree in it stands in a small round of earth: x, z, radius of the earth, our own choice */
export const STOP = { x: 1257.316, z: 256.92, dx: -0.9, dz: -0.4359, half: 4.22, deep: 3.5, tree: [1254.508, 256.003, 0.5] };
/** Bulevar near (611,60), side towards the town: the grid pavers alternate with rectangular beds of bare earth across the whole strip, one round each tree, with a narrow flush pale edging. Seen clearly at one tree, likely at the others (cars in front). Trunks: x, z; half the length of a bed and the width of its edging: our own choice */
export const BEDS = { half: 0.62, edge: 0.08, at: [[592.645,40.285],[595.83,45.376],[599.004,50.451],[609.578,65.347],[613.076,70.222],[616.575,75.096],[620.065,79.969],[627.064,89.723],[630.563,94.59],[636.482,102.715]] };
/** nearest strip: d = metres behind the kerb, dir = direction of the street. ends: metres past the ends of the line that still count */
const stripNear = (x, z, ends) => { let r = null, m = 24; for (const S of STRIPS) { const P = S.line, n = P.length - 1; for (let i = 0; i < n; i++) { const [ax, az] = P[i], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az, L = Math.hypot(dx, dz), t = ((x - ax) * dx + (z - az) * dz) / L, k = Math.max(i ? 0 : -ends, Math.min(i < n - 1 ? L : L + ends, t)), s = (dx * (z - az) - dz * (x - ax)) / L, d = Math.hypot(t - k, s); if (d < m) { m = d; r = { S, d: d - STRIP.kerb, right: s > 0 ? 1 : -1, dir: Math.atan2(dz, dx) }; } } } return r; };
/** for the ground (surfaces.js), per tile of 16 m: 13, 14 or 0 */
export const stripCode = (x, z) => stripNear(x, z, 0)?.d < 13 ? stripNear(x, z, 0).S.code : 0;
/** direction of the street at a tile, 0 to 1 for half a turn */
export const stripDir = (x, z) => { const r = stripNear(x, z, 40); return r ? ((Math.round(r.dir / Math.PI * 64) / 64) % 1 + 1) % 1 : 0; };
/** distance to the kerb for a corner of the pavement: 1 at the kerb, 0 from 8 m on and on the side without a strip */
export const stripAt = (x, z) => { const r = stripNear(x, z, 40); return r && (!r.S.side || r.S.side === r.right) ? Math.min(1, Math.max(0, (8 - r.d) / 8.25)) : 0; };

/** Openings round single trunks (x, z, radius of the trunk), looked at on 25 December. Riva, land side at (-266,73): round, flush, earth and pale gravel. Račkoga, north-west side at (678,-191): round, a low ring of pale concrete with earth inside. Tesle at (-878,-496), wall side: a frame of small pale cobbles, earth in the middle. Sizes: our own choice */
export const OPEN = [
  { kind: 'gravel', R: 0.56, at: [[-269.28,62.92,0.25],[-264.84,65.48,0.24],[-260.18,68.07,0.25],[-255.46,70.54,0.27],[-251.61,68.81,0.25],[-250.52,73.3,0.23],[-247.17,71.16,0.18],[-244.88,76.37,0.25],[-240.82,74.59,0.22],[-238.78,79.64,0.26],[-235.41,77.66,0.25],[-232.88,82.75,0.27],[-229.2,81.12,0.25],[-227.08,86.09,0.23]] },
  { kind: 'ring', R: 0.62, at: [[637.303,-161.711,0.16],[643.881,-166.804,0.27],[650.398,-171.405,0.25],[665.125,-181.772,0.26],[678.064,-191.064,0.26],[698.29,-204.678,0.27],[705.145,-208.803,0.25],[712.13,-212.91,0.25],[718.806,-217.334,0.24]] },
  { kind: 'bed', R: 0.72, dx: -0.459, dz: 0.888, at: [[-879.74,-488.96,0.26],[-873.68,-500.04,0.25]] },
];
/** what a tree stands in where the ground draws it: null (the laid pit stays), 'grid' (a little earth is laid), 'earth', 'bed', 'round' (nothing is laid) */
export const pitAt = (x, z) => { for (const o of OPEN) for (const q of o.at) if (Math.hypot(q[0] - x, q[1] - z) < 0.5) return o.kind === 'bed' ? 'bed' : 'round'; if (PITS.at.some(q => Math.hypot(q[0] - x, q[1] - z) < 0.5)) return 'bed'; if (BEDS.at.some(q => Math.hypot(q[0] - x, q[1] - z) < 0.5)) return 'earth'; const r = stripNear(x, z, 0); return r && r.d > 0 && r.d < STRIP.width + 0.3 && (!r.S.side || r.S.side === r.right) ? r.S.code === 13 ? 'grid' : 'earth' : null; };

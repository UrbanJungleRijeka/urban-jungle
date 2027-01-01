# Third-party notices

## Map and terrain

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The source extract in `tools/source/osm.json` contains a subset of the original tags. The game derives road geometry, buildings and points of interest from it. Retain the on-screen attribution.

Houses missing from OpenStreetMap in the region around the centre come from [Microsoft Global ML Building Footprints](https://github.com/microsoft/globalmlbuildingfootprints), also under the Open Database License.

The terrain of the centre uses [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), with additional adjustments to street levels. Heights in the region are samples from the models of the Croatian State Geodetic Administration, [Državna geodetska uprava](https://geoportal.dgu.hr/). Roof and ground colours there were classified from satellite imagery, and `tools/expansion/observations.json` holds written notes made while looking at street-level photographs. No imagery is included. The redistribution rights for these heights, classes and notes are unverified. Consult the data providers for their terms.

## Art and sound

The people in free roam and their movements come from [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), in the three.js form of [rocketbox-threejs](https://github.com/ch-bas/rocketbox-threejs). MIT licence, Copyright (c) 2020 Microsoft; the text is in [LICENSE-ROCKETBOX.md](../public/data/LICENSE-ROCKETBOX.md).

The texture sources include [Poly Haven](https://polyhaven.com/) and [ambientCG](https://ambientcg.com/). See [the asset overview](../README.md#where-the-city-comes-from) for the other art, generated content and audio.

## Direct libraries and build tools

- [three 0.187.0](licenses/three-0.187.0.txt) (MIT)
- [n8ao 2.1.2](licenses/n8ao-2.1.2.txt) (CC0-1.0)
- [postprocessing 6.39.6](licenses/postprocessing-6.39.6.txt) (Zlib)
- [three-mesh-bvh 0.10.1](licenses/three-mesh-bvh-0.10.1.txt) (MIT)
- [3d-tiles-renderer 0.5.5](licenses/3d-tiles-renderer-0.5.5.txt) (Apache-2.0)
- [meshoptimizer 1.3.0](licenses/meshoptimizer-1.3.0.txt) (MIT)
- [@dgreenheck/ez-tree 1.1.0](licenses/ez-tree-1.1.0.txt) (MIT)

# Real heights of the 6 x 4.3 km around the map for src/world/env/terrain.js, from the survey tiles already in tools/source/dem (Terrain Tiles, Mapzen/AWS).
# python tools/bake_vista.py -> public/data/vista.bin: Int16 little endian, decimetres, NX x NZ, step 20 m, first sample at (X0, Z0)
import math, numpy as np
from pathlib import Path
from PIL import Image
from scipy import ndimage as nd
ROOT = Path(__file__).resolve().parent.parent; D = ROOT/'tools/source/dem'
LAT0, LON0, KX, KZ = 45.3275, 14.4425, 78396.42136446014, 111139.34967055712
n = 2**15; tx, ty = range(17695, 17702), range(11743, 11748)
A = np.block([[np.array(Image.open(D/f'{x}-{y}.png').convert('RGB')).astype(float)@np.array([256, 1, 1/256])-32768 for x in tx] for y in ty])
S = 20; lon = [tx[0]/n*360-180, (tx[-1]+1)/n*360-180]; la = lambda t: math.degrees(math.atan(math.sinh(math.pi*(1-2*t/n))))
x0, x1 = (lon[0]-LON0)*KX+12, (lon[1]-LON0)*KX-12; z0, z1 = -(la(ty[0])-LAT0)*KZ+12, -(la(ty[-1]+1)-LAT0)*KZ-12
X0, Z0 = math.ceil(x0/S)*S, math.ceil(z0/S)*S; NX, NZ = int((x1-X0)//S)+1, int((z1-Z0)//S)+1
A = nd.maximum_filter(nd.minimum_filter(nd.gaussian_filter(A, 2), 11), 11); A = nd.gaussian_filter(A, 2.5)  # take single roofs off the surface model
gx, gz = np.meshgrid(X0+np.arange(NX)*S, Z0+np.arange(NZ)*S); lr = np.radians(LAT0-gz/KZ)
H = nd.map_coordinates(A, [((1-np.arcsinh(np.tan(lr))/math.pi)/2*n-ty[0])*256-.5, ((LON0+gx/KX+180)/360*n-tx[0])*256-.5], order=1)
out = np.clip(H*10, -300, 32000).astype('<i2'); (ROOT/'public/data/vista.bin').write_bytes(out.tobytes())
print('X0,Z0,NX,NZ', X0, Z0, NX, NZ, 'min/max', H.min(), H.max(), out.nbytes)
v = np.clip(H/450, 0, 1); gy, gx2 = np.gradient(H, S); sh = np.clip(.6-gx2*.8-gy*.8, 0, 1)
import os; Image.fromarray((np.where(H < .6, .2, sh)*255).astype('uint8')).resize((NX*3, NZ*3)).save(os.environ.get('PREVIEW', 'nul') if os.environ.get('PREVIEW') else ROOT/'.shots/sea_dem.png')
for zz in (-2000, -1500, -1000, 0): print(zz, [round(H[int((zz-Z0)/S), i]) for i in range(0, NX, 20)])

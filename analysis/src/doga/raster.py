"""Read bounded COG windows, align bands, and export correctly georeferenced displays."""
from dataclasses import dataclass
from math import floor, ceil

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.features import geometry_mask
from rasterio.transform import from_origin, from_bounds
from rasterio.vrt import WarpedVRT
from rasterio.warp import transform_bounds, transform_geom, reproject
from PIL import Image
from affine import Affine

from .indices import reflectance, valid_land_mask, normalized_difference


@dataclass
class Grid:
    crs: str
    transform: object
    width: int
    height: int
    mask: np.ndarray


def aoi_geometry(bbox):
    w, s, e, n = bbox
    # Densify before transforming the geographic rectangle to projected CRS.
    points = ([[x, s] for x in np.linspace(w, e, 21)] +
              [[e, y] for y in np.linspace(s, n, 21)[1:]] +
              [[x, n] for x in np.linspace(e, w, 21)[1:]] +
              [[w, y] for y in np.linspace(n, s, 21)[1:]])
    return {'type': 'Polygon', 'coordinates': [points]}


def make_grid(config):
    res = config['resolutionM']
    left, bottom, right, top = transform_bounds('EPSG:4326', config['crs'], *config['bbox'])
    left, bottom, right, top = floor(left/res)*res, floor(bottom/res)*res, ceil(right/res)*res, ceil(top/res)*res
    width, height = round((right-left)/res), round((top-bottom)/res)
    transform = from_origin(left, top, res, res)
    polygon = transform_geom('EPSG:4326', config['crs'], aoi_geometry(config['bbox']))
    mask = geometry_mask([polygon], (height, width), transform, invert=True)
    return Grid(config['crs'], transform, width, height, mask)


def read_band(asset, grid, categorical=False):
    with rasterio.open(asset['href']) as src:
        if src.crs is None or src.nodata is None:
            raise ValueError('CRS veya NoData eksik: güvenli analiz durduruldu.')
        # Every band/date gets the exact same destination affine and shape.
        with WarpedVRT(src, crs=grid.crs, transform=grid.transform, width=grid.width,
                       height=grid.height, resampling=Resampling.nearest if categorical else Resampling.average,
                       nodata=0, src_nodata=src.nodata, dtype='uint8' if categorical else 'float32') as vrt:
            return vrt.read(1)


def read_scene(item, grid):
    assets = item['assets']
    halo = 3
    expanded = Grid(grid.crs, grid.transform @ Affine.translation(-halo, -halo),
                    grid.width + 2*halo, grid.height + 2*halo, grid.mask)
    scl = read_band(assets['scl'], expanded, categorical=True)
    scl_inner = scl[halo:-halo, halo:-halo]
    valid = grid.mask & valid_land_mask(scl, halo)[halo:-halo, halo:-halo]
    bands = {}
    for key in ['red', 'green', 'blue', 'nir', 'nir08', 'swir22']:
        print(f"  {item['id']} / {key}", flush=True)
        bands[key] = reflectance(read_band(assets[key], grid), assets[key])
        valid &= np.isfinite(bands[key])
        if key in ['red', 'nir', 'nir08', 'swir22']:
            valid &= bands[key] >= 0
    ndvi = normalized_difference(bands['nir'], bands['red'])
    nbr = normalized_difference(bands['nir08'], bands['swir22'])
    valid &= np.isfinite(ndvi) & np.isfinite(nbr)
    ndvi[~valid], nbr[~valid] = np.nan, np.nan
    # Visual composites (RGB and SWIR false color) preserve real measured pixels
    # (including water, beaches, urban areas, and visible clouds) without artificial
    # circular cloud-mask cutouts or rotated grid.mask edge notches.
    # Only genuine sensor NoData (SCL 0) and saturated/defective (SCL 1) are masked.
    # Analysis statistics remain strictly restricted to SCL 4/5 + 60 m cloud buffer.
    visual_valid = ~np.isin(scl_inner, [0, 1])
    rgb = np.stack([bands[k] for k in ['red', 'green', 'blue']])
    rgb_valid = visual_valid & np.all(np.isfinite(rgb), axis=0)
    rgb[:, ~rgb_valid] = np.nan
    swir = np.stack([bands[k] for k in ['swir22', 'nir08', 'red']])
    swir_valid = visual_valid & np.all(np.isfinite(swir), axis=0)
    swir[:, ~swir_valid] = np.nan
    return {'ndvi': ndvi, 'nbr': nbr, 'rgb': rgb, 'swir': swir, 'valid': valid}


def write_geotiff(path, arrays, grid, descriptions):
    arrays = np.asarray(arrays, dtype=np.float32)
    with rasterio.open(path, 'w', driver='GTiff', width=grid.width, height=grid.height,
        count=len(arrays), crs=grid.crs, transform=grid.transform, dtype='float32',
        nodata=-9999, compress='deflate', tiled=True) as dst:
        dst.write(np.where(np.isfinite(arrays), arrays, -9999))
        for band, description in enumerate(descriptions, 1):
            dst.set_band_description(band, description)


def display_array(array, grid, bbox, resampling=Resampling.nearest):
    """Shared Web Mercator grid; image-source geographic corners match the map."""
    display_bounds = transform_bounds('EPSG:4326', 'EPSG:3857', *bbox)
    height, width = grid.height, grid.width
    transform = from_bounds(*display_bounds, width, height)
    output = np.full((height, width), np.nan, dtype=np.float32)
    reproject(array, output, src_transform=grid.transform, src_crs=grid.crs,
              dst_transform=transform, dst_crs='EPSG:3857', src_nodata=np.nan,
              dst_nodata=np.nan, resampling=resampling)
    return output


def write_rgb(path, array, grid, bbox, max_reflectance=0.30, gamma=1.8):
    display = np.stack([display_array(a, grid, bbox, resampling=Resampling.bilinear) for a in array])
    valid = np.all(np.isfinite(display), axis=0)
    # Identical fixed reflectance stretch and gamma for both dates.
    rgb = np.nan_to_num(np.clip(display / max_reflectance, 0, 1)) ** (1/gamma)
    rgba = np.dstack([(rgb.transpose(1, 2, 0) * 255).astype('uint8'), valid.astype('uint8')*255])
    Image.fromarray(rgba).save(path)


def write_swir(path, array, grid, bbox):
    """Copernicus-style False Color SWIR (B12, B8A, B04) highlighting burn scars and moisture."""
    write_rgb(path, array, grid, bbox, max_reflectance=0.45, gamma=1.7)


def write_index(path, array, grid, bbox, kind):
    a = display_array(array, grid, bbox, resampling=Resampling.nearest)
    if kind == 'dnbr':
        positions = [-0.5, 0, 1.0]
        colors = [[40,100,150], [242,235,215], [183,71,37]]
    elif kind == 'delta':
        # Diverging [-0.5, +0.5] range keeps both major fire drops and short-term shifts legible.
        positions = [-0.5, 0, 0.5]
        colors = [[183,71,37], [242,235,215], [26,120,94]]
    elif kind == 'nbr':
        positions = [-0.4, 0.0, 0.25, 0.55, 1.0]
        colors = [[166,77,46], [230,218,195], [174,198,154], [64,132,96], [20,78,56]]
    else:
        positions = [-0.2, 0.0, 0.2, 0.45, 0.75, 1.0]
        colors = [[138,118,98], [216,204,179], [229,224,186], [142,184,121], [46,125,75], [18,74,47]]
    channels = [np.interp(np.nan_to_num(a), positions, np.array(colors)[:,i]).astype('uint8') for i in range(3)]
    Image.fromarray(np.dstack(channels + [(np.isfinite(a)*255).astype('uint8')])).save(path)

#!/usr/bin/env python3
"""Bake a JSON voxel recipe into a glTF binary asset."""

import argparse
import json
import math
import re
import struct
from collections import defaultdict
from itertools import product
from pathlib import Path
from tempfile import NamedTemporaryFile


MAX_CELLS = 2_000_000
AXES = (0, 1, 2)


def record(value, fields, name):
    if not isinstance(value, dict) or value.keys() - fields:
        raise ValueError(f"{name} has unknown fields or is not an object")
    return value


def vector(value, name, *, positive=False):
    if not isinstance(value, list) or len(value) != 3 or any(
        type(number) not in (int, float)
        or not -100 <= number <= 100
        or (positive and number <= 0)
        for number in value
    ):
        raise ValueError(f"{name} requires three bounded finite coordinates")
    return value


def linear_color(value):
    if not isinstance(value, str) or not re.fullmatch(r"#[\da-fA-F]{6}", value, re.ASCII):
        raise ValueError("material colors must use #RRGGBB")
    srgb = [int(value[index:index + 2], 16) / 255 for index in (1, 3, 5)]
    return [
        channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4
        for channel in srgb
    ]


def palette(recipe):
    materials = recipe.get("materials")
    if not isinstance(materials, dict) or not 1 <= len(materials) <= 255:
        raise ValueError("materials requires one to 255 named entries")
    result = []
    for name, definition in materials.items():
        record(definition, {"color", "emissive"}, f"material {name}")
        entry = {
            "name": name,
            "pbrMetallicRoughness": {
                "baseColorFactor": [*linear_color(definition.get("color")), 1],
                "metallicFactor": 0,
                "roughnessFactor": 0.78,
            },
        }
        if "emissive" in definition:
            entry["emissiveFactor"] = linear_color(definition["emissive"])
        result.append(entry)
    return result


def inside(shape, radius, half, x, y, z):
    if shape == "ellipsoid":
        return (x / half[0]) ** 2 + (y / half[1]) ** 2 + (z / half[2]) ** 2 <= 1
    return (
        max(0., x - half[0] + radius) ** 2
        + max(0., y - half[1] + radius) ** 2
        + max(0., z - half[2] + radius) ** 2
    ) <= radius ** 2


def paint(cells, dimensions, origin, resolution, operation, material_ids):
    record(operation, {"shape", "center", "size", "radius", "material"}, "operation")
    shape = operation.get("shape")
    if shape not in ("box", "ellipsoid") or ("radius" in operation and shape != "box"):
        raise ValueError("shape must be box or ellipsoid; only box has a radius")
    center = vector(operation.get("center"), "center")
    half = [size / 2 for size in vector(operation.get("size"), "shape size", positive=True)]
    radius = operation.get("radius", 0)
    if type(radius) not in (int, float) or not 0 <= radius <= min(half):
        raise ValueError("box radius must fit within the box")
    if "material" not in operation:
        raise ValueError("material must be a palette name or null to erase")
    material = operation["material"]
    if material is not None and (not isinstance(material, str) or material not in material_ids):
        raise ValueError(f"unknown material {material!r}")
    value = 0 if material is None else material_ids[material]
    axes = []
    for length, base, middle, extent in zip(dimensions, origin, center, half):
        low = max(0, math.ceil((middle - extent - base) * resolution - 0.5 - 1e-9))
        high = min(length, math.floor((middle + extent - base) * resolution - 0.5 + 1e-9) + 1)
        axes.append([
            (index, abs(base + (index + 0.5) / resolution - middle))
            for index in range(low, high)
        ])
    width, height, _ = dimensions
    for (z, dz), (y, dy) in product(axes[2], axes[1]):
        row = (z * height + y) * width
        if shape == "box" and radius == 0 and axes[0]:
            start, end = axes[0][0][0], axes[0][-1][0] + 1
            cells[row + start:row + end] = bytes([value]) * (end - start)
            continue
        for x, dx in axes[0]:
            if inside(shape, radius, half, dx, dy, dz):
                cells[row + x] = value


def rectangles(mask, width, height):
    for y in range(height):
        for x in range(width):
            start = y * width + x
            color = mask[start]
            if not color:
                continue
            w = 1
            while x + w < width and mask[start + w] == color:
                w += 1
            row = mask[start:start + w]
            h = 1
            while y + h < height:
                offset = start + h * width
                if mask[offset:offset + w] != row:
                    break
                h += 1
            empty = bytes(w)
            for offset in range(start, start + h * width, width):
                mask[offset:offset + w] = empty
            yield color, x, y, w, h


def surfaces(cells, dimensions, origin, resolution):
    geometry = defaultdict(list)
    stride = (1, dimensions[0], dimensions[0] * dimensions[1])
    for axis, direction in product(AXES, (-1, 1)):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        width, height = dimensions[u], dimensions[v]
        normal = tuple(direction if component == axis else 0 for component in AXES)
        for depth in range(dimensions[axis]):
            base = depth * stride[axis]
            neighbor = depth + direction
            offset = direction * stride[axis]
            has_neighbor = 0 <= neighbor < dimensions[axis]
            mask = bytearray(width * height)
            for y in range(height):
                row = base + y * stride[v]
                for x in range(width):
                    index = row + x * stride[u]
                    if cells[index] and (not has_neighbor or not cells[index + offset]):
                        mask[y * width + x] = cells[index]
            for color, x, y, w, h in rectangles(mask, width, height):
                corners = ((x, y), (x + w, y), (x + w, y + h), (x, y + h))
                if direction < 0:
                    corners = corners[::-1]
                vertices = []
                for a, b in corners:
                    corner = [0, 0, 0]
                    corner[axis] = depth + (direction > 0)
                    corner[u], corner[v] = a, b
                    vertices.append(tuple(origin[i] + corner[i] / resolution for i in AXES))
                geometry[color].append((vertices, normal))
    return geometry


def encode_glb(geometry, materials):
    data = bytearray()
    views, accessors, primitives = [], [], []
    batches = defaultdict(list)
    for material_id, quads in sorted(geometry.items()):
        material = materials[material_id - 1]
        emission = tuple(material.get("emissiveFactor", (0, 0, 0)))
        pigment = struct.pack("<3f", *material["pbrMetallicRoughness"]["baseColorFactor"][:3])
        batches[emission].extend((corners, normal, pigment) for corners, normal in quads)
    render_materials = []

    def store(values, component_type, count, kind, bounds=None):
        index = len(views)
        views.append({"buffer": 0, "byteOffset": len(data), "byteLength": len(values)})
        data.extend(values)
        accessor = {"bufferView": index, "componentType": component_type, "count": count, "type": kind}
        if bounds:
            accessor.update({"min": bounds[0], "max": bounds[1]})
        accessors.append(accessor)
        return index

    for emission, quads in batches.items():
        material = {"pbrMetallicRoughness": {"metallicFactor": 0, "roughnessFactor": 0.78}}
        if any(emission):
            material["emissiveFactor"] = emission
        render_materials.append(material)
        positions, normals, colors, indices = bytearray(), bytearray(), bytearray(), bytearray()
        low, high = [math.inf] * 3, [-math.inf] * 3
        for index, (corners, normal, pigment) in enumerate(quads):
            for corner in corners:
                positions.extend(struct.pack("<3f", *corner))
                normals.extend(struct.pack("<3f", *normal))
                colors.extend(pigment)
                for axis, coordinate in enumerate(struct.unpack("<3f", positions[-12:])):
                    low[axis] = min(low[axis], coordinate)
                    high[axis] = max(high[axis], coordinate)
            first = 4 * index
            indices.extend(struct.pack("<6I", first, first + 1, first + 2, first, first + 2, first + 3))
        primitives.append({
            "material": len(render_materials) - 1,
            "attributes": {
                "POSITION": store(positions, 5126, 4 * len(quads), "VEC3", (low, high)),
                "NORMAL": store(normals, 5126, 4 * len(quads), "VEC3"),
                "COLOR_0": store(colors, 5126, 4 * len(quads), "VEC3"),
            },
            "indices": store(indices, 5125, 6 * len(quads), "SCALAR"),
        })
    manifest = {
        "asset": {"version": "2.0", "generator": "Tilekit"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": primitives}],
        "materials": render_materials,
        "buffers": [{"byteLength": len(data)}],
        "bufferViews": views,
        "accessors": accessors,
    }
    metadata = json.dumps(manifest, separators=(",", ":")).encode()
    metadata += b" " * (-len(metadata) % 4)
    return (
        struct.pack("<4sII", b"glTF", 2, 28 + len(metadata) + len(data))
        + struct.pack("<I4s", len(metadata), b"JSON")
        + metadata
        + struct.pack("<I4s", len(data), b"BIN\x00")
        + data
    )


def bake(recipe, resolution):
    record(recipe, {"size", "resolution", "materials", "operations"}, "recipe")
    if resolution is None:
        resolution = recipe.get("resolution", 64)
    if type(resolution) is not int or not 8 <= resolution <= 128:
        raise ValueError("resolution must be an integer from 8 to 128")
    size = vector(recipe.get("size"), "size", positive=True)
    dimensions = [math.ceil(value * resolution) for value in size]
    if math.prod(dimensions) > MAX_CELLS:
        raise ValueError(f"recipe exceeds {MAX_CELLS:,} voxels at resolution {resolution}")
    operations = recipe.get("operations")
    if not isinstance(operations, list) or not 1 <= len(operations) <= 256:
        raise ValueError("operations requires one to 256 shapes")
    materials = palette(recipe)
    material_ids = {material["name"]: index for index, material in enumerate(materials, 1)}
    cells = bytearray(math.prod(dimensions))
    origin = (-size[0] / 2, 0, -size[2] / 2)
    for operation in operations:
        paint(cells, dimensions, origin, resolution, operation, material_ids)
    geometry = surfaces(cells, dimensions, origin, resolution)
    if not geometry:
        raise ValueError("recipe leaves no solid voxels")
    return encode_glb(geometry, materials), 2 * sum(map(len, geometry.values()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recipe", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--resolution", type=int, help="override the recipe resolution (default: 64)")
    args = parser.parse_args()
    if args.output.suffix != ".glb":
        parser.error("output must have a .glb extension")
    temporary = None
    try:
        recipe = json.loads(args.recipe.read_text(encoding="utf-8"))
        output, triangles = bake(recipe, args.resolution)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=args.output.parent, delete=False) as file:
            temporary = Path(file.name)
            file.write(output)
        temporary.replace(args.output)
    except (ValueError, OSError) as error:
        parser.error(str(error))
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)
    print(f"{args.output}: {triangles:,} triangles, {len(output):,} bytes")


if __name__ == "__main__":
    main()

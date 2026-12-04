//! Piecewise warp surface (triangles, mirrored triangles or bilinear cells) with Cubism's virtual
//! outer grid (`sample-warp-grid.ts`).
use super::Layout;
use crate::geometry::Vec2;
use poffo_format::document::{DeformerInterpolation, DeformerShape};

/// How far the virtual outer grid extends past each edge, in grid widths.
const EXTENSION: f64 = 2.0;
// Keep the optional padded copy within 1 MiB per deformer and frame.
const MAX_PREPARED_GRID_POINTS: usize = (1024 * 1024) / std::mem::size_of::<Vec2>();

fn virtual_corner([a, b, c, d]: [Vec2; 4], x: f64, y: f64) -> Vec2 {
    let axis = |a: f64, b: f64, c: f64, d: f64| {
        (a + b + c + d) / 4.0
            + (x - 0.5) * (b + d - a - c) / 2.0
            + (y - 0.5) * (c + d - a - b) / 2.0
    };
    Vec2::new(axis(a.x, b.x, c.x, d.x), axis(a.y, b.y, c.y, d.y))
}

/// Parent-mapped corners plus the virtual border shared by every vertex in this warp.
pub(super) struct PreparedGrid {
    points: Vec<Vec2>,
    stride: usize,
}

impl PreparedGrid {
    pub(super) fn new(shape: &DeformerShape, points: &[Vec2]) -> Option<Self> {
        if shape.columns == 0 || shape.rows == 0 {
            return None;
        }
        let width = (shape.columns as usize).checked_add(1)?;
        let height = (shape.rows as usize).checked_add(1)?;
        if points.len() != width.checked_mul(height)? {
            return None;
        }
        let stride = width.checked_add(2)?;
        let row_count = height.checked_add(2)?;
        let capacity = stride.checked_mul(row_count)?;
        if capacity > MAX_PREPARED_GRID_POINTS {
            return None;
        }
        let mut padded = Vec::with_capacity(capacity);
        let outer = [
            points[0],
            points[width - 1],
            points[points.len() - width],
            points[points.len() - 1],
        ];
        let border_position = |index: usize, count: usize| match index {
            0 => -EXTENSION,
            last if last == count + 1 => 1.0 + EXTENSION,
            inside => (inside - 1) as f64 / (count - 1) as f64,
        };
        for row in 0..row_count {
            let y = border_position(row, height);
            let border = |column| virtual_corner(outer, border_position(column, width), y);
            if row == 0 || row == row_count - 1 {
                padded.extend((0..stride).map(border));
            } else {
                padded.push(border(0));
                padded.extend_from_slice(&points[(row - 1) * width..row * width]);
                padded.push(border(stride - 1));
            }
        }
        Some(Self {
            points: padded,
            stride,
        })
    }

    pub(super) fn sample(
        &self,
        shape: &DeformerShape,
        point: Vec2,
        interpolation: DeformerInterpolation,
    ) -> Vec2 {
        let (column, x) = padded_interval(
            (point.x - shape.bounds.x) / shape.bounds.width,
            shape.columns,
        );
        let (row, y) =
            padded_interval((point.y - shape.bounds.y) / shape.bounds.height, shape.rows);
        let first = row * self.stride + column;
        let indices = [
            first,
            first + 1,
            first + self.stride,
            first + self.stride + 1,
        ];
        interpolate_points(interpolation, x, y, |corner| self.points[indices[corner]])
    }
}

#[inline]
fn padded_interval(value: f64, divisions: u32) -> (usize, f64) {
    if value < 0.0 {
        return (0, (value + EXTENSION) / EXTENSION);
    }
    if value > 1.0 {
        return (divisions as usize + 1, (value - 1.0) / EXTENSION);
    }
    let position = value * f64::from(divisions);
    let index = position.floor().min(f64::from(divisions) - 1.0);
    (index as usize + 1, position - index)
}

/// The cell edges around `value` (normalized grid progress) and the progress inside the cell.
fn interval(value: f64, divisions: u32) -> (f64, f64, f64) {
    if value < 0.0 {
        return (-EXTENSION, 0.0, (value + EXTENSION) / EXTENSION);
    }
    if value > 1.0 {
        return (1.0, 1.0 + EXTENSION, (value - 1.0) / EXTENSION);
    }
    let index = (value * f64::from(divisions))
        .floor()
        .min(f64::from(divisions) - 1.0);
    (
        index / f64::from(divisions),
        (index + 1.0) / f64::from(divisions),
        value * f64::from(divisions) - index,
    )
}

/// Evaluate both coordinates through one cell and diagonal selection.
/// Resolve only the corners that contribute to the sample, as each read can reach a parent.
#[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
#[inline(always)]
fn interpolate_points(
    interpolation: DeformerInterpolation,
    x: f64,
    y: f64,
    at: impl Fn(usize) -> Vec2,
) -> Vec2 {
    match interpolation {
        DeformerInterpolation::Bilinear => {
            let [a, b, c, d] = [at(0), at(1), at(2), at(3)];
            a * (1.0 - x) * (1.0 - y) + b * x * (1.0 - y) + c * (1.0 - x) * y + d * x * y
        }
        DeformerInterpolation::Triangles if x + y <= 1.0 => {
            let [a, b, c] = [at(0), at(1), at(2)];
            a + (b - a) * x + (c - a) * y
        }
        DeformerInterpolation::Triangles => {
            let [b, c, d] = [at(1), at(2), at(3)];
            d + (c - d) * (1.0 - x) + (b - d) * (1.0 - y)
        }
        DeformerInterpolation::TrianglesMirrored if x >= y => {
            let [a, b, d] = [at(0), at(1), at(3)];
            a + (b - a) * x + (d - b) * y
        }
        DeformerInterpolation::TrianglesMirrored => {
            let [a, c, d] = [at(0), at(2), at(3)];
            a + (d - c) * x + (c - a) * y
        }
    }
}

/// One f64 lane per axis, preserving the scalar evaluation order and corner selection.
#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
#[inline(always)]
fn interpolate_points(
    interpolation: DeformerInterpolation,
    x: f64,
    y: f64,
    at: impl Fn(usize) -> Vec2,
) -> Vec2 {
    use core::arch::wasm32::{
        f64x2, f64x2_add, f64x2_extract_lane, f64x2_mul, f64x2_splat, f64x2_sub,
    };

    let load = |corner| {
        let v = at(corner);
        f64x2(v.x, v.y)
    };
    let scale = |value, factor| f64x2_mul(value, f64x2_splat(factor));
    let sum = |anchor, first, second| f64x2_add(f64x2_add(anchor, first), second);
    let sampled = match interpolation {
        DeformerInterpolation::Bilinear => {
            let [a, b, c, d] = [load(0), load(1), load(2), load(3)];
            let left = 1.0 - x;
            let top = 1.0 - y;
            let first = f64x2_add(scale(scale(a, left), top), scale(scale(b, x), top));
            sum(first, scale(scale(c, left), y), scale(scale(d, x), y))
        }
        DeformerInterpolation::Triangles if x + y <= 1.0 => {
            let [a, b, c] = [load(0), load(1), load(2)];
            sum(a, scale(f64x2_sub(b, a), x), scale(f64x2_sub(c, a), y))
        }
        DeformerInterpolation::Triangles => {
            let [b, c, d] = [load(1), load(2), load(3)];
            sum(
                d,
                scale(f64x2_sub(c, d), 1.0 - x),
                scale(f64x2_sub(b, d), 1.0 - y),
            )
        }
        DeformerInterpolation::TrianglesMirrored if x >= y => {
            let [a, b, d] = [load(0), load(1), load(3)];
            sum(a, scale(f64x2_sub(b, a), x), scale(f64x2_sub(d, b), y))
        }
        DeformerInterpolation::TrianglesMirrored => {
            let [a, c, d] = [load(0), load(2), load(3)];
            sum(a, scale(f64x2_sub(d, c), x), scale(f64x2_sub(c, a), y))
        }
    };
    Vec2::new(
        f64x2_extract_lane::<0>(sampled),
        f64x2_extract_lane::<1>(sampled),
    )
}

/// `sampleWarpGrid`; callers ensure the layout has an interpolation.
pub(super) fn sample(
    layout: &Layout<'_>,
    point: Vec2,
    interpolation: DeformerInterpolation,
) -> Vec2 {
    sample_coordinates(layout.shape, point, interpolation, |index| {
        layout.control_points.get(index).copied().unwrap_or(0.0)
    })
}

/// Sample each needed corner once, retaining the scalar operation order within each axis.
pub(super) fn sample_points(
    shape: &poffo_format::document::DeformerShape,
    point: Vec2,
    interpolation: DeformerInterpolation,
    at: impl Fn(usize) -> Vec2,
) -> Vec2 {
    let horizontal = (point.x - shape.bounds.x) / shape.bounds.width;
    let vertical = (point.y - shape.bounds.y) / shape.bounds.height;
    let columns = shape.columns as usize;
    let rows = shape.rows as usize;
    if columns > 0
        && rows > 0
        && (0.0..=1.0).contains(&horizontal)
        && (0.0..=1.0).contains(&vertical)
    {
        // Keep integer cell identities instead of dividing grid indices into normalized
        // corner coordinates and multiplying/rounding them back into the same indices.
        let column_position = horizontal * f64::from(shape.columns);
        let row_position = vertical * f64::from(shape.rows);
        let column = column_position.floor().min(f64::from(shape.columns) - 1.0);
        let row = row_position.floor().min(f64::from(shape.rows) - 1.0);
        let first = row as usize * (columns + 1) + column as usize;
        let x = column_position - column;
        let y = row_position - row;
        let indices = [first, first + 1, first + columns + 1, first + columns + 2];
        return interpolate_points(interpolation, x, y, |corner| at(indices[corner]));
    }
    let (left, right, x) = interval(horizontal, shape.columns);
    let (top, bottom, y) = interval(vertical, shape.rows);
    let indices = [
        0,
        columns,
        rows * (columns + 1),
        (rows + 1) * (columns + 1) - 1,
    ];
    // Every fallback cell contains an exterior corner. All exterior values use these
    // same four source points; retain them once for both axes and every virtual corner.
    let outer = [
        at(indices[0]),
        at(indices[1]),
        at(indices[2]),
        at(indices[3]),
    ];
    let corner = |x: f64, y: f64| {
        if (0.0..=1.0).contains(&x) && (0.0..=1.0).contains(&y) {
            let index = (y * rows as f64).round() as usize * (columns + 1)
                + (x * columns as f64).round() as usize;
            return indices
                .iter()
                .position(|&source| source == index)
                .map_or_else(|| at(index), |source| outer[source]);
        }
        virtual_corner(outer, x, y)
    };
    interpolate_points(interpolation, x, y, |index| {
        let (x, y) = [(left, top), (right, top), (left, bottom), (right, bottom)][index];
        corner(x, y)
    })
}

pub(super) fn sample_coordinates(
    shape: &poffo_format::document::DeformerShape,
    point: Vec2,
    interpolation: DeformerInterpolation,
    at: impl Fn(usize) -> f64,
) -> Vec2 {
    sample_points(shape, point, interpolation, |index| {
        Vec2::new(at(index * 2), at(index * 2 + 1))
    })
}

#[cfg(test)]
mod tests;

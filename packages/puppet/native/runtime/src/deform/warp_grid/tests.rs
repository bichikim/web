use super::*;

/// Scalar reference for the paired coordinate calculations.
fn interpolate(
    interpolation: DeformerInterpolation,
    [top_left, top_right, bottom_left, bottom_right]: [f64; 4],
    x: f64,
    y: f64,
) -> f64 {
    match interpolation {
        DeformerInterpolation::Bilinear => {
            top_left * (1.0 - x) * (1.0 - y)
                + top_right * x * (1.0 - y)
                + bottom_left * (1.0 - x) * y
                + bottom_right * x * y
        }
        // Split along the top-left to bottom-right diagonal.
        DeformerInterpolation::TrianglesMirrored => {
            if x >= y {
                top_left + (top_right - top_left) * x + (bottom_right - top_right) * y
            } else {
                top_left + (bottom_right - bottom_left) * x + (bottom_left - top_left) * y
            }
        }
        // Split along the top-right to bottom-left diagonal.
        DeformerInterpolation::Triangles => {
            if x + y <= 1.0 {
                top_left + (top_right - top_left) * x + (bottom_left - top_left) * y
            } else {
                bottom_right
                    + (bottom_left - bottom_right) * (1.0 - x)
                    + (top_right - bottom_right) * (1.0 - y)
            }
        }
    }
}

#[test]
fn uses_original_sampling_for_a_large_thin_grid() {
    let shape: DeformerShape = serde_json::from_value(serde_json::json!({
        "bounds":{"x":0,"y":0,"width":1,"height":1},
        "columns":1,"rows":262_143,"controlPoints":[]
    }))
    .unwrap();
    let mapped = vec![Vec2::ZERO; 2 * (shape.rows as usize + 1)];
    assert!(PreparedGrid::new(&shape, &mapped).is_none());
}

#[test]
fn triangular_cells_sample_only_the_three_used_corners() {
    let shape = serde_json::from_value(serde_json::json!({
        "bounds":{"x":0,"y":0,"width":1,"height":1},
        "columns":2,"rows":2,"controlPoints":(0..18).map(|i|i as f64*0.13).collect::<Vec<_>>()
    }))
    .unwrap();
    for interpolation in [
        DeformerInterpolation::Triangles,
        DeformerInterpolation::TrianglesMirrored,
    ] {
        for point in [Vec2::new(0.1, 0.2), Vec2::new(0.4, 0.3)] {
            let calls = std::cell::Cell::new(0);
            let actual = sample_points(&shape, point, interpolation, |index| {
                calls.set(calls.get() + 1);
                Vec2::new(
                    shape.control_points[index * 2],
                    shape.control_points[index * 2 + 1],
                )
            });
            let expected = reference_sample(&shape, point, interpolation, |index| {
                shape.control_points[index]
            });
            assert_eq!(
                [actual.x.to_bits(), actual.y.to_bits()],
                [expected.x.to_bits(), expected.y.to_bits()]
            );
            assert_eq!(calls.get(), 3);
        }
    }
}

#[test]
fn outer_grid_reuses_its_four_source_corners_for_virtual_cells() {
    let shape = serde_json::from_value(serde_json::json!({
        "bounds":{"x":0,"y":0,"width":1,"height":1},
        "columns":2,"rows":2,"controlPoints":(0..18).map(|i|i as f64*0.13).collect::<Vec<_>>()
    }))
    .unwrap();
    let point = Vec2::new(-0.3, -0.4);
    for interpolation in [
        DeformerInterpolation::Bilinear,
        DeformerInterpolation::Triangles,
        DeformerInterpolation::TrianglesMirrored,
    ] {
        let calls = std::cell::Cell::new(0);
        let actual = sample_points(&shape, point, interpolation, |index| {
            calls.set(calls.get() + 1);
            Vec2::new(
                shape.control_points[index * 2],
                shape.control_points[index * 2 + 1],
            )
        });
        let expected = reference_sample(&shape, point, interpolation, |index| {
            shape.control_points[index]
        });
        assert_eq!(
            [actual.x.to_bits(), actual.y.to_bits()],
            [expected.x.to_bits(), expected.y.to_bits()]
        );
        assert_eq!(calls.get(), 4);
    }
}

#[test]
fn prepared_grid_matches_the_scalar_surface_across_edges_and_all_diagonals() {
    let shape: DeformerShape = serde_json::from_value(serde_json::json!({
        "bounds":{"x":-2,"y":7,"width":5,"height":3},
        "columns":3,"rows":2,"controlPoints":(0..24).map(|i| (i as f64 - 9.0) * 0.13).collect::<Vec<_>>()
    }))
    .unwrap();
    let corners = (0..12)
        .map(|index| {
            Vec2::new(
                shape.control_points[index * 2],
                shape.control_points[index * 2 + 1],
            )
        })
        .collect::<Vec<_>>();
    let grid = PreparedGrid::new(&shape, &corners).unwrap();
    for interpolation in [
        DeformerInterpolation::Bilinear,
        DeformerInterpolation::Triangles,
        DeformerInterpolation::TrianglesMirrored,
    ] {
        for x in [-14.0, -2.1, -2.0, -0.5, 0.7, 3.0, 3.1, 18.0] {
            for y in [0.0, 6.99, 7.0, 7.2, 8.5, 10.0, 10.1, 16.0] {
                let point = Vec2::new(x, y);
                let expected = reference_sample(&shape, point, interpolation, |index| {
                    shape.control_points[index]
                });
                let actual = grid.sample(&shape, point, interpolation);
                assert_eq!(
                    [actual.x.to_bits(), actual.y.to_bits()],
                    [expected.x.to_bits(), expected.y.to_bits()],
                    "point {point:?} with {interpolation:?}"
                );
            }
        }
    }
}

fn reference_sample(
    shape: &poffo_format::document::DeformerShape,
    point: Vec2,
    interpolation: DeformerInterpolation,
    at: impl Fn(usize) -> f64,
) -> Vec2 {
    let (left, right, x) = interval(
        (point.x - shape.bounds.x) / shape.bounds.width,
        shape.columns,
    );
    let (top, bottom, y) = interval((point.y - shape.bounds.y) / shape.bounds.height, shape.rows);
    let columns = shape.columns as usize;
    let rows = shape.rows as usize;
    let coordinate = |x: f64, y: f64, axis: usize| {
        if (0.0..=1.0).contains(&x) && (0.0..=1.0).contains(&y) {
            return at(((y * rows as f64).round() as usize * (columns + 1)
                + (x * columns as f64).round() as usize)
                * 2
                + axis);
        }
        // Outside the grid: the plane through the four corners' average and edge slopes.
        let a = at(axis);
        let b = at(columns * 2 + axis);
        let c = at(rows * (columns + 1) * 2 + axis);
        let d = at(((rows + 1) * (columns + 1) - 1) * 2 + axis);
        (a + b + c + d) / 4.0
            + (x - 0.5) * (b + d - a - c) / 2.0
            + (y - 0.5) * (c + d - a - b) / 2.0
    };
    let axis = |axis: usize| {
        let corners = [
            coordinate(left, top, axis),
            coordinate(right, top, axis),
            coordinate(left, bottom, axis),
            coordinate(right, bottom, axis),
        ];
        interpolate(interpolation, corners, x, y)
    };
    Vec2::new(axis(0), axis(1))
}

const CORNERS: [f64; 4] = [0.0, 1.0, 2.0, 7.0];

#[test]
fn paired_corner_sampling_keeps_every_scalar_bit_at_grid_edges_and_outside() {
    let shape: poffo_format::document::DeformerShape = serde_json::from_value(serde_json::json!({"bounds":{"x":0,"y":0,"width":1,"height":1},"columns":3,"rows":2,"controlPoints":(0..24).map(|i| f64::from(i)*0.13).collect::<Vec<_>>()})).unwrap();
    for interpolation in [
        DeformerInterpolation::Bilinear,
        DeformerInterpolation::Triangles,
        DeformerInterpolation::TrianglesMirrored,
    ] {
        for x in [-2.3, -0.0, 0.13, 0.5, 1.0, 1.9] {
            for y in [-1.7, 0.0, 0.25, 0.79, 1.0, 2.1] {
                let at = |i| shape.control_points[i];
                let point = Vec2::new(x, y);
                let expected = reference_sample(&shape, point, interpolation, at);
                let actual = sample_coordinates(&shape, point, interpolation, at);
                assert_eq!(
                    [actual.x.to_bits(), actual.y.to_bits()],
                    [expected.x.to_bits(), expected.y.to_bits()]
                );
            }
        }
    }
    let calls = std::cell::Cell::new(0);
    sample_points(
        &shape,
        Vec2::new(0.13, 0.25),
        DeformerInterpolation::Bilinear,
        |i| {
            calls.set(calls.get() + 1);
            Vec2::new(shape.control_points[i * 2], shape.control_points[i * 2 + 1])
        },
    );
    assert_eq!(calls.get(), 4);
}

#[test]
fn direct_cell_sampling_keeps_scalar_bits_across_grid_sizes_and_boundaries() {
    for (columns, rows) in [(1, 1), (2, 3), (7, 5), (31, 17), (0, 2), (2, 0)] {
        let mut shape: poffo_format::document::DeformerShape =
            serde_json::from_value(serde_json::json!({
                "bounds":{"x":-0.37,"y":1.23,"width":1.79,"height":0.63},
                "columns":columns,"rows":rows,
                "controlPoints":(0..(columns+1)*(rows+1)*2)
                    .map(|i| (f64::from(i)*0.173).sin()).collect::<Vec<_>>()
            }))
            .unwrap();
        let xs: Vec<_> = (0..=columns.max(1))
            .flat_map(|i| {
                let value = f64::from(i) / f64::from(columns.max(1));
                [value - f64::EPSILON, value, value + f64::EPSILON]
            })
            .chain([-2.0, -0.0, 0.139, 1.87])
            .collect();
        let ys: Vec<_> = (0..=rows.max(1))
            .flat_map(|i| {
                let value = f64::from(i) / f64::from(rows.max(1));
                [value - f64::EPSILON, value, value + f64::EPSILON]
            })
            .chain([-1.9, 0.271, 2.0])
            .collect();
        for width in [1.79, -1.79, 0.0] {
            shape.bounds.width = width;
            for interpolation in [
                DeformerInterpolation::Bilinear,
                DeformerInterpolation::Triangles,
                DeformerInterpolation::TrianglesMirrored,
            ] {
                for &x in &xs {
                    for &y in &ys {
                        let point = Vec2::new(
                            shape.bounds.x + x * width,
                            shape.bounds.y + y * shape.bounds.height,
                        );
                        let at = |i| shape.control_points[i];
                        let expected = reference_sample(&shape, point, interpolation, at);
                        let actual = sample_coordinates(&shape, point, interpolation, at);
                        for (a, b) in [(actual.x, expected.x), (actual.y, expected.y)] {
                            assert!(
                                a.to_bits() == b.to_bits() || (a.is_nan() && b.is_nan()),
                                "{columns}/{rows} {width} {x}/{y}: {a:?} != {b:?}"
                            );
                        }
                    }
                }
            }
        }
    }
}

#[test]
fn bilinear_blends_all_four_corners() {
    let value = interpolate(DeformerInterpolation::Bilinear, CORNERS, 0.5, 0.5);
    assert!((value - 2.5).abs() < 1e-12);
}

#[test]
fn triangle_splits_use_opposite_diagonals() {
    // Below the main diagonal, mirrored triangles use the top-left, top-right and
    // bottom-right corners; plain triangles use the top-left, top-right and bottom-left.
    let mirrored = interpolate(
        DeformerInterpolation::TrianglesMirrored,
        CORNERS,
        0.75,
        0.25,
    );
    assert!((mirrored - (0.75 + 6.0 * 0.25)).abs() < 1e-12);
    let plain = interpolate(DeformerInterpolation::Triangles, CORNERS, 0.75, 0.25);
    assert!((plain - (0.75 + 2.0 * 0.25)).abs() < 1e-12);
}

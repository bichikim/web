use super::*;
use blocks::{MAX_COORDINATE, cell, plain_record, read_color};

const MAX_SIZE: usize = 16;
const MAX_HEIGHT: i32 = 64;
const MAX_DECORATIONS: usize = 96;
const EDGE_WIDTH: f32 = 0.125;

#[derive(Debug)]
pub struct TerrainMesh {
    pub quads: Vec<TerrainQuad>,
}

impl PartialEq for TerrainMesh {
    fn eq(&self, other: &Self) -> bool {
        std::ptr::eq(self, other)
    }
}

#[derive(Debug)]
pub struct TerrainQuad {
    pub corners: [[f32; 3]; 4],
    pub normal: [f32; 3],
    pub color: [f32; 3],
}

#[derive(Clone, Copy)]
struct Surface {
    top: [f32; 3],
    side: [f32; 3],
    edge: Option<[f32; 3]>,
    shore: Option<[f32; 3]>,
}

impl Surface {
    fn read(table: &Table) -> mlua::Result<Self> {
        plain_record(table, &["color", "side_color", "edge_color", "shore_color"])?;
        let top = read_color(table.raw_get("color")?)?;
        let side = table
            .raw_get::<Option<Table>>("side_color")?
            .map(read_color)
            .transpose()?;
        let edge = table
            .raw_get::<Option<Table>>("edge_color")?
            .map(read_color)
            .transpose()?;
        let shore = table
            .raw_get::<Option<Table>>("shore_color")?
            .map(read_color)
            .transpose()?;
        Ok(Self {
            top,
            side: side.unwrap_or(top),
            edge,
            shore,
        })
    }
}

#[derive(Clone, Copy)]
struct Column {
    height: i32,
    surface: Surface,
    road: Option<Road>,
}

#[derive(Clone, Copy)]
struct Road {
    color: [f32; 3],
    width: f32,
}

impl Road {
    fn read(table: &Table) -> mlua::Result<Self> {
        plain_record(table, &["color", "width"])?;
        Ok(Self {
            color: read_color(table.raw_get("color")?)?,
            width: nodes::scalar(table, "width", 0.8, 0.15, 1.)?,
        })
    }
}

pub(super) fn read(options: &Table) -> mlua::Result<TerrainMesh> {
    plain_record(
        options,
        &["origin", "size", "depth", "sample", "decorations"],
    )?;
    let origin = cell(options.raw_get("origin")?)?;
    let size = integer(options.raw_get("size")?, 1, MAX_SIZE as i32, "size")? as usize;
    let depth = match options.raw_get::<mlua::Value>("depth")? {
        mlua::Value::Nil => size,
        depth => integer(depth, 1, MAX_SIZE as i32, "depth")? as usize,
    };
    if origin.x + size as i32 - 1 > MAX_COORDINATE || origin.z + depth as i32 - 1 > MAX_COORDINATE {
        return Err(mlua::Error::runtime("지형 청크가 격자 범위를 벗어납니다."));
    }
    let sample = options.raw_get::<Function>("sample")?;
    let stride = size + 2;
    let mut columns = vec![None; stride * (depth + 2)];
    // Keep palette tables alive so their identities cannot be reused while sampling.
    let mut palette = BTreeMap::new();
    let mut roads = BTreeMap::new();
    for z in 0..depth + 2 {
        for x in 0..stride {
            let corner = (x == 0 || x == size + 1) && (z == 0 || z == depth + 1);
            let world_x = origin.x + x as i32 - 1;
            let world_z = origin.z + z as i32 - 1;
            if corner || world_x.abs() > MAX_COORDINATE || world_z.abs() > MAX_COORDINATE {
                continue;
            }
            let (height, surface, road) =
                sample.call::<(mlua::Value, Option<Table>, Option<Table>)>((world_x, world_z))?;
            if height.is_nil() {
                if surface.is_some() || road.is_some() {
                    return Err(mlua::Error::runtime(
                        "빈 지형 칸의 표면은 지정할 수 없습니다.",
                    ));
                }
                continue;
            }
            let height = integer(height, 0, MAX_HEIGHT, "height")?;
            if origin.y + height > MAX_COORDINATE {
                return Err(mlua::Error::runtime("지형 높이가 격자 범위를 벗어납니다."));
            }
            let surface =
                surface.ok_or_else(|| mlua::Error::runtime("지형 칸에 표면이 필요합니다."))?;
            columns[z * stride + x] = Some(Column {
                height,
                surface: read_palette(&mut palette, surface, Surface::read)?,
                road: road
                    .map(|road| read_palette(&mut roads, road, Road::read))
                    .transpose()?,
            });
        }
    }
    let mut terrain = mesh(&columns, size, depth, [origin.x, origin.z]);
    if let Some(details) = options.raw_get::<Option<Table>>("decorations")? {
        append_decorations(&mut terrain.quads, details, size, depth)?;
    }
    Ok(terrain)
}

fn append_decorations(
    quads: &mut Vec<TerrainQuad>,
    details: Table,
    size: usize,
    depth: usize,
) -> mlua::Result<()> {
    components::dense(&details, MAX_DECORATIONS)?;
    let bounds = Vec3::new(size as f32, MAX_HEIGHT as f32, depth as f32);
    for detail in details.sequence_values::<Table>() {
        let detail = detail?;
        plain_record(&detail, &["min", "max", "color"])?;
        let min = models::vector(detail.raw_get("min")?)?;
        let max = models::vector(detail.raw_get("max")?)?;
        if min.cmplt(Vec3::ZERO).any() || max.cmpgt(bounds).any() || min.cmpge(max).any() {
            return Err(mlua::Error::runtime(
                "지형 장식은 청크 안에 있는 양의 크기여야 합니다.",
            ));
        }
        let color = read_color(detail.raw_get("color")?)?;
        let [x, y, z] = min.to_array();
        let [u, v, w] = max.to_array();
        let corners = [
            [x, y, z],
            [x, y, w],
            [u, y, w],
            [u, y, z],
            [x, v, z],
            [x, v, w],
            [u, v, w],
            [u, v, z],
        ];
        for (indices, normal) in [
            ([4, 5, 6, 7], [0., 1., 0.]),
            ([3, 2, 1, 0], [0., -1., 0.]),
            ([0, 4, 7, 3], [0., 0., -1.]),
            ([1, 5, 4, 0], [-1., 0., 0.]),
            ([2, 6, 5, 1], [0., 0., 1.]),
            ([3, 7, 6, 2], [1., 0., 0.]),
        ] {
            quads.push(quad(indices.map(|index| corners[index]), normal, color));
        }
    }
    Ok(())
}

fn read_palette<T: Copy>(
    palette: &mut BTreeMap<usize, (Table, T)>,
    table: Table,
    read: fn(&Table) -> mlua::Result<T>,
) -> mlua::Result<T> {
    let key = table.to_pointer() as usize;
    if let Some((_, value)) = palette.get(&key) {
        return Ok(*value);
    }
    let value = read(&table)?;
    palette.insert(key, (table, value));
    Ok(value)
}

fn integer(value: mlua::Value, min: i32, max: i32, field: &str) -> mlua::Result<i32> {
    let value = match value {
        mlua::Value::Integer(value) => value as f64,
        mlua::Value::Number(value) => value,
        _ => f64::NAN,
    };
    if value >= f64::from(min) && value <= f64::from(max) && value.fract() == 0. {
        return Ok(value as i32);
    }
    Err(mlua::Error::runtime(format!(
        "지형 {field}는 {min}에서 {max} 사이의 정수여야 합니다."
    )))
}

fn quad(corners: [[f32; 3]; 4], normal: [f32; 3], color: [f32; 3]) -> TerrainQuad {
    TerrainQuad {
        corners,
        normal,
        color,
    }
}

fn top(x: f32, z: f32, end_x: f32, end_z: f32, y: f32, color: [f32; 3]) -> TerrainQuad {
    quad(
        [[x, y, z], [x, y, end_z], [end_x, y, end_z], [end_x, y, z]],
        [0., 1., 0.],
        color,
    )
}

fn append_flat_top(
    quads: &mut Vec<TerrainQuad>,
    last_top: &mut Option<usize>,
    x: std::ops::Range<usize>,
    z: usize,
    (height, color): (i32, [f32; 3]),
) {
    let (start_x, end_x) = (x.start as f32, x.end as f32);
    let (z, y) = (z as f32, height as f32);
    if let Some(previous) = last_top.map(|index| &mut quads[index])
        && previous.corners[2] == [end_x, y, z]
        && previous.color == color
    {
        previous.corners[1][2] = z + 1.;
        previous.corners[2][2] = z + 1.;
        return;
    }
    *last_top = Some(quads.len());
    quads.push(top(start_x, z, end_x, z + 1., y, color));
}

fn mesh(columns: &[Option<Column>], size: usize, depth: usize, origin: [i32; 2]) -> TerrainMesh {
    let stride = size + 2;
    let mut quads = Vec::new();
    let mut last_tops = [None; MAX_SIZE];
    for z in 0..depth {
        let mut run = None;
        for x in 0..size {
            let index = (z + 1) * stride + x + 1;
            let ground = columns[index].map(|column| {
                let neighbors = [index - stride, index + 1, index + stride, index - 1]
                    .map(|index| columns[index]);
                let heights = neighbors.map(|neighbor| neighbor.map_or(0, |column| column.height));
                let trim = column.surface.edge.and_then(|color| {
                    let edges = neighbors.map(|neighbor| {
                        neighbor.is_none_or(|neighbor| {
                            neighbor.height < column.height
                                || (neighbor.height == column.height
                                    && neighbor.surface.top != column.surface.top)
                        })
                    });
                    edges.into_iter().any(|edge| edge).then_some((edges, color))
                });
                let road = column.road.map(|road| {
                    let exits = neighbors.map(|neighbor| {
                        neighbor.is_some_and(|neighbor| {
                            neighbor.height == column.height
                                && neighbor.road.is_some_and(|next| next.width == road.width)
                        })
                    });
                    (road, exits)
                });
                let shore = column.surface.shore.and_then(|color| {
                    let banks = neighbors.map(|neighbor| {
                        neighbor.is_some_and(|neighbor| {
                            neighbor.height > column.height && neighbor.surface.shore.is_none()
                        })
                    });
                    banks.into_iter().any(|bank| bank).then_some((banks, color))
                });
                (column, heights, trim, road, shore)
            });
            let flat = ground
                .filter(|(_, _, trim, road, shore)| {
                    trim.is_none() && road.is_none() && shore.is_none()
                })
                .map(|(column, _, _, _, _)| (column.height, column.surface.top));
            // Equal runs in adjacent rows can share a quad even when they have exposed sides.
            if let Some((start, value)) = run
                && Some(value) != flat
            {
                append_flat_top(&mut quads, &mut last_tops[start], start..x, z, value);
                run = None;
            }
            if let Some(value) = flat
                && run.is_none()
            {
                run = Some((x, value));
            }
            if let Some((column, heights, markings, road, shore)) = ground {
                let vertex = [origin[0] + x as i32, origin[1] + z as i32];
                let (x, z) = (x as f32, z as f32);
                sides(&mut quads, x, z, column, heights);
                if let Some((road, exits)) = road {
                    paint_road(&mut quads, x, z, column, road, exits, markings);
                } else if let Some((banks, color)) = shore {
                    paint_shore(&mut quads, x, z, vertex, column, banks, color);
                } else if let Some((edges, color)) = markings {
                    trim(&mut quads, x, z, column, edges, color);
                }
            }
        }
        if let Some((start, value)) = run {
            append_flat_top(&mut quads, &mut last_tops[start], start..size, z, value);
        }
    }
    TerrainMesh { quads }
}

fn paint_shore(
    quads: &mut Vec<TerrainQuad>,
    x: f32,
    z: f32,
    vertex: [i32; 2],
    column: Column,
    [north, east, south, west]: [bool; 4],
    shore: [f32; 3],
) {
    let y = column.height as f32;
    let normal = [0., 1., 0.];
    let corners = [[0, 0], [0, 1], [1, 1], [1, 0]];
    let edges = [west, south, east, north];
    let inset = [[west, north], [west, south], [east, south], [east, north]];
    let widths = corners.map(|[dx, dz]| {
        // Adjacent tiles sample the same width at their shared world vertex.
        let hash = ((vertex[0] + dx) as u32).wrapping_mul(0x9e37_79b9)
            ^ ((vertex[1] + dz) as u32).wrapping_mul(0x85eb_ca6b);
        0.18 + ((hash ^ (hash >> 16)) & 15) as f32 * 0.014
    });
    let ring = |amount: f32| {
        std::array::from_fn(|index| {
            let [dx, dz] = corners[index].map(|value| value as f32);
            let [from_x, from_z] = inset[index].map(|side| if side { 1. } else { 0. });
            let width = widths[index] * amount;
            [
                x + dx + (1. - 2. * dx) * from_x * width,
                y,
                z + dz + (1. - 2. * dz) * from_z * width,
            ]
        })
    };
    let mut outer = ring(0.);
    for (amount, tint) in [(0.48, 0.90), (1., 0.43)] {
        let inner = ring(amount);
        let color = std::array::from_fn(|i| {
            column.surface.top[i] + (shore[i] - column.surface.top[i]) * tint
        });
        for (side, bank) in edges.into_iter().enumerate() {
            if bank {
                let next = (side + 1) % 4;
                quads.push(quad(
                    [outer[side], outer[next], inner[next], inner[side]],
                    normal,
                    color,
                ));
            }
        }
        outer = inner;
    }
    quads.push(quad(outer, normal, column.surface.top));
}

fn paint_road(
    quads: &mut Vec<TerrainQuad>,
    x: f32,
    z: f32,
    column: Column,
    road: Road,
    [north, east, south, west]: [bool; 4],
    markings: Option<([bool; 4], [f32; 3])>,
) {
    let low = (1. - road.width) * 0.5;
    let high = 1. - low;
    let (edges, edge_color) = markings.unwrap_or(([false; 4], column.surface.top));
    let [front, right, back, left] = edges.map(|edge| if edge { EDGE_WIDTH } else { 0. });
    let cuts = |start, end| {
        let mut cuts = [0., start, low, high, 1. - end, 1.];
        cuts.sort_unstable_by(f32::total_cmp);
        cuts
    };
    let horizontal = cuts(left, right);
    let vertical = cuts(front, back);
    for zs in vertical.windows(2).filter(|pair| pair[0] < pair[1]) {
        let middle_z = (zs[0] + zs[1]) * 0.5;
        for xs in horizontal.windows(2).filter(|pair| pair[0] < pair[1]) {
            let middle_x = (xs[0] + xs[1]) * 0.5;
            let through_x = (low..=high).contains(&middle_x);
            let through_z = (low..=high).contains(&middle_z);
            let along_z =
                through_x && (through_z || (north && middle_z < low) || (south && middle_z > high));
            let along_x = through_z && ((west && middle_x < low) || (east && middle_x > high));
            let color = if along_x || along_z {
                road.color
            } else if middle_x < left
                || middle_x > 1. - right
                || middle_z < front
                || middle_z > 1. - back
            {
                edge_color
            } else {
                column.surface.top
            };
            quads.push(top(
                x + xs[0],
                z + zs[0],
                x + xs[1],
                z + zs[1],
                column.height as f32,
                color,
            ));
        }
    }
}

fn sides(quads: &mut Vec<TerrainQuad>, x: f32, z: f32, column: Column, edges: [i32; 4]) {
    let (u, v, y) = (x + 1., z + 1., column.height as f32);
    let [north, east, south, west] = edges.map(|height| height as f32);
    let faces = [
        (
            north,
            [[x, north, z], [x, y, z], [u, y, z], [u, north, z]],
            [0., 0., -1.],
        ),
        (
            east,
            [[u, east, z], [u, y, z], [u, y, v], [u, east, v]],
            [1., 0., 0.],
        ),
        (
            south,
            [[u, south, v], [u, y, v], [x, y, v], [x, south, v]],
            [0., 0., 1.],
        ),
        (
            west,
            [[x, west, v], [x, y, v], [x, y, z], [x, west, z]],
            [-1., 0., 0.],
        ),
    ];
    for (bottom, corners, normal) in faces {
        if bottom < y {
            quads.push(quad(corners, normal, column.surface.side));
        }
    }
}

fn trim(
    quads: &mut Vec<TerrainQuad>,
    x: f32,
    z: f32,
    column: Column,
    edges: [bool; 4],
    color: [f32; 3],
) {
    let [north, east, south, west] = edges.map(|edge| if edge { EDGE_WIDTH } else { 0. });
    let (u, v, y) = (x + 1., z + 1., column.height as f32);
    for (width, left, front, right, back) in [
        (north, x, z, u, z + north),
        (south, x, v - south, u, v),
        (west, x, z + north, x + west, v - south),
        (east, u - east, z + north, u, v - south),
    ] {
        if width > 0. {
            quads.push(top(left, front, right, back, y, color));
        }
    }
    quads.push(top(
        x + west,
        z + north,
        u - east,
        v - south,
        y,
        column.surface.top,
    ));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flat_tops_merge_across_rows_and_stop_at_gaps_and_palette_changes() {
        let ground = Column {
            height: 0,
            surface: Surface {
                top: [0.5; 3],
                side: [0.5; 3],
                edge: None,
                shore: None,
            },
            road: None,
        };
        let different = Column {
            surface: Surface {
                top: [0.75; 3],
                ..ground.surface
            },
            ..ground
        };
        let mut columns = [Some(ground); 4 * 7];
        columns[13..15].fill(None);
        columns[21..23].fill(Some(different));
        let result = mesh(&columns, 2, 5, [0, 0]);
        assert_eq!(result.quads.len(), 3);
        assert_eq!(result.quads[0].corners[2], [2., 0., 2.]);
        assert_eq!(result.quads[1].corners[0], [0., 0., 3.]);
        assert_eq!(result.quads[1].corners[2], [2., 0., 4.]);
        assert_eq!(result.quads[2].color, [0.75; 3]);
    }

    #[test]
    fn road_tiles_join_every_combination_of_the_four_edges() {
        let ground = Column {
            height: 1,
            surface: Surface {
                top: [0.5; 3],
                side: [0.5; 3],
                edge: None,
                shore: None,
            },
            road: None,
        };
        let road = Column {
            road: Some(Road {
                color: [1., 0., 0.],
                width: 0.8,
            }),
            ..ground
        };
        let contains_road = |mesh: &TerrainMesh, x, z| {
            mesh.quads.iter().any(|quad| {
                quad.color == [1., 0., 0.]
                    && quad.corners[0][0] <= x
                    && x < quad.corners[2][0]
                    && quad.corners[0][2] <= z
                    && z < quad.corners[2][2]
            })
        };
        for mask in 0..16 {
            let mut columns = [Some(ground); 9];
            columns[4] = Some(road);
            for (direction, index) in [1, 5, 7, 3].into_iter().enumerate() {
                if mask & (1 << direction) != 0 {
                    columns[index] = Some(road);
                }
            }
            let model = mesh(&columns, 1, 1, [0, 0]);
            for (direction, (x, z)) in [(0.5, 0.05), (0.95, 0.5), (0.5, 0.95), (0.05, 0.5)]
                .into_iter()
                .enumerate()
            {
                assert_eq!(contains_road(&model, x, z), mask & (1 << direction) != 0);
            }
            assert!(contains_road(&model, 0.5, 0.5));
            assert!(!contains_road(&model, 0.05, 0.05));
        }

        let mut columns = [Some(ground); 9];
        columns[4] = Some(road);
        columns[5] = Some(Column { height: 2, ..road });
        assert!(!contains_road(&mesh(&columns, 1, 1, [0, 0]), 0.95, 0.5));
    }

    #[test]
    fn roads_use_the_halo_when_meshing_partial_chunks() {
        let mut script = GameScript::new(
            r#"
            return function()
                local ground = {color = {r=0.4,g=0.6,b=0.3}}
                local road = {color = {r=1,g=0,b=0}, width=0.8}
                local function part(x)
                    local origin = {x=x,y=-1,z=0}
                    local model = engine.create_terrain_model({origin=origin,size=2,depth=1,
                        sample=function(x,z) return 1,ground,if z==0 then road else nil end})
                    return engine.Block({cell=origin,occupied_size={x=2,y=1,z=1},model=model})
                end
                return engine.mount({part(-2),part(0)})
            end
        "#
            .into(),
        )
        .unwrap();
        let changes = script.start_layout().unwrap();
        assert_eq!(changes.spawns.len(), 2);
        for block in changes.spawns {
            let ModelGeometry::Terrain(terrain) =
                &block.definition.model.as_ref().unwrap().geometry
            else {
                unreachable!()
            };
            let join = -block.world_cell.x as f32;
            assert!(terrain.quads.iter().any(|quad| quad.color == [1., 0., 0.]
                && quad.corners.iter().any(|corner| corner[0] == join)));
            assert!(
                terrain
                    .quads
                    .iter()
                    .flat_map(|quad| quad.corners)
                    .all(|corner| corner[2] <= 1.)
            );
        }
    }

    #[test]
    fn equal_height_surfaces_join_with_a_top_edge_and_without_a_wall() {
        let beach = Column {
            height: 0,
            road: None,
            surface: Surface {
                top: [0.5; 3],
                side: [0.5; 3],
                edge: Some([1.; 3]),
                shore: None,
            },
        };
        let water = Column {
            surface: Surface {
                top: [0., 0., 1.],
                ..beach.surface
            },
            ..beach
        };
        let mut columns = [Some(beach); 9];
        columns[5] = Some(water);
        let result = mesh(&columns, 1, 1, [0, 0]);
        assert_eq!(result.quads.len(), 2);
        assert_eq!(result.quads[0].corners[0], [1. - EDGE_WIDTH, 0., 0.]);
        assert_eq!(result.quads[0].color, [1.; 3]);
        assert!(result.quads.iter().all(|quad| quad.normal == [0., 1., 0.]));
    }

    #[test]
    fn shore_bands_align_across_chunk_seams_and_skip_water_neighbors() {
        let water = Column {
            height: 1,
            road: None,
            surface: Surface {
                top: [0.2, 0.4, 0.5],
                side: [0.2, 0.4, 0.5],
                edge: None,
                shore: Some([0.6, 0.7, 0.6]),
            },
        };
        let land = Column {
            height: 2,
            surface: Surface {
                shore: None,
                ..water.surface
            },
            ..water
        };
        let mut columns = [Some(water); 9];
        columns[1] = Some(land);
        let first = mesh(&columns, 1, 1, [15, 0]);
        let second = mesh(&columns, 1, 1, [16, 0]);
        assert_eq!(first.quads.len(), 3);
        assert_eq!(second.quads.len(), 3);
        for (a, b) in first.quads.iter().zip(second.quads.iter()).take(2) {
            assert_eq!(a.color, b.color);
            assert_eq!(a.corners[3][2], b.corners[2][2]);
        }
        assert!((15..22).any(|x| {
            let strip = &mesh(&columns, 1, 1, [x, 0]).quads[0];
            strip.corners[2][2] != strip.corners[3][2]
        }));
        columns[1] = Some(Column { height: 2, ..water });
        assert_eq!(mesh(&columns, 1, 1, [15, 0]).quads.len(), 1);
    }

    #[test]
    fn coasts_and_hills_use_the_same_samples_on_both_sides_of_a_chunk_boundary() {
        let mut script = GameScript::new(r#"
            return function()
                local high = {color = {r=0.4,g=0.6,b=0.3}, edge_color={r=1,g=1,b=0}}
                local low = {color = {r=0,g=0,b=1}}
                local function sample(x,z)
                    if z < 0 then return 2, high end
                    return 0, low
                end
                local function land(x)
                    local origin = {x=x,y=0,z=-1}
                    return engine.Block({cell=origin,occupied_cells={{x=0,y=0,z=0}},collidable=false,
                        model=engine.create_terrain_model({origin=origin,size=2,sample=sample})})
                end
                return engine.mount({land(-2),land(0)})
            end
        "#.into()).unwrap();
        let changes = script.start_layout().unwrap();
        assert_eq!(changes.spawns.len(), 2);
        for block in changes.spawns {
            let ModelGeometry::Terrain(terrain) =
                &block.definition.model.as_ref().unwrap().geometry
            else {
                panic!("land must use generated geometry");
            };
            assert!(terrain.quads.iter().all(|quad| quad.normal[0] == 0.));
            let coast = terrain
                .quads
                .iter()
                .filter(|quad| quad.normal == [0., 0., 1.])
                .count();
            assert_eq!(coast, 2);
            assert!(terrain.quads.iter().any(|quad| quad.color == [1., 1., 0.]));
            let water = terrain
                .quads
                .iter()
                .find(|quad| quad.color == [0., 0., 1.])
                .unwrap();
            assert_eq!(water.corners[2], [2., 0., 2.]);
            for quad in &terrain.quads {
                let [a, b, c, _] = quad.corners.map(Vec3::from_array);
                assert!((b - a).cross(c - a).dot(Vec3::from_array(quad.normal)) > 0.);
            }
        }
    }

    #[test]
    fn terrain_sampling_cannot_change_the_engine() {
        let mut script = GameScript::new(
            r#"
            return function()
                engine.create_terrain_model({origin={x=0,y=0,z=0},size=1,sample=function()
                    engine.create_sphere_model({color={r=1,g=1,b=1}})
                end})
            end
        "#
            .into(),
        )
        .unwrap();
        assert!(script.start_layout().unwrap_err().contains("엔진 변경"));
        assert_eq!(script.state.borrow().evaluating, 0);
    }

    #[test]
    fn terrain_models_can_be_streamed_past_the_normal_model_limit() {
        let mut script = GameScript::new(
            r#"
            return function()
                local x = 0
                local at,set_at=engine.create_signal({x=0,y=0,z=0})
                local style={color={r=0.4,g=0.6,b=0.3}}
                engine.on_action(function()
                    x += 3
                    set_at({x=x,y=0,z=0})
                end)
                return engine.mount(engine.ChunkGrid({cell=at,size=1,margin=0,build=function(chunk)
                    local origin={x=chunk.x,y=0,z=chunk.z}
                    local model=engine.create_terrain_model({origin=origin,size=1,
                        sample=function() return 1,style end})
                    return engine.Block({cell=origin,occupied_cells={{x=0,y=0,z=0}},model=model})
                end}))
            end
        "#
            .into(),
        )
        .unwrap();
        script.start_layout().unwrap();
        for _ in 0..(MAX_MODELS + 10) {
            script.queue_action(Action::Right);
            script.dispatch_next_action().unwrap();
            let changes = script.flush_frame().unwrap();
            assert_eq!(changes.spawns.len(), 1);
            assert_eq!(changes.despawns.len(), 1);
        }
    }
}
